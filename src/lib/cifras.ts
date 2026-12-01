/**
 * Cifras: converter o texto colado para ChordPro, descobrir o tom, transpor e sugerir capotraste.
 * O ChordPro ("[G]Vinde, [D]povo") é o formato aberto em que as cifras ficam guardadas
 * (`musicas.cifra_chordpro`). Portado do Cantate (pastoral_musica/src/lib/cifras.ts).
 */
import { ChordLyricsPair, ChordProParser, Tag, type Song } from "chordsheetjs";
import {
  lerAcorde,
  transporAcorde,
  transporTom,
  usaBemol,
  TONS_MAIORES,
  TONS_MENORES,
} from "./tons";

export * from "./tons";

/**
 * Um acorde na notação usada no Brasil: G, Am7, F#m7(5-), G7M, C9, D4, E7(4), D/F#, Bº, Csus4, A4/E.
 * Palavras da letra não passam: depois da nota só pode vir qualidade, números, parênteses e baixo.
 */
const ACORDE =
  /^[A-G](?:#|b)?(?:maj|min|dim|aug|sus|add|m|M|º|°|\+|-|\d|\(|\)|#|b|,|\.)*(?:\/[A-G](?:#|b)?)?$/;

export function ehAcorde(token: string): boolean {
  return ACORDE.test(token);
}

/**
 * Acorde na linha de acordes, inclusive o opcional entre parênteses: "(Am  D7)" chega como "(Am" e "D7)".
 * ("Em7(9)" já é acorde por si; "(2x)" não é.)
 */
function acordeNaLinha(token: string): boolean {
  if (ehAcorde(token)) return true;
  if (!token.startsWith("(") && !token.endsWith(")")) return false;
  return ehAcorde(token.replace(/^\(/, "").replace(/\)$/, ""));
}

/** O que aparece na linha de acordes sem ser acorde: (2x), x2, |, -, %. */
const ENFEITE = /^(?:\(?\d+\s*x\)?|x\s*\d+|\|+|[-–—]+|%|\/|:|\.{2,}|\*|\(|\))$/i;

/** Espaços "especiais" que vêm junto quando se copia de um site (o mais comum é o espaço não separável). */
const ESPACOS_ESPECIAIS = /[   -​  　﻿]/g;

/** Seções que os sites de cifra marcam ("Refrão:", "Primeira Parte", "Solo"...). */
const ROTULO =
  /^(?:intro(?:dução|ducao)?|refrão|refrao|coro|estrofe|verso|ponte|solo|final|pr[ée][- ]refr[ãa]o|interl[úu]dio|dedilhado|(?:primeira|segunda|terceira|quarta|quinta) parte|parte \d+|bridge|chorus|verse|outro|coda)\b/i;

/** Linha de tablatura de violão ("e|---3---2---|"), que não entra na cifra. */
const TABLATURA = /^\s*[EADGBe]\s*\|[-\d|hpbrx/\\~^().\s]*$/;

/** A linha é feita só de acordes (e enfeites como "(2x)")? */
function soAcordesNaLinha(texto: string): boolean {
  const pedacos = texto.trim().split(/\s+/).filter(Boolean);
  return pedacos.some(acordeNaLinha) && pedacos.every((p) => acordeNaLinha(p) || ENFEITE.test(p));
}

/**
 * Colchetes e chaves na letra confundiriam o ChordPro: viram parênteses. A barra invertida, que no ChordPro
 * é caractere de escape (no fim da linha, ou antes de quase tudo, o leitor dá erro), vira barra normal.
 */
function limparLetra(texto: string): string {
  return texto.replace(/[[{]/g, "(").replace(/[\]}]/g, ")").replace(/\\/g, "/");
}

/** O leitor de ChordPro entende a linha? */
function linhaLida(linha: string): boolean {
  try {
    new ChordProParser().parse(linha);
    return true;
  } catch {
    return false;
  }
}

/**
 * A linha em ChordPro que o leitor não entende (uma barra invertida; um colchete ou uma chave sem fechar,
 * comum no meio da digitação) consertada: a barra invertida vira barra normal e o colchete ou a chave sem
 * fechar vira parêntese (os acordes da linha ficam); se ainda não der, a linha fica só como texto.
 */
function linhaLegivel(linha: string): string {
  if (linhaLida(linha)) return linha;
  const consertada = linha
    .replace(/\\/g, "/")
    .replace(/\[(?![^\]]*\])/g, "(")
    .replace(/\{(?![^}]*\})/g, "(");
  return linhaLida(consertada) ? consertada : limparLetra(consertada);
}

