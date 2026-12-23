/**
 * Quando cantar a música (`musicas.indicacoes`, migração 013): uma lista de INDICAÇÕES, cada uma com os
 * momentos e onde eles valem — todas as missas, um tempo (com as semanas mais indicadas) ou missas, quantas
 * forem. "O justo crescerá como a palmeira" é Entrada em São José e no Comum dos Santos e Santas (1ª
 * indicação) e Ofertório na Natividade de São João Batista (2ª). Com uma indicação só, é o "Quando cantar" de
 * antes.
 *
 * A fonte amplia a ficha da celebração dela que já está numa indicação (`ampliacoes`): o Comum dos Santos do
 * Gradual Simples, com a ficha "Comum dos Santos e Santas", leva a música também aos Comuns dos Pastores e dos
 * Doutores, com os momentos daquela indicação. A música continua sendo DO Comum dos Santos: só serve também aos
 * outros. Fonte sem ficha numa indicação não muda a montagem (o formulário avisa).
 *
 * Cada indicação pode valer só em alguns anos litúrgicos (`anos`, migração 019; lib/ano-liturgico.ts): o Salmo do 2º
 * Domingo do Advento no Ano C. Sem o campo, vale nos três (as músicas de antes da 019).
 *
 * As colunas de antes (`momentos`, `abrangencia`, `missa_id`...) são calculadas pelo banco a partir daqui.
 */
import { anosEmOrdem, anosRestritos, type AnoLiturgico } from "./ano-liturgico";
import { nomeCurto } from "./catalogo";
import { indicacaoDaFonte, TEMPO_DO_APP, textoIndicada, type Fonte } from "./fontes";

export type Abrangencia = "todas" | "tempo_liturgico" | "data_especifica";

/** As abrangências na ordem do formulário, com o rótulo de "Em quais missas" (também no histórico). */
export const ABRANGENCIAS: { valor: Abrangencia; rotulo: string }[] = [
  { valor: "todas", rotulo: "Todas" },
  { valor: "tempo_liturgico", rotulo: "Um tempo" },
  { valor: "data_especifica", rotulo: "Missas" },
];

/** Uma indicação, como é gravada em `musicas.indicacoes`. */
export type Indicacao = {
  /** "Entrada", ou "p:<id>" do momento da paróquia. */
  momentos: string[];
  abrangencia: Abrangencia;
  /** Só em "Um tempo": o valor de TEMPOS_LITURGICOS ("Tempo Comum"). */
  tempo_liturgico: string | null;
  /** Só em "Missas": os ids das missas, na ordem em que foram escolhidas. */
  missas: string[];
  /** Só em "Um tempo": as semanas mais indicadas (as duas ou nenhuma). */
  semana_de: number | null;
  semana_ate: number | null;
  /**
   * Os anos litúrgicos em que a indicação vale, quando não são os três (A, B e C); sem o campo, vale nos três. No
   * formulário pode ficar vazio (nenhum ano marcado), e `oQueFalta` pede um.
   */
  anos?: AnoLiturgico[];
};

/** A indicação de uma música nova: "Missas", sem momento nem missa. */
export const indicacaoVazia = (): Indicacao => ({
  momentos: [],
  abrangencia: "data_especifica",
  tempo_liturgico: null,
  missas: [],
  semana_de: null,
  semana_ate: null,
});

const ABRANGENCIA_VALIDA = new Set<string>(ABRANGENCIAS.map((a) => a.valor));
const textos = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x !== "") : [];
const inteiro = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : null);

/** Lê `musicas.indicacoes` (JSONB) com segurança: só o que tem a forma de uma indicação. */
export function lerIndicacoes(valor: unknown): Indicacao[] {
  if (!Array.isArray(valor)) return [];
  return valor.flatMap((i): Indicacao[] => {
    if (!i || typeof i !== "object") return [];
    const r = i as Record<string, unknown>;
    if (typeof r.abrangencia !== "string" || !ABRANGENCIA_VALIDA.has(r.abrangencia)) return [];
    return [
      paraGravar({
        momentos: textos(r.momentos),
        abrangencia: r.abrangencia as Abrangencia,
        tempo_liturgico: typeof r.tempo_liturgico === "string" && r.tempo_liturgico ? r.tempo_liturgico : null,
        missas: textos(r.missas),
        semana_de: inteiro(r.semana_de),
        semana_ate: inteiro(r.semana_ate),
        anos: Array.isArray(r.anos) ? anosEmOrdem(r.anos) : undefined,
      }),
    ];
  });
}

/**
 * Só os campos da abrangência escolhida (o banco recusa os outros), sem repetidos. Os anos só quando não são os
 * três: a indicação de todos os anos fica como as de antes da 019, sem o campo.
 */
