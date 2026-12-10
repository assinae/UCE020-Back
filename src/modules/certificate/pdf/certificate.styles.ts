import { StyleSheet } from '@react-pdf/renderer';
import { Font } from '@react-pdf/renderer';
import { join } from 'path';

/**
 * Relativo a __dirname, não ao cwd: o nest-cli.json copia os .ttf para
 * dist/src/resources/fonts, e é de lá que este arquivo compilado precisa ler.
 * Com process.cwd() a leitura só funcionava se a pasta src/ original também
 * estivesse no runtime — e falhava com ENOENT, sem fallback, derrubando todo
 * download de certificado. Mesmo padrão de certificate.assets.ts.
 */
const FONTS_DIR = join(__dirname, '..', '..', '..', 'resources', 'fonts');

Font.register({
  family: 'Poppins',
  fonts: [
    {
      src: join(FONTS_DIR, 'Poppins-Regular.ttf'),
      fontWeight: 400,
    },
    {
      src: join(FONTS_DIR, 'Poppins-Bold.ttf'),
      fontWeight: 700,
    },
    {
      src: join(FONTS_DIR, 'Poppins-Italic.ttf'),
      fontWeight: 400,
      fontStyle: 'italic',
    },
  ],
});

export const certificateStyles = StyleSheet.create({
  page: {
    position: 'relative',
    padding: 0,
    fontFamily: 'Poppins',
    backgroundColor: '#ffffff',
  },

  templateBackground: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 841.89,
    height: 595,
    objectFit: 'cover',
  },

  templateContent: {
    position: 'absolute',
    top: 255,
    left: 64,
    right: 64,
    height: 250,
    alignItems: 'center',
  },

  templateCertTypeLabel: {
    fontSize: 10,
    fontWeight: 700,
    color: '#24134B',
    letterSpacing: 1.6,
    textTransform: 'uppercase',
    textAlign: 'center',
    marginBottom: 10,
  },

  templateBodySection: {
    alignItems: 'center',
    width: '100%',
  },

  templateEventName: {
    fontSize: 12,
    fontWeight: 700,
    color: '#24134B',
    textAlign: 'center',
    marginBottom: 18,
    lineHeight: 1.2,
  },

  templateCertificamosQue: {
    fontSize: 10,
    fontWeight: 700,
    color: '#64748B',
    letterSpacing: 1.8,
    textTransform: 'uppercase',
    textAlign: 'center',
    marginBottom: 10,
  },

  templateParticipantName: {
    fontSize: 20,
    fontWeight: 700,
    color: '#0F1D35',
    textAlign: 'center',
    marginBottom: 12,
    lineHeight: 1.15,
  },

  templateDescriptionText: {
    fontSize: 10,
    fontWeight: 400,
    color: '#475467',
    textAlign: 'center',
    lineHeight: 1.45,
    maxWidth: 540,
  },

  templateDetailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: '65%',
    marginTop: 10,
    gap: 2,
  },

  templateDetailBlock: {
    alignItems: 'center',
    flex: 1,
    minWidth: 70,
  },

  templateDetailSeparator: {
    width: 1,
    height: 24,
    backgroundColor: '#CBD5E1',
    marginHorizontal: 2,
  },

  templateDetailLabel: {
    fontSize: 7.5,
    fontWeight: 700,
    color: '#64748B',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 2,
  },

  templateDetailValue: {
    fontSize: 8.5,
    fontWeight: 700,
    color: '#0F1D35',
    textAlign: 'center',
  },

  templateSignatureArea: {
    position: 'absolute',
    left: '50%',
    bottom: 28,
    width: 200,
    height: 70,
    marginLeft: -125,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Duas assinaturas ocupam três colunas (assinante, QR, assinante), então a
  // caixa precisa ser mais larga — e `marginLeft` é metade da largura, senão
  // o bloco sai do centro da folha.
  templateSignatureAreaDouble: {
    position: 'absolute',
    left: '50%',
    bottom: 24,
    width: 440,
    height: 78,
    marginLeft: -220,
    alignItems: 'center',
    justifyContent: 'center',
  },

  templateFooterSection: {
    position: 'absolute',
    left: 64,
    right: 64,
    bottom: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },

  templateFooterLeft: {
    flex: 1,
    textAlign: 'left',
    fontSize: 5,
    fontWeight: 400,
    color: '#64748B',
  },

  templateFooterCenter: {
    flex: 1.5,
    textAlign: 'center',
    fontSize: 5,
    fontWeight: 400,
    color: '#64748B',
  },

  templateFooterRight: {
    flex: 1,
    textAlign: 'right',
    fontSize: 5,
    fontWeight: 400,
    color: '#64748B',
  },

  // Borda externa com cantos decorativos — linha verde
  outerBorder: {
    position: 'absolute',
    top: 18,
    left: 18,
    right: 18,
    bottom: 18,
    borderWidth: 2,
    borderColor: '#2EC4A0',
    borderStyle: 'solid',
  },

  // Canto superior esquerdo
  cornerTL: {
    position: 'absolute',
    top: 10,
    left: 10,
    width: 24,
    height: 24,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopColor: '#0F1D35',
    borderLeftColor: '#0F1D35',
  },
  // Canto superior direito
  cornerTR: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 24,
    height: 24,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopColor: '#0F1D35',
    borderRightColor: '#0F1D35',
  },
  // Canto inferior esquerdo
  cornerBL: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    width: 24,
    height: 24,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomColor: '#0F1D35',
    borderLeftColor: '#0F1D35',
  },
  // Canto inferior direito
  cornerBR: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    width: 24,
    height: 24,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomColor: '#0F1D35',
    borderRightColor: '#0F1D35',
  },

  // Container principal
  content: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1,
    paddingHorizontal: 64,
    paddingTop: 32,
    paddingBottom: 28,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  // Header — logo
  headerSection: {
    alignItems: 'center',
    width: '100%',
    marginBottom: 4,
  },

  logo: {
    width: 140,
    height: 56,
    objectFit: 'contain',
  },

  // Tipo do certificado + nome do evento
  certTypeSection: {
    alignItems: 'center',
    width: '100%',
  },

  certTypeLabel: {
    fontSize: 10,
    fontWeight: 700,
    color: '#0F1D35',
    letterSpacing: 3,
    textTransform: 'uppercase',
    textAlign: 'center',
    marginBottom: 4,
  },

  eventName: {
    fontSize: 14,
    fontWeight: 700,
    color: '#2EC4A0',
    textAlign: 'center',
    letterSpacing: 0.5,
    lineHeight: 1.3,
  },

  // Corpo central
  bodySection: {
    alignItems: 'center',
    width: '100%',
  },

  certificamosQue: {
    fontSize: 10,
    fontWeight: 400,
    color: '#64748B',
    letterSpacing: 3,
    textTransform: 'uppercase',
    textAlign: 'center',
    marginBottom: 8,
  },

  participantName: {
    fontSize: 28,
    fontWeight: 700,
    color: '#0F1D35',
    textAlign: 'center',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 12,
    lineHeight: 1.2,
  },

  descriptionText: {
    fontSize: 11,
    fontWeight: 400,
    color: '#475467',
    textAlign: 'center',
    lineHeight: 1.8,
    maxWidth: 500,
  },

  descriptionBold: {
    fontWeight: 700,
    color: '#0F1D35',
  },

  // Linha de detalhes — período e carga horária
  detailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: '65%',
    marginTop: 10,
    gap: 2,
  },

  detailBlock: {
    alignItems: 'center',
    flex: 1,
  },

  detailLabel: {
    fontSize: 7,
    fontWeight: 700,
    color: '#94A3B8',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 2,
  },

  detailValue: {
    fontSize: 10,
    fontWeight: 700,
    color: '#0F1D35',
    textAlign: 'center',
  },

  detailSeparator: {
    width: 1,
    height: 28,
    backgroundColor: '#E2E8F0',
    marginHorizontal: 8,
  },

  // Assinatura digital — área central reservada (onde antes ficavam as linhas).
  // Quando o certificado é assinado, o bloco abaixo é renderizado centralizado.
  signatureArea: {
    width: '100%',
    height: 60,
    marginTop: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },

  signatureAreaDouble: {
    width: '100%',
    height: 78,
    marginTop: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Bloco de assinatura centralizado: QR + (logo, "assinado por", nome, data, código)
  signatureStamp: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 60,
  },

  // Três colunas de largura fixa: sem isso um nome comprido empurraria o bloco
  // vizinho e as assinaturas se sobreporiam.
  signatureStampDouble: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    height: 78,
  },

  signatureQrColumn: {
    width: 72,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },

  signatureQrWrapper: {
    position: 'relative',
    width: 60,
    height: 60,
  },

  signatureQr: {
    width: 60,
    height: 60,
    objectFit: 'contain',
  },

  signatureQrLogoBackground: {
    position: 'absolute',
    left: 20,
    top: 20,
    width: 20,
    height: 20,
    backgroundColor: '#ffffff',
    borderRadius: '2px',
    alignItems: 'center',
    justifyContent: 'center',
  },

  signatureQrLogo: {
    width: 18,
    height: 18,
    objectFit: 'contain',
  },

  signatureInfo: {
    height: 60,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },

  /** Coluna da esquerda no carimbo duplo: encosta o texto no QR do centro. */
  signatureInfoRight: {
    width: 170,
    height: 64,
    alignItems: 'flex-end',
    justifyContent: 'center',
    textAlign: 'right',
  },

  /** Coluna da direita no carimbo duplo, com a mesma largura da esquerda. */
  signatureInfoLeft: {
    width: 170,
    height: 64,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },

  /** Nome no carimbo duplo: corta em duas linhas em vez de empurrar o vizinho. */
  signatureNameClamped: {
    fontSize: 11,
    fontWeight: 700,
    color: '#0F1D35',
    lineHeight: 1.25,
    maxLines: 2,
    textOverflow: 'ellipsis',
  },

  signatureLabel: {
    fontSize: 7.5,
    fontWeight: 400,
    color: '#64748B',
  },

  signatureName: {
    fontSize: 12,
    fontWeight: 700,
    color: '#0F1D35',
    lineHeight: 1.3,
  },

  signatureDate: {
    fontSize: 8.5,
    fontWeight: 400,
    color: '#64748B',
  },

  signatureCode: {
    fontSize: 7.5,
    fontWeight: 400,
    color: '#94A3B8',
  },

  /** Código sob o QR no carimbo duplo — impresso uma vez só. */
  signatureCodeCentered: {
    fontSize: 6.5,
    fontWeight: 400,
    color: '#94A3B8',
    textAlign: 'center',
  },

  // Seção fixa de Apoio (logo UEFS)
  apoioSection: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: 6,
    marginBottom: 4,
  },

  apoioLabel: {
    fontSize: 8,
    fontWeight: 700,
    color: '#94A3B8',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },

  apoioLogo: {
    width: 90,
    height: 32,
    objectFit: 'contain',
  },

  // Rodapé
  footerSection: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: 0.5,
    borderTopColor: '#E2E8F0',
  },

  footerLeft: {
    flex: 1,
    textAlign: 'left',
    fontSize: 8,
    fontWeight: 400,
    color: '#94A3B8',
  },

  footerCenter: {
    flex: 1.5,
    textAlign: 'center',
    fontSize: 8,
    fontWeight: 400,
    color: '#94A3B8',
  },

  footerRight: {
    flex: 1,
    textAlign: 'right',
    fontSize: 8,
    fontWeight: 400,
    color: '#CBD5E1',
  },
});
