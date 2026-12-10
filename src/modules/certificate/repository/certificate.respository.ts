// src/modules/certificate/repository/certificate.repository.ts
import { Injectable } from '@nestjs/common';
import { db } from 'src/db';
import {
  tabelaCertificadoEvento,
  tabelaCertificadoAtividade,
  tabelaCertificadoConvidado,
  tabelaParticipacoes,
  tabelaUsuario,
  tabelaAtividade,
  tabelaConvidado,
  tabelaConvidadoAtividade,
  tabelaEvento,
  tabelaParticipacoesAtividades,
} from 'src/db/schema';
import { and, eq, isNull, ne, or, sql, SQL } from 'drizzle-orm';
import { PgTable, alias } from 'drizzle-orm/pg-core';
import type { CertificateLayoutSnapshot } from '../pdf/certificate-layout-snapshot';
import { cargaHorariaCertificadoEvento } from '../carga-horaria-certificado-evento.sql';

export interface EventoCertParaAssinar {
  id: number;
  arquivoPdf: string | null;
  dataEmissao: Date;
  /** Já existente quando a 2ª assinatura entra; preservado para não invalidar o QR. */
  codigoVerificacao: string | null;
  participantName: string;
  role: string;
  eventName: string;
  workloadHours: number | null;
  location: string;
  dataInicio: Date;
  dataFim: Date;
}

export interface ConvidadoCertParaAssinar {
  id: number;
  arquivoPdf: string | null;
  dataEmissao: Date;
  /** Já existente quando a 2ª assinatura entra; preservado para não invalidar o QR. */
  codigoVerificacao: string | null;
  guestName: string;
  role: string;
  eventName: string;
  activityName: string;
  workloadHours: number | null;
  location: string;
  dataInicio: Date;
  dataFim: Date;
}

export interface AtividadeCertParaAssinar {
  id: number;
  arquivoPdf: string | null;
  dataEmissao: Date;
  /** Já existente quando a 2ª assinatura entra; preservado para não invalidar o QR. */
  codigoVerificacao: string | null;
  participantName: string;
  role: string;
  activityName: string;
  workloadHours: number | null;
  location: string;
  dataInicio: Date;
  dataFim: Date;
}

/** Código e hash são por certificado; o resto é igual para o lote inteiro. */
export interface AssinaturaEmLote {
  id: number;
  codigoVerificacao: string;
  hashVerificacao: string;
}

export interface DadosAssinaturaComuns {
  assinadoEm: Date;
  assinadoPor: number;
  assinaturaNome: string;
}

/** 1 = assinatura principal; 2 = segunda assinatura (outro organizador). */
export type SlotAssinatura = 1 | 2;

/** As três tabelas de certificado têm as mesmas colunas de assinatura. */
type TabelaCertificado =
  | typeof tabelaCertificadoEvento
  | typeof tabelaCertificadoAtividade
  | typeof tabelaCertificadoConvidado;

export interface CertificadoVerificado {
  tipo: 'evento' | 'atividade' | 'convidado';
  titular: string;
  contexto: string; // nome do evento ou atividade
  dataEmissao: Date;
  assinadoEm: Date | null;
  assinaturaNome: string | null;
  assinado2Em: Date | null;
  assinatura2Nome: string | null;
  assinaturaEmail: string | null; // email do usuário que assinou
  hashVerificacao: string | null;
}

/** Alias de usuario para o assinante (a tabela já é usada para o titular). */
const tabelaAssinante = alias(tabelaUsuario, 'assinante');

/** usuarioId/eventoId voltam junto porque a autorização do download depende deles. */
export interface EventoCertParaRender {
  id: number;
  usuarioId: number;
  eventoId: number;
  dataEmissao: Date;
  participantName: string;
  role: string;
  eventName: string;
  workloadHours: number | null;
  location: string;
  dataInicio: Date;
  dataFim: Date;
  assinante1Nome: string | null;
  assinante1Titulo: string | null;
  assinante2Nome: string | null;
  assinante2Titulo: string | null;
  templateUrl: string | null;
  certificadoTemplate: string | null;
  template: string | null;
  certificadoTitulo: string | null;
  certificadoSubtitulo: string | null;
  certificadoDescricaoInicio: string | null;
  certificadoDescricaoEvento: string | null;
  certificadoDescricaoCargaHoraria: string | null;
  assinado: boolean;
  assinadoEm: Date | null;
  assinaturaNome: string | null;
  assinado2Em: Date | null;
  assinatura2Nome: string | null;
  codigoVerificacao: string | null;
  certificadoLayoutSnapshot: CertificateLayoutSnapshot | null;
}

export interface ConvidadoCertParaRender {
  id: number;
  eventoId: number;
  dataEmissao: Date;
  guestName: string;
  role: string;
  eventName: string;
  activityName: string;
  workloadHours: number | null;
  location: string;
  dataInicio: Date;
  dataFim: Date;
  assinante1Nome: string | null;
  assinante1Titulo: string | null;
  assinante2Nome: string | null;
  assinante2Titulo: string | null;
  templateUrl: string | null;
  certificadoTemplate: string | null;
  template: string | null;
  assinado: boolean;
  assinadoEm: Date | null;
  assinaturaNome: string | null;
  assinado2Em: Date | null;
  assinatura2Nome: string | null;
  codigoVerificacao: string | null;
  certificadoLayoutSnapshot: CertificateLayoutSnapshot | null;
}

