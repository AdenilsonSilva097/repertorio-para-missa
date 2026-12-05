/**
 * De onde vem a música: Gradual Simples, Gradual Romano, Hinário Litúrgico da CNBB, um dos álbuns da CNBB
 * (o Antifonário do Missal Romano, os cantos da Semana Santa...) ou outro livro (portado do Cantate,
 * pastoral_musica/src/lib/fontes.ts). Uma música pode ter mais de uma fonte. É uma classificação simples:
 * o livro e a missa (a celebração, o álbum), nunca o texto dos livros. Fica gravada em `musicas.fontes`
 * (JSONB, migração 010; os álbuns da CNBB, desde a 014).
 *
 * Escolher a fonte preenche onde a música vale (`aplicarFonte`, em lib/indicacoes.ts), quando isso ainda não
 * foi escolhido: a Missa II do Tempo Comum do Gradual Simples marca o Tempo Comum, mais indicada da 5ª à 8ª
 * semana. A fonte com celebrações amplia a ficha de uma delas que já está numa indicação.
 */
import { nomeCurto } from "./catalogo";

export type Livro =
  | "gradual_simples"
  | "gradual_romano"
  | "hinario_cnbb"
  | "albuns_cnbb"
  | "outro"
  // De antes da 014: só para ler (o histórico; o app antigo ainda pode gravá-los). A 014 passou o
  // Antifonário para os álbuns da CNBB e tirou a "Antífona do Missal Romano" das músicas.
  | "antifonario_missal"
  | "missal_romano";

/** As fontes que dá para escolher (no cadastro e no filtro da lista). Na tela, "Fonte": nem todas são livros. */
export const LIVROS: { valor: Livro; rotulo: string }[] = [
  { valor: "gradual_simples", rotulo: "Gradual Simples" },
  { valor: "gradual_romano", rotulo: "Gradual Romano" },
  { valor: "hinario_cnbb", rotulo: "Hinário Litúrgico da CNBB" },
  { valor: "albuns_cnbb", rotulo: "Álbuns da CNBB" },
  { valor: "outro", rotulo: "Outra fonte" },
];

/** Os de antes da 014: ainda se leem e têm nome, mas não se escolhem. */
const LIVROS_DE_ANTES: { valor: Livro; rotulo: string }[] = [
  { valor: "antifonario_missal", rotulo: "Antifonário do Missal Romano" },
  { valor: "missal_romano", rotulo: "Antífona do Missal Romano" },
];
const TODOS_OS_LIVROS = [...LIVROS, ...LIVROS_DE_ANTES];

/** Um álbum da CNBB da lista: o título e, nos de nome longo, o subtítulo (na lista, embaixo do título). */
export type AlbumDaCnbb = { chave: string; titulo: string; subtitulo: string | null };

/** Os álbuns da CNBB da lista (a `parte` da fonte). Outro álbum vai pelo nome (`nome_livro`). */
export const ALBUNS_DA_CNBB: AlbumDaCnbb[] = [
  { chave: "cnbb:antifonario-missal", titulo: "Antifonário do Missal Romano", subtitulo: null },
  {
    chave: "cnbb:hosana-ao-filho-de-davi",
    titulo: "Hosana ao Filho de Davi",
    subtitulo: "Cantos para a Semana Santa",
  },
  {
    chave: "cnbb:misericordia-quaresma-c",
    titulo: "A misericórdia no caminho da Páscoa",
    subtitulo: "Cantos para o Tempo da Quaresma – Ano C",
  },
  { chave: "cnbb:vinde-adoremos", titulo: "Vinde, adoremos!", subtitulo: "Cantos para Advento e Natal" },
];
const albumDaCnbb = (chave: string | null) => ALBUNS_DA_CNBB.find((a) => a.chave === chave);

/**
 * O nome inteiro do álbum, numa linha: "Hosana ao Filho de Davi – Cantos para a Semana Santa"; depois de
 * "!" ou "?", sem o traço ("Vinde, adoremos! Cantos para Advento e Natal").
 */
export const nomeDoAlbum = (a: AlbumDaCnbb) =>
  !a.subtitulo ? a.titulo : `${a.titulo}${/[!?.]$/.test(a.titulo) ? "" : " –"} ${a.subtitulo}`;

