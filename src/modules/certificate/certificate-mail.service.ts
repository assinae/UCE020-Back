import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { assertEventOrganizer } from 'src/common/helpers/assert-event-organizer.helper';
import { EmailService } from '../email/email.service';
import { CertificateRepository } from './repository/certificate.respository';

export interface ResultadoEnvio {
  enviados: number;
  falhas: { destinatario: string; motivo: string }[];
  /** Pendentes de assinatura: ainda não valem como certificado. */
  ignoradosSemAssinatura: number;
  /** Convidados não têm conta, e a página do certificado exige login. */
  ignoradosConvidados: number;
}

/**
 * Envia aos participantes o aviso de que o certificado saiu.
 *
 * Segue a mesma base do e-mail de código do cadastro: `EmailService.send` com
 * HTML montado aqui e um link para o front — nada de anexo.
 */
@Injectable()
export class CertificateMailService {
  private readonly logger = new Logger(CertificateMailService.name);

  constructor(
    private readonly repo: CertificateRepository,
    private readonly emailService: EmailService,
    private readonly configService: ConfigService,
  ) {}

  async sendEventCertificates(
    eventoId: number,
    userId: number,
  ): Promise<{ message: string; data: ResultadoEnvio }> {
    await assertEventOrganizer(userId, eventoId);

    const nomeEvento = await this.repo.findEventoNome(eventoId);
    if (!nomeEvento) {
      throw new NotFoundException('Evento não encontrado.');
    }

    const certificados = await this.repo.findAllByEvent(eventoId);

    // Convidado não tem conta no sistema e a página do certificado é privada:
    // mandar o link para ele seria mandar uma porta trancada.
    const deParticipantes = certificados.filter((cert) => cert.kind !== 'guest');
    const ignoradosConvidados = certificados.length - deParticipantes.length;

    // Certificado pendente de assinatura ainda não vale; é o mesmo critério que
    // já esconde esses certificados da tela "Meus certificados".
    const assinados = deParticipantes.filter((cert) => cert.assinado);
    const ignoradosSemAssinatura = deParticipantes.length - assinados.length;

    if (assinados.length === 0) {
      throw new NotFoundException(
        'Nenhum certificado assinado para enviar. Assine os certificados antes de enviá-los por e-mail.',
      );
    }

    const assunto = `O certificado do evento ${nomeEvento} chegou!`;
    const falhas: ResultadoEnvio['falhas'] = [];
    let enviados = 0;

    // Sequencial de propósito: o provedor de e-mail limita a taxa de envio, e um
    // Promise.all com centenas de participantes derrubaria boa parte deles.
    for (const cert of assinados) {
      if (!cert.participantEmail?.trim()) continue;

      try {
        await this.emailService.send({
          to: cert.participantEmail,
          subject: assunto,
          html: this.montarHtml({
            nome: cert.participantName,
            nomeEvento,
            titulo: cert.activityTitle,
            link: this.linkDoCertificado(cert.kind, cert.id),
          }),
        });
        enviados += 1;
      } catch (error) {
        const motivo = error instanceof Error ? error.message : 'Erro desconhecido';

        // Sem isto o motivo só existia no corpo da resposta, e quem estava
        // olhando o servidor não via nada.
        this.logger.error(
          `Falha ao enviar certificado para ${cert.participantEmail}: ${motivo}`,
        );

        falhas.push({ destinatario: cert.participantEmail, motivo });
      }
    }

    return {
      message: `${enviados} e-mail(s) enviado(s).`,
      data: { enviados, falhas, ignoradosSemAssinatura, ignoradosConvidados },
    };
  }

  private linkDoCertificado(kind: string, id: number): string {
    const frontUrl = (
      this.configService.get<string>('FRONTEND_URL') ?? ''
    ).replace(/\/$/, '');

    // Mesmo formato de id usado na listagem e na rota /certificate/:id.
    return `${frontUrl}/certificate/${kind}-${id}`;
  }

  private montarHtml(dados: {
    nome: string;
    nomeEvento: string;
    titulo: string;
    link: string;
  }): string {
    return `
      <div style="font-family: sans-serif; padding: 20px;">
        <h2>O certificado do evento ${dados.nomeEvento} chegou!</h2>
        <p>Olá, ${dados.nome}!</p>
        <p>Seu certificado de <strong>${dados.titulo}</strong> já está assinado e disponível.</p>
        <p>
          <a href="${dados.link}" style="color: #4F46E5;">
            Clique aqui para ver e baixar o certificado
          </a>
        </p>
        <p>Você também encontra todos os seus certificados em "Meus certificados".</p>
      </div>
    `;
  }
}
