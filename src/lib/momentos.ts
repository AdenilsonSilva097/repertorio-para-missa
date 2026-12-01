/**
 * Momentos da missa e da paróquia (migração 011).
 *
 * Uma música tem um ou mais momentos (`musicas.momentos`): o nome de um momento da missa ("Entrada") ou
 * "p:<id>" de um momento criado pela paróquia ("Homenagem às mães", tabela `momentos_paroquia`). Os da
 * missa são fixos, na ordem da celebração; os da paróquia se renomeiam e se juntam na tela Momentos.
 */

/** Os momentos da missa, na ordem da celebração. Os mesmos valores do CHECK `momentos_validos`. */
export const MOMENTOS_DA_MISSA = [
  "Entrada",
  "Ato Penitencial",
  "Kyrie",
  "Glória",
  "Salmo",
  "Sequência",
  "Aclamação",
  "Ofertório",
  "Santo",
  "Cordeiro",
  "Comunhão",
  "Pós-comunhão",
  "Final",
];

export type MomentoDaParoquia = { id: string; nome: string };

export const ehDaMissa = (valor: string | null) => valor !== null && MOMENTOS_DA_MISSA.includes(valor);

/** "p:<id>": o valor gravado na música para um momento da paróquia. */
export const valorDaParoquia = (id: string) => `p:${id}`;

/** O nome para mostrar: o da missa como está; o da paróquia pelo id (renomear muda em todo lugar). */
export function rotuloDoMomento(valor: string, daParoquia: MomentoDaParoquia[]): string {
  if (!valor.startsWith("p:")) return valor;
  return daParoquia.find((m) => valorDaParoquia(m.id) === valor)?.nome ?? "Momento apagado";
}

/** Os da missa na ordem da celebração; depois os da paróquia, em ordem alfabética. */
export function ordenarMomentos(valores: string[], daParoquia: MomentoDaParoquia[]): string[] {
  const posicao = (v: string) => {
    const i = MOMENTOS_DA_MISSA.indexOf(v);
    return i >= 0 ? i : MOMENTOS_DA_MISSA.length;
  };
  return [...new Set(valores)].sort(
    (a, b) =>
      posicao(a) - posicao(b) ||
      rotuloDoMomento(a, daParoquia).localeCompare(rotuloDoMomento(b, daParoquia), "pt-BR"),
  );
}

/**
 * Sem acento, em minúsculas e com o hífen como espaço, para comparar nomes ("Homenagem as maes" =
 * "Homenagem às mães"; "pos comunhao" = "Pós-comunhão").
 */
export const semAcento = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[\s\-‐–—]+/g, " ")
    .trim();

/** O momento (da missa ou da paróquia) com o mesmo nome, para não criar outro igual. */
export function momentoComONome(nome: string, daParoquia: MomentoDaParoquia[]): string | null {
  const alvo = semAcento(nome);
  const daMissa = MOMENTOS_DA_MISSA.find((m) => semAcento(m) === alvo);
  if (daMissa) return daMissa;
  const p = daParoquia.find((m) => semAcento(m.nome) === alvo);
  return p ? valorDaParoquia(p.id) : null;
}