/** Uma fonte, como é gravada em `musicas.fontes`. */
export type Fonte = {
  livro: Livro;
  /**
   * Gradual Simples: a missa ("gs:tempo-comum-2"); Gradual Romano: a celebração ("tempo:comum-15");
   * álbum da CNBB da lista: o álbum ("cnbb:vinde-adoremos").
   */
  parte: string | null;
  /** Em "outro livro" e no álbum da CNBB que não está na lista. */
  nome_livro: string | null;
  /** Só no Hinário. */
  volume: string | null;
};

export type MissaDoGradual = {
  chave: string;
  /** Para agrupar na lista: "Advento", "Tempo Comum", "Santos", "Comuns". */
  grupo: string;
  /** "Tempo Comum, Missa II", "Natal do Senhor", "Comum dos Mártires". */
  nome: string;
  /** Missas de um tempo, mais indicadas em algumas semanas (a divisão é da paróquia; o livro deixa livre). */
  tempo?: { valor: string; semanas: [number, number] };
  /** Missas próprias de uma celebração (ou de um Comum): as chaves do catálogo. */
  celebracoes?: string[];
};

const doTempo = (
  chave: string,
  grupo: string,
  nome: string,
  valor: string,
  de: number,
  ate: number,
): MissaDoGradual => ({
  chave: `gs:${chave}`,
  grupo,
  nome,
  tempo: { valor, semanas: [de, ate] },
});
const propria = (
  chave: string,
  grupo: string,
  celebracoes: string[],
  nome = nomeCurto(celebracoes[0]),
): MissaDoGradual => ({
  chave: `gs:${chave}`,
  grupo,
  nome,
  celebracoes,
});

const ROMANOS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];
/** Divisão do Tempo Comum adotada pela paróquia (o Gradual Simples deixa a critério de cada um). */
const SEMANAS_DO_TEMPO_COMUM: [number, number][] = [
  [1, 4],
  [5, 8],
  [9, 12],
  [13, 17],
  [18, 22],
  [23, 25],
  [26, 29],
  [30, 33],
];
const SANTOS_DO_GRADUAL = [
  "02-02",
  "03-19",
  "03-25",
  "06-24",
  "06-29",
  "08-06",
  "08-15",
  "09-08",
  "09-14",
  "09-29",
  "11-01",
  "12-08",
];

/** As missas do Gradual Simples (edição típica de 1975), na ordem do livro. */
export const MISSAS_DO_GRADUAL: MissaDoGradual[] = [
  doTempo("advento-1", "Advento", "Advento, Missa I", "advento", 1, 2),
  doTempo("advento-2", "Advento", "Advento, Missa II", "advento", 3, 4),
  propria("natal", "Tempo do Natal", ["tempo:natal"], "Natal do Senhor"),
  propria("sagrada-familia", "Tempo do Natal", ["tempo:sagrada-familia"]),
  propria("epifania", "Tempo do Natal", ["tempo:epifania"]),
  propria("batismo", "Tempo do Natal", ["tempo:batismo"]),
  // Na Quaresma, a missa de cada domingo vale para a sua semana; a de Cinzas, até o sábado seguinte.
  doTempo("cinzas", "Quaresma", "Quarta-feira de Cinzas", "quaresma", 0, 0),
  ...[1, 2, 3, 4, 5].map((i) =>
    doTempo(`quaresma-${i}`, "Quaresma", `Quaresma, ${i}º domingo`, "quaresma", i, i),
  ),
  propria("ramos", "Semana Santa", ["tempo:ramos"]),
  propria("missa-crisma", "Semana Santa", ["tempo:missa-crisma"]),
  propria("ceia", "Semana Santa", ["tempo:quinta-santa"], "Missa da Ceia do Senhor"),
  propria("sexta-paixao", "Semana Santa", ["tempo:sexta-paixao"]),
  propria("vigilia-pascal", "Semana Santa", ["tempo:vigilia-pascal"]),
  propria("pascoa", "Páscoa", ["tempo:pascoa"], "Domingo da Ressurreição"),
  doTempo("pascoa-1", "Páscoa", "Páscoa, Missa I", "pascoa", 2, 4),
  doTempo("pascoa-2", "Páscoa", "Páscoa, Missa II", "pascoa", 5, 7),
  propria("ascensao", "Páscoa", ["tempo:ascensao"]),
  propria("pentecostes", "Páscoa", ["tempo:pentecostes"]),
  propria("trindade", "Tempo Comum", ["tempo:trindade"]),
  propria("corpus", "Tempo Comum", ["tempo:corpus"]),
  propria("sagrado-coracao", "Tempo Comum", ["tempo:sagrado-coracao"]),
  ...SEMANAS_DO_TEMPO_COMUM.map(([de, ate], i) =>
    doTempo(
      `tempo-comum-${i + 1}`,
      "Tempo Comum",
      `Tempo Comum, Missa ${ROMANOS[i]}`,
      "tempo_comum",
      de,
      ate,
    ),
  ),
  propria("cristo-rei", "Tempo Comum", ["tempo:cristo-rei"]),
  ...SANTOS_DO_GRADUAL.map((data) => propria(`santo-${data}`, "Santos", [`santo:${data}`])),
  // Os Comuns do Gradual são seis; ligados aos do Missal (Santos: pastores e doutores; Santas: virgens).
  propria("comum-dedicacao", "Comuns", ["comum:dedicacao"], "Comum da Dedicação de uma Igreja"),
  propria("comum-maria", "Comuns", ["comum:maria"], "Comum de Nossa Senhora"),
  propria("comum-apostolos", "Comuns", ["comum:apostolos"], "Comum dos Apóstolos"),
  propria("comum-martires", "Comuns", ["comum:martires"], "Comum dos Mártires"),
  propria(
    "comum-santos",
    "Comuns",
    ["comum:santos", "comum:pastores", "comum:doutores"],
    "Comum dos Santos",
  ),
  propria("comum-santas", "Comuns", ["comum:virgens", "comum:santos"], "Comum das Santas"),
  propria(
    "casamento",
    "Missas rituais e pelos defuntos",
    ["sacramento:casamento"],
    "Missa pelos esposos",
  ),
  propria(
    "defuntos",
    "Missas rituais e pelos defuntos",
    ["sacramento:exequias", "santo:11-02"],
    "Missa pelos defuntos e exéquias",
  ),
];