/** usuarioId/eventoId voltam junto porque a autorização do download depende deles. */
export interface AtividadeCertParaRender {
  id: number;
  usuarioId: number;
  eventoId: number;
  dataEmissao: Date;
  participantName: string;
  role: string;
  eventName: string;
  activityName: string;
  workloadHours: number | null;
  location: string;
  dataInicio: Date;
  dataFim: Date;
  assinante1Nome: string | null;
  assinante1Titulo: string | null;
  assinante2Nome: string | null;
  assinante2Titulo: string | null;
  templateUrl: string | null;
  certificadoTemplate: string | null;
  template: string | null;
  assinado: boolean;
  assinadoEm: Date | null;
  assinaturaNome: string | null;
  assinado2Em: Date | null;
  assinatura2Nome: string | null;
  codigoVerificacao: string | null;
  certificadoLayoutSnapshot: CertificateLayoutSnapshot | null;
}
@Injectable()
export class CertificateRepository {
  private userCertificateQuery(condition: SQL) {
    return db
      .select({
        id: tabelaCertificadoEvento.id,
        dataEmissao: tabelaCertificadoEvento.dataEmissao,
        participantName: tabelaUsuario.nome,
        participantEmail: tabelaUsuario.email,
        role: tabelaParticipacoes.tipo,
        activityId: sql<number | null>`null`,
        location: tabelaEvento.localizacao,
        activityTitle: tabelaEvento.nome,
        activityHours: cargaHorariaCertificadoEvento(),
        arquivoPdf: tabelaCertificadoEvento.arquivoPdf,
        assinado: tabelaCertificadoEvento.assinado,
        assinadoEm: tabelaCertificadoEvento.assinadoEm,
        assinaturaNome: tabelaCertificadoEvento.assinaturaNome,
        assinado2Em: tabelaCertificadoEvento.assinado2Em,
        assinatura2Nome: tabelaCertificadoEvento.assinatura2Nome,
        codigoVerificacao: tabelaCertificadoEvento.codigoVerificacao,
        hashVerificacao: tabelaCertificadoEvento.hashVerificacao,
      })
      .from(tabelaCertificadoEvento)
      .innerJoin(
        tabelaUsuario,
        eq(tabelaCertificadoEvento.usuarioId, tabelaUsuario.id),
      )
      .innerJoin(
        tabelaEvento,
        eq(tabelaCertificadoEvento.eventoId, tabelaEvento.id),
      )
      .innerJoin(
        tabelaParticipacoes,
        and(
          eq(tabelaParticipacoes.usuarioId, tabelaCertificadoEvento.usuarioId),
          eq(tabelaParticipacoes.eventoId, tabelaCertificadoEvento.eventoId),
        ),
      )
      .where(condition);
  }

  private guestCertificateQuery(condition: SQL) {
    return db
      .select({
        id: tabelaCertificadoConvidado.id,
        dataEmissao: tabelaCertificadoConvidado.dataEmissao,
        participantName: tabelaConvidado.nome,
        participantEmail: tabelaConvidado.email,
        role: tabelaConvidadoAtividade.funcao,
        activityId: tabelaAtividade.id,
        location: tabelaAtividade.localizacao,
        activityTitle: tabelaAtividade.nome,
        activityHours: tabelaAtividade.cargaHoraria,
        arquivoPdf: tabelaCertificadoConvidado.arquivoPdf,
        assinado: tabelaCertificadoConvidado.assinado,
        assinadoEm: tabelaCertificadoConvidado.assinadoEm,
        assinaturaNome: tabelaCertificadoConvidado.assinaturaNome,
        assinado2Em: tabelaCertificadoConvidado.assinado2Em,
        assinatura2Nome: tabelaCertificadoConvidado.assinatura2Nome,
        codigoVerificacao: tabelaCertificadoConvidado.codigoVerificacao,
        hashVerificacao: tabelaCertificadoConvidado.hashVerificacao,
      })
      .from(tabelaCertificadoConvidado)
      .innerJoin(
        tabelaConvidado,
        eq(tabelaCertificadoConvidado.convidadoId, tabelaConvidado.id),
      )
      .innerJoin(
        tabelaAtividade,
        eq(tabelaCertificadoConvidado.atividadeId, tabelaAtividade.id),
      )
      .innerJoin(
        tabelaConvidadoAtividade,
        and(
          eq(
            tabelaConvidadoAtividade.convidadoId,
            tabelaCertificadoConvidado.convidadoId,
          ),
          eq(
            tabelaConvidadoAtividade.atividadeId,
            tabelaCertificadoConvidado.atividadeId,
          ),
        ),
      )
      .where(condition);
  }

  private activityCertificateQuery(condition: SQL) {
    return db
      .select({
        id: tabelaCertificadoAtividade.id,
        dataEmissao: tabelaCertificadoAtividade.dataEmissao,
        participantName: tabelaUsuario.nome,
        participantEmail: tabelaUsuario.email,
        role: tabelaParticipacoes.tipo,
        activityId: tabelaAtividade.id,
        location: tabelaAtividade.localizacao,
        activityTitle: tabelaAtividade.nome,
        activityHours: tabelaAtividade.cargaHoraria,
        arquivoPdf: tabelaCertificadoAtividade.arquivoPdf,
        assinado: tabelaCertificadoAtividade.assinado,
        assinadoEm: tabelaCertificadoAtividade.assinadoEm,
        assinaturaNome: tabelaCertificadoAtividade.assinaturaNome,
        assinado2Em: tabelaCertificadoAtividade.assinado2Em,
        assinatura2Nome: tabelaCertificadoAtividade.assinatura2Nome,
        codigoVerificacao: tabelaCertificadoAtividade.codigoVerificacao,
        hashVerificacao: tabelaCertificadoAtividade.hashVerificacao,
      })
      .from(tabelaCertificadoAtividade)
      .innerJoin(
        tabelaUsuario,
        eq(tabelaCertificadoAtividade.usuarioId, tabelaUsuario.id),
      )
      .innerJoin(
        tabelaAtividade,
        eq(tabelaCertificadoAtividade.atividadeId, tabelaAtividade.id),
      )
      .innerJoin(
        tabelaParticipacoes,
        and(
          eq(
            tabelaParticipacoes.usuarioId,
            tabelaCertificadoAtividade.usuarioId,
          ),
          eq(tabelaParticipacoes.eventoId, tabelaAtividade.eventoId),
        ),
      )
      .where(condition);
  }

