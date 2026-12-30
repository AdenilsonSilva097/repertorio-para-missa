/**
 * Desenha a cifra digitada (ChordPro) em páginas A4 com o pdf-lib, para entrar no PDF unificado do
 * repertório já no tom escolhido. Usa as fontes padrão do PDF (Helvetica), que não precisam ser embutidas.
 *
 * A letra procura caber numa página só (diminui de 12pt até 9pt); se não couber, segue em mais páginas. Com
 * `colunas` (o "Uma por folha" da folha "Gerar PDF"), a letra não diminui: fica em 12pt e, se não couber numa
 * coluna, passa para duas.
 */
import { PageSizes, PDFDocument, PDFFont, PDFPage, rgb, StandardFonts, type RGB } from "pdf-lib";
import { cifraNoTom, linhasDaCifra, rotuloEmMaiusculas, type LinhaDaCifra } from "./cifra-linhas";
import { MARCA_NO_COMECO, MARCA_NO_FIM } from "./cifras";

export type CifraParaPdf = {
  titulo: string;
  /** "cifra" (padrão): os acordes sobre a letra; "letra": só o texto, sem o tom. */
  modo?: "cifra" | "letra";
  /** O momento, pequeno, em cima do título (opcional; o PDF com as opções da folha). */
  momento?: string | null;
  /** O número do canto, antes do título (opcional). */
  numero?: number | null;
  /** "Letra: A · Melodia: B" (opcional). */
  autores?: string | null;
  /** O recado para quem toca (021), em laranja embaixo do título (opcional). */
  anotacao?: string | null;
  chordpro: string;
  tomOriginal?: string | null;
  /** Tom em que a cifra deve sair; vazio = o original. */
  tom?: string | null;
  /**
   * Sem caber numa página, duas colunas na letra de 12pt, em vez de diminuir a letra (o "Uma por folha" da
   * folha "Gerar PDF"; o PDF de antes, sem as opções, continua diminuindo).
   */
  colunas?: boolean;
};

const [LARGURA, ALTURA] = PageSizes.A4;
const MARGEM_X = 48;
const MARGEM_TOPO = 46;
const MARGEM_BASE = 42;
const LARGURA_UTIL = LARGURA - 2 * MARGEM_X;
const RECUO_REFRAO = 11;
const TAMANHOS = [12, 11.5, 11, 10.5, 10, 9.5, 9];
const TAMANHO_EM_VARIAS_PAGINAS = 10.5;
/** As duas colunas (`colunas`): o intervalo entre elas, como no folheto. */
const INTERVALO_COLUNAS = 24;
const LARGURA_COLUNA = (LARGURA_UTIL - INTERVALO_COLUNAS) / 2;

const PRETO = rgb(0, 0, 0);
const CINZA = rgb(0.38, 0.38, 0.38);
const CINZA_CLARO = rgb(0.7, 0.7, 0.7);

/**
 * O laranja da anotação (#B93C00). Mais escuro que o laranja vivo (#EA580C, 3,6:1, não se lê bem): 5,7:1 no papel
 * branco e no mínimo 4,8:1 nos cartões do celular, com qualquer cor litúrgica (o WCAG AA pede 4,5:1). Vai sempre em
 * negrito e embaixo do título: sem a cor (impressão em preto e branco, daltonismo), continua a se destacar.
 */
export const COR_DA_ANOTACAO = rgb(0xb9 / 255, 0x3c / 255, 0);
/** A anotação na página A4: o tamanho e a altura da linha. */
const ANOTACAO = { tamanho: 11, linha: 14 };

export type Fontes = {
  normal: PDFFont;
  negrito: PDFFont;
  italico: PDFFont;
  serif: PDFFont;
};

// ------------------------------------------------------------------------------------------------
// Texto que a fonte padrão consegue escrever (WinAnsi: o português inteiro, sem símbolos raros)
// ------------------------------------------------------------------------------------------------

const SUBSTITUTOS: Record<string, string> = {
  "♯": "#",
  "♭": "b",
  " ": " ",
  " ": " ",
  "​": "",
  "\t": "    ",
};

const suportados = new WeakMap<PDFFont, Set<number>>();

