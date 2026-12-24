/**
 * O PDF do repertório com as opções da folha "Gerar PDF" (components/gerar-pdf.tsx): A4 ou celular,
 * folheto (A4: duas colunas, como os folhetos de igreja; celular: uma página por momento) ou uma música
 * por folha, a numeração, o "Ouvir" (celular) e o título e o subtítulo.
 *
 * Cada canto chega com o conteúdo já escolhido pelo app (lib/folha-pdf.ts: a letra, a cifra no tom, o PDF
 * da cifra ou da partitura, ou nada: só o título). O texto é desenhado com as fontes padrão do PDF, como a
 * cifra (lib/cifra-pdf.ts, de onde vem a quebra das linhas). No folheto A4, o canto que vem de um PDF fica
 * no lugar com o título e "Partitura na página N", e as páginas do arquivo vão para o fim (sem páginas
 * pela metade); nas outras formas, elas ficam no lugar do canto.
 */
import {
  PageSizes,
  PDFDocument,
  PDFEmbeddedPage,
  PDFPage,
  PDFString,
  rgb,
  type PDFFont,
  type RGB,
} from "pdf-lib";
import { cifraNoTom, linhasDaCifra } from "./cifra-linhas";
import {
  alturaDaFaixaDaAnotacao,
  alturaDaFileira,
  COR_DA_ANOTACAO,
  desenharCifra,
  desenharFaixaDaAnotacao,
  desenharFileira,
  diagramar,
  fontesDo,
  limpar,
  medidas,
  quebrar,
  type Fileira,
  type Fontes,
  type Medidas,
} from "./cifra-pdf";

// ------------------------------------------------------------------------------------------------
// Tipos
// ------------------------------------------------------------------------------------------------

/** As cores litúrgicas no papel (mais escuras que as da tela, para o texto branco nas faixas). */
export const CORES_DO_PDF = {
  roxo: rgb(0x5b / 255, 0x3a / 255, 0x76 / 255),
  rosa: rgb(0xb4 / 255, 0x4a / 255, 0x72 / 255),
  verde: rgb(0x2f / 255, 0x6b / 255, 0x4f / 255),
  vermelho: rgb(0xa3 / 255, 0x31 / 255, 0x2f / 255),
  dourado: rgb(0x85 / 255, 0x67 / 255, 0x1f / 255),
  azul: rgb(0x00 / 255, 0x24 / 255, 0x49 / 255),
} as const;
export type CorDoPdf = keyof typeof CORES_DO_PDF;

export type OpcoesDoPdf = {
  papel: "a4" | "celular";
  jeito: "folheto" | "uma";
  numerar: boolean;
  /** O botão "Ouvir" (só no celular), que abre o vídeo da música. */
  ouvir: boolean;
  /** O tamanho da letra no A4 em colunas, em pontos (a rota confere: 9 a 14). */
  tamanhoLetra: number;
  titulo: string;
  subtitulo: string;
  /** A linha pequena em cima do título, na capa do celular ("Repertório do tempo"). */
  chamada: string;
  cor: CorDoPdf;
};

export type ConteudoDoCanto =
  | { tipo: "texto"; modo: "cifra" | "letra"; chordpro: string; tomOriginal: string | null; tom: string | null }
  /** O PDF baixado do Storage (nulo: o download falhou). */
  | { tipo: "pdf"; formato: "cifra" | "partitura"; fonte: PDFDocument | null }
  | { tipo: "nada" };

export type CantoDoPdf = {
  momento: string;
  titulo: string;
  autores: string | null;
  youtube: string | null;
  /** O recado para quem toca (021): em laranja, embaixo do título ou no alto da partitura. */
  anotacao: string | null;
  conteudo: ConteudoDoCanto;
};

// ------------------------------------------------------------------------------------------------
// Utilidades
// ------------------------------------------------------------------------------------------------

const PRETO = rgb(0.11, 0.11, 0.13);
const CINZA = rgb(0.4, 0.4, 0.42);
const CINZA_CLARO = rgb(0.82, 0.82, 0.84);
const BRANCO = rgb(1, 1, 1);

/** A cor misturada com o branco (`t`: quanto da cor fica). */
const clarear = (c: RGB, t: number) => rgb(c.red * t + (1 - t), c.green * t + (1 - t), c.blue * t + (1 - t));

/** Retângulo de cantos redondos com o topo em `yTopo`. */
function retangulo(
  pagina: PDFPage,
  x: number,
  yTopo: number,
  largura: number,
  altura: number,
  raio: number,
  cor: RGB,
  opacidade = 1,
) {
  const r = Math.min(raio, largura / 2, altura / 2);
  const w = largura;
  const h = altura;
  const caminho = `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`;
  pagina.drawSvgPath(caminho, { x, y: yTopo, color: cor, opacity: opacidade, borderWidth: 0 });
}

/** O triângulo do "Ouvir" (▶) ou do "Início" (▲): as fontes padrão não têm esses símbolos. */
function triangulo(pagina: PDFPage, x: number, yMeio: number, tamanho: number, cor: RGB, paraCima = false) {
  const t = tamanho;
  const caminho = paraCima ? `M 0 ${t} L ${t / 2} 0 L ${t} ${t} Z` : `M 0 0 L ${t} ${t / 2} L 0 ${t} Z`;
  pagina.drawSvgPath(caminho, { x, y: yMeio + t / 2, color: cor, borderWidth: 0 });
}