  async findEventoNome(eventoId: number): Promise<string | null> {
    const [evento] = await db
      .select({ nome: tabelaEvento.nome })
      .from(tabelaEvento)
      .where(eq(tabelaEvento.id, eventoId))
      .limit(1);

    return evento?.nome ?? null;
  }

  async findAllByEvent(eventoId: number) {
    const [userRows, guestRows, activityRows] = await Promise.all([
      this.userCertificateQuery(eq(tabelaCertificadoEvento.eventoId, eventoId)),
      this.guestCertificateQuery(eq(tabelaAtividade.eventoId, eventoId)),
      this.activityCertificateQuery(eq(tabelaAtividade.eventoId, eventoId)),
    ]);

    return [
      ...userRows.map((row) => ({ ...row, kind: 'user' as const })),
      ...guestRows.map((row) => ({ ...row, kind: 'guest' as const })),
      ...activityRows.map((row) => ({ ...row, kind: 'activity' as const })),
    ]
      .sort((a, b) => b.dataEmissao.getTime() - a.dataEmissao.getTime());
  }

  async findByEvent(eventoId: number, page: number, limit: number) {
    const rows = await this.findAllByEvent(eventoId);
    const offset = (page - 1) * limit;
    return rows.slice(offset, offset + limit);
  }

  // "Meus certificados": só lista o que já foi assinado. Certificado pendente
  // de assinatura ainda não é válido para o participante.
  async findByUser(usuarioId: number, page: number, limit: number) {
    const [userRows, activityRows] = await Promise.all([
      this.userCertificateQuery(
        and(
          eq(tabelaCertificadoEvento.usuarioId, usuarioId),
          eq(tabelaCertificadoEvento.assinado, true),
        )!,
      ),
      this.activityCertificateQuery(
        and(
          eq(tabelaCertificadoAtividade.usuarioId, usuarioId),
          eq(tabelaCertificadoAtividade.assinado, true),
        )!,
      ),
    ]);

    const offset = (page - 1) * limit;
    return [
      ...userRows.map((row) => ({ ...row, kind: 'user' as const })),
      ...activityRows.map((row) => ({ ...row, kind: 'activity' as const })),
    ]
      .sort((a, b) => b.dataEmissao.getTime() - a.dataEmissao.getTime())
      .slice(offset, offset + limit);
  }

  async findUserCertificateById(certificateId: number) {
    const [row] = await this.userCertificateQuery(
      eq(tabelaCertificadoEvento.id, certificateId),
    );
    return row ? { ...row, kind: 'user' as const } : undefined;
  }

  async findGuestCertificateById(certificateId: number) {
    const [row] = await this.guestCertificateQuery(
      eq(tabelaCertificadoConvidado.id, certificateId),
    );
    return row ? { ...row, kind: 'guest' as const } : undefined;
  }

  async findActivityCertificateById(certificateId: number) {
    const [row] = await this.activityCertificateQuery(
      eq(tabelaCertificadoAtividade.id, certificateId),
    );
    return row ? { ...row, kind: 'activity' as const } : undefined;
  }

  async countByEvent(eventoId: number): Promise<number> {
    const result = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(tabelaCertificadoEvento)
      .where(eq(tabelaCertificadoEvento.eventoId, eventoId));
    return result[0]?.count ?? 0;
  }

  async countByRole(
    eventoId: number,
  ): Promise<{ role: string; count: number }[]> {
    return db
      .select({
        role: tabelaParticipacoes.tipo,
        count: sql<number>`count(distinct ${tabelaCertificadoEvento.id})::int`,
      })
      .from(tabelaCertificadoEvento)
      .innerJoin(
        tabelaParticipacoes,
        and(
          eq(tabelaParticipacoes.usuarioId, tabelaCertificadoEvento.usuarioId),
          eq(tabelaParticipacoes.eventoId, tabelaCertificadoEvento.eventoId),
        ),
      )
      .where(eq(tabelaCertificadoEvento.eventoId, eventoId))
      .groupBy(tabelaParticipacoes.tipo);
  }

  async countGuestCertificatesByEvent(eventoId: number): Promise<number> {
    const result = await db
      .select({
        count: sql<number>`count(distinct ${tabelaCertificadoConvidado.id})::int`,
      })
      .from(tabelaCertificadoConvidado)
      .innerJoin(
        tabelaAtividade,
        eq(tabelaCertificadoConvidado.atividadeId, tabelaAtividade.id),
      )
      .where(eq(tabelaAtividade.eventoId, eventoId));
    return result[0]?.count ?? 0;
  }

  async findActivityForCertificate(atividadeId: number) {
    const [atividade] = await db
      .select({
        id: tabelaAtividade.id,
        nome: tabelaAtividade.nome,
        cargaHoraria: tabelaAtividade.cargaHoraria,
        status: tabelaAtividade.status,
        localizacao: tabelaAtividade.localizacao,
        dataInicio: tabelaAtividade.dataInicio,
        dataFim: tabelaAtividade.dataFim,
        gerarCertificado: tabelaAtividade.gerarCertificado,
        eventoId: tabelaAtividade.eventoId,
        eventoNome: tabelaEvento.nome,
        assinante1Nome: tabelaEvento.assinante1Nome,
        assinante1Titulo: tabelaEvento.assinante1Titulo,
        assinante2Nome: tabelaEvento.assinante2Nome,
        assinante2Titulo: tabelaEvento.assinante2Titulo,
      })
      .from(tabelaAtividade)
      .innerJoin(tabelaEvento, eq(tabelaAtividade.eventoId, tabelaEvento.id))
      .where(eq(tabelaAtividade.id, atividadeId));
    return atividade;
  }

  async findGuestsByActivity(atividadeId: number) {
    return db
      .select({
        convidadoId: tabelaConvidado.id,
        nome: tabelaConvidado.nome,
        email: tabelaConvidado.email,
        funcao: tabelaConvidadoAtividade.funcao,
      })
      .from(tabelaConvidadoAtividade)
      .innerJoin(
        tabelaConvidado,
        eq(tabelaConvidadoAtividade.convidadoId, tabelaConvidado.id),
      )
      .where(eq(tabelaConvidadoAtividade.atividadeId, atividadeId));
  }

