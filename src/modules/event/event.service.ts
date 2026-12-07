import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  UnauthorizedException,
} from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import { db } from '../../db';
import {
  tabelaEvento,
  tabelaParticipacoes,
  tabelaParticipacoesAtividades,
  tabelaAtividade,
  tabelaUsuario,
} from '../../db/schema';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { CertificateCustomizationPreviewDto } from './dto/certificate-customization-preview.dto';
import { ActivityService } from '../activity/activity.service';
import {
  findGuestIdsByActivities,
  removeOrphanGuests,
} from '../activity/helpers/activity-guests.helper';
import { assertEventOrganizer } from 'src/common/helpers/assert-event-organizer.helper';
import { SupabaseStorageService } from 'src/common/storage/supabase-storage.service';
import { parseEventDate } from 'src/common/helpers/parse-event-date.helper';
import { renderParticipantCertificatePdf } from '../certificate/pdf/participant-certificate.pdf';
import { formatDateRange } from '../certificate/pdf/format-date-range';
import { gerarQrPng } from '../certificate/signature/qr';
import { urlVerificacao } from '../certificate/signature/signature-format';
import { createCertificateLayoutSnapshot } from '../certificate/pdf/certificate-layout-snapshot';

export type TipoParticipante = 'participante' | 'organizador' | 'monitor';

const DEFAULT_CERTIFICATE_TEXTS = {
  titulo: 'CERTIFICADO DE PARTICIPAÇÃO',
  subtitulo: '',
  descricaoInicio: 'participou do evento ',
  descricaoEvento: ', com carga horária de ',
  descricaoCargaHoraria: ' pela participação.',
};

type CertificateCustomizationRecord = {
  templateUrl?: string | null;
  certificadoTitulo?: string | null;
  certificadoSubtitulo?: string | null;
  certificadoDescricaoInicio?: string | null;
  certificadoDescricaoEvento?: string | null;
  certificadoDescricaoCargaHoraria?: string | null;
};

@Injectable()
export class EventService {
  constructor(
    private readonly activityService: ActivityService,
    private readonly storage: SupabaseStorageService,
  ) {}

  async assertAuthenticatedUserExists(userId: number): Promise<void> {
    const [user] = await db
      .select({ id: tabelaUsuario.id })
      .from(tabelaUsuario)
      .where(eq(tabelaUsuario.id, userId))
      .limit(1);

    if (!user) {
      throw new UnauthorizedException(
        'Usuario autenticado nao existe no banco. Faca login novamente.',
      );
    }
  }

  private async gerarCodigoUnico(nome: string): Promise<string> {
    const prefixo = nome
      .replace(/[^a-zA-Z]/g, '')
      .toUpperCase()
      .substring(0, 3)
      .padEnd(3, 'X');

    for (let tentativas = 0; tentativas < 10; tentativas++) {
      const sufixo = Math.floor(1000 + Math.random() * 9000).toString();
      const codigo = `${prefixo}${sufixo}`;

      const [existente] = await db
        .select({ id: tabelaEvento.id })
        .from(tabelaEvento)
        .where(eq(tabelaEvento.codigo, codigo))
        .limit(1);

      if (!existente) {
        return codigo;
      }
    }

    return `${prefixo}${Date.now().toString().slice(-4)}`;
  }

  private async prepareActivityPhoto(
    foto: string | undefined,
    ownerId: number | string,
  ): Promise<{ foto?: string; uploadedUrl?: string }> {
    if (!foto?.startsWith('data:')) {
      return { foto };
    }

    const uploadedUrl = await this.storage.uploadDataUrl(
      'Atividades',
      foto,
      ownerId,
    );

    return { foto: uploadedUrl, uploadedUrl };
  }