type Link = { pagina: PDFPage; x: number; y: number; w: number; h: number } & (
  | { uri: string }
  | { alvo: number }
);

/** Cria os links no fim, quando todas as páginas já existem (o destino interno é uma delas). */
function criarLinks(pdf: PDFDocument, links: Link[]) {
  for (const l of links) {
    const acao =
      "uri" in l
        ? { A: { Type: "Action", S: "URI", URI: PDFString.of(l.uri) } }
        : { Dest: [pdf.getPage(Math.min(l.alvo, pdf.getPageCount() - 1)).ref, "Fit"] };
    const anotacao = pdf.context.obj({
      Type: "Annot",
      Subtype: "Link",
      Rect: [l.x, l.y, l.x + l.w, l.y + l.h],
      Border: [0, 0, 0],
      ...acao,
    });
    l.pagina.node.addAnnot(pdf.context.register(anotacao));
  }
}

const [A4_LARGURA, A4_ALTURA] = PageSizes.A4;

/** Desenha uma página já embutida, escalada e centralizada em A4, embaixo da `faixa` livre no alto (em pontos). */
function desenharA4(pdf: PDFDocument, pagina: PDFEmbeddedPage, faixa: number) {
  const { width: w, height: h } = pagina.size();
  const nova = pdf.addPage([A4_LARGURA, A4_ALTURA]);
  const altura = A4_ALTURA - faixa;
  const escala = Math.min(A4_LARGURA / w, altura / h);
  nova.drawPage(pagina, {
    x: (A4_LARGURA - w * escala) / 2,
    y: (altura - h * escala) / 2,
    width: w * escala,
    height: h * escala,
  });
}

/**
 * Acrescenta as páginas de um PDF, normalizadas para A4. Tenta embutir o documento inteiro de uma vez;
 * se falhar (uma página problemática), segue página a página, copiando a que não embute. Com a `anotacao`, a
 * primeira página diminui um pouco e o recado vai na faixa do alto, sem cobrir nada do arquivo.
 */
export async function anexarComoA4(pdf: PDFDocument, fonte: PDFDocument, anotacao: string | null = null) {
  const f = anotacao ? await fontesDo(pdf) : null;
  const faixa = f && anotacao ? alturaDaFaixaDaAnotacao(f, anotacao) : 0;
  const primeira = pdf.getPageCount();
  await anexarPaginas(pdf, fonte, faixa);
  if (f && anotacao && pdf.getPageCount() > primeira) desenharFaixaDaAnotacao(pdf.getPage(primeira), f, anotacao);
}

/** `faixa`: o espaço livre no alto da primeira página. */
async function anexarPaginas(pdf: PDFDocument, fonte: PDFDocument, faixa: number) {
  const paginas = fonte.getPages();
  let embutidas: PDFEmbeddedPage[] | null = null;
  try {
    embutidas = await pdf.embedPages(paginas);
  } catch {
    embutidas = null;
  }
  if (embutidas) {
    embutidas.forEach((p, i) => desenharA4(pdf, p, i === 0 ? faixa : 0));
    return;
  }
  for (const i of fonte.getPageIndices()) {
    const livre = i === 0 ? faixa : 0;
    try {
      const [p] = await pdf.embedPages([paginas[i]]);
      desenharA4(pdf, p, livre);
    } catch {
      const [copia] = await pdf.copyPages(fonte, [i]);
      const { width: w, height: h } = copia.getSize();
      if (livre || Math.abs(w - A4_LARGURA) > 1 || Math.abs(h - A4_ALTURA) > 1) {
        const altura = A4_ALTURA - livre;
        const escala = Math.min(A4_LARGURA / w, altura / h);
        copia.setSize(A4_LARGURA, A4_ALTURA);
        copia.scaleContent(escala, escala);
        copia.translateContent((A4_LARGURA - w * escala) / 2, (altura - h * escala) / 2);
      }
      pdf.addPage(copia);
    }
  }
}

/** As páginas de um PDF na largura do celular (a altura acompanha a proporção da página). */
async function anexarNaLargura(pdf: PDFDocument, fonte: PDFDocument, largura: number) {
  let embutidas: PDFEmbeddedPage[];
  try {
    embutidas = await pdf.embedPages(fonte.getPages());
  } catch {
    // O caminho que não falha: A4 (a página fica maior que a do celular, mas entra).
    await anexarComoA4(pdf, fonte);
    return;
  }
  for (const p of embutidas) {
    const { width: w, height: h } = p.size();
    const altura = (h * largura) / w;
    pdf.addPage([largura, altura]).drawPage(p, { x: 0, y: 0, width: largura, height: altura });
  }
}

const paginasDoPdf = (c: CantoDoPdf) =>
  c.conteudo.tipo === "pdf" && c.conteudo.fonte ? c.conteudo.fonte.getPageCount() : 0;