  async findExistingGuestCertificatesByActivity(atividadeId: number) {
    return db
      .select()
      .from(tabelaCertificadoConvidado)
      .where(eq(tabelaCertificadoConvidado.atividadeId, atividadeId));
  }

  async insertGuestCertificates(
    rows: { convidadoId: number; atividadeId: number; dataEmissao: Date }[],
  ) {
    if (!rows.length) return [];
    return db.insert(tabelaCertificadoConvidado).values(rows).returning();
  }

  /** Participantes com presença confirmada em uma atividade específica (candidatos ao certificado de atividade). */
  async findPresentParticipantsByActivity(atividadeId: number) {
    return db
      .select({
        usuarioId: tabelaUsuario.id,
        nome: tabelaUsuario.nome,
        email: tabelaUsuario.email,
        tipo: tabelaParticipacoes.tipo,
      })
      .from(tabelaParticipacoesAtividades)
      .innerJoin(
        tabelaParticipacoes,
        eq(
          tabelaParticipacoesAtividades.participacaoId,
          tabelaParticipacoes.id,
        ),
      )
      .innerJoin(
        tabelaUsuario,
        eq(tabelaParticipacoes.usuarioId, tabelaUsuario.id),
      )
      .where(
        and(
          eq(tabelaParticipacoesAtividades.atividadeId, atividadeId),
          eq(tabelaParticipacoesAtividades.presente, true),
        ),
      );
  }

  async findExistingActivityCertificatesByActivity(atividadeId: number) {
    return db
      .select()
      .from(tabelaCertificadoAtividade)
      .where(eq(tabelaCertificadoAtividade.atividadeId, atividadeId));
  }

  async insertActivityCertificates(
    rows: { usuarioId: number; atividadeId: number; dataEmissao: Date }[],
  ) {
    if (!rows.length) return [];
    return db.insert(tabelaCertificadoAtividade).values(rows).returning();
  }

  async findEventForCertificate(eventoId: number) {
    const [evento] = await db
      .select({
        id: tabelaEvento.id,
        nome: tabelaEvento.nome,
        cargaHoraria: tabelaEvento.cargaHoraria,
        status: tabelaEvento.status,
        localizacao: tabelaEvento.localizacao,
        dataInicio: tabelaEvento.dataInicio,
        dataFim: tabelaEvento.dataFim,
        assinante1Nome: tabelaEvento.assinante1Nome,
        assinante1Titulo: tabelaEvento.assinante1Titulo,
        assinante2Nome: tabelaEvento.assinante2Nome,
        assinante2Titulo: tabelaEvento.assinante2Titulo,
      })
      .from(tabelaEvento)
      .where(eq(tabelaEvento.id, eventoId));
    return evento;
  }

  async findParticipacoesByEvent(eventoId: number) {
    return db
      .select({
        usuarioId: tabelaUsuario.id,
        nome: tabelaUsuario.nome,
        email: tabelaUsuario.email,
        tipo: tabelaParticipacoes.tipo,
      })
      .from(tabelaParticipacoes)
      .innerJoin(
        tabelaUsuario,
        eq(tabelaParticipacoes.usuarioId, tabelaUsuario.id),
      )
      .leftJoin(
        tabelaParticipacoesAtividades,
        eq(
          tabelaParticipacoes.id,
          tabelaParticipacoesAtividades.participacaoId,
        ),
      )
      .where(
        and(
          eq(tabelaParticipacoes.eventoId, eventoId),
          or(
            and(
              eq(tabelaParticipacoes.tipo, 'participante'),
              eq(tabelaParticipacoesAtividades.presente, true),
            ),
            eq(tabelaParticipacoes.tipo, 'organizador'),
            eq(tabelaParticipacoes.tipo, 'monitor'),
          ),
        ),
      )
      .groupBy(
        tabelaUsuario.id,
        tabelaUsuario.nome,
        tabelaUsuario.email,
        tabelaParticipacoes.tipo,
      );
  }

  async findExistingUserCertificatesByEvent(eventoId: number) {
    return db
      .select()
      .from(tabelaCertificadoEvento)
      .where(eq(tabelaCertificadoEvento.eventoId, eventoId));
  }

  async insertUserCertificates(
    rows: { usuarioId: number; eventoId: number; dataEmissao: Date }[],
  ) {
    if (!rows.length) return [];
    return db.insert(tabelaCertificadoEvento).values(rows).returning();
  }

  // ======================================================================
  // Assinatura digital (lógica + carimbo/hash)
  // ======================================================================

  async findUsuarioNome(usuarioId: number): Promise<string | null> {
    const [row] = await db
      .select({ nome: tabelaUsuario.nome })
      .from(tabelaUsuario)
      .where(eq(tabelaUsuario.id, usuarioId));
    return row?.nome ?? null;
  }

  /**
   * Certificados de participante do evento para assinar, com os dados
   * completos necessários para re-renderizar o PDF com a assinatura.
   * @param incluirAssinados quando true, traz também os já assinados (reassinatura).
   */
  async findEventCertificatesToSign(
    eventoId: number,
    incluirAssinados = false,
    slot: SlotAssinatura = 1,
    operadorId?: number,
  ): Promise<EventoCertParaAssinar[]> {
    const cond = and(
      eq(tabelaCertificadoEvento.eventoId, eventoId),
      ...this.condicaoDoSlot(tabelaCertificadoEvento, incluirAssinados, slot, operadorId),
    );
    return db
      .select({
        id: tabelaCertificadoEvento.id,
        arquivoPdf: tabelaCertificadoEvento.arquivoPdf,
        dataEmissao: tabelaCertificadoEvento.dataEmissao,
        codigoVerificacao: tabelaCertificadoEvento.codigoVerificacao,
        participantName: tabelaUsuario.nome,
        role: tabelaParticipacoes.tipo,
        eventName: tabelaEvento.nome,
        workloadHours: cargaHorariaCertificadoEvento(),
        location: tabelaEvento.localizacao,
        dataInicio: tabelaEvento.dataInicio,
        dataFim: tabelaEvento.dataFim,
      })
      .from(tabelaCertificadoEvento)
      .innerJoin(
        tabelaUsuario,
        eq(tabelaCertificadoEvento.usuarioId, tabelaUsuario.id),
      )
      .innerJoin(
        tabelaEvento,
        eq(tabelaCertificadoEvento.eventoId, tabelaEvento.id),
      )
      .innerJoin(
        tabelaParticipacoes,
        and(
          eq(tabelaParticipacoes.usuarioId, tabelaCertificadoEvento.usuarioId),
          eq(tabelaParticipacoes.eventoId, tabelaCertificadoEvento.eventoId),
        ),
      )
      .where(cond);
  }