  private resolveCertificateCustomization(dto: {
    certificadoPersonalizacao?: CreateEventDto['certificadoPersonalizacao'];
  }) {
    const textos = dto.certificadoPersonalizacao?.textos;

    return {
      certificadoTitulo: textos?.titulo?.trim() || null,
      certificadoSubtitulo: textos?.subtitulo?.trim() || null,
      certificadoDescricaoInicio: textos?.descricaoInicio?.trim() || null,
      certificadoDescricaoEvento: textos?.descricaoEvento?.trim() || null,
      certificadoDescricaoCargaHoraria:
        textos?.descricaoCargaHoraria?.trim() || null,
    };
  }

  private formatCertificateCustomization(
    evento: CertificateCustomizationRecord & { nome: string },
  ) {
    return {
      templateUrl: evento.templateUrl ?? null,
      textos: {
        titulo: evento.certificadoTitulo ?? DEFAULT_CERTIFICATE_TEXTS.titulo,
        subtitulo:
          (evento.certificadoSubtitulo ??
            DEFAULT_CERTIFICATE_TEXTS.subtitulo) ||
          evento.nome,
        descricaoInicio:
          evento.certificadoDescricaoInicio ??
          DEFAULT_CERTIFICATE_TEXTS.descricaoInicio,
        descricaoEvento:
          evento.certificadoDescricaoEvento ??
          DEFAULT_CERTIFICATE_TEXTS.descricaoEvento,
        descricaoCargaHoraria:
          evento.certificadoDescricaoCargaHoraria ??
          DEFAULT_CERTIFICATE_TEXTS.descricaoCargaHoraria,
      },
    };
  }

  async previewDefaultCertificateCustomization(
    dto: CertificateCustomizationPreviewDto,
    templateUrl?: string,
  ) {
    const textos = {
      ...DEFAULT_CERTIFICATE_TEXTS,
      ...(dto.textos ?? dto.certificadoPersonalizacao?.textos ?? {}),
      subtitulo:
        dto.textos?.subtitulo ??
        dto.certificadoPersonalizacao?.textos?.subtitulo ??
        dto.evento.nome,
    };

    return {
      textos,
      previewPdf: await this.renderCertificateCustomizationPreview(
        {
          ...dto,
          textos,
        },
        templateUrl ??
          dto.templateUrl ??
          dto.certificadoPersonalizacao?.templateUrl,
      ),
    };
  }

  getDefaultCertificateCustomization(nomeEvento?: string) {
    return {
      textos: {
        ...DEFAULT_CERTIFICATE_TEXTS,
        subtitulo: nomeEvento?.trim() || DEFAULT_CERTIFICATE_TEXTS.subtitulo,
      },
    };
  }

  async renderCertificateCustomizationPreview(
    dto: CertificateCustomizationPreviewDto,
    templateUrl?: string,
  ) {
    const issueDate = new Date();
    const qr = await gerarQrPng(urlVerificacao('PREVIEW-ASSINAE'));
    const textos = dto.textos ?? dto.certificadoPersonalizacao?.textos;

    return renderParticipantCertificatePdf({
      certificateId: 0,
      participantName: 'Nome do participante',
      role: 'Participante',
      eventName: dto.evento.nome,
      workloadHours: dto.evento.cargaHoraria,
      location: dto.evento.localizacao,
      eventDate: formatDateRange(
        parseEventDate(dto.evento.dataInicio),
        parseEventDate(dto.evento.dataFim),
      ),
      issueDate,
      templateUrl:
        templateUrl ??
        dto.templateUrl ??
        dto.certificadoPersonalizacao?.templateUrl ??
        dto.template,
      textos,
      assinatura: {
        nome: 'Assinaê',
        data: issueDate.toLocaleString('pt-BR', {
          timeZone: 'America/Bahia',
          dateStyle: 'short',
          timeStyle: 'short',
        }),
        codigo: 'PREVIEW-ASSINAE',
        qr: qr ? { data: qr, format: 'png' as const } : undefined,
      },
    });
  }