const PORCHAVE = new Map(MISSAS_DO_GRADUAL.map((m) => [m.chave, m]));
export const missaDoGradual = (chave: string | null) => (chave ? PORCHAVE.get(chave) : undefined);

/** As missas em grupos, para a lista de escolha. */
export function missasPorGrupo(): { grupo: string; missas: MissaDoGradual[] }[] {
  const grupos: { grupo: string; missas: MissaDoGradual[] }[] = [];
  for (const m of MISSAS_DO_GRADUAL) {
    const g = grupos.find((x) => x.grupo === m.grupo);
    if (g) g.missas.push(m);
    else grupos.push({ grupo: m.grupo, missas: [m] });
  }
  return grupos;
}

// ------------------------------------------------------------------------------------------------
// Semanas em que a música é mais indicada
// ------------------------------------------------------------------------------------------------

/**
 * Tempo do motor litúrgico ("tempo_comum") ↔ valor de `musicas.tempo_liturgico` ("Tempo Comum"). Só os
 * tempos que têm semanas: Natal e Tríduo não têm.
 */
export const TEMPO_DAS_SEMANAS: Record<string, string> = {
  Advento: "advento",
  Quaresma: "quaresma",
  "Tempo Pascal": "pascoa",
  "Tempo Comum": "tempo_comum",
};

/** Semanas de cada tempo (0 na Quaresma: de Cinzas ao sábado seguinte). Natal e Semana Santa não têm. */
export const SEMANAS_DO_TEMPO: Record<string, number[]> = {
  advento: [1, 2, 3, 4],
  quaresma: [0, 1, 2, 3, 4, 5],
  pascoa: [1, 2, 3, 4, 5, 6, 7],
  tempo_comum: Array.from({ length: 34 }, (_, i) => i + 1),
};

/** As semanas que dá para escolher num tempo do app ("Tempo Comum"); vazio se o tempo não tem semanas. */
export const semanasDoTempo = (tempoLiturgico: string): number[] =>
  SEMANAS_DO_TEMPO[TEMPO_DAS_SEMANAS[tempoLiturgico]] ?? [];

export const rotuloDaSemana = (tempo: string, semana: number) =>
  tempo === "quaresma" && semana === 0 ? "Cinzas" : `${semana}ª`;

/** "da 5ª à 8ª semana", "na 2ª semana", "depois das Cinzas". `tempo` é o do motor ("quaresma"). */
export function textoDasSemanas(tempo: string, de: number, ate: number): string {
  if (tempo === "quaresma" && de === 0 && ate === 0) return "depois das Cinzas";
  if (de === ate) return `na ${rotuloDaSemana(tempo, de)} semana`;
  return tempo === "quaresma" && de === 0
    ? `de Cinzas à ${ate}ª semana`
    : `da ${rotuloDaSemana(tempo, de)} à ${ate}ª semana`;
}