  /**
   * Certificados de convidado (das atividades do evento) para assinar,
   * com dados completos para re-renderizar o PDF com a assinatura.
   */
  async findGuestCertificatesToSign(
    eventoId: number,
    incluirAssinados = false,
    slot: SlotAssinatura = 1,
    operadorId?: number,
  ): Promise<ConvidadoCertParaAssinar[]> {
    const cond = and(
      eq(tabelaAtividade.eventoId, eventoId),
      ...this.condicaoDoSlot(tabelaCertificadoConvidado, incluirAssinados, slot, operadorId),
    );
    return db
      .select({
        id: tabelaCertificadoConvidado.id,
        arquivoPdf: tabelaCertificadoConvidado.arquivoPdf,
        dataEmissao: tabelaCertificadoConvidado.dataEmissao,
        codigoVerificacao: tabelaCertificadoConvidado.codigoVerificacao,
        guestName: tabelaConvidado.nome,
        role: tabelaConvidadoAtividade.funcao,
        eventName: tabelaEvento.nome,
        activityName: tabelaAtividade.nome,
        workloadHours: tabelaAtividade.cargaHoraria,
        location: tabelaAtividade.localizacao,
        dataInicio: tabelaAtividade.dataInicio,
        dataFim: tabelaAtividade.dataFim,
      })
      .from(tabelaCertificadoConvidado)
      .innerJoin(
        tabelaAtividade,
        eq(tabelaCertificadoConvidado.atividadeId, tabelaAtividade.id),
      )
      .innerJoin(tabelaEvento, eq(tabelaAtividade.eventoId, tabelaEvento.id))
      .innerJoin(
        tabelaConvidado,
        eq(tabelaCertificadoConvidado.convidadoId, tabelaConvidado.id),
      )
      .innerJoin(
        tabelaConvidadoAtividade,
        and(
          eq(
            tabelaConvidadoAtividade.convidadoId,
            tabelaCertificadoConvidado.convidadoId,
          ),
          eq(
            tabelaConvidadoAtividade.atividadeId,
            tabelaCertificadoConvidado.atividadeId,
          ),
        ),
      )
      .where(cond);
  }

  /**
   * Certificados de atividade (participante presente em uma atividade específica
   * do evento) para assinar, com dados completos para re-renderizar o PDF.
   */
  async findActivityCertificatesToSign(
    eventoId: number,
    incluirAssinados = false,
    slot: SlotAssinatura = 1,
    operadorId?: number,
  ): Promise<AtividadeCertParaAssinar[]> {
    const cond = and(
      eq(tabelaAtividade.eventoId, eventoId),
      ...this.condicaoDoSlot(tabelaCertificadoAtividade, incluirAssinados, slot, operadorId),
    );
    return db
      .select({
        id: tabelaCertificadoAtividade.id,
        arquivoPdf: tabelaCertificadoAtividade.arquivoPdf,
        dataEmissao: tabelaCertificadoAtividade.dataEmissao,
        codigoVerificacao: tabelaCertificadoAtividade.codigoVerificacao,
        participantName: tabelaUsuario.nome,
        role: tabelaParticipacoes.tipo,
        activityName: tabelaAtividade.nome,
        workloadHours: tabelaAtividade.cargaHoraria,
        location: tabelaAtividade.localizacao,
        dataInicio: tabelaAtividade.dataInicio,
        dataFim: tabelaAtividade.dataFim,
      })
      .from(tabelaCertificadoAtividade)
      .innerJoin(
        tabelaAtividade,
        eq(tabelaCertificadoAtividade.atividadeId, tabelaAtividade.id),
      )
      .innerJoin(
        tabelaUsuario,
        eq(tabelaCertificadoAtividade.usuarioId, tabelaUsuario.id),
      )
      .innerJoin(
        tabelaParticipacoes,
        and(
          eq(
            tabelaParticipacoes.usuarioId,
            tabelaCertificadoAtividade.usuarioId,
          ),
          eq(tabelaParticipacoes.eventoId, tabelaAtividade.eventoId),
        ),
      )
      .where(cond);
  }

  async setEventCertificateSignatures(
    assinaturas: AssinaturaEmLote[],
    comuns: DadosAssinaturaComuns,
    slot: SlotAssinatura = 1,
    limparSegunda = false,
  ) {
    await this.gravarAssinaturasEmLote(
      tabelaCertificadoEvento,
      assinaturas,
      comuns,
      slot,
      limparSegunda,
    );
  }

  async setGuestCertificateSignatures(
    assinaturas: AssinaturaEmLote[],
    comuns: DadosAssinaturaComuns,
    slot: SlotAssinatura = 1,
    limparSegunda = false,
  ) {
    await this.gravarAssinaturasEmLote(
      tabelaCertificadoConvidado,
      assinaturas,
      comuns,
      slot,
      limparSegunda,
    );
  }

  async setActivityCertificateSignatures(
    assinaturas: AssinaturaEmLote[],
    comuns: DadosAssinaturaComuns,
    slot: SlotAssinatura = 1,
    limparSegunda = false,
  ) {
    await this.gravarAssinaturasEmLote(
      tabelaCertificadoAtividade,
      assinaturas,
      comuns,
      slot,
      limparSegunda,
    );
  }

