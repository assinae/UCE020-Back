// src/modules/certificate/signature/certificate-signature.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { assertEventOrganizer } from 'src/common/helpers/assert-event-organizer.helper';
import { CertificateRepository } from '../repository/certificate.respository';
import { gerarAssinatura, normalizarCodigo } from './verification-hash';
import { formatBahiaDate } from 'src/common/helpers/bahia-date.helper';
import type {
  AtividadeCertParaAssinar,
  ConvidadoCertParaAssinar,
  EventoCertParaAssinar,
  SlotAssinatura,
} from '../repository/certificate.respository';

interface CertificadosDoEvento {
  evento: EventoCertParaAssinar[];
  convidado: ConvidadoCertParaAssinar[];
  atividade: AtividadeCertParaAssinar[];
}

const VAZIO: CertificadosDoEvento = { evento: [], convidado: [], atividade: [] };

@Injectable()
export class CertificateSignatureService {
  constructor(private readonly repo: CertificateRepository) {}

  /**
   * Assina EM LOTE os certificados do evento (participantes + convidados).
   *
   * @param force reassina os já assinados, gerando código e hash novos — o que
   * invalida os QR Codes já distribuídos.
   */
  async signEventCertificates(eventoId: number, userId: number, force = false) {
    await assertEventOrganizer(userId, eventoId);

    const assinanteNome =
      (await this.repo.findUsuarioNome(userId)) ?? 'Organizador';

    // Slot 1: certificados ainda sem assinatura.
    // Slot 2: já assinados por OUTRO organizador e sem a segunda assinatura.
    // Na reassinatura (`force`) tudo volta para o slot 1, do zero.
    const [primeiraVia, segundaVia] = await Promise.all([
      this.buscarCertificados(eventoId, force, 1),
      force
        ? Promise.resolve(VAZIO)
        : this.buscarCertificados(eventoId, false, 2, userId),
    ]);

    const total = this.contar(primeiraVia) + this.contar(segundaVia);
    if (total === 0) {
      throw new NotFoundException(
        force
          ? 'Nenhum certificado encontrado para este evento.'
          : 'Nenhum certificado disponível para a sua assinatura. Os certificados deste evento já estão assinados por você ou já têm as duas assinaturas permitidas.',
      );
    }

    const resultados: {
      tipo: 'evento' | 'convidado' | 'atividade';
      certificadoId: number;
      titular: string;
      codigoVerificacao: string;
      ordem: SlotAssinatura;
    }[] = [];

    const assinadoEm = new Date();
    const comuns = {
      assinadoEm,
      assinadoPor: userId,
      assinaturaNome: assinanteNome,
    };

    const preparar = (
      certificados: CertificadosDoEvento,
      slot: SlotAssinatura,
    ) => {
      const paraLote = (
        tipo: 'evento' | 'atividade' | 'convidado',
        id: number,
        titular: string,
        dataEmissao: Date,
        codigoExistente: string | null,
      ) => {
        // Na 2ª assinatura o par código/hash do documento é preservado; gerar um
        // novo invalidaria os QR Codes já entregues aos participantes.
        const { codigo, hash } =
          slot === 2 && codigoExistente
            ? { codigo: codigoExistente, hash: '' }
            : gerarAssinatura({ tipo, certificadoId: id, titularNome: titular, dataEmissao });

        resultados.push({
          tipo,
          certificadoId: id,
          titular,
          codigoVerificacao: codigo,
          ordem: slot,
        });

        return { id, codigoVerificacao: codigo, hashVerificacao: hash };
      };

      return {
        evento: certificados.evento.map((cert) =>
          paraLote('evento', cert.id, cert.participantName, cert.dataEmissao, cert.codigoVerificacao),
        ),
        atividade: certificados.atividade.map((cert) =>
          paraLote('atividade', cert.id, cert.participantName, cert.dataEmissao, cert.codigoVerificacao),
        ),
        convidado: certificados.convidado.map((cert) =>
          paraLote('convidado', cert.id, cert.guestName, cert.dataEmissao, cert.codigoVerificacao),
        ),
      };
    };

    const lotes: [ReturnType<typeof preparar>, SlotAssinatura][] = [
      [preparar(primeiraVia, 1), 1],
      [preparar(segundaVia, 2), 2],
    ];

    for (const [lote, slot] of lotes) {
      await Promise.all([
        this.repo.setEventCertificateSignatures(lote.evento, comuns, slot, force),
        this.repo.setActivityCertificateSignatures(lote.atividade, comuns, slot, force),
        this.repo.setGuestCertificateSignatures(lote.convidado, comuns, slot, force),
      ]);
    }

    const assinados = resultados.length;
    const comoSegunda = resultados.filter((r) => r.ordem === 2).length;

    return {
      message: `${assinados} certificado(s) assinado(s) em lote.`,
      data: {
        assinados,
        comoPrimeiraAssinatura: assinados - comoSegunda,
        comoSegundaAssinatura: comoSegunda,
        reassinatura: force,
        assinante: assinanteNome,
        certificados: resultados,
      },
    };
  }

  private async buscarCertificados(
    eventoId: number,
    force: boolean,
    slot: SlotAssinatura,
    operadorId?: number,
  ): Promise<CertificadosDoEvento> {
    const [evento, convidado, atividade] = await Promise.all([
      this.repo.findEventCertificatesToSign(eventoId, force, slot, operadorId),
      this.repo.findGuestCertificatesToSign(eventoId, force, slot, operadorId),
      this.repo.findActivityCertificatesToSign(eventoId, force, slot, operadorId),
    ]);

    return { evento, convidado, atividade };
  }

  private contar(certificados: CertificadosDoEvento): number {
    return (
      certificados.evento.length +
      certificados.convidado.length +
      certificados.atividade.length
    );
  }

  /** Verificação pública de autenticidade de um certificado pelo código. */
  async verify(codigoBruto: string) {
    const codigo = this.reformatar(normalizarCodigo(codigoBruto));
    const cert = await this.repo.findByVerificationCode(codigo);

    if (!cert || !cert.assinadoEm) {
      return {
        valido: false,
        message: 'Certificado não encontrado ou não assinado.',
      };
    }

    return {
      valido: true,
      message: 'Certificado autêntico e assinado digitalmente.',
      data: {
        tipo: cert.tipo,
        titular: cert.titular,
        referente: cert.contexto,
        emitidoEm: formatBahiaDate(cert.dataEmissao),
        assinadoEm: formatBahiaDate(cert.assinadoEm),
        assinadoPor: cert.assinaturaNome,
        assinadoPorEmail: cert.assinaturaEmail,
        assinadoPor2: cert.assinatura2Nome,
        assinadoEm2: cert.assinado2Em ? formatBahiaDate(cert.assinado2Em) : null,
        hash: cert.hashVerificacao,
      },
    };
  }

  /** Re-insere os hífens no formato "XXXX-XXXX-XXXX". */
  private reformatar(codigoLimpo: string): string {
    return codigoLimpo.match(/.{1,4}/g)?.join('-') ?? codigoLimpo;
  }
}
