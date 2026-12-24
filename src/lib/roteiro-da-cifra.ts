/**
 * O roteiro da tela da cifra: os cantos de um repertório salvo, na ordem, para passar de um ao outro durante a
 * missa ("Anterior" e "Próximo", pedido do usuário, 2026-12-05). A página do repertório o guarda ao abrir um
 * canto; a tela da cifra o lê quando o endereço traz a posição (`?canto=3`) e o canto dali é a música aberta.
 *
 * Todos os cantos são passos, na ordem do salvo: a cifra ou a letra digitada abrem na tela; o que sai em PDF
 * vira um passo com "Abrir a partitura" (o PDF abre fora); o que não tem nada diz que sai só com o título.
 * Fica na sessão da aba (o prefixo "repertorio-": o "Sair" o esquece).
 */

export type CantoDoRoteiro = {
  id: string;
  /** O momento, como o salvo o mostra ("Entrada", "Outros cantos"). */
  momento: string;
  titulo: string;
  /** Como o canto sai: a cifra ou a letra digitada (aqui), um PDF (fora) ou nada (só o título). */
  abre: "cifra" | "letra" | "pdf" | "nada";
  /** O tom da cifra digitada (null: o original). */
  tom: string | null;
  pdf: string | null;
  /** De que é o PDF. */
  pdfDe: "cifra" | "partitura" | null;
  /** Na Aclamação, o versículo do salvo (020), que a cifra e a letra mostram depois do refrão. */
  versiculo?: string | null;
  /** O recado para quem toca (021), em cima da cifra. */
  anotacao?: string | null;
};

export type RoteiroDaCifra = { repertorio: string; nome: string; cantos: CantoDoRoteiro[] };

const CHAVE = "repertorio-roteiro-cifra";

export function guardarRoteiro(roteiro: RoteiroDaCifra) {
  try {
    sessionStorage.setItem(CHAVE, JSON.stringify(roteiro));
  } catch {
    // Sem armazenamento: a cifra abre sem o "Anterior" e o "Próximo".
  }
}

export function lerRoteiro(): RoteiroDaCifra | null {
  try {
    const r = JSON.parse(sessionStorage.getItem(CHAVE) ?? "null") as RoteiroDaCifra | null;
    return r && Array.isArray(r.cantos) ? r : null;
  } catch {
    return null;
  }
}

/** O endereço do canto na tela da cifra, com a posição dele no roteiro. */
export function enderecoDoCanto(canto: CantoDoRoteiro, posicao: number): string {
  const busca = new URLSearchParams();
  if (canto.abre === "letra") busca.set("modo", "letra");
  else if (canto.abre === "cifra" && canto.tom) busca.set("tom", canto.tom);
  if (canto.versiculo) busca.set("versiculo", canto.versiculo);
  busca.set("canto", String(posicao));
  return `/cifra/${canto.id}?${busca}`;
}