  /**
   * Grava o lote inteiro num comando só. A versão anterior fazia um UPDATE por
   * id dentro de um for: um round-trip ao banco por certificado, o que dava
   * ~64s para um evento de 500 participantes.
   *
   * O lote vai como um único parâmetro JSON em vez de arrays: o template `sql`
   * do Drizzle achata array JS em lista de parâmetros (`$1, $2, ...`), o que
   * vira um `record` e não casta para `int[]`. Como bônus, um parâmetro só
   * nunca esbarra no teto de 65535 parâmetros do protocolo.
   */
  private async gravarAssinaturasEmLote(
    tabela: PgTable,
    assinaturas: AssinaturaEmLote[],
    comuns: DadosAssinaturaComuns,
    slot: SlotAssinatura = 1,
    limparSegunda = false,
  ) {
    if (!assinaturas.length) return;

    // A 2ª assinatura não mexe em código/hash: eles identificam o documento, não
    // o assinante, e regravá-los invalidaria os QR Codes já distribuídos.
    if (slot === 2) {
      const ids = JSON.stringify(assinaturas.map((a) => ({ id: a.id })));

      await db.execute(sql`
        update ${tabela} as cert
           set assinado2_em = ${comuns.assinadoEm},
               assinado_por2 = ${comuns.assinadoPor},
               assinatura2_nome = ${comuns.assinaturaNome}
          from json_to_recordset(${ids}::json) as lote(id int)
         where cert.id = lote.id
      `);
      return;
    }

    const lote = JSON.stringify(
      assinaturas.map((a) => ({
        id: a.id,
        codigo: a.codigoVerificacao,
        hash: a.hashVerificacao,
      })),
    );

    // Na reassinatura a 2ª assinatura também cai: ela se referia ao documento
    // antigo, cujo código e hash acabaram de ser trocados.
    const zerarSegunda = limparSegunda
      ? sql`, assinado2_em = null, assinado_por2 = null, assinatura2_nome = null`
      : sql``;

    await db.execute(sql`
      update ${tabela} as cert
         set assinado = true,
             assinado_em = ${comuns.assinadoEm},
             assinado_por = ${comuns.assinadoPor},
             assinatura_nome = ${comuns.assinaturaNome},
             codigo_verificacao = lote.codigo,
             hash_verificacao = lote.hash${zerarSegunda}
        from json_to_recordset(${lote}::json)
             as lote(id int, codigo text, hash text)
       where cert.id = lote.id
    `);
  }

  /**
   * Filtro do estado de assinatura esperado para o slot pedido.
   *
   * Slot 2 só aceita certificado que já tem a 1ª assinatura, ainda não tem a 2ª
   * e cuja 1ª assinatura é de OUTRA pessoa — a mesma pessoa não assina duas vezes.
   */
  private condicaoDoSlot(
    tabela: TabelaCertificado,
    incluirAssinados: boolean,
    slot: SlotAssinatura,
    operadorId?: number,
  ): SQL[] {
    // Reassinatura: ignora o estado atual e regrava do zero.
    if (incluirAssinados) return [];

    if (slot === 1) return [eq(tabela.assinado, false)];

    const condicoes: SQL[] = [
      eq(tabela.assinado, true),
      isNull(tabela.assinado2Em),
    ];

    if (operadorId !== undefined) {
      // `ne` sozinho descartaria a linha quando o 1º assinante foi apagado
      // (a coluna vira NULL e a comparação devolve NULL).
      const outroAssinante = or(
        isNull(tabela.assinadoPor),
        ne(tabela.assinadoPor, operadorId),
      );
      if (outroAssinante) condicoes.push(outroAssinante);
    }

    return condicoes;
  }

  private readonly resetFields = {
    assinado: false,
    assinadoEm: null,
    assinadoPor: null,
    assinaturaNome: null,
    assinado2Em: null,
    assinadoPor2: null,
    assinatura2Nome: null,
    codigoVerificacao: null,
    hashVerificacao: null,
  };

  /** Invalida a assinatura de um certificado de participante (usado na reemissão). */
  async resetUserCertificateSignature(id: number) {
    await db
      .update(tabelaCertificadoEvento)
      .set(this.resetFields)
      .where(eq(tabelaCertificadoEvento.id, id));
  }

  /** Invalida a assinatura de um certificado de convidado (usado na reemissão). */
  async resetGuestCertificateSignature(id: number) {
    await db
      .update(tabelaCertificadoConvidado)
      .set(this.resetFields)
      .where(eq(tabelaCertificadoConvidado.id, id));
  }

