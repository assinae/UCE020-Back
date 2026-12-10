import { sql } from 'drizzle-orm';
import { tabelaEvento, tabelaParticipacoes } from 'src/db/schema';

/**
 * Carga horária do certificado do evento.
 *
 * Participante: soma da carga horária das atividades do evento em que teve
 * presença confirmada (mesmo cálculo de `GET /participation/:eventoId/progress`).
 * A carga horária cadastrada no evento não entra na conta. Organizador e monitor são exceção
 * `descontarCertificadosDeAtividadeDo`: id do usuário cujas atividades com
 * certificado próprio assinado saem da soma. Usado no total do perfil, para que
 * as horas de uma atividade não contem duas vezes (certificado da atividade +
 * certificado do evento). O PDF e a listagem não descontam.
 *
 * A consulta que usar esta expressão precisa ter `participacao` e `evento` no
 * FROM/JOIN. As presenças não mudam depois que o evento é finalizado, e os
 * certificados só são emitidos depois disso.
 */
export function cargaHorariaCertificadoEvento(
  descontarCertificadosDeAtividadeDo?: number,
) {
  const semCertificadoDeAtividade =
    descontarCertificadosDeAtividadeDo === undefined
      ? sql``
      : sql`and not exists (
          select 1 from certificado_atividade ca
          where ca.atividade_id = a.id
            and ca.usuario_id = ${descontarCertificadosDeAtividadeDo}
            and ca.assinado = true
        )`;

  return sql<number>`case
    when ${tabelaParticipacoes.tipo} = 'participante' then (
      select coalesce(sum(a."cargaHoraria"), 0)
      from participacoes_atividades pa
      inner join atividade a on a.id = pa.atividade_id
      where pa.participacao_id = ${tabelaParticipacoes.id}
        and pa.presente = true
        ${semCertificadoDeAtividade}
    )
    else ${tabelaEvento.cargaHoraria}
  end`.mapWith(Number);
}
