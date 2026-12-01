/**
 * Contas de datas do calendário litúrgico. Cada dia é um número (dias desde 1970-01-01, em UTC),
 * para as contas ficarem exatas, sem fuso nem horário de verão.
 */

export const DIA_MS = 24 * 60 * 60 * 1000;

export function dia(ano: number, mes: number, d: number): number {
  return Date.UTC(ano, mes - 1, d) / DIA_MS;
}

export function paraTexto(n: number): string {
  return new Date(n * DIA_MS).toISOString().slice(0, 10);
}

export function deTexto(texto: string): number {
  const [a, m, d] = texto.slice(0, 10).split("-").map(Number);
  return dia(a, m, d);
}

/** 0 = domingo ... 6 = sábado. */
export function diaDaSemana(n: number): number {
  return new Date(n * DIA_MS).getUTCDay();
}

export function anoCivil(n: number): number {
  return new Date(n * DIA_MS).getUTCFullYear();
}

/** "MM-DD". */
export function mesDia(n: number): string {
  return paraTexto(n).slice(5);
}

/** O próprio dia, se for domingo; senão, o domingo seguinte. */
export function domingoEmOuDepois(n: number): number {
  return n + ((7 - diaDaSemana(n)) % 7);
}

/** O próprio dia, se for domingo; senão, o domingo anterior. */
export function domingoEmOuAntes(n: number): number {
  return n - diaDaSemana(n);
}

/** Domingo da Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano). */
export function diaDaPascoa(ano: number): number {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const diaDoMes = ((h + l - 7 * m + 114) % 31) + 1;
  return dia(ano, mes, diaDoMes);
}

/** 1º domingo do Advento: o domingo entre 27/11 e 3/12. */
export function primeiroDomingoDoAdvento(ano: number): number {
  return domingoEmOuDepois(dia(ano, 11, 27));
}

/** Epifania no Brasil: domingo entre 2 e 8 de janeiro. */
export function epifania(ano: number): number {
  return domingoEmOuDepois(dia(ano, 1, 2));
}

/** Batismo do Senhor: domingo depois da Epifania; se a Epifania cai em 7 ou 8, na segunda-feira seguinte. */
export function batismoDoSenhor(ano: number): number {
  const ep = epifania(ano);
  return ep >= dia(ano, 1, 7) ? ep + 1 : ep + 7;
}

/** O ano litúrgico começa no 1º domingo do Advento e leva o nome do ano civil em que termina. */
export function anoLiturgico(n: number): number {
  const ano = anoCivil(n);
  return n >= primeiroDomingoDoAdvento(ano) ? ano + 1 : ano;
}