export function paraGravar(i: Indicacao): Indicacao {
  const tempo = i.abrangencia === "tempo_liturgico";
  const comSemanas = tempo && i.semana_de != null && i.semana_ate != null;
  const anos = anosRestritos(i.anos);
  return {
    momentos: [...new Set(i.momentos)],
    abrangencia: i.abrangencia,
    tempo_liturgico: tempo ? i.tempo_liturgico || null : null,
    missas: i.abrangencia === "data_especifica" ? [...new Set(i.missas)] : [],
    semana_de: comSemanas ? i.semana_de : null,
    semana_ate: comSemanas ? i.semana_ate : null,
    ...(anos ? { anos } : {}),
  };
}

/** Os momentos de todas as indicações, sem repetir (a lista, a página da música). */
export const momentosDasIndicacoes = (indicacoes: Indicacao[]): string[] => [
  ...new Set(indicacoes.flatMap((i) => i.momentos)),
];

/** "1ª", "2ª"... */
export const ordinal = (i: number) => `${i + 1}ª`;

/** "A", "A e B", "A, B e C". */
export function juntar(lista: string[]): string {
  if (lista.length < 2) return lista.join("");
  return `${lista.slice(0, -1).join(", ")} e ${lista[lista.length - 1]}`;
}

/** "no Comum dos Pastores", "em Todos os Santos": a celebração depois de "vale também". */
export const naCelebracao = (nome: string) => (/^Comum\b/.test(nome) ? `no ${nome}` : `em ${nome}`);

/** "no Comum dos Pastores e no Comum dos Doutores" (as chaves do catálogo). */
export const nasCelebracoes = (chaves: string[]) => juntar(chaves.map((c) => naCelebracao(nomeCurto(c))));

// ------------------------------------------------------------------------------------------------
// A fonte e as fichas
// ------------------------------------------------------------------------------------------------

/** O que uma fonte amplia numa indicação: a ficha (a missa da indicação) e as outras celebrações. */
export type Ampliacao = {
  fonte: Fonte;
  /** O id da missa da indicação que é uma das celebrações da fonte. */
  ficha: string;
  /** As chaves das outras celebrações da fonte, onde a música vale também. */
  extras: string[];
};

/**
 * O que cada fonte amplia nesta indicação: a fonte vale junto da ficha de uma das celebrações dela e leva a
 * música às outras. Só nas indicações de "Missas".
 */
export function ampliacoes(
  ind: Indicacao,
  fontes: Fonte[],
  chaveDaMissa: (id: string) => string | null,
): Ampliacao[] {
  if (ind.abrangencia !== "data_especifica" || ind.missas.length === 0) return [];
  const chaves = ind.missas.map(chaveDaMissa);
  return fontes.flatMap((fonte) => {
    const celebracoes = indicacaoDaFonte(fonte).celebracoes ?? [];
    const k = chaves.findIndex((c) => c !== null && celebracoes.includes(c));
    if (k < 0) return [];
    const extras = celebracoes.filter((c) => !chaves.includes(c));
    return extras.length > 0 ? [{ fonte, ficha: ind.missas[k], extras }] : [];
  });
}

/** Como a fonte está na música, para o formulário ("De onde vem"). */
export type SituacaoDaFonte =
  /** Não diz missa nenhuma (o Hinário, o tempo do Gradual Simples): nada a ver com as fichas. */
  | { tipo: "nada" }
  /** Diz celebrações, mas nenhuma está numa indicação: não muda a montagem. */
  | { tipo: "solta"; celebracoes: string[] }
  /** Está junto da ficha `ficha` (o id da missa) da indicação `indice`, e amplia (ou não) até `extras`. */
  | { tipo: "junto"; indice: number; ficha: string; extras: string[] };

export function situacaoDaFonte(
  fonte: Fonte,
  indicacoes: Indicacao[],
  chaveDaMissa: (id: string) => string | null,
): SituacaoDaFonte {
  const celebracoes = indicacaoDaFonte(fonte).celebracoes ?? [];
  if (celebracoes.length === 0) return { tipo: "nada" };
  for (const [indice, ind] of indicacoes.entries()) {
    if (ind.abrangencia !== "data_especifica") continue;
    const chaves = ind.missas.map(chaveDaMissa);
    const k = chaves.findIndex((c) => c !== null && celebracoes.includes(c));
    if (k >= 0)
      return { tipo: "junto", indice, ficha: ind.missas[k], extras: celebracoes.filter((c) => !chaves.includes(c)) };
  }
  return { tipo: "solta", celebracoes };
}

/** A indicação ainda sem onde valer: "Missas" sem missa, "Um tempo" sem tempo; "Todas", se for a única. */
const semOnde = (ind: Indicacao, total: number) =>
  (ind.abrangencia === "data_especifica" && ind.missas.length === 0) ||
  (ind.abrangencia === "tempo_liturgico" && !ind.tempo_liturgico) ||
  (ind.abrangencia === "todas" && total === 1);