  async create(createEventDto: CreateEventDto, userId: number) {
    await this.assertAuthenticatedUserExists(userId);
    if (createEventDto.status === 'finalizada') {
      throw new BadRequestException(
        'Crie o evento em aberto e use a ação Finalizar Evento para encerrá-lo.',
      );
    }

    const codigo =
      createEventDto.codigo?.trim() ||
      (await this.gerarCodigoUnico(createEventDto.nome));

    const novoEvento = await db.transaction(async (tx) => {
      const [evento] = await tx
        .insert(tabelaEvento)
        .values({
          nome: createEventDto.nome,
          codigo,
          descricao: createEventDto.descricao,
          localizacao: createEventDto.localizacao,
          responsavel: createEventDto.responsavel,
          cargaHoraria: createEventDto.cargaHoraria,
          dataInicio: parseEventDate(createEventDto.dataInicio),
          dataFim: parseEventDate(createEventDto.dataFim),
          status: createEventDto.status,
          foto: createEventDto.foto,
          templateUrl: createEventDto.templateUrl ?? null,
          certificadoTemplate: createEventDto.certificadoTemplate ?? null,
          template: createEventDto.template ?? null,
          ...this.resolveCertificateCustomization(createEventDto),
        })
        .returning();

      if (!evento) {
        throw new BadRequestException('Nao foi possivel criar o evento.');
      }

      await tx.insert(tabelaParticipacoes).values({
        usuarioId: userId,
        eventoId: evento.id,
        tipo: 'organizador',
      });

      return evento;
    });

    const atividadesCriadas: any[] = [];
    const atividadesComErro: { input: any; error: string }[] = [];

    if (createEventDto.atividades?.length) {
      for (const atividadeDto of createEventDto.atividades) {
        let uploadedActivityPhotoUrl: string | undefined;

        try {
          const preparedPhoto = await this.prepareActivityPhoto(
            atividadeDto.foto,
            novoEvento.id,
          );
          uploadedActivityPhotoUrl = preparedPhoto.uploadedUrl;

          const resultado = await this.activityService.create({
            dto: {
              eventId: novoEvento.id,
              name: atividadeDto.name,
              description: atividadeDto.description,
              location: atividadeDto.location,
              category: atividadeDto.category,
              workload: atividadeDto.workload,
              startDate: atividadeDto.startDate,
              endDate: atividadeDto.endDate,
              foto: preparedPhoto.foto,
              guests: atividadeDto.guests,
              generateCertificate: atividadeDto.generateCertificate,
            },
            userId,
          });

          atividadesCriadas.push(resultado.data.activity);
        } catch (error) {
          if (uploadedActivityPhotoUrl) {
            await this.storage.tryRemoveByPublicUrl(uploadedActivityPhotoUrl);
          }

          atividadesComErro.push({
            input: atividadeDto,
            error: error instanceof Error ? error.message : 'Erro desconhecido',
          });
        }
      }
    }

    return {
      message:
        atividadesComErro.length > 0
          ? 'Evento criado com sucesso, mas algumas atividades não puderam ser criadas.'
          : 'Evento criado com sucesso.',
      data: {
        ...novoEvento,
        certificadoPersonalizacao:
          this.formatCertificateCustomization(novoEvento),
        atividades: atividadesCriadas,
        ...(atividadesComErro.length > 0 && { atividadesComErro }),
      },
    };
  }

  async findAll() {
    const eventos = await db
      .select()
      .from(tabelaEvento)
      .orderBy(tabelaEvento.dataInicio);

    return {
      message: 'Eventos listados com sucesso.',
      data: eventos,
    };
  }

