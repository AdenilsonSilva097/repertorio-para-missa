/**
 * Tons: ler, transpor e sugerir capotraste. Só contas, sem a chordsheetjs, para as telas que mudam o tom
 * sem desenhar a cifra (a tela inicial) não carregarem o leitor de ChordPro. Parte de cifras.ts (Cantate).
 */

export const TONS_MAIORES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
export const TONS_MENORES = [
  "Cm",
  "C#m",
  "Dm",
  "Ebm",
  "Em",
  "Fm",
  "F#m",
  "Gm",
  "G#m",
  "Am",
  "Bbm",
  "Bm",
];
export const TONS = [...TONS_MAIORES, ...TONS_MENORES];

export const SEMITOM: Record<string, number> = {
  C: 0,
  "B#": 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  Fb: 4,
  "E#": 5,
  F: 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
  Cb: 11,
};

/** Raiz (0 = dó ... 11 = si) e se o acorde é menor. "F#m7/A" → { raiz: 6, menor: true }. */
export function lerAcorde(acorde: string): { raiz: number; menor: boolean } | null {
  const m = /^\(?([A-G][#b]?)(m(?!aj))?/.exec(acorde.trim());
  if (!m || SEMITOM[m[1]] === undefined) return null;
  return { raiz: SEMITOM[m[1]], menor: Boolean(m[2]) };
}

/** Tom depois de subir (delta > 0) ou descer meios tons: transporTom("G", 2) → "A". */
export function transporTom(tom: string, delta: number): string {
  const a = lerAcorde(tom);
  if (!a) return tom;
  const raiz = (((a.raiz + delta) % 12) + 12) % 12;
  return (a.menor ? TONS_MENORES : TONS_MAIORES)[raiz];
}

/** Quantos meios tons de um tom para o outro, pelo caminho mais curto (de −5 a +6). G → A = 2; A → G = −2. */
export function distanciaEntreTons(de: string, para: string): number {
  const a = lerAcorde(de);
  const b = lerAcorde(para);
  if (!a || !b) return 0;
  const d = (((b.raiz - a.raiz) % 12) + 12) % 12;
  return d > 6 ? d - 12 : d;
}

/** Tons escritos com bemóis (F, Bb, Eb, Ab, Dm, Gm, Cm, Fm...); os demais, com sustenidos. */
export function usaBemol(tom: string): boolean {
  return /^[A-G]b/.test(tom) || ["F", "Dm", "Gm", "Cm", "Fm"].includes(tom);
}

const SUSTENIDOS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const BEMOIS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

/**
 * Um acorde transposto, com a grafia do tom de destino: transporAcorde("D/F#", -2, false) → "C/E".
 * As notas naturais continuam naturais (C nunca vira B#, F nunca vira E#). O parêntese de um acorde
 * opcional ("(Am", "D7)") fica onde está.
 */
export function transporAcorde(acorde: string, delta: number, bemol: boolean): string {
  const nomes = bemol ? BEMOIS : SUSTENIDOS;
  const nota = (n: string) =>
    SEMITOM[n] === undefined ? n : nomes[(((SEMITOM[n] + delta) % 12) + 12) % 12];
  return acorde
    .replace(/^(\(?)([A-G][#b]?)/, (_, parentese: string, n: string) => parentese + nota(n))
    .replace(/\/([A-G][#b]?)/, (_, n: string) => `/${nota(n)}`);
}

const FORMAS_MAIORES = ["G", "C", "D", "A", "E"];
const FORMAS_MENORES = ["Em", "Am", "Dm"];

/**
 * Capotraste para tocar o tom com formas fáceis no violão: sugerirCapo("Bb") → { casa: 1, forma: "A" }.
 * Null quando o tom já é fácil (C, G, D, A, E, Am, Em, Dm).
 */
export function sugerirCapo(tom: string): { casa: number; forma: string } | null {
  const a = lerAcorde(tom);
  if (!a) return null;
  const normal = transporTom(tom, 0);
  const formas = a.menor ? FORMAS_MENORES : FORMAS_MAIORES;
  if (formas.includes(normal)) return null;
  for (let casa = 1; casa <= 7; casa++) {
    const forma = transporTom(tom, -casa);
    if (formas.includes(forma)) return { casa, forma };
  }
  return null;
}
