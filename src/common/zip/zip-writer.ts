/**
 * Empacotador ZIP mínimo, só com o método "store" (sem compressão).
 *
 * Escrito à mão de propósito: o projeto não tem biblioteca de zip, e PDF já é
 * conteúdo comprimido — comprimir de novo renderia quase nada e exigiria uma
 * dependência nova só para isso.
 *
 * Limites: até 65.535 arquivos e 4 GB por arquivo (sem Zip64). Um evento não
 * chega perto disso, mas `criarZip` recusa em vez de gerar um ZIP corrompido.
 */

export interface ArquivoDoZip {
  nome: string;
  conteudo: Buffer;
}

const ASSINATURA_LOCAL = 0x04034b50;
const ASSINATURA_CENTRAL = 0x02014b50;
const ASSINATURA_FIM = 0x06054b50;
/** Bit 11 avisa que o nome do arquivo está em UTF-8 (acentos). */
const FLAG_UTF8 = 0x0800;
const METODO_STORE = 0;
const VERSAO = 20;

const MAX_ARQUIVOS = 0xffff;
const MAX_BYTES = 0xffffffff;

const TABELA_CRC32 = (() => {
  const tabela = new Uint32Array(256);

  for (let i = 0; i < 256; i += 1) {
    let valor = i;
    for (let bit = 0; bit < 8; bit += 1) {
      valor = valor & 1 ? 0xedb88320 ^ (valor >>> 1) : valor >>> 1;
    }
    tabela[i] = valor >>> 0;
  }

  return tabela;
})();

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;

  for (const byte of buffer) {
    crc = TABELA_CRC32[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }

  return (crc ^ 0xffffffff) >>> 0;
}

/** Data/hora no formato MS-DOS, que é o que o cabeçalho do ZIP guarda. */
function dataHoraDos(data: Date): { hora: number; data: number } {
  return {
    hora:
      (data.getHours() << 11) |
      (data.getMinutes() << 5) |
      Math.floor(data.getSeconds() / 2),
    data:
      ((data.getFullYear() - 1980) << 9) |
      ((data.getMonth() + 1) << 5) |
      data.getDate(),
  };
}

export function criarZip(arquivos: ArquivoDoZip[], agora = new Date()): Buffer {
  if (arquivos.length > MAX_ARQUIVOS) {
    throw new Error(
      `ZIP suporta no máximo ${MAX_ARQUIVOS} arquivos; recebeu ${arquivos.length}.`,
    );
  }

  const { hora, data } = dataHoraDos(agora);
  const partes: Buffer[] = [];
  const central: Buffer[] = [];
  let deslocamento = 0;

  for (const arquivo of arquivos) {
    const nome = Buffer.from(arquivo.nome, 'utf8');
    const conteudo = arquivo.conteudo;

    if (conteudo.length > MAX_BYTES) {
      throw new Error(`Arquivo "${arquivo.nome}" passa do limite de 4 GB do ZIP.`);
    }

    const crc = crc32(conteudo);

    const cabecalhoLocal = Buffer.alloc(30);
    cabecalhoLocal.writeUInt32LE(ASSINATURA_LOCAL, 0);
    cabecalhoLocal.writeUInt16LE(VERSAO, 4);
    cabecalhoLocal.writeUInt16LE(FLAG_UTF8, 6);
    cabecalhoLocal.writeUInt16LE(METODO_STORE, 8);
    cabecalhoLocal.writeUInt16LE(hora, 10);
    cabecalhoLocal.writeUInt16LE(data, 12);
    cabecalhoLocal.writeUInt32LE(crc, 14);
    cabecalhoLocal.writeUInt32LE(conteudo.length, 18);
    cabecalhoLocal.writeUInt32LE(conteudo.length, 22);
    cabecalhoLocal.writeUInt16LE(nome.length, 26);
    cabecalhoLocal.writeUInt16LE(0, 28);

    partes.push(cabecalhoLocal, nome, conteudo);

    const cabecalhoCentral = Buffer.alloc(46);
    cabecalhoCentral.writeUInt32LE(ASSINATURA_CENTRAL, 0);
    cabecalhoCentral.writeUInt16LE(VERSAO, 4);
    cabecalhoCentral.writeUInt16LE(VERSAO, 6);
    cabecalhoCentral.writeUInt16LE(FLAG_UTF8, 8);
    cabecalhoCentral.writeUInt16LE(METODO_STORE, 10);
    cabecalhoCentral.writeUInt16LE(hora, 12);
    cabecalhoCentral.writeUInt16LE(data, 14);
    cabecalhoCentral.writeUInt32LE(crc, 16);
    cabecalhoCentral.writeUInt32LE(conteudo.length, 20);
    cabecalhoCentral.writeUInt32LE(conteudo.length, 24);
    cabecalhoCentral.writeUInt16LE(nome.length, 28);
    cabecalhoCentral.writeUInt16LE(0, 30);
    cabecalhoCentral.writeUInt16LE(0, 32);
    cabecalhoCentral.writeUInt16LE(0, 34);
    cabecalhoCentral.writeUInt16LE(0, 36);
    cabecalhoCentral.writeUInt32LE(0, 38);
    cabecalhoCentral.writeUInt32LE(deslocamento, 42);

    central.push(cabecalhoCentral, nome);

    deslocamento += cabecalhoLocal.length + nome.length + conteudo.length;
  }

  const diretorio = Buffer.concat(central);

  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(ASSINATURA_FIM, 0);
  fim.writeUInt16LE(0, 4);
  fim.writeUInt16LE(0, 6);
  fim.writeUInt16LE(arquivos.length, 8);
  fim.writeUInt16LE(arquivos.length, 10);
  fim.writeUInt32LE(diretorio.length, 12);
  fim.writeUInt32LE(deslocamento, 16);
  fim.writeUInt16LE(0, 20);

  return Buffer.concat([...partes, diretorio, fim]);
}