  async findByCodigo(codigo: string) {
    const [evento] = await db
      .select({
        id: tabelaEvento.id,
        nome: tabelaEvento.nome,
        codigo: tabelaEvento.codigo,
        descricao: tabelaEvento.descricao,
        localizacao: tabelaEvento.localizacao,
        responsavel: tabelaEvento.responsavel,
        cargaHoraria: tabelaEvento.cargaHoraria,
        dataInicio: tabelaEvento.dataInicio,
        dataFim: tabelaEvento.dataFim,
        status: tabelaEvento.status,
        foto: tabelaEvento.foto,
      })
      .from(tabelaEvento)
      .where(eq(tabelaEvento.codigo, codigo))
      .limit(1);

    if (!evento) {
      throw new NotFoundException(
        `Evento com código "${codigo}" não encontrado.`,
      );
    }

    // Mesma contagem que o findOne devolve. Sem ela a tela de busca por código
    // não tem de onde tirar o número e mostra o evento sempre com 0 inscritos.
    const [{ totalInscritos }] = await db
      .select({
        totalInscritos: sql<number>`count(${tabelaParticipacoes.id})::int`,
      })
      .from(tabelaParticipacoes)
      .where(eq(tabelaParticipacoes.eventoId, evento.id));

    const atividades = await db.query.tabelaAtividade.findMany({
      where: eq(tabelaAtividade.eventoId, evento.id),
      orderBy: [asc(tabelaAtividade.dataInicio), asc(tabelaAtividade.id)],
      with: {
        convidados: {
          with: { convidado: { columns: { nome: true } } },
        },
      },
    });

    const atividadesPublicas = atividades.map((atividade) => ({
      id: atividade.id,
      name: atividade.nome,
      description: atividade.descricao,
      location: atividade.localizacao,
      category: atividade.categoria,
      workload: atividade.cargaHoraria,
      startDate: atividade.dataInicio,
      endDate: atividade.dataFim,
      status: atividade.status,
      guests: atividade.convidados.map((vinculo) => ({
        name: vinculo.convidado.nome,
        role: vinculo.funcao,
      })),
    }));

    return {
      message: 'Evento encontrado.',
      data: { ...evento, totalInscritos, atividades: atividadesPublicas },
    };
  }

  async findEventsByUser(
    userId: number,
    tipo?: TipoParticipante,
  ): Promise<{ message: string; data: Array<Record<string, unknown>> }> {
    const filtros = [eq(tabelaParticipacoes.usuarioId, userId)];

    if (tipo) {
      filtros.push(eq(tabelaParticipacoes.tipo, tipo));
    }

    const eventos = await db
      .select({ evento: tabelaEvento })
      .from(tabelaEvento)
      .innerJoin(
        tabelaParticipacoes,
        eq(tabelaParticipacoes.eventoId, tabelaEvento.id),
      )
      .where(and(...filtros))
      .orderBy(tabelaEvento.dataInicio);

    return {
      message: 'Eventos do usuário listados com sucesso.',
      data: eventos.map((row) => row.evento),
    };
  }

