/**
 * Calendário litúrgico do Brasil (rito romano), calculado no aparelho, sem internet.
 * Motor portado do Cantate (pastoral_musica/src/lib/liturgia): ao corrigir uma regra, corrija nos dois.
 *
 * - Próprio do Tempo ([temporal.ts](./temporal.ts)) e Próprio dos Santos ([santoral.ts](./santoral.ts)),
 *   decididos pela Tabela dos dias litúrgicos ([calendario.ts](./calendario.ts)).
 * - Regras do Brasil conferidas nos Diretórios da Liturgia da CNBB (2024 a 2026): Epifania, Ascensão,
 *   São Pedro e São Paulo, Assunção e Todos os Santos no domingo; Aparecida; os santos do próprio.
 * - Missa da tarde: sábado a partir das 16h já é a do domingo; a véspera de Natal, Epifania, Ascensão,
 *   Pentecostes, São João Batista, São Pedro e São Paulo e Assunção tem a missa vespertina da vigília; sábado
 *   santo à noite é a Vigília Pascal.
 */
import { anoCivil, deTexto, dia, diaDaPascoa, diaDaSemana, DIA_MS, paraTexto } from "./datas";
import { calendarioDoAno, vigiliaDe } from "./calendario";
import type { CorLiturgica, DiaLiturgico } from "./tipos";

export type {
  Comum,
  CorLiturgica,
  DiaLiturgico,
  Grau,
  Opcao,
  TempoLiturgico,
  Votiva,
} from "./tipos";
export { calendarioDoAno, SANTA_MARIA_NO_SABADO } from "./calendario";
export { comunsDoSanto, SANTORAL, type EntradaDoSantoral } from "./santoral";

/** Domingo da Páscoa, "AAAA-MM-DD". */
export function pascoa(ano: number): string {
  return paraTexto(diaDaPascoa(ano));
}

function doDia(n: number): DiaLiturgico {
  return calendarioDoAno(anoCivil(n)).get(paraTexto(n))!;
}

/** "AAAA-MM-DD" (ou Date) → dia litúrgico. Com hora, a missa da tarde pode já ser a do dia seguinte. */
export function diaLiturgico(quando: string | Date): DiaLiturgico {
  if (typeof quando === "string") return doDia(deTexto(quando));
  const n = dia(quando.getFullYear(), quando.getMonth() + 1, quando.getDate());
  if (quando.getHours() < 16) {
    const d = doDia(n);
    // Na Quinta-feira Santa, a única missa da manhã é a do Crisma (a da Ceia do Senhor é à tarde).
    return d.chave === "tempo:quinta-santa"
      ? { ...d, nome: "Missa do Crisma", chave: "tempo:missa-crisma" }
      : d;
  }

  const amanha = doDia(n + 1);
  if (amanha.nome.startsWith("Domingo da Páscoa"))
    return {
      ...amanha,
      nome: "Vigília Pascal",
      chave: "tempo:vigilia-pascal",
      creio: false,
      vigilia: true,
    };
  const vigilia = vigiliaDe(amanha.data);
  if (vigilia) return { ...amanha, nome: vigilia, vigilia: true };
  if (diaDaSemana(n) === 6) return amanha;
  return doDia(n);
}

/** Os dias litúrgicos de um intervalo (inclusive), em ordem. */
export function diasLiturgicos(de: string, ate: string): DiaLiturgico[] {
  const dias: DiaLiturgico[] = [];
  for (let n = deTexto(de); n <= deTexto(ate); n++) dias.push(doDia(n));
  return dias;
}

/** Classe da barra de cor (como no protótipo). */
export const CLASSE_COR: Record<CorLiturgica, string> = {
  roxo: "bg-[#6a1b9a]",
  rosa: "bg-[#d77fa1]",
  branco: "bg-[#e6dfcd]",
  verde: "bg-[#2e7d32]",
  vermelho: "bg-[#c62828]",
};

/**
 * Leituras do dia (link, sem copiar os textos). O Vatican News publica as páginas com algumas semanas de
 * antecedência; para datas mais distantes, devolve null.
 */
export function linkLeituras(data: string, hoje: Date): string | null {
  const [a, m, d] = data.split("-");
  const limite = new Date(hoje.getTime() + 35 * DIA_MS);
  if (new Date(Number(a), Number(m) - 1, Number(d)) > limite) return null;
  return `https://www.vaticannews.va/pt/palavra-do-dia/${a}/${m}/${d}.html`;
}