const rotuloDoPdf = (c: CantoDoPdf, pagina: number) =>
  `${c.conteudo.tipo === "pdf" && c.conteudo.formato === "cifra" ? "Cifra" : "Partitura"} na página ${pagina}`;

const SEM_LETRA = "Sem letra cadastrada";
const PDF_INDISPONIVEL = "O PDF não pôde ser baixado";

/** Os rótulos das seções ("Refrão"): no folheto, o refrão já se vê pela barra do lado. */
const SECOES = new Set(["refrão", "estrofe", "ponte"]);

/** As fileiras do texto (letra ou cifra no tom) numa largura, sem os rótulos das seções. */
function fileirasDo(c: CantoDoPdf, f: Fontes, m: Medidas, largura: number): Fileira[] {
  if (c.conteudo.tipo !== "texto") return [];
  const { modo, chordpro, tomOriginal, tom } = c.conteudo;
  const { musica } = cifraNoTom(chordpro, tomOriginal, modo === "letra" ? null : tom);
  const linhas = linhasDaCifra(musica, modo).filter(
    (l) => !(l.tipo === "rotulo" && SECOES.has(l.texto.trim().toLowerCase())),
  );
  // Sem o rótulo, não sobra espaço no começo.
  while (linhas[0]?.tipo === "espaco") linhas.shift();
  return diagramar(linhas, f, m, largura);
}

/** Os grupos de cantos seguidos do mesmo momento (o momento que volta mais tarde é outro grupo). */
function grupos(cantos: CantoDoPdf[]): { momento: string; itens: { canto: CantoDoPdf; n: number }[] }[] {
  const saida: { momento: string; itens: { canto: CantoDoPdf; n: number }[] }[] = [];
  cantos.forEach((canto, i) => {
    const ultimo = saida[saida.length - 1];
    if (ultimo && ultimo.momento === canto.momento) ultimo.itens.push({ canto, n: i + 1 });
    else saida.push({ momento: canto.momento, itens: [{ canto, n: i + 1 }] });
  });
  return saida;
}

/** O rodapé das páginas desenhadas aqui (as dos PDFs anexados ficam como vieram). */
function rodapes(pdf: PDFDocument, f: Fontes, nossas: PDFPage[], texto: string) {
  const total = pdf.getPageCount();
  const paginas = pdf.getPages();
  for (const pagina of nossas) {
    const n = paginas.indexOf(pagina) + 1;
    const { width } = pagina.getSize();
    const esquerda = limpar(texto, f.normal);
    pagina.drawText(esquerda, { x: 40, y: 22, size: 7.5, font: f.normal, color: CINZA, maxWidth: width - 140 });
    const direita = `${n} / ${total}`;
    pagina.drawText(direita, {
      x: width - 40 - f.normal.widthOfTextAtSize(direita, 7.5),
      y: 22,
      size: 7.5,
      font: f.normal,
      color: CINZA,
    });
  }
}

// ------------------------------------------------------------------------------------------------
// A4, uma música por folha (o PDF de sempre, com o momento e o número)
// ------------------------------------------------------------------------------------------------

async function a4UmaPorFolha(pdf: PDFDocument, f: Fontes, cantos: CantoDoPdf[], op: OpcoesDoPdf) {
  const nossas: PDFPage[] = [];
  for (const [i, c] of cantos.entries()) {
    const antes = pdf.getPageCount();
    if (c.conteudo.tipo === "pdf") {
      if (c.conteudo.fonte) {
        await anexarComoA4(pdf, c.conteudo.fonte, c.anotacao);
        continue;
      }
    }
    const texto = c.conteudo.tipo === "texto" ? c.conteudo : null;
    await desenharCifra(pdf, {
      titulo: c.titulo,
      autores: c.autores,
      anotacao: c.anotacao,
      // Sem texto, a página diz por quê (o comentário vira o rótulo cinza da cifra).
      chordpro: texto?.chordpro ?? `{c: ${c.conteudo.tipo === "pdf" ? PDF_INDISPONIVEL : SEM_LETRA}}`,
      tomOriginal: texto?.tomOriginal ?? null,
      tom: texto?.tom ?? null,
      modo: texto?.modo ?? "letra",
      momento: c.momento,
      numero: op.numerar ? i + 1 : null,
      // A letra fica em 12pt: o que não cabe numa coluna vai para duas (não diminui, como no PDF de antes).
      colunas: true,
    });
    nossas.push(...pdf.getPages().slice(antes));
  }
  const rodape = [op.titulo, op.subtitulo].map((t) => t.trim()).filter(Boolean).join(" · ");
  rodapes(pdf, f, nossas, rodape);
}

// ------------------------------------------------------------------------------------------------
// A4, folheto em duas colunas
// ------------------------------------------------------------------------------------------------

const A4 = {
  margemX: 40,
  topo: 40,
  base: 44,
  intervalo: 24,
};

/**
 * Os tamanhos do folheto para a letra escolhida na folha. O desenho foi feito com a letra de 10 pt: o título
 * do canto fica meio ponto maior que a letra, os autores 2 pontos menores, e o resto (o momento, os espaços,
 * o "Partitura na página N") cresce na mesma proporção.
 */