  async findOne(id: number) {
    const evento = await db.query.tabelaEvento.findFirst({
      where: eq(tabelaEvento.id, id),
      with: {
        atividades: {
          with: {
            convidados: {
              with: {
                convidado: true,
              },
            },
          },
        },
      },
    });

    if (!evento) {
      throw new NotFoundException(`Evento com ID ${id} não encontrado.`);
    }

    const [{ totalInscritos }] = await db
      .select({
        totalInscritos: sql<number>`count(${tabelaParticipacoes.id})::int`,
      })
      .from(tabelaParticipacoes)
      .where(eq(tabelaParticipacoes.eventoId, id));

    // Uma consulta agrupada em vez de uma por atividade. A tela de detalhe
    // mostra a contagem de cada atividade, e sem isso ela exibia sempre zero.
    const inscritosPorAtividade = new Map<number, number>();
    if (evento.atividades.length) {
      const contagens = await db
        .select({
          atividadeId: tabelaParticipacoesAtividades.atividadeId,
          total: sql<number>`count(*)::int`,
        })
        .from(tabelaParticipacoesAtividades)
        .innerJoin(
          tabelaAtividade,
          eq(tabelaAtividade.id, tabelaParticipacoesAtividades.atividadeId),
        )
        .where(eq(tabelaAtividade.eventoId, id))
        .groupBy(tabelaParticipacoesAtividades.atividadeId);

      for (const { atividadeId, total } of contagens) {
        inscritosPorAtividade.set(atividadeId, total);
      }
    }

    const atividadesFormatadas = evento.atividades.map((atividade) => ({
      id: atividade.id,
      name: atividade.nome,
      description: atividade.descricao,
      location: atividade.localizacao,
      category: atividade.categoria,
      workload: atividade.cargaHoraria,
      startDate: atividade.dataInicio,
      endDate: atividade.dataFim,
      eventId: atividade.eventoId,
      status: atividade.status,
      gerarCertificado: atividade.gerarCertificado,
      totalInscritos: inscritosPorAtividade.get(atividade.id) ?? 0,
      guests: atividade.convidados.map((vinculo) => ({
        id: vinculo.convidado.id,
        name: vinculo.convidado.nome,
        email: vinculo.convidado.email,
        role: vinculo.funcao,
      })),
    }));

    return {
      message: 'Evento encontrado.',
      data: {
        ...evento,
        certificadoPersonalizacao: this.formatCertificateCustomization(evento),
        atividades: atividadesFormatadas,
        totalInscritos,
      },
    };
  }