/** Linha só de acordes, sem letra embaixo: "G  D/F#  (2x)" → "[G] [D/F#] (2x)". */
function linhaDeAcordes(texto: string): string {
  return texto
    .trim()
    .split(/\s+/)
    .map((p) => (acordeNaLinha(p) ? `[${p}]` : p))
    .join(" ");
}

/** Encaixa cada acorde na letra, na mesma coluna em que ele estava na linha de cima. */
function juntar(acordes: string, letra: string): string {
  const recuo = letra.length - letra.trimStart().length;
  let texto = limparLetra(letra.trimStart());
  const posicoes: { coluna: number; acorde: string }[] = [];
  const extras: string[] = [];
  for (const m of acordes.matchAll(/\S+/g)) {
    if (acordeNaLinha(m[0])) posicoes.push({ coluna: Math.max(0, m.index - recuo), acorde: m[0] });
    else extras.push(m[0]);
  }
  const ultima = Math.max(...posicoes.map((p) => p.coluna));
  if (texto.length < ultima) texto = texto.padEnd(ultima);
  for (const p of [...posicoes].reverse())
    texto = `${texto.slice(0, p.coluna)}[${p.acorde}]${texto.slice(p.coluna)}`;
  return [texto.trimEnd(), ...extras].join(" ");
}

/** A linha já está em ChordPro? (diretiva como "{comment: Refrão}" ou acorde entre colchetes, como "[G]Vinde") */
function linhaChordPro(linha: string): boolean {
  if (/^\s*\{[a-z_]+(?::[^}]*)?\}\s*$/.test(linha)) return true;
  return [...linha.matchAll(/\[([^\]\n]+)\]/g)].some((m) => acordeNaLinha(m[1].trim()));
}

/** Seção: "[Intro] G D", "[Primeira Parte]", "Refrão:", "Solo: Am G" (o nome e o que vem depois dele). */
function rotuloDaLinha(conteudo: string): { nome: string; resto: string } | null {
  const colchete = /^\[([^\]]+)\]\s*(.*)$/.exec(conteudo);
  if (colchete && !ehAcorde(colchete[1].trim()))
    return { nome: colchete[1].trim(), resto: colchete[2] };
  const doisPontos = /^([^:[\]]{1,30}):\s*(.*)$/.exec(conteudo);
  if (
    doisPontos &&
    ROTULO.test(doisPontos[1].trim()) &&
    (!doisPontos[2] || soAcordesNaLinha(doisPontos[2]))
  )
    return { nome: doisPontos[1].trim(), resto: doisPontos[2] };
  if (ROTULO.test(conteudo) && conteudo.split(/\s+/).length <= 4 && !soAcordesNaLinha(conteudo))
    return { nome: conteudo, resto: "" };
  return null;
}

/**
 * O que é cada linha do texto da cifra, como o `paraChordPro` a lê: já em ChordPro, tablatura, o tom, o
 * rótulo de uma seção (com o nome dela), só acordes ou texto (letra, ou linha vazia).
 */
export type TipoDaLinha =
  | { tipo: "chordpro" | "tablatura" | "tom" | "acordes" | "texto" }
  | { tipo: "rotulo"; nome: string };