function tamanhosDoFolheto(letra: number) {
  return { letra, titulo: letra + 0.5, autores: letra - 2, escala: letra / 10 };
}
const LARGURA_COLUNA = (A4_LARGURA - 2 * A4.margemX - A4.intervalo) / 2;

type PecaA4 =
  | { tipo: "momento"; texto: string; altura: number; antes: number }
  | { tipo: "titulo"; texto: string; numero: string; altura: number }
  | { tipo: "autores"; texto: string; altura: number }
  | { tipo: "anotacao"; texto: string; altura: number }
  | { tipo: "fileira"; fileira: Fileira; altura: number }
  | { tipo: "pdf"; indice: number; altura: number }
  | { tipo: "aviso"; texto: string; altura: number }
  | { tipo: "fim"; altura: number };

async function a4Folheto(pdf: PDFDocument, f: Fontes, cantos: CantoDoPdf[], op: OpcoesDoPdf) {
  const cor = CORES_DO_PDF[op.cor];
  const t = tamanhosDoFolheto(op.tamanhoLetra);
  const e = t.escala;
  const m = medidas(t.letra);

  // 1. As peças de cada canto: a cabeça (o momento, o título e os autores) e o corpo.
  type Bloco = { cabeca: PecaA4[]; corpo: PecaA4[] };
  const blocos: Bloco[] = [];
  for (const g of grupos(cantos)) {
    g.itens.forEach(({ canto: c, n }, i) => {
      const cabeca: PecaA4[] = [];
      if (i === 0)
        cabeca.push({
          tipo: "momento",
          texto: limpar(g.momento.toUpperCase(), f.negrito),
          altura: 15 * e,
          antes: 6 * e,
        });
      const numero = op.numerar ? `${n}. ` : "";
      const larguraNumero = f.negrito.widthOfTextAtSize(numero, t.titulo);
      quebrar(limpar(c.titulo, f.negrito), f.negrito, t.titulo, LARGURA_COLUNA - larguraNumero).forEach(
        (texto, j) => cabeca.push({ tipo: "titulo", texto, numero: j === 0 ? numero : "", altura: t.titulo * 1.24 }),
      );
      if (c.autores?.trim())
        quebrar(limpar(c.autores, f.italico), f.italico, t.autores, LARGURA_COLUNA).forEach((texto) =>
          cabeca.push({ tipo: "autores", texto, altura: t.autores * 1.31 }),
        );
      if (c.anotacao)
        quebrar(limpar(c.anotacao, f.negrito), f.negrito, t.letra, LARGURA_COLUNA).forEach((texto) =>
          cabeca.push({ tipo: "anotacao", texto, altura: t.letra * 1.28 }),
        );
      cabeca.push({ tipo: "fim", altura: 4 * e });
      const corpo: PecaA4[] =
        c.conteudo.tipo === "texto"
          ? fileirasDo(c, f, m, LARGURA_COLUNA).map((fileira) => ({
              tipo: "fileira" as const,
              fileira,
              altura: alturaDaFileira(fileira),
            }))
          : c.conteudo.tipo === "pdf" && c.conteudo.fonte
            ? [{ tipo: "pdf" as const, indice: n - 1, altura: 15 * e }]
            : [
                {
                  tipo: "aviso" as const,
                  texto: c.conteudo.tipo === "pdf" ? PDF_INDISPONIVEL : SEM_LETRA,
                  altura: 12 * e,
                },
              ];
      corpo.push({ tipo: "fim", altura: 12 * e });
      blocos.push({ cabeca, corpo });
    });
  }

  // 2. A distribuição nas colunas (o título nunca fica sozinho no pé da coluna).
  const temSubtitulo = Boolean(op.subtitulo.trim());
  const alturaCabecalho = 26 + (temSubtitulo ? 15 : 0) + 18;
  type Colocada = { pagina: number; coluna: number; topo: number; peca: PecaA4 };
  const colocadas: Colocada[] = [];
  let pagina = 0;
  let coluna = 0;
  const topoDaColuna = () => A4_ALTURA - A4.topo - (pagina === 0 ? alturaCabecalho : 0);
  let y = topoDaColuna();
  let vazia = true;
  const proximaColuna = () => {
    coluna++;
    if (coluna > 1) {
      coluna = 0;
      pagina++;
    }
    y = topoDaColuna();
    vazia = true;
  };
  const colocar = (peca: PecaA4) => {
    // No alto da coluna, o espaço antes do momento e o fim do canto anterior não ocupam lugar.
    if (vazia && peca.tipo === "fim") return;
    if (vazia && peca.tipo === "fileira" && peca.fileira.tipo === "espaco") return;
    const antes = peca.tipo === "momento" && !vazia ? peca.antes : 0;
    colocadas.push({ pagina, coluna, topo: y - antes, peca });
    y -= peca.altura + antes;
    vazia = false;
  };
  for (const b of blocos) {
    const juntos = [...b.cabeca, ...b.corpo.slice(0, 2)].reduce((t, p) => t + p.altura, 0) + 6;
    if (!vazia && y - juntos < A4.base) proximaColuna();
    b.cabeca.forEach(colocar);
    for (const peca of b.corpo) {
      if (!vazia && y - peca.altura < A4.base && peca.tipo !== "fim") proximaColuna();
      colocar(peca);
    }
  }
  const paginasDeColunas = pagina + 1;

  // 3. Onde cada PDF começa: depois das páginas das colunas, na ordem dos cantos.
  const inicioDoPdf = new Map<number, number>();
  let proxima = paginasDeColunas + 1;
  cantos.forEach((c, i) => {
    const n = paginasDoPdf(c);
    if (n) {
      inicioDoPdf.set(i, proxima);
      proxima += n;
    }
  });

  // 4. O desenho.
  const paginas = Array.from({ length: paginasDeColunas }, () => pdf.addPage([A4_LARGURA, A4_ALTURA]));
  const links: Link[] = [];
  const p0 = paginas[0];
  let yc = A4_ALTURA - A4.topo - 22;
  p0.drawText(limpar(op.titulo || "Repertório", f.serif), {
    x: A4.margemX,
    y: yc,
    size: 22,
    font: f.serif,
    color: PRETO,
    maxWidth: A4_LARGURA - 2 * A4.margemX,
  });
  if (temSubtitulo) {
    yc -= 15;
    p0.drawText(limpar(op.subtitulo, f.normal), { x: A4.margemX, y: yc, size: 9.5, font: f.normal, color: CINZA });
  }
  yc -= 9;
  p0.drawLine({
    start: { x: A4.margemX, y: yc },
    end: { x: A4_LARGURA - A4.margemX, y: yc },
    thickness: 1.4,
    color: cor,
  });

  for (const [i, pg] of paginas.entries()) {
    const topo = A4_ALTURA - A4.topo - (i === 0 ? alturaCabecalho : 0);
    const meio = A4.margemX + LARGURA_COLUNA + A4.intervalo / 2;
    pg.drawLine({ start: { x: meio, y: topo }, end: { x: meio, y: A4.base }, thickness: 0.5, color: CINZA_CLARO });
  }

  for (const { pagina: pi, coluna: ci, topo, peca } of colocadas) {
    const pg = paginas[pi];
    const x = A4.margemX + ci * (LARGURA_COLUNA + A4.intervalo);
    switch (peca.tipo) {
      case "momento":
        pg.drawText(peca.texto, { x, y: topo - 8.5 * e, size: 8 * e, font: f.negrito, color: cor });
        pg.drawLine({
          start: { x, y: topo - 11.5 * e },
          end: { x: x + LARGURA_COLUNA, y: topo - 11.5 * e },
          thickness: 0.6,
          color: clarear(cor, 0.35),
        });
        break;
      case "titulo": {
        const w = peca.numero ? f.negrito.widthOfTextAtSize(peca.numero, t.titulo) : 0;
        const yTitulo = topo - t.titulo * 0.95;
        if (peca.numero) pg.drawText(peca.numero, { x, y: yTitulo, size: t.titulo, font: f.negrito, color: cor });
        pg.drawText(peca.texto, { x: x + w, y: yTitulo, size: t.titulo, font: f.negrito, color: PRETO });
        break;
      }
      case "autores":
        pg.drawText(peca.texto, { x, y: topo - t.autores, size: t.autores, font: f.italico, color: CINZA });
        break;
      case "anotacao":
        pg.drawText(peca.texto, { x, y: topo - t.letra, size: t.letra, font: f.negrito, color: COR_DA_ANOTACAO });
        break;
      case "fileira":
        desenharFileira(pg, peca.fileira, topo, f, m, x, cor, cor);
        break;
      case "aviso":
        pg.drawText(peca.texto, { x, y: topo - 9 * e, size: 8.5 * e, font: f.italico, color: CINZA });
        break;
      case "pdf": {
        const c = cantos[peca.indice];
        const texto = rotuloDoPdf(c, inicioDoPdf.get(peca.indice) ?? 0);
        const w = f.negrito.widthOfTextAtSize(texto, 8.5 * e) + 14 * e;
        const h = 13 * e;
        retangulo(pg, x, topo - 1, w, h, h / 2, clarear(cor, 0.12));
        pg.drawText(texto, { x: x + 7 * e, y: topo - 10 * e, size: 8.5 * e, font: f.negrito, color: cor });
        links.push({ pagina: pg, x, y: topo - 1 - h, w, h, alvo: (inicioDoPdf.get(peca.indice) ?? 1) - 1 });
        break;
      }
    }
  }

  // 5. Os PDFs, no fim; depois, o rodapé e os links.
  for (const c of cantos)
    if (c.conteudo.tipo === "pdf" && c.conteudo.fonte) await anexarComoA4(pdf, c.conteudo.fonte, c.anotacao);
  rodapes(pdf, f, paginas, op.titulo || "Repertório");
  criarLinks(pdf, links);
}