  async update(id: number, updateEventDto: UpdateEventDto, userId: number) {
    const [eventoExistente] = await db
      .select()
      .from(tabelaEvento)
      .where(eq(tabelaEvento.id, id))
      .limit(1);

    if (!eventoExistente) {
      throw new NotFoundException(`Evento com ID ${id} não encontrado.`);
    }

    if (eventoExistente.status === 'finalizada') {
      throw new BadRequestException(
        'Não é possível editar um evento já finalizado.',
      );
    }

    if (updateEventDto.status === 'finalizada') {
      throw new BadRequestException(
        'Use a ação Finalizar Evento para encerrar o evento e suas atividades.',
      );
    }

    await assertEventOrganizer(userId, eventoExistente.id);

    const {
      atividades,
      dataInicio,
      dataFim,
      certificadoPersonalizacao: certificadoPersonalizacaoRecebida,
      ...dadosEvento
    } = updateEventDto;
    // PartialType deixa o campo aninhado como any; a validação do DTO já ocorreu na entrada.
    const certificadoPersonalizacao = certificadoPersonalizacaoRecebida;
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    const hasCustomizationTemplateUrl =
      certificadoPersonalizacao !== undefined
        ? Object.prototype.hasOwnProperty.call(
            certificadoPersonalizacao,
            'templateUrl',
          )
        : false;

    const [eventoAtualizado] = await db
      .update(tabelaEvento)
      // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
      .set({
        ...dadosEvento,
        ...(dataInicio !== undefined && {
          dataInicio: parseEventDate(dataInicio),
        }),
        ...(dataFim !== undefined && {
          dataFim: parseEventDate(dataFim),
        }),
        ...(updateEventDto.templateUrl !== undefined && {
          templateUrl: updateEventDto.templateUrl ?? null,
        }),
        ...(updateEventDto.certificadoTemplate !== undefined && {
          certificadoTemplate: updateEventDto.certificadoTemplate ?? null,
        }),
        ...(updateEventDto.template !== undefined && {
          template: updateEventDto.template ?? null,
        }),
        ...(hasCustomizationTemplateUrl && {
          templateUrl: certificadoPersonalizacao?.templateUrl ?? null,
          certificadoTemplate: certificadoPersonalizacao?.templateUrl ?? null,
          template: certificadoPersonalizacao?.templateUrl ?? null,
        }),
        ...(certificadoPersonalizacao !== undefined && {
          ...this.resolveCertificateCustomization({
            certificadoPersonalizacao,
          }),
        }),
      })
      .where(eq(tabelaEvento.id, id))
      .returning();

    if (
      eventoExistente.templateUrl &&
      eventoExistente.templateUrl !== eventoAtualizado?.templateUrl
    ) {
      await this.storage.tryRemoveByPublicUrl(eventoExistente.templateUrl);
    }

    if (
      dadosEvento.foto &&
      eventoExistente.foto &&
      dadosEvento.foto !== eventoExistente.foto
    ) {
      await this.storage.tryRemoveByPublicUrl(eventoExistente.foto);
    }

    const atividadesAtualizadas: any[] = [];
    const atividadesComErro: { input: any; error: string }[] = [];

    if (atividades !== undefined) {
      const atividadesExistentes = await db
        .select({ id: tabelaAtividade.id })
        .from(tabelaAtividade)
        .where(eq(tabelaAtividade.eventoId, id));

      const idsExistentes = atividadesExistentes.map((a) => a.id);
      const idsRecebidos = atividades
        .filter((a) => a.id !== undefined)
        .map((a) => a.id as number);

      const idsParaRemover = idsExistentes.filter(
        (existenteId) => !idsRecebidos.includes(existenteId),
      );

      for (const atividadeId of idsParaRemover) {
        try {
          await this.activityService.remove({ id: atividadeId, userId });
        } catch (error) {
          atividadesComErro.push({
            input: { id: atividadeId },
            error: error instanceof Error ? error.message : 'Erro desconhecido',
          });
        }
      }

      for (const atividadeDto of atividades) {
        let uploadedActivityPhotoUrl: string | undefined;

        try {
          const preparedPhoto = await this.prepareActivityPhoto(
            atividadeDto.foto,
            atividadeDto.id ?? id,
          );
          uploadedActivityPhotoUrl = preparedPhoto.uploadedUrl;

          if (atividadeDto.id) {
            const resultado = await this.activityService.update({
              id: atividadeDto.id,
              dto: {
                name: atividadeDto.name,
                description: atividadeDto.description,
                location: atividadeDto.location,
                category: atividadeDto.category,
                workload: atividadeDto.workload,
                startDate: atividadeDto.startDate,
                endDate: atividadeDto.endDate,
                guests: atividadeDto.guests,
                eventId: atividadeDto.eventId,
                foto: preparedPhoto.foto,
                generateCertificate: atividadeDto.generateCertificate,
              },
              userId,
            });
            atividadesAtualizadas.push(resultado.data.activity);
          } else {
            const {
              name,
              description,
              location,
              category,
              startDate,
              endDate,
            } = atividadeDto;

            if (
              !name ||
              !description ||
              !location ||
              !category ||
              !startDate ||
              !endDate
            ) {
              throw new BadRequestException(
                'Informe nome, descrição, local, categoria e datas para criar a atividade.',
              );
            }

            const resultado = await this.activityService.create({
              dto: {
                eventId: id,
                name,
                description,
                location,
                category,
                workload: atividadeDto.workload,
                startDate,
                endDate,
                foto: preparedPhoto.foto,
                guests: atividadeDto.guests,
                generateCertificate: atividadeDto.generateCertificate,
              },
              userId,
            });
            atividadesAtualizadas.push(resultado.data.activity);
          }
        } catch (error) {
          if (uploadedActivityPhotoUrl) {
            await this.storage.tryRemoveByPublicUrl(uploadedActivityPhotoUrl);
          }

          atividadesComErro.push({
            input: atividadeDto,
            error: error instanceof Error ? error.message : 'Erro desconhecido',
          });
        }
      }
    }

    return {
      message:
        atividadesComErro.length > 0
          ? 'Evento atualizado com sucesso, mas algumas atividades não puderam ser processadas.'
          : 'Evento atualizado com sucesso.',
      data: {
        ...eventoAtualizado,
        certificadoPersonalizacao:
          this.formatCertificateCustomization(eventoAtualizado),
        atividades: atividadesAtualizadas,
        ...(atividadesComErro.length > 0 && { atividadesComErro }),
      },
    };
  }