export function tipoDaLinha(linha: string): TipoDaLinha {
  const conteudo = linha.replace(ESPACOS_ESPECIAIS, " ").trim();
  if (!conteudo) return { tipo: "texto" };
  if (TABLATURA.test(linha) && linha.includes("-")) return { tipo: "tablatura" };
  if (linhaChordPro(linha)) return { tipo: "chordpro" };
  if (/^tom:\s*([A-G][#b]?m?)\b/i.test(conteudo)) return { tipo: "tom" };
  if (/^(capotraste|afina[çc][ãa]o)\b/i.test(conteudo)) return { tipo: "texto" };
  const rotulo = rotuloDaLinha(conteudo);
  if (rotulo) return { tipo: "rotulo", nome: rotulo.nome };
  if (soAcordesNaLinha(linha)) return { tipo: "acordes" };
  return { tipo: "texto" };
}

/**
 * Converte o texto colado para ChordPro, linha a linha. Aceita o formato dos sites de cifra (acordes em cima
 * da letra), inclusive acordes como G7M, Em7(9), F#m7(5-), D/F#; seções como "[Intro] G D", "[Refrão]",
 * "Refrão:"; "(2x)" na linha de acordes; e ignora as linhas de tablatura. Linhas que já estão em ChordPro
 * ficam como estão (então converter de novo uma cifra já convertida não muda nada).
 */
export function paraChordPro(texto: string): string {
  const limpo = texto
    .replace(/\r\n?/g, "\n")
    .replace(ESPACOS_ESPECIAIS, " ")
    .replace(/\t/g, "    ")
    .trimEnd();
  if (!limpo.trim()) return "";

  const linhas = limpo.split("\n");
  const saida: string[] = [];
  for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i];
    const conteudo = linha.trim();
    if (!conteudo) {
      saida.push("");
      continue;
    }
    if (TABLATURA.test(linha) && linha.includes("-")) continue;
    if (linhaChordPro(linha)) {
      saida.push(linhaLegivel(linha.trimEnd()));
      continue;
    }

    // "Tom: G" (Cifra Club): vira o tom da música.
    const tom = /^tom:\s*([A-G][#b]?m?)\b/i.exec(conteudo);
    if (tom) {
      saida.push(`{key: ${tom[1]}}`);
      continue;
    }
    // "Capotraste na 2ª casa", "Afinação: ..." ficam como observação.
    if (/^(capotraste|afina[çc][ãa]o)\b/i.test(conteudo)) {
      saida.push(`{comment: ${limparLetra(conteudo)}}`);
      continue;
    }

    const rotulo = rotuloDaLinha(conteudo);
    if (rotulo) {
      saida.push(`{comment: ${limparLetra(rotulo.nome)}}`);
      if (rotulo.resto.trim())
        saida.push(
          soAcordesNaLinha(rotulo.resto) ? linhaDeAcordes(rotulo.resto) : limparLetra(rotulo.resto),
        );
      continue;
    }

    if (soAcordesNaLinha(linha)) {
      const proxima = linhas[i + 1];
      const proximaELetra =
        proxima !== undefined &&
        proxima.trim() !== "" &&
        !soAcordesNaLinha(proxima) &&
        !TABLATURA.test(proxima) &&
        !/^\s*\[[^\]]+\]/.test(proxima);
      if (proximaELetra) {
        saida.push(juntar(linha, proxima));
        i++;
      } else saida.push(linhaDeAcordes(linha));
      continue;
    }

    saida.push(limparLetra(linha.trimEnd()));
  }
  return saida
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** A linha de ChordPro no formato dos sites (uma ou duas linhas), ou `null` se ela fica como está. */
function linhaEmCima(linha: string): { linhas: string[]; soAcordes: boolean } | null {
  const diretiva = /^\{([a-z_]+)(?::\s*([^}]*))?\}$/.exec(linha.trim());
  if (diretiva) {
    const [, nome, valor = ""] = diretiva;
    if (nome === "key") return { linhas: [`Tom: ${valor.trim()}`], soAcordes: false };
    if (nome === "comment") return { linhas: [`[${valor.trim()}]`], soAcordes: false };
    return null;
  }
  const partes = linha.split(/\[([^\]]*)\]/);
  if (partes.length === 1) return null;
  let letra = "";
  const acordes: { coluna: number; acorde: string }[] = [];
  partes.forEach((parte, i) => {
    if (i % 2 === 1) acordes.push({ coluna: letra.length, acorde: parte });
    else letra += parte;
  });
  // Só acordes (e enfeites como "(2x)"): uma linha de acordes, separados por um espaço.
  if (
    letra
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .every((p) => ENFEITE.test(p))
  ) {
    const pedacos = partes.flatMap((parte, i) =>
      i % 2 === 1 ? [parte] : parte.trim().split(/\s+/),
    );
    return { linhas: [pedacos.filter(Boolean).join(" ")], soAcordes: true };
  }
  // Cada acorde na coluna da sílaba dele; um acorde mais largo que a sílaba empurra o seguinte para a direita.
  let emCima = "";
  for (const { coluna, acorde } of acordes)
    emCima = `${emCima.padEnd(emCima ? Math.max(coluna, emCima.length + 1) : coluna)}${acorde}`;
  return { linhas: [emCima, letra.trimEnd()], soAcordes: false };
}

/**
 * O contrário do `paraChordPro`: a cifra guardada no formato dos sites, com os acordes em cima da letra,
 * para editar. Só muda a linha que, lida de volta pelo `paraChordPro`, dá a mesma linha; as outras ficam em
 * ChordPro (ex.: um acorde mais largo que a sílaba, que empurraria o seguinte para outra sílaba). Se a
 * cifra toda não voltar igual, fica como estava.
 */
export function paraAcordesEmCima(chordpro: string): string {
  const linhas = chordpro.replace(/\r\n?/g, "\n").split("\n");
  const saida: string[][] = [];
  // De trás para a frente: a linha só de acordes depende da que vem depois dela.
  for (let i = linhas.length - 1; i >= 0; i--) {
    const linha = linhas[i];
    const emCima = linhaEmCima(linha);
    const volta = emCima && paraChordPro(emCima.linhas.join("\n")) === linha.trimEnd();
    // A linha só de acordes antes de uma linha de letra seria juntada com ela.
    const proxima = saida[0]?.[0];
    const juntaria =
      emCima?.soAcordes &&
      proxima !== undefined &&
      proxima.trim() !== "" &&
      !soAcordesNaLinha(proxima) &&
      !TABLATURA.test(proxima) &&
      !/^\s*\[[^\]]+\]/.test(proxima);
    saida.unshift(volta && !juntaria ? emCima.linhas : [linha]);
  }
  const texto = saida.flat().join("\n");
  return paraChordPro(texto) === paraChordPro(chordpro) ? texto : chordpro;
}