/**
 * A fonte nova preenche onde a música vale, sem apagar uma escolha feita:
 *  · com a missa de um tempo (Gradual Simples, Tempo Comum, Missa II): a indicação daquele tempo ganha as
 *    semanas, se ainda não as tinha; sem ela, a 1ª indicação ainda sem onde valer passa a valer no tempo;
 *  · com as celebrações (a missa própria do Gradual Simples, a do Gradual Romano e do Missal): se uma delas
 *    já é ficha numa indicação, a fonte a amplia (só o aviso); senão, a 1ª indicação ainda sem onde valer
 *    ganha a ficha da 1ª celebração que existir no cadastro.
 * Devolve null quando não há nada a dizer.
 */
export function aplicarFonte(
  indicacoes: Indicacao[],
  fonte: Fonte,
  missaDaChave: (chave: string) => { id: string; nome: string } | null,
  chaveDaMissa: (id: string) => string | null,
): { indicacoes: Indicacao[]; aviso: string } | null {
  const ind = indicacaoDaFonte(fonte);
  const total = indicacoes.length;
  const naIndicacao = (i: number) => (total > 1 ? ` (${ordinal(i)} indicação)` : "");
  const trocar = (i: number, nova: Indicacao) => indicacoes.map((x, j) => (j === i ? nova : x));

  if (ind.tempo) {
    const tempo = TEMPO_DO_APP[ind.tempo.valor];
    if (!tempo) return null;
    const [de, ate] = ind.tempo.semanas;
    const doTempo = indicacoes.findIndex((x) => x.abrangencia === "tempo_liturgico" && x.tempo_liturgico === tempo);
    if (doTempo >= 0) {
      const atual = indicacoes[doTempo];
      if (atual.semana_de != null && atual.semana_ate != null) return null;
      return {
        indicacoes: trocar(doTempo, { ...atual, semana_de: de, semana_ate: ate }),
        aviso: `Semanas preenchidas pela fonte${naIndicacao(doTempo)}: ${textoIndicada(tempo, de, ate)}.`,
      };
    }
    const i = indicacoes.findIndex((x) => semOnde(x, total));
    if (i < 0) return null;
    return {
      indicacoes: trocar(i, {
        ...indicacoes[i],
        abrangencia: "tempo_liturgico",
        tempo_liturgico: tempo,
        missas: [],
        semana_de: de,
        semana_ate: ate,
      }),
      aviso: `"Em quais missas" preenchido pela fonte${naIndicacao(i)}: ${[tempo, textoIndicada(tempo, de, ate)]
        .filter(Boolean)
        .join(", ")}.`,
    };
  }

  if (!ind.celebracoes?.length) return null;
  const situacao = situacaoDaFonte(fonte, indicacoes, chaveDaMissa);
  if (situacao.tipo === "junto") {
    if (situacao.extras.length === 0) return null;
    const ficha = nomeCurto(chaveDaMissa(situacao.ficha) ?? "");
    return {
      indicacoes,
      aviso: `A fonte amplia a ficha ${ficha}${naIndicacao(situacao.indice)}: a música vale também ${nasCelebracoes(
        situacao.extras,
      )}, nos momentos dessa indicação.`,
    };
  }
  const missa = ind.celebracoes.map(missaDaChave).find((m) => m !== null);
  const i = indicacoes.findIndex((x) => semOnde(x, total));
  if (!missa || i < 0) return null;
  return {
    indicacoes: trocar(i, {
      ...indicacoes[i],
      abrangencia: "data_especifica",
      tempo_liturgico: null,
      missas: [missa.id],
      semana_de: null,
      semana_ate: null,
    }),
    aviso: `"Missas" preenchido pela fonte${naIndicacao(i)}: ${missa.nome}.`,
  };
}

/** A indicação ainda em branco (a da música nova): nem momento, nem onde valer. */
export const indicacaoEmBranco = (ind: Indicacao) =>
  ind.momentos.length === 0 &&
  ((ind.abrangencia === "data_especifica" && ind.missas.length === 0) ||
    (ind.abrangencia === "tempo_liturgico" && !ind.tempo_liturgico));

/** O que falta numa indicação, no campo dos momentos, no de onde ela vale ou no dos anos. */
export type FaltaNaIndicacao = { campo: "momentos" | "onde" | "anos"; texto: string };

/** O que falta numa indicação para concluir (e para salvar a música); null se está pronta. */
export function oQueFalta(ind: Indicacao): FaltaNaIndicacao | null {
  if (ind.momentos.length === 0) return { campo: "momentos", texto: "Marque ao menos um momento." };
  if (ind.abrangencia === "data_especifica" && ind.missas.length === 0)
    return { campo: "onde", texto: "Escolha ao menos uma missa." };
  if (ind.abrangencia === "tempo_liturgico" && !ind.tempo_liturgico)
    return { campo: "onde", texto: "Escolha o tempo litúrgico." };
  if (ind.anos && ind.anos.length === 0) return { campo: "anos", texto: "Marque ao menos um ano." };
  return null;
}