export function limpar(texto: string, fonte: PDFFont): string {
  let conjunto = suportados.get(fonte);
  if (!conjunto) {
    conjunto = new Set(fonte.getCharacterSet());
    suportados.set(fonte, conjunto);
  }
  let saida = "";
  for (const c of texto) {
    const troca = SUBSTITUTOS[c] ?? c;
    if ([...troca].every((x) => conjunto.has(x.codePointAt(0)!))) {
      saida += troca;
      continue;
    }
    const semAcento = troca.normalize("NFD").replace(/[̀-ͯ]/g, "");
    saida += [...semAcento].every((x) => conjunto.has(x.codePointAt(0)!)) ? semAcento : "?";
  }
  return saida;
}

/** O texto em linhas que cabem na largura (quebra entre palavras; a palavra maior que a linha vai inteira). */
export function quebrar(texto: string, fonte: PDFFont, tamanho: number, largura: number): string[] {
  const linhas: string[] = [];
  let atual = "";
  for (const palavra of texto.split(/\s+/).filter(Boolean)) {
    const tentativa = atual ? `${atual} ${palavra}` : palavra;
    if (atual && fonte.widthOfTextAtSize(tentativa, tamanho) > largura) {
      linhas.push(atual);
      atual = palavra;
    } else atual = tentativa;
  }
  if (atual) linhas.push(atual);
  return linhas.length ? linhas : [""];
}

// ------------------------------------------------------------------------------------------------
// Diagramação: cada linha da cifra vira uma ou mais "fileiras" (a linha quebra quando não cabe)
// ------------------------------------------------------------------------------------------------

/** `negrito`: a marca dos livros de canto ("1.", "R."), como na tela. */
type Pedaco = { acorde: string; texto: string; x: number; negrito: boolean };
export type Fileira =
  | { tipo: "rotulo"; texto: string; altura: number; antes: number }
  | { tipo: "espaco"; altura: number }
  | { tipo: "texto"; pedacos: Pedaco[]; comAcordes: boolean; refrao: boolean; altura: number };

export type Medidas = {
  tamanho: number;
  tamanhoAcorde: number;
  alturaLetra: number;
  alturaAcorde: number;
};

export function medidas(tamanho: number): Medidas {
  return {
    tamanho,
    tamanhoAcorde: tamanho * 0.92,
    alturaLetra: tamanho * 1.28,
    alturaAcorde: tamanho * 1.12,
  };
}

/** Quebra em palavras, com o espaço grudado no fim: "Vinde povo " → ["Vinde ", "povo "]. */
const palavras = (texto: string) => texto.split(/(?<=\s)/).filter((p) => p.length > 0);

/** A palavra é só a marca ("1. ", "R.")? As mesmas regras da tela (`MARCA_NO_COMECO`, `MARCA_NO_FIM`). */
function ehMarca(palavra: string, regra: RegExp): boolean {
  const m = regra.exec(palavra);
  return Boolean(m) && m![2] === palavra.trim();
}