// ------------------------------------------------------------------------------------------------
// Celular: a capa com o "Ir para" e uma página por momento (ou por canto), cada uma na altura dela
// ------------------------------------------------------------------------------------------------

const CEL = {
  largura: 360,
  margem: 16,
  pad: 12,
  tamanhoLetra: 12.5,
  tamanhoTitulo: 13.5,
  tamanhoAutores: 9.5,
  tamanhoAnotacao: 12,
};
const CEL_UTIL = CEL.largura - 2 * CEL.margem;

/** Uma página do celular: primeiro mede, depois desenha (a altura da página é a do conteúdo). */
type Desenho = (pagina: PDFPage, topo: number) => void;
type PaginaCel = {
  pecas: { altura: number; desenhar: Desenho }[];
  /** Os PDFs deste momento (ou canto), logo depois da página. */
  anexos: CantoDoPdf[];
  atalho: string | null;
};

async function celular(pdf: PDFDocument, f: Fontes, cantos: CantoDoPdf[], op: OpcoesDoPdf) {
  const cor = CORES_DO_PDF[op.cor];
  const m = medidas(CEL.tamanhoLetra);
  const links: Link[] = [];
  const larguraCartao = CEL_UTIL;
  const larguraTexto = larguraCartao - 2 * CEL.pad;

  // Onde cada página e cada PDF vão cair (a capa é a página 1): conta antes de desenhar.
  const paginasCel: PaginaCel[] = [];
  const indiceDoCanto = new Map<CantoDoPdf, number>();
  cantos.forEach((c, i) => indiceDoCanto.set(c, i));

  /** A faixa colorida do alto da página, com o "Início" (volta à capa). */
  const faixa = (rotulo: string | null, nome: string): { altura: number; desenhar: Desenho } => {
    const larguraInicio = f.negrito.widthOfTextAtSize("Início", 9.5) + 26;
    const linhas = quebrar(limpar(nome, f.serif), f.serif, 18, larguraCartao - 28 - larguraInicio - 8);
    const alturaRotulo = rotulo ? 13 : 0;
    const altura = 24 + alturaRotulo + linhas.length * 21;
    return {
      altura: altura + 10,
      desenhar: (pg, topo) => {
        retangulo(pg, CEL.margem, topo, larguraCartao, altura, 11, cor);
        let y = topo - 14;
        if (rotulo) {
          pg.drawText(limpar(rotulo.toUpperCase(), f.negrito), {
            x: CEL.margem + 14,
            y: y - 7,
            size: 8,
            font: f.negrito,
            color: BRANCO,
            opacity: 0.85,
          });
          y -= alturaRotulo;
        }
        for (const l of linhas) {
          pg.drawText(l, { x: CEL.margem + 14, y: y - 15, size: 18, font: f.serif, color: BRANCO });
          y -= 21;
        }
        const xi = CEL.margem + larguraCartao - 12 - larguraInicio;
        const yi = topo - altura / 2;
        retangulo(pg, xi, yi + 11, larguraInicio, 22, 11, BRANCO, 0.2);
        triangulo(pg, xi + 9, yi, 6, BRANCO, true);
        pg.drawText("Início", { x: xi + 19, y: yi - 3.3, size: 9.5, font: f.negrito, color: BRANCO });
        links.push({ pagina: pg, x: xi, y: yi - 11, w: larguraInicio, h: 22, alvo: 0 });
      },
    };
  };

  /** O cartão do canto: o título (se não está na faixa), os autores, o "Ouvir" e a letra. */
  const cartao = (c: CantoDoPdf, n: number, comTitulo: boolean, alvoDoPdf: () => number) => {
    const ouvir = op.ouvir && c.youtube ? c.youtube : null;
    const larguraOuvir = ouvir ? f.negrito.widthOfTextAtSize("Ouvir", 10) + 30 : 0;
    const numero = op.numerar ? `${n}. ` : "";
    const larguraNumero = f.negrito.widthOfTextAtSize(numero, CEL.tamanhoTitulo);
    const titulo = comTitulo
      ? quebrar(
          limpar(c.titulo, f.negrito),
          f.negrito,
          CEL.tamanhoTitulo,
          larguraTexto - larguraNumero - (ouvir ? larguraOuvir + 8 : 0),
        )
      : [];
    const autores = c.autores?.trim()
      ? quebrar(limpar(c.autores, f.italico), f.italico, CEL.tamanhoAutores, larguraTexto - (comTitulo || !ouvir ? 0 : larguraOuvir + 8))
      : [];
    const anotacao = c.anotacao
      ? quebrar(limpar(c.anotacao, f.negrito), f.negrito, CEL.tamanhoAnotacao, larguraTexto)
      : [];
    const alturaAnotacao = anotacao.length ? anotacao.length * 15 + 3 : 0;
    const fileiras = fileirasDo(c, f, m, larguraTexto);
    const corpo =
      c.conteudo.tipo === "texto"
        ? fileiras.reduce((t, l) => t + alturaDaFileira(l), 0)
        : 18;
    const alturaTopo = Math.max(titulo.length * 17 + autores.length * 12.5, ouvir ? 24 : 0);
    const altura = CEL.pad + alturaTopo + alturaAnotacao + 6 + corpo + CEL.pad;
    return {
      altura: altura + 9,
      desenhar: (pg: PDFPage, topo: number) => {
        retangulo(pg, CEL.margem, topo, larguraCartao, altura, 10, clarear(cor, 0.08));
        const x = CEL.margem + CEL.pad;
        let y = topo - CEL.pad;
        titulo.forEach((l, j) => {
          const w = j === 0 && numero ? larguraNumero : 0;
          if (j === 0 && numero)
            pg.drawText(numero, { x, y: y - 12, size: CEL.tamanhoTitulo, font: f.negrito, color: cor });
          pg.drawText(l, { x: x + (j === 0 ? w : larguraNumero), y: y - 12, size: CEL.tamanhoTitulo, font: f.negrito, color: PRETO });
          y -= 17;
        });
        for (const l of autores) {
          pg.drawText(l, { x, y: y - 9.5, size: CEL.tamanhoAutores, font: f.italico, color: CINZA });
          y -= 12.5;
        }
        if (ouvir) {
          const xo = CEL.margem + larguraCartao - CEL.pad - larguraOuvir;
          const yo = topo - CEL.pad;
          retangulo(pg, xo, yo, larguraOuvir, 24, 12, cor);
          triangulo(pg, xo + 11, yo - 12, 8, BRANCO);
          pg.drawText("Ouvir", { x: xo + 23, y: yo - 15.5, size: 10, font: f.negrito, color: BRANCO });
          links.push({ pagina: pg, x: xo, y: yo - 24, w: larguraOuvir, h: 24, uri: ouvir });
        }
        // Embaixo do título, dos autores e do "Ouvir", na largura toda.
        anotacao.forEach((l, j) =>
          pg.drawText(l, {
            x,
            y: topo - CEL.pad - alturaTopo - 13 - j * 15,
            size: CEL.tamanhoAnotacao,
            font: f.negrito,
            color: COR_DA_ANOTACAO,
          }),
        );
        y = topo - CEL.pad - alturaTopo - alturaAnotacao - 6;
        if (c.conteudo.tipo === "texto") {
          for (const fileira of fileiras) {
            desenharFileira(pg, fileira, y, f, m, x, cor, cor);
            y -= alturaDaFileira(fileira);
          }
        } else if (c.conteudo.tipo === "pdf" && c.conteudo.fonte) {
          const alvo = alvoDoPdf();
          const texto = rotuloDoPdf(c, alvo + 1);
          const w = f.negrito.widthOfTextAtSize(texto, 10) + 18;
          retangulo(pg, x, y, w, 18, 9, BRANCO);
          pg.drawText(texto, { x: x + 9, y: y - 12.5, size: 10, font: f.negrito, color: cor });
          links.push({ pagina: pg, x, y: y - 18, w, h: 18, alvo });
        } else {
          const aviso = c.conteudo.tipo === "pdf" ? PDF_INDISPONIVEL : SEM_LETRA;
          pg.drawText(aviso, { x, y: y - 12, size: 10, font: f.italico, color: CINZA });
        }
      },
    };
  };

  // As páginas: no folheto, uma por momento; senão, uma por canto. Os PDFs vêm logo depois da página.
  // `alvos` guarda, para cada canto com PDF, a página (base 0) em que ele começa.
  const alvos = new Map<number, number>();
  const gs = grupos(cantos);
  if (op.jeito === "folheto") {
    for (const g of gs) {
      const pg: PaginaCel = { pecas: [faixa(null, g.momento)], anexos: [], atalho: g.momento };
      for (const { canto, n } of g.itens) {
        pg.pecas.push(cartao(canto, n, true, () => alvos.get(n - 1) ?? 0));
        if (paginasDoPdf(canto)) pg.anexos.push(canto);
      }
      paginasCel.push(pg);
    }
  } else {
    for (const g of gs) {
      g.itens.forEach(({ canto, n }, i) => {
        const nome = `${op.numerar ? `${n}. ` : ""}${canto.titulo}`;
        paginasCel.push({
          pecas: [faixa(g.momento, nome), cartao(canto, n, false, () => alvos.get(n - 1) ?? 0)],
          anexos: paginasDoPdf(canto) ? [canto] : [],
          atalho: i === 0 ? g.momento : null,
        });
      });
    }
  }
  // A página (base 0) de cada uma: a capa é a 0.
  let cursor = 1;
  const inicioDaPagina: number[] = [];
  for (const p of paginasCel) {
    inicioDaPagina.push(cursor);
    cursor++;
    for (const a of p.anexos) {
      const i = indiceDoCanto.get(a)!;
      alvos.set(i, cursor);
      cursor += paginasDoPdf(a);
    }
  }

  // A capa.
  const atalhos = paginasCel
    .map((p, i) => (p.atalho ? { nome: p.atalho, pagina: inicioDaPagina[i] } : null))
    .filter((a): a is { nome: string; pagina: number } => a !== null);
  const linhasTitulo = quebrar(limpar(op.titulo || "Repertório", f.serif), f.serif, 26, CEL_UTIL);
  const temOuvir = op.ouvir && cantos.some((c) => c.youtube);
  const larguraAtalho = (CEL_UTIL - 8) / 2;
  // Cada atalho: o nome em até duas linhas e a página; a fileira tem a altura do maior dos dois.
  const nomesDosAtalhos = atalhos.map((a, i) => {
    const largo = i === atalhos.length - 1 && atalhos.length % 2 === 1;
    const w = largo ? CEL_UTIL : larguraAtalho;
    return quebrar(limpar(a.nome, f.negrito), f.negrito, 10.5, w - 14).slice(0, 2);
  });
  const alturasDasFileiras: number[] = [];
  nomesDosAtalhos.forEach((n, i) => {
    const fileira = Math.floor(i / 2);
    alturasDasFileiras[fileira] = Math.max(alturasDasFileiras[fileira] ?? 0, 30 + n.length * 12);
  });
  const alturaDosAtalhos = alturasDasFileiras.reduce((t, h) => t + h + 8, 0);
  const alturaCapa =
    34 +
    (op.chamada ? 16 : 0) +
    linhasTitulo.length * 30 +
    (op.subtitulo.trim() ? 18 : 0) +
    (temOuvir ? 26 : 0) +
    (atalhos.length ? 30 + alturaDosAtalhos : 0) +
    22;
  const capa = pdf.addPage([CEL.largura, alturaCapa]);
  {
    const centro = (texto: string, fonte: PDFFont, tamanho: number, y: number, cor2: RGB) =>
      capa.drawText(texto, {
        x: (CEL.largura - fonte.widthOfTextAtSize(texto, tamanho)) / 2,
        y,
        size: tamanho,
        font: fonte,
        color: cor2,
      });
    let y = alturaCapa - 34;
    if (op.chamada) {
      centro(limpar(op.chamada.toUpperCase(), f.negrito), f.negrito, 8.5, y - 7, cor);
      y -= 16;
    }
    for (const l of linhasTitulo) {
      centro(l, f.serif, 26, y - 22, PRETO);
      y -= 30;
    }
    if (op.subtitulo.trim()) {
      centro(limpar(op.subtitulo, f.normal), f.normal, 10.5, y - 12, CINZA);
      y -= 18;
    }
    if (temOuvir) {
      y -= 8;
      centro(limpar("Toque em “Ouvir” para ouvir a melodia.", f.normal), f.normal, 10, y - 10, CINZA);
      y -= 18;
    }
    if (atalhos.length) {
      y -= 12;
      capa.drawText("IR PARA", { x: CEL.margem, y: y - 8, size: 8, font: f.negrito, color: CINZA });
      y -= 18;
      atalhos.forEach((a, i) => {
        const largo = i === atalhos.length - 1 && atalhos.length % 2 === 1;
        const coluna = i % 2;
        const fileira = Math.floor(i / 2);
        const w = largo ? CEL_UTIL : larguraAtalho;
        const h = alturasDasFileiras[fileira];
        const x = CEL.margem + (largo ? 0 : coluna * (larguraAtalho + 8));
        const topo = y - alturasDasFileiras.slice(0, fileira).reduce((t, x2) => t + x2 + 8, 0);
        retangulo(capa, x, topo, w, h, 9, clarear(cor, 0.12));
        const nome = nomesDosAtalhos[i];
        // O nome e a página, no meio do quadro.
        let yt = topo - (h - (nome.length * 12 + 11)) / 2;
        for (const l of nome) {
          capa.drawText(l, {
            x: x + (w - f.negrito.widthOfTextAtSize(l, 10.5)) / 2,
            y: yt - 9.5,
            size: 10.5,
            font: f.negrito,
            color: cor,
          });
          yt -= 12;
        }
        const pagina = `página ${a.pagina + 1}`;
        capa.drawText(pagina, {
          x: x + (w - f.normal.widthOfTextAtSize(pagina, 8.5)) / 2,
          y: yt - 9,
          size: 8.5,
          font: f.normal,
          color: cor,
          opacity: 0.8,
        });
        links.push({ pagina: capa, x, y: topo - h, w, h, alvo: a.pagina });
      });
    }
  }

  // As páginas dos momentos (ou dos cantos) e, depois de cada uma, os PDFs dela.
  for (const p of paginasCel) {
    const altura = 18 + p.pecas.reduce((t, x) => t + x.altura, 0) + 10;
    const pg = pdf.addPage([CEL.largura, altura]);
    let y = altura - 18;
    for (const peca of p.pecas) {
      peca.desenhar(pg, y);
      y -= peca.altura;
    }
    for (const a of p.anexos) {
      if (a.conteudo.tipo === "pdf" && a.conteudo.fonte) await anexarNaLargura(pdf, a.conteudo.fonte, CEL.largura);
    }
  }
  criarLinks(pdf, links);
}

// ------------------------------------------------------------------------------------------------

/** Desenha o repertório inteiro no PDF, com as opções da folha. */
export async function desenharRepertorio(pdf: PDFDocument, cantos: CantoDoPdf[], op: OpcoesDoPdf) {
  const f = await fontesDo(pdf);
  if (op.papel === "celular") await celular(pdf, f, cantos, op);
  else if (op.jeito === "folheto") await a4Folheto(pdf, f, cantos, op);
  else await a4UmaPorFolha(pdf, f, cantos, op);
}