  /** Busca um certificado assinado pelo código público de verificação. */
  async findByVerificationCode(
    codigo: string,
  ): Promise<CertificadoVerificado | null> {
    const [evento] = await db
      .select({
        titular: tabelaUsuario.nome,
        contexto: tabelaEvento.nome,
        dataEmissao: tabelaCertificadoEvento.dataEmissao,
        assinadoEm: tabelaCertificadoEvento.assinadoEm,
        assinaturaNome: tabelaCertificadoEvento.assinaturaNome,
        assinado2Em: tabelaCertificadoEvento.assinado2Em,
        assinatura2Nome: tabelaCertificadoEvento.assinatura2Nome,
        assinaturaEmail: tabelaAssinante.email,
        hashVerificacao: tabelaCertificadoEvento.hashVerificacao,
      })
      .from(tabelaCertificadoEvento)
      .leftJoin(
        tabelaAssinante,
        eq(tabelaCertificadoEvento.assinadoPor, tabelaAssinante.id),
      )
      .innerJoin(
        tabelaUsuario,
        eq(tabelaCertificadoEvento.usuarioId, tabelaUsuario.id),
      )
      .innerJoin(
        tabelaEvento,
        eq(tabelaCertificadoEvento.eventoId, tabelaEvento.id),
      )
      .where(eq(tabelaCertificadoEvento.codigoVerificacao, codigo));
    if (evento) return { tipo: 'evento', ...evento };

    const [atividade] = await db
      .select({
        titular: tabelaUsuario.nome,
        contexto: tabelaAtividade.nome,
        dataEmissao: tabelaCertificadoAtividade.dataEmissao,
        assinadoEm: tabelaCertificadoAtividade.assinadoEm,
        assinaturaNome: tabelaCertificadoAtividade.assinaturaNome,
        assinado2Em: tabelaCertificadoAtividade.assinado2Em,
        assinatura2Nome: tabelaCertificadoAtividade.assinatura2Nome,
        assinaturaEmail: tabelaAssinante.email,
        hashVerificacao: tabelaCertificadoAtividade.hashVerificacao,
      })
      .from(tabelaCertificadoAtividade)
      .leftJoin(
        tabelaAssinante,
        eq(tabelaCertificadoAtividade.assinadoPor, tabelaAssinante.id),
      )
      .innerJoin(
        tabelaUsuario,
        eq(tabelaCertificadoAtividade.usuarioId, tabelaUsuario.id),
      )
      .innerJoin(
        tabelaAtividade,
        eq(tabelaCertificadoAtividade.atividadeId, tabelaAtividade.id),
      )
      .where(eq(tabelaCertificadoAtividade.codigoVerificacao, codigo));
    if (atividade) return { tipo: 'atividade', ...atividade };

    const [convidado] = await db
      .select({
        titular: tabelaConvidado.nome,
        contexto: tabelaAtividade.nome,
        dataEmissao: tabelaCertificadoConvidado.dataEmissao,
        assinadoEm: tabelaCertificadoConvidado.assinadoEm,
        assinaturaNome: tabelaCertificadoConvidado.assinaturaNome,
        assinado2Em: tabelaCertificadoConvidado.assinado2Em,
        assinatura2Nome: tabelaCertificadoConvidado.assinatura2Nome,
        assinaturaEmail: tabelaAssinante.email,
        hashVerificacao: tabelaCertificadoConvidado.hashVerificacao,
      })
      .from(tabelaCertificadoConvidado)
      .leftJoin(
        tabelaAssinante,
        eq(tabelaCertificadoConvidado.assinadoPor, tabelaAssinante.id),
      )
      .innerJoin(
        tabelaConvidado,
        eq(tabelaCertificadoConvidado.convidadoId, tabelaConvidado.id),
      )
      .innerJoin(
        tabelaAtividade,
        eq(tabelaCertificadoConvidado.atividadeId, tabelaAtividade.id),
      )
      .where(eq(tabelaCertificadoConvidado.codigoVerificacao, codigo));
    if (convidado) return { tipo: 'convidado', ...convidado };

    return null;
  }

  async findEventCertificateForRender(
    certificateId: number,
  ): Promise<EventoCertParaRender | undefined> {
    const [row] = await db
      .select({
        id: tabelaCertificadoEvento.id,
        usuarioId: tabelaCertificadoEvento.usuarioId,
        eventoId: tabelaCertificadoEvento.eventoId,
        dataEmissao: tabelaCertificadoEvento.dataEmissao,
        participantName: tabelaUsuario.nome,
        role: tabelaParticipacoes.tipo,
        eventName: tabelaEvento.nome,
        workloadHours: cargaHorariaCertificadoEvento(),
        location: tabelaEvento.localizacao,
        dataInicio: tabelaEvento.dataInicio,
        dataFim: tabelaEvento.dataFim,
        assinante1Nome: tabelaEvento.assinante1Nome,
        assinante1Titulo: tabelaEvento.assinante1Titulo,
        assinante2Nome: tabelaEvento.assinante2Nome,
        assinante2Titulo: tabelaEvento.assinante2Titulo,
        templateUrl: tabelaEvento.templateUrl,
        certificadoTemplate: tabelaEvento.certificadoTemplate,
        template: tabelaEvento.template,
        certificadoTitulo: tabelaEvento.certificadoTitulo,
        certificadoSubtitulo: tabelaEvento.certificadoSubtitulo,
        certificadoDescricaoInicio: tabelaEvento.certificadoDescricaoInicio,
        certificadoDescricaoEvento: tabelaEvento.certificadoDescricaoEvento,
        certificadoDescricaoCargaHoraria:
          tabelaEvento.certificadoDescricaoCargaHoraria,
        assinado: tabelaCertificadoEvento.assinado,
        assinadoEm: tabelaCertificadoEvento.assinadoEm,
        assinaturaNome: tabelaCertificadoEvento.assinaturaNome,
        assinado2Em: tabelaCertificadoEvento.assinado2Em,
        assinatura2Nome: tabelaCertificadoEvento.assinatura2Nome,
        codigoVerificacao: tabelaCertificadoEvento.codigoVerificacao,
        certificadoLayoutSnapshot: tabelaEvento.certificadoLayoutSnapshot,
      })
      .from(tabelaCertificadoEvento)
      .innerJoin(
        tabelaUsuario,
        eq(tabelaCertificadoEvento.usuarioId, tabelaUsuario.id),
      )
      .innerJoin(
        tabelaEvento,
        eq(tabelaCertificadoEvento.eventoId, tabelaEvento.id),
      )
      .innerJoin(
        tabelaParticipacoes,
        and(
          eq(tabelaParticipacoes.usuarioId, tabelaCertificadoEvento.usuarioId),
          eq(tabelaParticipacoes.eventoId, tabelaCertificadoEvento.eventoId),
        ),
      )
      .where(eq(tabelaCertificadoEvento.id, certificateId));

    return row;
  }

