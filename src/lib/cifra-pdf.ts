/**
 * Desenha a cifra digitada (ChordPro) em páginas A4 com o pdf-lib, para entrar no PDF unificado do
 * repertório já no tom escolhido. Usa as fontes padrão do PDF (Helvetica), que não precisam ser embutidas.
 *
 * A letra procura caber numa página só (diminui de 12pt até 9pt); se não couber, segue em mais páginas.
 */
import { PageSizes, PDFDocument, PDFFont, PDFPage, rgb, StandardFonts } from "pdf-lib";
import { cifraNoTom, linhasDaCifra, type LinhaDaCifra } from "./cifra-linhas";
import { MARCA_NO_COMECO, MARCA_NO_FIM } from "./cifras";

export type CifraParaPdf = {
  titulo: string;
  /** "Letra: A · Melodia: B" (opcional). */
  autores?: string | null;
  chordpro: string;
  tomOriginal?: string | null;
  /** Tom em que a cifra deve sair; vazio = o original. */
  tom?: string | null;
};

const [LARGURA, ALTURA] = PageSizes.A4;
const MARGEM_X = 48;
const MARGEM_TOPO = 46;
const MARGEM_BASE = 42;
const LARGURA_UTIL = LARGURA - 2 * MARGEM_X;
const RECUO_REFRAO = 11;
const TAMANHOS = [12, 11.5, 11, 10.5, 10, 9.5, 9];
const TAMANHO_EM_VARIAS_PAGINAS = 10.5;

const PRETO = rgb(0, 0, 0);
const CINZA = rgb(0.38, 0.38, 0.38);
const CINZA_CLARO = rgb(0.7, 0.7, 0.7);

type Fontes = { normal: PDFFont; negrito: PDFFont };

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

function limpar(texto: string, fonte: PDFFont): string {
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

// ------------------------------------------------------------------------------------------------
// Diagramação: cada linha da cifra vira uma ou mais "fileiras" (a linha quebra quando não cabe)
// ------------------------------------------------------------------------------------------------

/** `negrito`: a marca dos livros de canto ("1.", "R."), como na tela. */
type Pedaco = { acorde: string; texto: string; x: number; negrito: boolean };
type Fileira =
  | { tipo: "rotulo"; texto: string; altura: number; antes: number }
  | { tipo: "espaco"; altura: number }
  | { tipo: "texto"; pedacos: Pedaco[]; comAcordes: boolean; refrao: boolean; altura: number };

type Medidas = {
  tamanho: number;
  tamanhoAcorde: number;
  alturaLetra: number;
  alturaAcorde: number;
};

function medidas(tamanho: number): Medidas {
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

function diagramar(linhas: LinhaDaCifra[], f: Fontes, m: Medidas): Fileira[] {
  const fileiras: Fileira[] = [];
  const larguraLetra = (t: string, negrito = false) =>
    (negrito ? f.negrito : f.normal).widthOfTextAtSize(t, m.tamanho);
  const larguraAcorde = (t: string) => f.negrito.widthOfTextAtSize(t, m.tamanhoAcorde);
  const folga = m.tamanho * 0.35;

  for (const linha of linhas) {
    if (linha.tipo === "rotulo") {
      fileiras.push({
        tipo: "rotulo",
        texto: limpar(linha.texto.toUpperCase(), f.negrito),
        altura: m.tamanho * 1.2,
        antes: fileiras.length ? m.tamanho * 0.45 : 0,
      });
      continue;
    }
    if (linha.tipo === "espaco") {
      fileiras.push({ tipo: "espaco", altura: m.tamanho * 0.6 });
      continue;
    }

    const largura = LARGURA_UTIL - (linha.refrao ? RECUO_REFRAO : 0);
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
    for (const a of atomos) {
      if (atual.length && x + a.largura > largura && a.quebraAntes) fechar();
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

const alturaTotal = (fileiras: Fileira[]) =>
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

/** Desenha o cabeçalho e devolve o y onde o corpo começa (sem página: só mede). */
function cabecalho(
  pagina: PDFPage | null,
  f: Fontes,
  dados: { titulo: string; autores: string; tom: string | null; continuacao: boolean },
): number {
  let y = ALTURA - MARGEM_TOPO;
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
  y -= 8;
  pagina?.drawLine({
    start: { x: MARGEM_X, y },
    end: { x: LARGURA - MARGEM_X, y },
    thickness: 0.6,
    color: CINZA_CLARO,
  });
  return y - 12;
}

function desenharFileira(pagina: PDFPage, fileira: Fileira, topo: number, f: Fontes, m: Medidas) {
  if (fileira.tipo === "espaco") return;
  if (fileira.tipo === "rotulo") {
    pagina.drawText(fileira.texto, {
      x: MARGEM_X,
      y: topo - fileira.antes - m.tamanho * 0.85,
      size: m.tamanho * 0.8,
      font: f.negrito,
      color: CINZA,
    });
    return;
  }
  const x0 = MARGEM_X + (fileira.refrao ? RECUO_REFRAO : 0);
  if (fileira.refrao) {
    pagina.drawLine({
      start: { x: MARGEM_X + 2, y: topo - 1 },
      end: { x: MARGEM_X + 2, y: topo - fileira.altura + 2 },
      thickness: 1.6,
      color: CINZA_CLARO,
    });
  }
  const yAcorde = topo - m.tamanhoAcorde;
  const yLetra = topo - (fileira.comAcordes ? m.alturaAcorde : 0) - m.tamanho;
  for (const p of fileira.pedacos) {
    if (p.acorde) {
      pagina.drawText(p.acorde, { x: x0 + p.x, y: yAcorde, size: m.tamanhoAcorde, font: f.negrito, color: PRETO });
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

function fontesDo(pdf: PDFDocument): Promise<Fontes> {
  let fontes = fontesPorDocumento.get(pdf);
  if (!fontes) {
    fontes = Promise.all([
      pdf.embedFont(StandardFonts.Helvetica),
      pdf.embedFont(StandardFonts.HelveticaBold),
    ]).then(([normal, negrito]) => ({ normal, negrito }));
    fontesPorDocumento.set(pdf, fontes);
  }
  return fontes;
}

/** Acrescenta ao PDF as páginas da cifra (uma, quase sempre). */
export async function desenharCifra(pdf: PDFDocument, cifra: CifraParaPdf): Promise<void> {
  const f = await fontesDo(pdf);
  const { musica, tom } = cifraNoTom(cifra.chordpro, cifra.tomOriginal, cifra.tom);
  const linhas = linhasDaCifra(musica, "cifra");
  const dados = { titulo: cifra.titulo, autores: cifra.autores ?? "", tom, continuacao: false };

  // Altura útil da primeira página (abaixo do cabeçalho).
  const util = cabecalho(null, f, dados) - MARGEM_BASE;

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