/** As fileiras da cifra numa largura (a da página A4, por padrão, ou a de uma coluna). */
export function diagramar(
  linhas: LinhaDaCifra[],
  f: Fontes,
  m: Medidas,
  larguraUtil = LARGURA_UTIL,
): Fileira[] {
  const fileiras: Fileira[] = [];
  const larguraLetra = (t: string, negrito = false) =>
    (negrito ? f.negrito : f.normal).widthOfTextAtSize(t, m.tamanho);
  const larguraAcorde = (t: string) => f.negrito.widthOfTextAtSize(t, m.tamanhoAcorde);
  const folga = m.tamanho * 0.35;

  for (const linha of linhas) {
    if (linha.tipo === "rotulo") {
      fileiras.push({
        tipo: "rotulo",
        texto: limpar(rotuloEmMaiusculas(linha.texto), f.negrito),
        altura: m.tamanho * 1.2,
        antes: fileiras.length ? m.tamanho * 0.45 : 0,
      });
      continue;
    }
    if (linha.tipo === "espaco") {
      fileiras.push({ tipo: "espaco", altura: m.tamanho * 0.6 });
      continue;
    }

    const largura = larguraUtil - (linha.refrao ? recuoRefrao(m) : 0);
    // Átomos: cada palavra da letra; a primeira de cada par leva o acorde.
    const atomos: {
      acorde: string;
      texto: string;
      negrito: boolean;
      largura: number;
      quebraAntes: boolean;
    }[] = [];
    const pares =
      linha.tipo === "letra" ? [{ acorde: "", letra: linha.texto }] : linha.pares;
    for (const par of pares) {
      const acorde = limpar(par.acorde, f.negrito);
      const partes = palavras(limpar(par.letra, f.normal));
      if (partes.length === 0) partes.push("");
      partes.forEach((texto, i) =>
        atomos.push({
          acorde: i === 0 ? acorde : "",
          texto,
          negrito: false,
          largura: 0,
          quebraAntes: false,
        }),
      );
    }
    // As marcas: o número da estrofe ou o "R." na primeira palavra; o "R." de "volta o refrão" na última.
    const primeira = atomos.findIndex((a) => a.texto.trim());
    const ultima = atomos.findLastIndex((a) => a.texto.trim());
    if (primeira >= 0 && ehMarca(atomos[primeira].texto, MARCA_NO_COMECO)) atomos[primeira].negrito = true;
    if (ultima >= 0 && ehMarca(atomos[ultima].texto, MARCA_NO_FIM)) atomos[ultima].negrito = true;
    atomos.forEach((a, i) => {
      a.largura = Math.max(
        larguraLetra(a.texto, a.negrito),
        a.acorde ? larguraAcorde(a.acorde) + folga : 0,
      );
      // Só se quebra a linha entre palavras (nunca no meio de uma, onde o acorde entra numa sílaba).
      a.quebraAntes = i > 0 && (/\s$/.test(atomos[i - 1].texto) || /^\s/.test(a.texto));
    });
    // A palavra com acorde no meio são vários átomos, que descem juntos: a conta é a da palavra inteira (só com o
    // primeiro pedaço, o resto dela passava da coluna).
    const larguraDaPalavra = (i: number) => {
      let w = atomos[i].largura;
      for (let j = i + 1; j < atomos.length && !atomos[j].quebraAntes; j++) w += atomos[j].largura;
      return w;
    };

    let atual: Pedaco[] = [];
    let x = 0;
    const fechar = () => {
      if (!atual.length) return;
      const comAcordes = atual.some((p) => p.acorde);
      fileiras.push({
        tipo: "texto",
        pedacos: atual,
        comAcordes,
        refrao: linha.refrao,
        altura: m.alturaLetra + (comAcordes ? m.alturaAcorde : 0),
      });
      atual = [];
      x = 0;
    };
    for (const [i, a] of atomos.entries()) {
      if (atual.length && a.quebraAntes && x + larguraDaPalavra(i) > largura) fechar();
      // No começo da fileira, sem o espaço da esquerda.
      const texto = atual.length ? a.texto : a.texto.replace(/^\s+/, "");
      const w =
        texto === a.texto
          ? a.largura
          : Math.max(larguraLetra(texto, a.negrito), a.acorde ? larguraAcorde(a.acorde) + folga : 0);
      atual.push({ acorde: a.acorde, texto, x, negrito: a.negrito });
      x += w;
    }
    fechar();
  }
  return fileiras;
}

/** O recuo do refrão: o da página A4 (11pt com a letra de 12pt), proporcional à letra. */
export const recuoRefrao = (m: Medidas) => (RECUO_REFRAO * m.tamanho) / 12;

export const alturaDaFileira = (l: Fileira) => l.altura + (l.tipo === "rotulo" ? l.antes : 0);

export const alturaTotal = (fileiras: Fileira[]) =>
  fileiras.reduce((t, l) => t + l.altura + (l.tipo === "rotulo" ? l.antes : 0), 0);

// ------------------------------------------------------------------------------------------------
// Cabeçalho e desenho
// ------------------------------------------------------------------------------------------------

/** Título (diminui até 11pt e, se ainda não couber, corta com "…", mantendo o sufixo). */
function tituloQueCabe(
  titulo: string,
  sufixo: string,
  fonte: PDFFont,
  largura: number,
): { texto: string; tamanho: number } {
  for (let tamanho = 16; tamanho >= 11; tamanho -= 1) {
    if (fonte.widthOfTextAtSize(titulo + sufixo, tamanho) <= largura)
      return { texto: titulo + sufixo, tamanho };
  }
  let texto = titulo;
  while (texto.length > 1 && fonte.widthOfTextAtSize(`${texto}…${sufixo}`, 11) > largura)
    texto = texto.slice(0, -1);
  return { texto: `${texto.trimEnd()}…${sufixo}`, tamanho: 11 };
}