  async finalizar(id: number, userId: number) {
    const [eventoExistente] = await db
      .select()
      .from(tabelaEvento)
      .where(eq(tabelaEvento.id, id))
      .limit(1);

    if (!eventoExistente) {
      throw new NotFoundException(`Evento com ID ${id} não encontrado.`);
    }

    const [participacao] = await db
      .select()
      .from(tabelaParticipacoes)
      .where(
        and(
          eq(tabelaParticipacoes.usuarioId, userId),
          eq(tabelaParticipacoes.eventoId, id),
        ),
      )
      .limit(1);

    if (!participacao || participacao.tipo !== 'organizador') {
      throw new ForbiddenException(
        'Apenas o organizador do evento pode finalizá-lo.',
      );
    }

    if (eventoExistente.status === 'finalizada') {
      throw new BadRequestException('Evento já está finalizado.');
    }

    const eventoAtualizado = await db.transaction(async (tx) => {
      const [eventoParaFinalizar] = await tx
        .select()
        .from(tabelaEvento)
        .where(eq(tabelaEvento.id, id))
        .for('update');

      if (!eventoParaFinalizar) {
        throw new NotFoundException(`Evento com ID ${id} não encontrado.`);
      }
      if (eventoParaFinalizar.status === 'finalizada') {
        throw new BadRequestException('Evento já está finalizado.');
      }

      const certificadoLayoutSnapshot =
        createCertificateLayoutSnapshot(eventoParaFinalizar);
      const [updated] = await tx
        .update(tabelaEvento)
        .set({ status: 'finalizada', certificadoLayoutSnapshot })
        .where(eq(tabelaEvento.id, id))
        .returning();

      // Finaliza em cascata as atividades do evento — hoje é a única forma de uma
      // atividade chegar a 'finalizada', necessário para liberar a emissão de
      // certificado de convidado. Mantém os status consistentes se uma escrita falhar.
      await tx
        .update(tabelaAtividade)
        .set({ status: 'finalizada' })
        .where(eq(tabelaAtividade.eventoId, id));

      return updated;
    });

    return {
      message: 'Evento finalizado com sucesso.',
      data: eventoAtualizado,
    };
  }

  async remove(id: number, userId: number) {
    const [eventoExistente] = await db
      .select()
      .from(tabelaEvento)
      .where(eq(tabelaEvento.id, id))
      .limit(1);

    if (!eventoExistente) {
      throw new NotFoundException(`Evento com ID ${id} não encontrado.`);
    }

    await assertEventOrganizer(userId, eventoExistente.id);

    if (eventoExistente.status !== 'pendente') {
      throw new BadRequestException(
        'Apenas eventos com status "pendente" podem ser deletados.',
      );
    }

    const activities = await db
      .select({ id: tabelaAtividade.id, foto: tabelaAtividade.foto })
      .from(tabelaAtividade)
      .where(eq(tabelaAtividade.eventoId, id));

    const activityPhotos = activities.map(({ foto }) => ({ foto }));

    // As atividades (e seus vínculos com convidados) caem por cascade junto com
    // o evento; os registros em `convidado` precisam ser limpos na mão.
    const guestIds = await findGuestIdsByActivities(
      db,
      activities.map((activity) => activity.id),
    );

    await db.delete(tabelaEvento).where(eq(tabelaEvento.id, id));

    await removeOrphanGuests(db, guestIds);

    await this.storage.tryRemoveByPublicUrl(eventoExistente.foto);
    await Promise.all(
      activityPhotos.map((activity) =>
        this.storage.tryRemoveByPublicUrl(activity.foto),
      ),
    );

    return {
      message: 'Evento removido com sucesso.',
      data: eventoExistente,
    };
  }

  // Métodos auxiliares para membros