/** "mais indicada da 5ª à 8ª semana" para uma música do app (tempo "Tempo Comum"), ou null. */
export function textoIndicada(
  tempoLiturgico: string | null,
  semanaDe: number | null,
  semanaAte: number | null,
): string | null {
  const tempo = tempoLiturgico ? TEMPO_DAS_SEMANAS[tempoLiturgico] : undefined;
  if (!tempo || semanaDe == null || semanaAte == null) return null;
  return `mais indicada ${textoDasSemanas(tempo, semanaDe, semanaAte)}`;
}

// ------------------------------------------------------------------------------------------------
// Rótulos e o que a fonte preenche
// ------------------------------------------------------------------------------------------------

const rotuloDoLivro = (livro: Livro) =>
  TODOS_OS_LIVROS.find((l) => l.valor === livro)?.rotulo ?? livro;

/** Nome curto do livro, para as etiquetas da lista: "Gradual Simples", "Hinário CNBB vol. III". */
export function rotuloCurtoDaFonte(f: Pick<Fonte, "livro" | "nome_livro" | "volume">): string {
  const CURTOS: Record<Livro, string> = {
    gradual_simples: "Gradual Simples",
    gradual_romano: "Gradual Romano",
    hinario_cnbb: "Hinário CNBB",
    albuns_cnbb: "Álbum da CNBB",
    antifonario_missal: "Antifonário do Missal",
    missal_romano: "Missal Romano",
    outro: "Outra fonte",
  };
  if (f.livro === "outro") return f.nome_livro ?? CURTOS.outro;
  return f.volume ? `${CURTOS[f.livro]} vol. ${f.volume}` : CURTOS[f.livro];
}

/**
 * "Gradual Simples · Tempo Comum, Missa II", "Hinário Litúrgico da CNBB · vol. III",
 * "Álbum da CNBB · Vinde, adoremos! Cantos para Advento e Natal".
 */
export function rotuloDaFonte(f: Fonte): string {
  if (f.livro === "albuns_cnbb") {
    const album = albumDaCnbb(f.parte);
    return ["Álbum da CNBB", album ? nomeDoAlbum(album) : f.nome_livro].filter(Boolean).join(" · ");
  }
  const partes: (string | null | undefined)[] = [
    f.livro === "outro" ? f.nome_livro : rotuloDoLivro(f.livro),
  ];
  if (f.livro === "gradual_simples") partes.push(missaDoGradual(f.parte)?.nome);
  else if (f.parte) partes.push(nomeCurto(f.parte));
  if (f.volume) partes.push(`vol. ${f.volume}`);
  return partes.filter(Boolean).join(" · ");
}

/** Lê `musicas.fontes` (JSONB) com segurança: só o que tem a forma de uma fonte. */
export function lerFontes(valor: unknown): Fonte[] {
  if (!Array.isArray(valor)) return [];
  return valor.flatMap((f) => {
    if (!f || typeof f !== "object") return [];
    const { livro, parte, nome_livro, volume } = f as Record<string, unknown>;
    if (!TODOS_OS_LIVROS.some((l) => l.valor === livro)) return [];
    const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
    return [
      {
        livro: livro as Livro,
        parte: texto(parte),
        nome_livro: texto(nome_livro),
        volume: texto(volume),
      },
    ];
  });
}

/** O que a fonte diz sobre onde a música vale: o tempo (com as semanas) ou as celebrações. */
export type IndicacaoDaFonte = {
  tempo?: { valor: string; semanas: [number, number] };
  celebracoes?: string[];
};

export function indicacaoDaFonte(f: Fonte): IndicacaoDaFonte {
  const indicacao: IndicacaoDaFonte = {};
  if (f.livro === "gradual_simples") {
    const missa = missaDoGradual(f.parte);
    if (missa?.tempo) indicacao.tempo = missa.tempo;
    if (missa?.celebracoes) indicacao.celebracoes = missa.celebracoes;
  } else if ((f.livro === "gradual_romano" || f.livro === "missal_romano") && f.parte) {
    // A Antífona do Missal Romano é de antes da 014: fica como em `celebracoes_da_fonte()` (013).
    indicacao.celebracoes = [f.parte];
  }
  return indicacao;
}

/** Valor de `musicas.tempo_liturgico` para o tempo do motor ("tempo_comum" → "Tempo Comum"). */
export const TEMPO_DO_APP: Record<string, string> = Object.fromEntries(
  Object.entries(TEMPO_DAS_SEMANAS).map(([app, motor]) => [motor, app]),
);
