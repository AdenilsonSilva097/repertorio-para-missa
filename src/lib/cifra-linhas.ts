/**
 * A cifra (ChordPro já lido) em linhas prontas para desenhar: a mesma lógica serve para a tela
 * (components/cifra.tsx) e para o PDF (lib/cifra-pdf.ts). No modo "cifra", cada acorde fica sobre a
 * sílaba em que entra; no modo "letra", só o texto (para quem canta). O refrão vem marcado.
 */
import { ChordLyricsPair, Tag, type Song } from "chordsheetjs";
import {
  analisarCifra,
  distanciaEntreTons,
  lerChordPro,
  linhasDoRefrao,
  transporMusica,
  transporTom,
} from "./cifras";

/** O tom em que a cifra foi escrita: o informado no cadastro ou, sem ele, o deduzido pelos acordes. */
export function tomBaseDa(chordpro: string, tomOriginal: string | null | undefined): string | null {
  return tomOriginal || analisarCifra(chordpro).tomProvavel;
}

/**
 * A cifra lida e, se pedido, transposta para `tom` (com a grafia ♯/♭ do tom de destino). Devolve o tom
 * em que ela ficou (null quando não há acordes para saber o tom).
 */
export function cifraNoTom(
  chordpro: string,
  tomOriginal: string | null | undefined,
  tom: string | null | undefined,
): { musica: Song; tom: string | null } {
  const original = lerChordPro(chordpro);
  const base = tomBaseDa(chordpro, tomOriginal);
  if (!base || !tom) return { musica: original, tom: base };
  const delta = distanciaEntreTons(base, tom);
  const destino = transporTom(base, delta);
  return { musica: transporMusica(original, delta, destino), tom: destino };
}

export type ParDaCifra = { acorde: string; letra: string };

export type LinhaDaCifra =
  | { tipo: "rotulo"; texto: string }
  | { tipo: "espaco" }
  | { tipo: "letra"; texto: string; refrao: boolean }
  | { tipo: "acordes"; pares: ParDaCifra[]; refrao: boolean };

const ROTULOS_SECAO: Record<string, string> = {
  start_of_chorus: "Refrão",
  soc: "Refrão",
  start_of_verse: "Estrofe",
  sov: "Estrofe",
  start_of_bridge: "Ponte",
  sob: "Ponte",
};

export function linhasDaCifra(musica: Song, modo: "cifra" | "letra"): LinhaDaCifra[] {
  const refrao = linhasDoRefrao(musica);
  const saida: LinhaDaCifra[] = [];
  musica.lines.forEach((linha, i) => {
    const rotulos: string[] = [];
    const pares: ChordLyricsPair[] = [];
    for (const item of linha.items) {
      if (item instanceof ChordLyricsPair) pares.push(item);
      else if (item instanceof Tag) {
        if (item.isComment() && item.value) rotulos.push(item.value);
        else if (ROTULOS_SECAO[item.name]) rotulos.push(item.label || ROTULOS_SECAO[item.name]);
      }
    }
    const texto = pares.map((p) => p.lyrics ?? "").join("");
    const temAcorde = pares.some((p) => p.chords.trim());

    if (rotulos.length) {
      saida.push({ tipo: "rotulo", texto: rotulos.join(" · ") });
      return;
    }
    // Linha só com informação interna (ex.: o tom, "{key: G}"): não aparece.
    if (pares.length === 0 && linha.items.length > 0) return;
    if (pares.length === 0 || (!texto.trim() && (modo === "letra" || !temAcorde))) {
      if (!(modo === "letra" && pares.length > 0)) saida.push({ tipo: "espaco" });
      return;
    }
    if (modo === "letra" || !temAcorde) {
      saida.push({ tipo: "letra", texto, refrao: refrao[i] });
      return;
    }
    saida.push({
      tipo: "acordes",
      pares: pares.map((p) => ({ acorde: p.chords.trim(), letra: p.lyrics ?? "" })),
      refrao: refrao[i],
    });
  });
  // Sem espaços sobrando no começo e no fim.
  while (saida[0]?.tipo === "espaco") saida.shift();
  while (saida[saida.length - 1]?.tipo === "espaco") saida.pop();
  return saida;
}