  async checkIsOrganizer(eventId: number, userId: number): Promise<void> {
    const [participacao] = await db
      .select()
      .from(tabelaParticipacoes)
      .where(
        and(
          eq(tabelaParticipacoes.eventoId, eventId),
          eq(tabelaParticipacoes.usuarioId, userId),
          eq(tabelaParticipacoes.tipo, 'organizador'),
        ),
      )
      .limit(1);

    if (!participacao) {
      throw new ForbiddenException(
        'Apenas organizadores podem gerenciar membros.',
      );
    }
  }

  // Membros do Evento

  async getEventMembers(eventId: number) {
    await this.findOne(eventId); // Garante que o evento existe

    const membros = await db
      .select({
        id: tabelaParticipacoes.id,
        usuarioId: tabelaParticipacoes.usuarioId,
        tipo: tabelaParticipacoes.tipo,
        nome: tabelaUsuario.nome,
        email: tabelaUsuario.email,
      })
      .from(tabelaParticipacoes)
      .innerJoin(
        tabelaUsuario,
        eq(tabelaParticipacoes.usuarioId, tabelaUsuario.id),
      )
      .where(eq(tabelaParticipacoes.eventoId, eventId));

    return {
      message: 'Membros do evento listados com sucesso.',
      data: membros,
    };
  }

  async updateEventMember(
    eventId: number,
    memberUserId: number,
    tipo: TipoParticipante,
    requesterId: number,
  ) {
    await this.checkIsOrganizer(eventId, requesterId);
    await this.assertEventNotFinalized(eventId);

    const [participacaoExistente] = await db
      .select()
      .from(tabelaParticipacoes)
      .where(
        and(
          eq(tabelaParticipacoes.eventoId, eventId),
          eq(tabelaParticipacoes.usuarioId, memberUserId),
        ),
      )
      .limit(1);

    if (!participacaoExistente) {
      throw new NotFoundException(`Membro não encontrado neste evento.`);
    }

    const [participacaoAtualizada] = await db
      .update(tabelaParticipacoes)
      .set({ tipo })
      .where(
        and(
          eq(tabelaParticipacoes.eventoId, eventId),
          eq(tabelaParticipacoes.usuarioId, memberUserId),
        ),
      )
      .returning();

    return {
      message: 'Papel do membro atualizado com sucesso.',
      data: participacaoAtualizada,
    };
  }

  async removeEventMember(
    eventId: number,
    memberUserId: number,
    requesterId: number,
  ) {
    await this.checkIsOrganizer(eventId, requesterId);
    await this.assertEventNotFinalized(eventId);

    // Não permitir que o organizador se remova caso seja o único organizador (opcional, mas recomendado evitar se remover sem querer)
    // Para simplificar a task, apenas processamos a remoção básica:
    const [participacaoExistente] = await db
      .select()
      .from(tabelaParticipacoes)
      .where(
        and(
          eq(tabelaParticipacoes.eventoId, eventId),
          eq(tabelaParticipacoes.usuarioId, memberUserId),
        ),
      )
      .limit(1);

    if (!participacaoExistente) {
      throw new NotFoundException(`Membro não encontrado neste evento.`);
    }

    await db
      .delete(tabelaParticipacoes)
      .where(
        and(
          eq(tabelaParticipacoes.eventoId, eventId),
          eq(tabelaParticipacoes.usuarioId, memberUserId),
        ),
      );

    return {
      message: 'Membro removido do evento com sucesso.',
      data: participacaoExistente,
    };
  }

  private async assertEventNotFinalized(eventId: number) {
    const [event] = await db
      .select({ status: tabelaEvento.status })
      .from(tabelaEvento)
      .where(eq(tabelaEvento.id, eventId))
      .limit(1);

    if (!event) {
      throw new NotFoundException('Evento não encontrado.');
    }
    if (event.status === 'finalizada') {
      throw new BadRequestException(
        'Não é possível alterar participantes de um evento já finalizado.',
      );
    }
  }
}