/**
 * A cifra lida. Nunca dá erro: uma linha que o leitor não entende (ex.: uma barra invertida digitada, ou uma
 * música guardada antes desse conserto) é consertada ou sai como texto, em vez de derrubar a tela inteira e
 * levar junto o que estava sendo digitado.
 */
export function lerChordPro(chordpro: string): Song {
  try {
    return new ChordProParser().parse(chordpro);
  } catch {
    try {
      return new ChordProParser().parse(chordpro.split("\n").map(linhaLegivel).join("\n"));
    } catch {
      return new ChordProParser().parse(limparLetra(chordpro));
    }
  }
}

const INICIO_DO_REFRAO = ["start_of_chorus", "soc"];
const FIM_DO_REFRAO = ["end_of_chorus", "eoc"];
const ROTULO_DE_REFRAO = /^(?:refr[ãa]o|coro|chorus)\b/i;

/**
 * As marcas dos livros de canto, no começo da linha: o número da estrofe ("1.", "2)") ou o "R." do refrão
 * (também "R.:", "R:" e o ℟). Grupo 1: o espaço antes; grupo 2: a marca.
 */
export const MARCA_NO_COMECO = /^(\s*)(\d{1,2}[.)]|R\.:?|R:|℟\.?)(?=\s|$)/;
/** O "R." no fim da linha (ou sozinho nela): depois disso, volta o refrão. Grupos: espaço antes, marca, espaço depois. */
export const MARCA_NO_FIM = /(^|\s)(R\.:?|R:|℟\.?)(\s*)$/;
/** O "R." antes do texto do refrão, como no Lecionário ("R. Senhor, tende piedade"). */
const REFRAO_NO_COMECO = /^\s*(?:R\.:?|R:|℟\.?)\s+\S/;

/**
 * Quais linhas são do refrão, para destacar: as que estão entre {start_of_chorus} e {end_of_chorus}, ou as
 * que vêm depois de um rótulo "Refrão" (o "Refrão:" colado vira {comment: Refrão}) até a próxima linha em
 * branco ou o próximo rótulo; ou a que começa com "R." seguido do texto, e as seguintes, até a próxima linha
 * em branco.
 */
export function linhasDoRefrao(musica: Song): boolean[] {
  let marcado: "diretiva" | "rotulo" | null = null;
  let comConteudo = false;
  return musica.lines.map((linha) => {
    const tags = linha.items.filter((i): i is Tag => i instanceof Tag);
    if (tags.some((t) => INICIO_DO_REFRAO.includes(t.name))) {
      marcado = "diretiva";
      comConteudo = false;
      return false;
    }
    if (tags.some((t) => FIM_DO_REFRAO.includes(t.name))) {
      marcado = null;
      return false;
    }
    const rotulo = tags.find((t) => t.isComment() || t.isSectionStart());
    if (rotulo) {
      if (marcado !== "diretiva") {
        marcado = rotulo.isComment() && ROTULO_DE_REFRAO.test(rotulo.value ?? "") ? "rotulo" : null;
        comConteudo = false;
      }
      return false;
    }
    if (linha.items.length > 0 && tags.length === linha.items.length) return false;
    const vazia = !linha.items.some(
      (i) => i instanceof ChordLyricsPair && ((i.lyrics ?? "").trim() || i.chords.trim()),
    );
    if (vazia) {
      if (marcado === "rotulo" && comConteudo) marcado = null;
      return marcado === "diretiva";
    }
    const texto = linha.items
      .map((i) => (i instanceof ChordLyricsPair ? (i.lyrics ?? "") : ""))
      .join("");
    if (marcado !== "diretiva" && REFRAO_NO_COMECO.test(texto)) marcado = "rotulo";
    if (marcado) comConteudo = true;
    return marcado !== null;
  });
}