/** A anotação na largura da página A4, a partir de `topo`; devolve a base da última linha (sem página: só mede). */
function desenharAnotacao(pagina: PDFPage | null, f: Fontes, anotacao: string, topo: number): number {
  let y = topo;
  for (const linha of quebrar(limpar(anotacao, f.negrito), f.negrito, ANOTACAO.tamanho, LARGURA_UTIL)) {
    y -= ANOTACAO.linha;
    pagina?.drawText(linha, {
      x: MARGEM_X,
      y,
      size: ANOTACAO.tamanho,
      font: f.negrito,
      color: COR_DA_ANOTACAO,
    });
  }
  return y;
}

/**
 * A anotação no alto da página de uma partitura (ou cifra) em PDF: a faixa que ela ocupa, para a página do arquivo
 * ficar embaixo dela (`anexarComoA4`), e o desenho.
 */
export const alturaDaFaixaDaAnotacao = (f: Fontes, anotacao: string) =>
  ALTURA - desenharAnotacao(null, f, anotacao, ALTURA - 14) + 8;
export const desenharFaixaDaAnotacao = (pagina: PDFPage, f: Fontes, anotacao: string) =>
  void desenharAnotacao(pagina, f, anotacao, ALTURA - 14);

/** Desenha o cabeçalho e devolve o y onde o corpo começa (sem página: só mede). */
function cabecalho(
  pagina: PDFPage | null,
  f: Fontes,
  dados: {
    titulo: string;
    autores: string;
    tom: string | null;
    continuacao: boolean;
    momento?: string | null;
    anotacao?: string | null;
  },
): number {
  let y = ALTURA - MARGEM_TOPO;
  if (dados.momento && !dados.continuacao) {
    y -= 8;
    pagina?.drawText(limpar(dados.momento.toUpperCase(), f.negrito), {
      x: MARGEM_X,
      y,
      size: 8,
      font: f.negrito,
      color: CINZA,
    });
    y -= 8;
  }
  const rotuloTom = dados.tom ? `Tom: ${dados.tom}` : "";
  const larguraTom = rotuloTom ? f.negrito.widthOfTextAtSize(rotuloTom, 11) + 12 : 0;
  const titulo = tituloQueCabe(
    limpar(dados.titulo, f.negrito),
    dados.continuacao ? " (continuação)" : "",
    f.negrito,
    LARGURA_UTIL - larguraTom,
  );
  y -= titulo.tamanho;
  pagina?.drawText(titulo.texto, {
    x: MARGEM_X,
    y,
    size: titulo.tamanho,
    font: f.negrito,
    color: PRETO,
  });
  if (rotuloTom) {
    pagina?.drawText(rotuloTom, {
      x: LARGURA - MARGEM_X - f.negrito.widthOfTextAtSize(rotuloTom, 11),
      y,
      size: 11,
      font: f.negrito,
      color: PRETO,
    });
  }
  if (dados.autores && !dados.continuacao) {
    y -= 13;
    pagina?.drawText(limpar(dados.autores, f.normal), {
      x: MARGEM_X,
      y,
      size: 9,
      font: f.normal,
      color: CINZA,
      maxWidth: LARGURA_UTIL,
    });
  }
  if (dados.anotacao && !dados.continuacao) {
    y -= 3;
    y = desenharAnotacao(pagina, f, dados.anotacao, y);
  }
  y -= 8;
  pagina?.drawLine({
    start: { x: MARGEM_X, y },
    end: { x: LARGURA - MARGEM_X, y },
    thickness: 0.6,
    color: CINZA_CLARO,
  });
  return y - 12;
}

/** Desenha uma fileira com o topo em `topo`, a partir de `x` (a margem da página A4, por padrão). */
export function desenharFileira(
  pagina: PDFPage,
  fileira: Fileira,
  topo: number,
  f: Fontes,
  m: Medidas,
  x = MARGEM_X,
  corRefrao: RGB = CINZA_CLARO,
  corAcorde: RGB = PRETO,
) {
  if (fileira.tipo === "espaco") return;
  if (fileira.tipo === "rotulo") {
    pagina.drawText(fileira.texto, {
      x,
      y: topo - fileira.antes - m.tamanho * 0.85,
      size: m.tamanho * 0.8,
      font: f.negrito,
      color: CINZA,
    });
    return;
  }
  const x0 = x + (fileira.refrao ? recuoRefrao(m) : 0);
  if (fileira.refrao) {
    pagina.drawLine({
      start: { x: x + 2, y: topo - 1 },
      end: { x: x + 2, y: topo - fileira.altura + 2 },
      thickness: (1.6 * m.tamanho) / 12,
      color: corRefrao,
    });
  }
  const yAcorde = topo - m.tamanhoAcorde;
  const yLetra = topo - (fileira.comAcordes ? m.alturaAcorde : 0) - m.tamanho;
  for (const p of fileira.pedacos) {
    if (p.acorde) {
      pagina.drawText(p.acorde, { x: x0 + p.x, y: yAcorde, size: m.tamanhoAcorde, font: f.negrito, color: corAcorde });
    }
    if (p.texto.trim()) {
      pagina.drawText(p.texto, {
        x: x0 + p.x,
        y: yLetra,
        size: m.tamanho,
        font: p.negrito ? f.negrito : f.normal,
        color: PRETO,
      });
    }
  }
}