  async findGuestCertificateForRender(
    certificateId: number,
  ): Promise<ConvidadoCertParaRender | undefined> {
    const [row] = await db
      .select({
        id: tabelaCertificadoConvidado.id,
        eventoId: tabelaAtividade.eventoId,
        dataEmissao: tabelaCertificadoConvidado.dataEmissao,
        guestName: tabelaConvidado.nome,
        role: tabelaConvidadoAtividade.funcao,
        eventName: tabelaEvento.nome,
        activityName: tabelaAtividade.nome,
        workloadHours: tabelaAtividade.cargaHoraria,
        location: tabelaAtividade.localizacao,
        dataInicio: tabelaAtividade.dataInicio,
        dataFim: tabelaAtividade.dataFim,
        assinante1Nome: tabelaEvento.assinante1Nome,
        assinante1Titulo: tabelaEvento.assinante1Titulo,
        assinante2Nome: tabelaEvento.assinante2Nome,
        assinante2Titulo: tabelaEvento.assinante2Titulo,
        templateUrl: tabelaEvento.templateUrl,
        certificadoTemplate: tabelaEvento.certificadoTemplate,
        template: tabelaEvento.template,
        assinado: tabelaCertificadoConvidado.assinado,
        assinadoEm: tabelaCertificadoConvidado.assinadoEm,
        assinaturaNome: tabelaCertificadoConvidado.assinaturaNome,
        assinado2Em: tabelaCertificadoConvidado.assinado2Em,
        assinatura2Nome: tabelaCertificadoConvidado.assinatura2Nome,
        codigoVerificacao: tabelaCertificadoConvidado.codigoVerificacao,
        certificadoLayoutSnapshot: tabelaEvento.certificadoLayoutSnapshot,
      })
      .from(tabelaCertificadoConvidado)
      .innerJoin(
        tabelaAtividade,
        eq(tabelaCertificadoConvidado.atividadeId, tabelaAtividade.id),
      )
      .innerJoin(tabelaEvento, eq(tabelaAtividade.eventoId, tabelaEvento.id))
      .innerJoin(
        tabelaConvidado,
        eq(tabelaCertificadoConvidado.convidadoId, tabelaConvidado.id),
      )
      .innerJoin(
        tabelaConvidadoAtividade,
        and(
          eq(
            tabelaConvidadoAtividade.convidadoId,
            tabelaCertificadoConvidado.convidadoId,
          ),
          eq(
            tabelaConvidadoAtividade.atividadeId,
            tabelaCertificadoConvidado.atividadeId,
          ),
        ),
      )
      .where(eq(tabelaCertificadoConvidado.id, certificateId));

    return row;
  }

  async findActivityCertificateForRender(
    certificateId: number,
  ): Promise<AtividadeCertParaRender | undefined> {
    const [row] = await db
      .select({
        id: tabelaCertificadoAtividade.id,
        usuarioId: tabelaCertificadoAtividade.usuarioId,
        eventoId: tabelaAtividade.eventoId,
        dataEmissao: tabelaCertificadoAtividade.dataEmissao,
        participantName: tabelaUsuario.nome,
        role: tabelaParticipacoes.tipo,
        eventName: tabelaEvento.nome,
        activityName: tabelaAtividade.nome,
        workloadHours: tabelaAtividade.cargaHoraria,
        location: tabelaAtividade.localizacao,
        dataInicio: tabelaAtividade.dataInicio,
        dataFim: tabelaAtividade.dataFim,
        assinante1Nome: tabelaEvento.assinante1Nome,
        assinante1Titulo: tabelaEvento.assinante1Titulo,
        assinante2Nome: tabelaEvento.assinante2Nome,
        assinante2Titulo: tabelaEvento.assinante2Titulo,
        templateUrl: tabelaEvento.templateUrl,
        certificadoTemplate: tabelaEvento.certificadoTemplate,
        template: tabelaEvento.template,
        assinado: tabelaCertificadoAtividade.assinado,
        assinadoEm: tabelaCertificadoAtividade.assinadoEm,
        assinaturaNome: tabelaCertificadoAtividade.assinaturaNome,
        assinado2Em: tabelaCertificadoAtividade.assinado2Em,
        assinatura2Nome: tabelaCertificadoAtividade.assinatura2Nome,
        codigoVerificacao: tabelaCertificadoAtividade.codigoVerificacao,
        certificadoLayoutSnapshot: tabelaEvento.certificadoLayoutSnapshot,
        certificadoTitulo: tabelaEvento.certificadoTitulo,
        certificadoSubtitulo: tabelaEvento.certificadoSubtitulo,
        certificadoDescricaoInicio: tabelaEvento.certificadoDescricaoInicio,
        certificadoDescricaoEvento: tabelaEvento.certificadoDescricaoEvento,
        certificadoDescricaoCargaHoraria:
          tabelaEvento.certificadoDescricaoCargaHoraria,
      })
      .from(tabelaCertificadoAtividade)
      .innerJoin(
        tabelaAtividade,
        eq(tabelaCertificadoAtividade.atividadeId, tabelaAtividade.id),
      )
      .innerJoin(tabelaEvento, eq(tabelaAtividade.eventoId, tabelaEvento.id))
      .innerJoin(
        tabelaUsuario,
        eq(tabelaCertificadoAtividade.usuarioId, tabelaUsuario.id),
      )
      .innerJoin(
        tabelaParticipacoes,
        and(
          eq(
            tabelaParticipacoes.usuarioId,
            tabelaCertificadoAtividade.usuarioId,
          ),
          eq(tabelaParticipacoes.eventoId, tabelaAtividade.eventoId),
        ),
      )
      .where(eq(tabelaCertificadoAtividade.id, certificateId));

    return row;
  }

  /**
   * Diz de fato se o usuario e organizador do evento.
   *
   * Existe separado de assertEventOrganizer porque o helper tem um bug
   * conhecido: o adminCheck e um array (sempre truthy), entao o
   * ForbiddenException nunca dispara e ele nao bloqueia ninguem.
   */
  async isEventOrganizer(userId: number, eventoId: number): Promise<boolean> {
    const [row] = await db
      .select({ usuarioId: tabelaParticipacoes.usuarioId })
      .from(tabelaParticipacoes)
      .where(
        and(
          eq(tabelaParticipacoes.usuarioId, userId),
          eq(tabelaParticipacoes.eventoId, eventoId),
          eq(tabelaParticipacoes.tipo, 'organizador'),
        ),
      );

    return Boolean(row);
  }
}
