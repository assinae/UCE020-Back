import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { assertEventOrganizer } from 'src/common/helpers/assert-event-organizer.helper';
import { criarZip, type ArquivoDoZip } from 'src/common/zip/zip-writer';
import { CertificatePdfService } from './certificate-pdf.service';
import { CertificateRepository } from './repository/certificate.respository';

export interface CertificadosEmLote {
  buffer: Buffer;
  filename: string;
  /** Quantos certificados entraram no pacote. */
  total: number;
}

function limparNomeDeArquivo(texto: string): string {
  return texto.replace(/[/\\?%*:|"<>]/g, '').trim();
}

/**
 * Empacota num .zip todos os certificados assinados de um evento, um PDF por
 * pessoa, com o nome dela no arquivo.
 */
@Injectable()
export class CertificateBundleService {
  private readonly logger = new Logger(CertificateBundleService.name);

  constructor(
    private readonly repo: CertificateRepository,
    private readonly pdfService: CertificatePdfService,
  ) {}

  async buildSignedCertificatesZip(
    eventoId: number,
    userId: number,
  ): Promise<CertificadosEmLote> {
    await assertEventOrganizer(userId, eventoId);

    const nomeEvento = await this.repo.findEventoNome(eventoId);
    if (!nomeEvento) {
      throw new NotFoundException('Evento não encontrado.');
    }

    const assinados = (await this.repo.findAllByEvent(eventoId)).filter(
      (cert) => cert.assinado,
    );

    if (assinados.length === 0) {
      throw new NotFoundException(
        'Nenhum certificado assinado para baixar. Assine os certificados primeiro.',
      );
    }

    const arquivos: ArquivoDoZip[] = [];
    const nomesUsados = new Set<string>();

    // Sequencial: renderizar dezenas de PDFs em paralelo estoura a memória do
    // processo, e o cache do CertificatePdfService já evita trabalho repetido.
    for (const cert of assinados) {
      const idComposto = `${cert.kind}-${cert.id}`;

      try {
        const { render } = await this.pdfService.prepareCertificatePdf(
          idComposto,
          userId,
        );

        arquivos.push({
          nome: this.nomeUnico(
            nomesUsados,
            cert.participantName,
            cert.activityTitle,
          ),
          conteudo: await render(),
        });
      } catch (error) {
        // Um certificado problemático não pode derrubar o pacote inteiro.
        this.logger.error(
          `Não foi possível incluir o certificado ${idComposto} no pacote: ${
            error instanceof Error ? error.message : 'erro desconhecido'
          }`,
        );
      }
    }

    if (arquivos.length === 0) {
      throw new NotFoundException(
        'Não foi possível gerar nenhum dos certificados assinados deste evento.',
      );
    }

    return {
      buffer: criarZip(arquivos),
      filename: `Certificados - ${limparNomeDeArquivo(nomeEvento)}.zip`,
      total: arquivos.length,
    };
  }

  /**
   * O arquivo leva o nome da pessoa. Como a mesma pessoa pode ter certificado
   * do evento e de atividades, em caso de repetição o título entra no nome —
   * senão um arquivo sobrescreveria o outro ao descompactar.
   */
  private nomeUnico(
    usados: Set<string>,
    participante: string,
    titulo: string,
  ): string {
    const pessoa = limparNomeDeArquivo(participante) || 'Participante';
    let candidato = pessoa;

    if (usados.has(candidato)) {
      candidato = `${pessoa} - ${limparNomeDeArquivo(titulo)}`;
    }

    let sufixo = 2;
    while (usados.has(candidato)) {
      candidato = `${pessoa} (${sufixo})`;
      sufixo += 1;
    }

    usados.add(candidato);
    return `${candidato}.pdf`;
  }
}
