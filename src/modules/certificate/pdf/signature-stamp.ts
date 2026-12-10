import * as React from 'react';
import { Image, Text, View } from '@react-pdf/renderer';
import { LOGO_ASSINAE_SRC } from 'src/resources/certificatesConfig/certificate.assets';
import { certificateStyles as defaultStyles } from './certificate.styles';

export type AssinaturaCertificado = {
  nome: string;
  data: string; // data/hora formatada
  codigo: string;
  qr?: { data: Buffer; format: 'png' };
  /** Segunda assinatura, quando outro organizador do evento também assinou. */
  segunda?: { nome: string; data: string };
};

type EstilosCertificado = typeof defaultStyles;

export function temDuasAssinaturas(assinatura?: AssinaturaCertificado): boolean {
  return Boolean(assinatura?.segunda);
}

/**
 * Área reservada ao carimbo. Com duas assinaturas o bloco fica mais largo e um
 * pouco mais alto — por isso a escolha do estilo vem junto, e não espalhada
 * pelos dois arquivos de certificado.
 */
export function signatureAreaStyle(
  styles: EstilosCertificado,
  assinatura: AssinaturaCertificado | undefined,
  variante: 'template' | 'padrao',
) {
  const duas = temDuasAssinaturas(assinatura);

  if (variante === 'template') {
    return duas ? styles.templateSignatureAreaDouble : styles.templateSignatureArea;
  }

  return duas ? styles.signatureAreaDouble : styles.signatureArea;
}

function qrNode(styles: EstilosCertificado, assinatura: AssinaturaCertificado) {
  if (!assinatura.qr) return null;

  return React.createElement(
    View,
    { style: styles.signatureQrWrapper },
    React.createElement(Image, { src: assinatura.qr, style: styles.signatureQr }),
    React.createElement(
      View,
      { style: styles.signatureQrLogoBackground },
      React.createElement(Image, {
        src: LOGO_ASSINAE_SRC,
        style: styles.signatureQrLogo,
      }),
    ),
  );
}

type LadoDoCarimbo = 'unico' | 'esquerda' | 'direita';

function infoNode(
  styles: EstilosCertificado,
  nome: string,
  data: string,
  opcoes: { lado?: LadoDoCarimbo; codigo?: string } = {},
) {
  const e = React.createElement;
  const lado = opcoes.lado ?? 'unico';

  const estiloColuna =
    lado === 'esquerda'
      ? styles.signatureInfoRight
      : lado === 'direita'
        ? styles.signatureInfoLeft
        : styles.signatureInfo;

  // Nas colunas do carimbo duplo o nome é limitado a duas linhas com reticências:
  // é o que garante que um nome comprido não invada a coluna vizinha.
  const estiloNome =
    lado === 'unico' ? styles.signatureName : styles.signatureNameClamped;

  return e(
    View,
    { style: estiloColuna },
    e(Text, { style: styles.signatureLabel }, 'Assinado digitalmente por'),
    e(Text, { style: estiloNome }, nome),
    e(Text, { style: styles.signatureDate }, `em ${data}`),
    opcoes.codigo
      ? e(Text, { style: styles.signatureCode }, `Código de verificação: ${opcoes.codigo}`)
      : null,
  );
}

/**
 * Carimbo de assinatura.
 *
 * Com uma assinatura: QR à esquerda e os dados à direita, como sempre foi.
 *
 * Com duas: o 1º assinante fica à esquerda (alinhado à direita), o QR ao centro
 * e o 2º assinante à direita. Cada coluna tem largura fixa, então os nomes não
 * invadem o espaço um do outro — era esse o risco de sobreposição. O código de
 * verificação é impresso uma vez só, sob o QR: ele identifica o documento, não
 * o assinante.
 */
export function renderSignatureStamp(
  styles: EstilosCertificado,
  assinatura: AssinaturaCertificado | undefined,
) {
  if (!assinatura) return null;

  const e = React.createElement;

  if (!assinatura.segunda) {
    return e(
      View,
      { style: styles.signatureStamp },
      qrNode(styles, assinatura),
      infoNode(styles, assinatura.nome, assinatura.data, { codigo: assinatura.codigo }),
    );
  }

  return e(
    View,
    { style: styles.signatureStampDouble },
    infoNode(styles, assinatura.nome, assinatura.data, { lado: 'esquerda' }),
    e(
      View,
      { style: styles.signatureQrColumn },
      qrNode(styles, assinatura),
      e(Text, { style: styles.signatureCodeCentered }, assinatura.codigo),
    ),
    infoNode(styles, assinatura.segunda.nome, assinatura.segunda.data, { lado: 'direita' }),
  );
}