const fontesPorDocumento = new WeakMap<PDFDocument, Promise<Fontes>>();

export function fontesDo(pdf: PDFDocument): Promise<Fontes> {
  let fontes = fontesPorDocumento.get(pdf);
  if (!fontes) {
    fontes = Promise.all([
      pdf.embedFont(StandardFonts.Helvetica),
      pdf.embedFont(StandardFonts.HelveticaBold),
      pdf.embedFont(StandardFonts.HelveticaOblique),
      pdf.embedFont(StandardFonts.TimesRoman),
    ]).then(([normal, negrito, italico, serif]) => ({ normal, negrito, italico, serif }));
    fontesPorDocumento.set(pdf, fontes);
  }
  return fontes;
}

/** Acrescenta ao PDF as páginas da cifra (uma, quase sempre). No modo "letra", só o texto. */
export async function desenharCifra(pdf: PDFDocument, cifra: CifraParaPdf): Promise<void> {
  const f = await fontesDo(pdf);
  const letra = cifra.modo === "letra";
  const { musica, tom } = cifraNoTom(cifra.chordpro, cifra.tomOriginal, letra ? null : cifra.tom);
  const linhas = linhasDaCifra(musica, letra ? "letra" : "cifra");
  const dados = {
    titulo: cifra.numero ? `${cifra.numero}. ${cifra.titulo}` : cifra.titulo,
    autores: cifra.autores ?? "",
    tom: letra ? null : tom,
    continuacao: false,
    momento: cifra.momento,
    anotacao: cifra.anotacao,
  };

  // Altura útil da primeira página (abaixo do cabeçalho).
  const util = cabecalho(null, f, dados) - MARGEM_BASE;

  // A letra não diminui: o que não cabe numa coluna vai para duas (se couber, o laço abaixo fica no 12).
  if (cifra.colunas) {
    const m12 = medidas(TAMANHOS[0]);
    if (alturaTotal(diagramar(linhas, f, m12)) > util) {
      desenharEmColunas(pdf, f, dados, diagramar(linhas, f, m12, LARGURA_COLUNA), m12);
      return;
    }
  }

  let m = medidas(TAMANHO_EM_VARIAS_PAGINAS);
  let fileiras: Fileira[] | null = null;
  for (const tamanho of TAMANHOS) {
    const mt = medidas(tamanho);
    const fl = diagramar(linhas, f, mt);
    if (alturaTotal(fl) <= util) {
      m = mt;
      fileiras = fl;
      break;
    }
  }
  fileiras ??= diagramar(linhas, f, m);

  let pagina = pdf.addPage([LARGURA, ALTURA]);
  let y = cabecalho(pagina, f, dados);
  for (const fileira of fileiras) {
    const altura = fileira.altura + (fileira.tipo === "rotulo" ? fileira.antes : 0);
    if (y - altura < MARGEM_BASE) {
      if (fileira.tipo === "espaco") continue;
      pagina = pdf.addPage([LARGURA, ALTURA]);
      y = cabecalho(pagina, f, { ...dados, continuacao: true });
      if (fileira.tipo === "rotulo") fileira.antes = 0;
    }
    desenharFileira(pagina, fileira, y, f, m);
    y -= fileira.tipo === "rotulo" ? fileira.altura + fileira.antes : fileira.altura;
  }
}

// ------------------------------------------------------------------------------------------------
// Duas colunas (`colunas`: o "Uma por folha" da folha, quando a letra de 12pt não cabe numa coluna)
// ------------------------------------------------------------------------------------------------

type DadosDoCabecalho = Parameters<typeof cabecalho>[2];

/** A coluna não começa com espaço. */
function semEspacoNoComeco(fileiras: Fileira[]): Fileira[] {
  let k = 0;
  while (fileiras[k]?.tipo === "espaco") k++;
  return fileiras.slice(k);
}

