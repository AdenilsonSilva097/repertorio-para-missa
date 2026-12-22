/**
 * O ano litúrgico (A, B ou C): o ciclo das leituras dos domingos e das solenidades e festas do Senhor. Proposta em
 * docs/proposta-ano-liturgico.html (decisões do usuário, 2026-12-22).
 *
 * Cada indicação de uma música pode valer só em alguns anos (`Indicacao.anos`, migração 019; sem o campo, nos três):
 * o Salmo "Maravilhas fez conosco o Senhor" é do 2º Domingo do Advento no Ano C. No Montar, o ano aparece só quando
 * muda alguma coisa: na missa cujas leituras mudam com o ano (`porAno`, no catálogo) e na que tem alguma música de
 * um ano só. Ele vem sugerido (`anoSugerido`, lib/proximas-missas.ts: o da próxima vez em que a missa acontece), e
 * quem monta confirma. Na tela é só "Ano C", nunca "ano das leituras".
 */
import { celebracaoDoCatalogo } from "./catalogo";

export type AnoLiturgico = "A" | "B" | "C";

export const ANOS_LITURGICOS: AnoLiturgico[] = ["A", "B", "C"];

export const ehAnoLiturgico = (v: unknown): v is AnoLiturgico => v === "A" || v === "B" || v === "C";

/** Os anos válidos, sem repetir, na ordem A, B, C. */
export const anosEmOrdem = (anos: readonly unknown[]): AnoLiturgico[] =>
  ANOS_LITURGICOS.filter((a) => anos.includes(a));

/** Os anos de uma indicação quando não são os três (a indicação vale só neles); null = todos. */
export function anosRestritos(anos: AnoLiturgico[] | undefined | null): AnoLiturgico[] | null {
  if (!anos) return null;
  const lista = anosEmOrdem(anos);
  return lista.length === ANOS_LITURGICOS.length ? null : lista;
}

/** "C", "A e C", "A, B e C". */
const letras = (anos: AnoLiturgico[]) =>
  anos.length < 2 ? anos.join("") : `${anos.slice(0, -1).join(", ")} e ${anos[anos.length - 1]}`;

/** "Ano C", "Anos A e C". */
export const rotuloDosAnos = (anos: AnoLiturgico[]) => `${anos.length === 1 ? "Ano" : "Anos"} ${letras(anos)}`;

/** "Só no Ano C", "Só nos Anos A e C": a indicação que não vale nos três. */
export const soNosAnos = (anos: AnoLiturgico[]) => `Só ${anos.length === 1 ? "no" : "nos"} ${rotuloDosAnos(anos)}`;

/** "do Ano A", "dos Anos A e B". */
export const dosAnos = (anos: AnoLiturgico[]) => `${anos.length === 1 ? "do" : "dos"} ${rotuloDosAnos(anos)}`;

/** As leituras da missa mudam com o ano (os domingos, Sagrada Família, Ramos, Pentecostes, Cristo Rei...)? */
export const leiturasMudamComOAno = (chave: string | null | undefined) =>
  Boolean(chave && celebracaoDoCatalogo(chave)?.porAno);