/** Acordes na ordem em que aparecem na música. */
export function acordesDa(musica: Song): string[] {
  const acordes: string[] = [];
  for (const linha of musica.lines)
    for (const item of linha.items)
      if (item instanceof ChordLyricsPair && item.chords.trim()) acordes.push(item.chords.trim());
  return acordes;
}

/** Resumo da cifra para conferir no cadastro: linhas com acordes e o tom provável. */
export function analisarCifra(chordpro: string) {
  const musica = lerChordPro(chordpro);
  const linhasComAcordes = musica.lines.filter((l) =>
    l.items.some((i) => i instanceof ChordLyricsPair && i.chords.trim()),
  ).length;
  const acordes = acordesDa(musica);
  // O tom informado na cifra ("Tom: G") vale mais que o deduzido pelos acordes.
  const informado = /^\{key:\s*([A-G][#b]?m?)\s*\}$/m.exec(chordpro)?.[1];
  const tomProvavel = informado ? transporTom(informado, 0) : detectarTom(acordes);
  return { linhasComAcordes, acordes, tomProvavel };
}

// Acordes do campo harmônico (intervalo a partir da tônica, menor?).
const CAMPO_MAIOR: [number, boolean][] = [
  [0, false],
  [2, true],
  [4, true],
  [5, false],
  [7, false],
  [9, true],
];
const CAMPO_MENOR: [number, boolean][] = [
  [0, true],
  [3, false],
  [5, true],
  [7, true],
  [7, false],
  [8, false],
  [10, false],
];

/**
 * Tom provável a partir dos acordes: o tom cujo campo harmônico explica mais acordes, com peso para a tônica
 * e para o primeiro e o último acorde (as músicas costumam começar e terminar na tônica).
 */
export function detectarTom(acordes: string[]): string | null {
  const lidos = acordes.map(lerAcorde).filter((a) => a !== null);
  if (lidos.length === 0) return null;
  const primeiro = lidos[0];
  const ultimo = lidos[lidos.length - 1];
  let melhor = { tom: "", pontos: -Infinity };
  for (let raiz = 0; raiz < 12; raiz++) {
    for (const menor of [false, true]) {
      const campo = menor ? CAMPO_MENOR : CAMPO_MAIOR;
      let pontos = menor ? 0 : 0.1; // empate: prefere o maior
      for (const a of lidos) {
        const intervalo = (a.raiz - raiz + 12) % 12;
        if (campo.some(([i, m]) => i === intervalo && m === a.menor)) pontos += 1;
        if (intervalo === 0 && a.menor === menor) pontos += 1;
      }
      if (primeiro.raiz === raiz && primeiro.menor === menor) pontos += 2;
      if (ultimo.raiz === raiz && ultimo.menor === menor) pontos += 3;
      if (pontos > melhor.pontos)
        melhor = { tom: (menor ? TONS_MENORES : TONS_MAIORES)[raiz], pontos };
    }
  }
  return melhor.tom;
}

/**
 * A música transposta, com a grafia (♯ ou ♭) do tom de destino. Cada acorde é calculado aqui (e não pela
 * chordsheetjs, que ao forçar o sustenido escrevia C como B# e F como E#).
 */
export function transporMusica(musica: Song, delta: number, tomDestino: string | null): Song {
  if (delta === 0) return musica;
  const bemol = Boolean(tomDestino && usaBemol(tomDestino));
  return musica.mapItems((item) =>
    item instanceof ChordLyricsPair && item.chords.trim()
      ? item.set({ chords: transporAcorde(item.chords.trim(), delta, bemol), chordObj: null })
      : item,
  );
}