/** A altura da fileira na coluna: no alto, o rótulo não tem o espaço de antes. */
const alturaNaColuna = (l: Fileira, noAlto: boolean) =>
  noAlto && l.tipo === "rotulo" ? l.altura : alturaDaFileira(l);

const alturaDaColuna = (coluna: Fileira[]) =>
  coluna.reduce((t, l, i) => t + alturaNaColuna(l, i === 0), 0);

/**
 * Cabe nas duas colunas da primeira página? O corte que equilibra as colunas, de preferência entre as
 * estrofes (num espaço ou antes de um rótulo) e, se não der, entre duas linhas quaisquer; a da esquerda fica
 * com o que sobra. Null quando não cabe.
 */
function colunasEquilibradas(fileiras: Fileira[], util: number): [Fileira[], Fileira[]] | null {
  let melhor: { colunas: [Fileira[], Fileira[]]; maior: number; entreEstrofes: boolean } | null = null;
  for (let c = 1; c < fileiras.length; c++) {
    const entreEstrofes = fileiras[c].tipo === "espaco" || fileiras[c].tipo === "rotulo";
    if (melhor?.entreEstrofes && !entreEstrofes) continue;
    const esquerda = fileiras.slice(0, c);
    const direita = semEspacoNoComeco(fileiras.slice(c));
    if (direita.length === 0) continue;
    const [h1, h2] = [alturaDaColuna(esquerda), alturaDaColuna(direita)];
    if (h1 > util || h2 > util) continue;
    const maior = Math.max(h1, h2) + (h2 > h1 ? 0.5 : 0); // no empate, a da esquerda maior
    if (!melhor || (entreEstrofes && !melhor.entreEstrofes) || maior < melhor.maior)
      melhor = { colunas: [esquerda, direita], maior, entreEstrofes };
  }
  return melhor?.colunas ?? null;
}

/** Sem caber numa página: enche as colunas uma depois da outra (duas por página). */
function encherColunas(fileiras: Fileira[], util: (coluna: number) => number): Fileira[][] {
  const colunas: Fileira[][] = [[]];
  let resto = util(0);
  for (const fileira of fileiras) {
    let atual = colunas[colunas.length - 1];
    if (atual.length && alturaNaColuna(fileira, false) > resto) {
      if (fileira.tipo === "espaco") continue;
      atual = [];
      colunas.push(atual);
      resto = util(colunas.length - 1);
    }
    if (!atual.length && fileira.tipo === "espaco") continue;
    atual.push(fileira);
    resto -= alturaNaColuna(fileira, atual.length === 1);
  }
  return colunas;
}

/** A cifra em duas colunas: numa página, equilibradas; com mais, as páginas seguintes com "(continuação)". */
function desenharEmColunas(pdf: PDFDocument, f: Fontes, dados: DadosDoCabecalho, fileiras: Fileira[], m: Medidas) {
  const util = cabecalho(null, f, dados) - MARGEM_BASE;
  const utilDepois = cabecalho(null, f, { ...dados, continuacao: true }) - MARGEM_BASE;
  const colunas =
    colunasEquilibradas(fileiras, util) ?? encherColunas(fileiras, (c) => (c < 2 ? util : utilDepois));

  for (let p = 0; p < colunas.length; p += 2) {
    const pagina = pdf.addPage([LARGURA, ALTURA]);
    const topo = cabecalho(pagina, f, { ...dados, continuacao: p > 0 });
    let maisBaixo = topo;
    colunas.slice(p, p + 2).forEach((coluna, i) => {
      const x = MARGEM_X + i * (LARGURA_COLUNA + INTERVALO_COLUNAS);
      let y = topo;
      coluna.forEach((fileira, j) => {
        const l = j === 0 && fileira.tipo === "rotulo" ? { ...fileira, antes: 0 } : fileira;
        desenharFileira(pagina, l, y, f, m, x);
        y -= alturaDaFileira(l);
      });
      maisBaixo = Math.min(maisBaixo, y);
    });
    // O fio entre as colunas, como no folheto.
    if (colunas[p + 1]) {
      const meio = MARGEM_X + LARGURA_COLUNA + INTERVALO_COLUNAS / 2;
      pagina.drawLine({
        start: { x: meio, y: topo + 4 },
        end: { x: meio, y: maisBaixo },
        thickness: 0.5,
        color: CINZA_CLARO,
      });
    }
  }
}
