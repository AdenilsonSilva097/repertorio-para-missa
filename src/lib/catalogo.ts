/**
 * Catálogo das celebrações (portado do Cantate): o Próprio do Tempo, todos os santos do calendário do
 * Brasil, os Comuns do Missal e os sacramentos. Cada celebração tem uma chave estável, a mesma que o motor
 * litúrgico dá a cada dia (`DiaLiturgico.chave`) e a mesma da coluna `missas.chave` (migração 009): é por
 * ela que a data escolhida casa com a missa cadastrada.
 *
 * Chaves: "tempo:cristo-rei", "tempo:comum-15", "santo:10-28", "santo:01-20:sebastiao", "comum:martires",
 * "sacramento:casamento"; as missas de uma celebração, com o sufixo: "tempo:natal:noite", "santo:06-24:vigilia".
 * O motor dá a chave da celebração; as missas dela (o Natal, as vigílias) só existem aqui e em `missas`.
 */
import {
  comunsDoSanto,
  SANTA_MARIA_NO_SABADO,
  SANTORAL,
  type Comum,
  type CorLiturgica,
  type EntradaDoSantoral,
} from "./liturgia";

export type Categoria =
  "advento" | "quaresma" | "pascoa" | "comum" | "maria" | "santos" | "comuns" | "sacramentos";

export type GrauNoCatalogo = "solenidade" | "festa" | "memoria" | "memoria_facultativa" | "domingo";

export type Celebracao = {
  chave: string;
  nome: string;
  /** Para etiquetas e listas: "Cristo Rei", "Santos Pedro e Paulo", "Nossa Senhora Aparecida". */
  curto: string;
  categoria: Categoria;
  /** Quando é: "25/12", "Domingo do Tempo Comum", "29/6 (no Brasil, no domingo entre 28/6 e 4/7)". */
  quando: string;
  grau: GrauNoCatalogo | null;
  cor: CorLiturgica | null;
  /** Mês dos santos (para a lista por mês). */
  mes?: number;
  /** Comuns que a celebração usa (uma música do Comum serve nela). */
  comuns: Comum[];
  /** Outros nomes que a busca acha: "Corpus Christi", "São Judas Tadeu", "Finados". */
  apelidos: string[];
  /** Domingos e festas com leituras do Ano A, B ou C: a música pode valer só num deles. */
  porAno?: boolean;
  /**
   * Nas missas de uma celebração que tem mais de uma no Missal (`MISSAS_DAS_CELEBRACOES`): a chave da
   * celebração ("tempo:natal") e qual missa é. A música da celebração serve em todas as missas dela.
   */
  mae?: string;
  qual?: QualMissa;
};

/** Qual das missas de uma celebração: a da vigília (na véspera, à tarde) e, no Natal, a da noite, da aurora e do dia. */
export type QualMissa = "vigilia" | "noite" | "aurora" | "dia";

type Extra = Partial<Pick<Celebracao, "curto" | "comuns" | "apelidos" | "porAno">>;

function doTempo(
  chave: string,
  nome: string,
  categoria: Categoria,
  quando: string,
  grau: GrauNoCatalogo | null,
  cor: CorLiturgica,
  extra: Extra = {},
): Celebracao {
  return {
    chave: `tempo:${chave}`,
    nome,
    curto: nome,
    categoria,
    quando,
    grau,
    cor,
    comuns: [],
    apelidos: [],
    ...extra,
  };
}

const intervalo = (de: number, ate: number) =>
  Array.from({ length: ate - de + 1 }, (_, i) => de + i);

/** Próprio do Tempo, na ordem do ano litúrgico. Os nomes são os do motor (Diretório da CNBB). */
const TEMPO: Celebracao[] = [
  ...intervalo(1, 4).map((i) =>
    doTempo(
      `advento-${i}`,
      `${i}º Domingo do Advento`,
      "advento",
      "Domingo do Advento",
      "domingo",
      i === 3 ? "rosa" : "roxo",
      {
        porAno: true,
        apelidos: i === 3 ? ["Gaudete"] : [],
      },
    ),
  ),
  doTempo(
    "natal",
    "Natal de Nosso Senhor Jesus Cristo",
    "advento",
    "25/12",
    "solenidade",
    "branco",
    {
      curto: "Natal",
      apelidos: ["Natal do Senhor"],
    },
  ),
  doTempo(
    "sagrada-familia",
    "Sagrada Família, Jesus, Maria e José",
    "advento",
    "Domingo depois do Natal",
    "festa",
    "branco",
    {
      curto: "Sagrada Família",
      porAno: true,
    },
  ),
  doTempo("mae-de-deus", "Santa Maria, Mãe de Deus", "advento", "1º/1", "solenidade", "branco", {
    comuns: ["maria"],
    apelidos: ["Ano Novo", "Nossa Senhora, Mãe de Deus"],
  }),
  doTempo(
    "epifania",
    "Epifania do Senhor",
    "advento",
    "Domingo entre 2 e 8 de janeiro",
    "solenidade",
    "branco",
    {
      curto: "Epifania",
      apelidos: ["Reis", "Santos Reis"],
    },
  ),
  doTempo(
    "batismo",
    "Batismo do Senhor",
    "advento",
    "Domingo depois da Epifania",
    "festa",
    "branco",
    {
      porAno: true,
    },
  ),
  doTempo("cinzas", "Quarta-feira de Cinzas", "quaresma", "Início da Quaresma", null, "roxo", {
    curto: "Cinzas",
  }),
  ...intervalo(1, 5).map((i) =>
    doTempo(
      `quaresma-${i}`,
      `${i}º Domingo da Quaresma`,
      "quaresma",
      "Domingo da Quaresma",
      "domingo",
      i === 4 ? "rosa" : "roxo",
      {
        porAno: true,
        apelidos: i === 4 ? ["Laetare"] : [],
      },
    ),
  ),
  doTempo(
    "ramos",
    "Domingo de Ramos e da Paixão do Senhor",
    "quaresma",
    "Semana Santa",
    "domingo",
    "vermelho",
    {
      curto: "Domingo de Ramos",
      porAno: true,
    },
  ),
  doTempo(
    "quinta-santa",
    "Quinta-feira Santa",
    "quaresma",
    "Missa da Ceia do Senhor",
    null,
    "branco",
    {
      apelidos: ["Lava-pés", "Ceia do Senhor"],
    },
  ),
  doTempo(
    "missa-crisma",
    "Missa do Crisma",
    "quaresma",
    "Quinta-feira Santa de manhã (ou outro dia perto da Páscoa)",
    null,
    "branco",
    { apelidos: ["Missa Crismal", "Santos Óleos"] },
  ),
  doTempo(
    "sexta-paixao",
    "Sexta-feira da Paixão do Senhor",
    "quaresma",
    "Tríduo pascal",
    null,
    "vermelho",
    {
      curto: "Sexta-feira da Paixão",
      apelidos: ["Sexta-feira Santa"],
    },
  ),
  doTempo(
    "vigilia-pascal",
    "Vigília Pascal",
    "quaresma",
    "Sábado Santo à noite",
    "solenidade",
    "branco",
  ),
  doTempo(
    "pascoa",
    "Domingo da Páscoa na Ressurreição do Senhor",
    "pascoa",
    "Domingo da Páscoa",
    "solenidade",
    "branco",
    {
      curto: "Páscoa",
      apelidos: ["Ressurreição"],
    },
  ),
  ...intervalo(2, 6).map((i) =>
    doTempo(
      `pascoa-${i}`,
      `${i}º Domingo da Páscoa`,
      "pascoa",
      "Domingo da Páscoa",
      "domingo",
      "branco",
      {
        porAno: true,
        apelidos: i === 2 ? ["Divina Misericórdia"] : [],
      },
    ),
  ),
  doTempo(
    "ascensao",
    "Ascensão do Senhor",
    "pascoa",
    "7º Domingo da Páscoa",
    "solenidade",
    "branco",
    {
      porAno: true,
    },
  ),
  doTempo(
    "pentecostes",
    "Domingo de Pentecostes",
    "pascoa",
    "50 dias depois da Páscoa",
    "solenidade",
    "vermelho",
    {
      curto: "Pentecostes",
      porAno: true,
      apelidos: ["Espírito Santo"],
    },
  ),
  doTempo(
    "trindade",
    "Santíssima Trindade",
    "comum",
    "Domingo depois de Pentecostes",
    "solenidade",
    "branco",
    {
      porAno: true,
    },
  ),
  doTempo(
    "corpus",
    "Santíssimo Corpo e Sangue de Cristo",
    "comum",
    "Quinta-feira depois da Trindade",
    "solenidade",
    "branco",
    {
      curto: "Corpus Christi",
      porAno: true,
      apelidos: ["Corpus Christi"],
    },
  ),
  doTempo(
    "sagrado-coracao",
    "Sagrado Coração de Jesus",
    "comum",
    "Sexta-feira depois de Corpus Christi",
    "solenidade",
    "branco",
    {
      porAno: true,
    },
  ),
  doTempo(
    "mae-da-igreja",
    "Bem-aventurada Virgem Maria, Mãe da Igreja",
    "maria",
    "Segunda-feira depois de Pentecostes",
    "memoria",
    "branco",
    {
      curto: "Nossa Senhora, Mãe da Igreja",
      comuns: ["maria"],
    },
  ),
  doTempo(
    "imaculado-coracao",
    "Imaculado Coração da Bem-aventurada Virgem Maria",
    "maria",
    "Sábado depois do Sagrado Coração",
    "memoria",
    "branco",
    {
      curto: "Imaculado Coração de Maria",
      comuns: ["maria"],
    },
  ),
  {
    ...doTempo(
      "",
      "Santa Maria no Sábado",
      "maria",
      "Sábados do Tempo Comum",
      "memoria_facultativa",
      "branco",
      {
        comuns: ["maria"],
      },
    ),
    chave: SANTA_MARIA_NO_SABADO,
  },
  ...intervalo(2, 33).map((i) =>
    doTempo(
      `comum-${i}`,
      `${i}º Domingo do Tempo Comum`,
      "comum",
      "Domingo do Tempo Comum",
      "domingo",
      "verde",
      {
        porAno: true,
      },
    ),
  ),
  doTempo(
    "cristo-rei",
    "Nosso Senhor Jesus Cristo, Rei do Universo",
    "comum",
    "Último domingo do Tempo Comum",
    "solenidade",
    "branco",
    {
      curto: "Cristo Rei",
      porAno: true,
      apelidos: ["Cristo Rei"],
    },
  ),
];

/** Nomes populares dos santos, para a busca. */
const APELIDOS: Record<string, string[]> = {
  "santo:10-28": ["São Judas Tadeu", "São Simão"],
  "santo:10-12": ["Nossa Senhora Aparecida", "Padroeira do Brasil"],
  "santo:10-25": ["Frei Galvão"],
  "santo:08-13": ["Irmã Dulce", "Santa Dulce dos Pobres"],
  "santo:11-02": ["Finados", "Fiéis defuntos"],
  "santo:12-27": ["São João Evangelista"],
  "santo:09-29": ["São Miguel Arcanjo"],
  "santo:06-29": ["São Pedro", "São Paulo"],
  "santo:06-24": ["São João Batista", "São João"],
  "santo:12-08": ["Imaculada Conceição"],
  "santo:03-25": ["Anunciação"],
};

const GRAU_DO_SANTO: Record<EntradaDoSantoral["grau"], GrauNoCatalogo | null> = {
  S: "solenidade",
  F: "festa",
  M: "memoria",
  m: "memoria_facultativa",
  Finados: null,
};

const QUANDO_TRANSFERIDA: Record<NonNullable<EntradaDoSantoral["transferencia"]>, string> = {
  domingo_entre_28_6_e_4_7: "29/6 (no Brasil, no domingo entre 28/6 e 4/7)",
  domingo_seguinte: "15/8 (no Brasil, no domingo seguinte)",
  todos_os_santos: "1º/11 (no Brasil, no domingo seguinte)",
};

/** "Bem-aventurada Virgem Maria do Rosário" → "Nossa Senhora do Rosário" (como o povo diz). */
const comoNossaSenhora = (nome: string) =>
  nome
    .replace(/^Bem-aventurada Virgem Maria,? /, "Nossa Senhora ")
    .replace(/ da Bem-aventurada Virgem Maria/, " de Nossa Senhora");

/**
 * Nome sem os títulos: "Santa Rita de Cássia, religiosa" → "Santa Rita de Cássia"; "Santos Ponciano, papa, e
 * Hipólito, presbítero, mártires" → "Santos Ponciano e Hipólito"; "Santos Marta, Maria e Lázaro" fica igual.
 */
function semTitulos(nome: string): string {
  const [primeiro, ...resto] = nome.split(", ");
  return resto.reduce((curto, parte) => {
    if (parte.startsWith("e ")) return `${curto} ${parte}`;
    if (/^[A-ZÀ-Ú]/.test(parte) && !/^(Apóstol|Evangelista|Bem-aventurada)/.test(parte))
      return `${curto}, ${parte}`;
    return curto;
  }, primeiro);
}

function doSanto(e: EntradaDoSantoral): Celebracao {
  const [mes, dia] = e.data.split("-").map(Number);
  const popular = comoNossaSenhora(e.nome);
  const curto = semTitulos(e.maria ? popular : e.nome);
  return {
    chave: e.chave,
    nome: e.nome,
    curto: e.chave === "santo:10-12" ? "Nossa Senhora Aparecida" : curto,
    categoria: e.maria ? "maria" : "santos",
    quando: e.transferencia
      ? QUANDO_TRANSFERIDA[e.transferencia]
      : `${dia === 1 ? "1º" : dia}/${mes}`,
    grau: GRAU_DO_SANTO[e.grau],
    cor: e.cor,
    mes,
    comuns: comunsDoSanto(e),
    apelidos: [...(APELIDOS[e.chave] ?? []), ...(popular !== e.nome ? [popular] : [])],
  };
}

export const NOME_DO_COMUM: Record<Comum, string> = {
  maria: "Comum da Bem-aventurada Virgem Maria",
  apostolos: "Comum dos Apóstolos",
  martires: "Comum dos Mártires",
  pastores: "Comum dos Pastores",
  doutores: "Comum dos Doutores da Igreja",
  virgens: "Comum das Virgens",
  santos: "Comum dos Santos e Santas",
  dedicacao: "Comum da Dedicação de uma Igreja",
};

const COMUNS: [Comum, string, string[]][] = [
  ["maria", "Nossa Senhora: festas e memórias de Maria", ["Comum de Nossa Senhora", "Marianas"]],
  [
    "apostolos",
    "Apóstolos e Evangelistas (da Liturgia das Horas; no Missal, cada um tem missa própria)",
    ["Evangelistas"],
  ],
  ["martires", "Mártires", []],
  [
    "pastores",
    "Papas, bispos, presbíteros e missionários",
    ["Papas", "Bispos", "Padres", "Missionários"],
  ],
  ["doutores", "Doutores da Igreja", []],
  ["virgens", "Virgens", []],
  ["santos", "Religiosos, monges, leigos, santas mulheres…", ["Religiosos", "Santas mulheres"]],
  ["dedicacao", "Latrão, Basílicas de Pedro e Paulo, dedicação da igreja", ["Dedicação"]],
];

/** Os sacramentos e celebrações, pelo tipo da celebração na escala. */
const SACRAMENTOS: [tipo: string, chave: string, nome: string, apelidos: string[]][] = [
  ["casamento", "casamento", "Casamento", ["Matrimônio"]],
  ["batizado", "batizado", "Batizado", ["Batismo de crianças"]],
  ["primeira_eucaristia", "primeira-eucaristia", "Primeira Eucaristia", ["Primeira Comunhão"]],
  ["crisma", "crisma", "Crisma", ["Confirmação"]],
  ["exequias", "exequias", "Exéquias", ["Missa de corpo presente", "Sétimo dia"]],
];

const SANTOS = SANTORAL.map(doSanto);

/**
 * As celebrações que têm mais de uma missa no Missal: o Natal (as missas da Vigília, da Noite, da Aurora e do
 * Dia) e as solenidades com a missa da vigília (Epifania, Ascensão, Pentecostes, São João Batista, São Pedro e
 * São Paulo e a Assunção; a Vigília Pascal é uma celebração à parte). Cada missa é uma celebração do catálogo
 * e uma linha de `missas` (migração 018), com o grau, a cor e os Comuns da celebração; a chave é a dela com o
 * sufixo ("tempo:natal:noite", "santo:06-24:vigilia"). A celebração continua: a música dela serve em todas as
 * suas missas (lib/missas.ts); a de uma missa, só nela.
 */
const MISSAS_DAS_CELEBRACOES: [mae: string, qual: QualMissa, nome: string, quando: string][] = [
  ["tempo:natal", "vigilia", "Natal do Senhor: Missa da Vigília", "24/12, à tarde"],
  ["tempo:natal", "noite", "Natal do Senhor: Missa da Noite", "24/12, à noite"],
  ["tempo:natal", "aurora", "Natal do Senhor: Missa da Aurora", "25/12, ao amanhecer"],
  ["tempo:natal", "dia", "Natal do Senhor: Missa do Dia", "25/12"],
  ["tempo:epifania", "vigilia", "Vigília da Epifania", "Na véspera, à tarde"],
  ["tempo:ascensao", "vigilia", "Vigília da Ascensão", "Na véspera, à tarde"],
  ["tempo:pentecostes", "vigilia", "Vigília de Pentecostes", "Na véspera, à tarde"],
  ["santo:06-24", "vigilia", "Vigília de São João Batista", "Na véspera, à tarde"],
  ["santo:06-29", "vigilia", "Vigília dos Santos Pedro e Paulo", "Na véspera, à tarde"],
  ["santo:08-15", "vigilia", "Vigília da Assunção de Nossa Senhora", "Na véspera, à tarde"],
];

const LITURGICAS_SEM_AS_MISSAS = [...TEMPO, ...SANTOS];
const MISSAS_DELAS: Celebracao[] = MISSAS_DAS_CELEBRACOES.map(([chaveDaMae, qual, nome, quando]) => {
  const mae = LITURGICAS_SEM_AS_MISSAS.find((c) => c.chave === chaveDaMae)!;
  return {
    ...mae,
    chave: `${chaveDaMae}:${qual}`,
    nome,
    curto: nome,
    quando,
    apelidos: [],
    porAno: false,
    mae: chaveDaMae,
    qual,
  };
});
const LITURGICAS = [...LITURGICAS_SEM_AS_MISSAS, ...MISSAS_DELAS];

export const CATALOGO: Celebracao[] = [
  ...LITURGICAS,
  ...COMUNS.map(([comum, descricao, apelidos]): Celebracao => {
    // As missas de uma celebração (a vigília de São João Batista) não contam de novo.
    const quantas = LITURGICAS_SEM_AS_MISSAS.filter((c) => c.comuns.includes(comum)).length;
    return {
      chave: `comum:${comum}`,
      nome: NOME_DO_COMUM[comum],
      curto: NOME_DO_COMUM[comum],
      categoria: "comuns",
      quando: `${descricao} · ${quantas} celebrações`,
      grau: null,
      cor: null,
      comuns: [comum],
      apelidos,
    };
  }),
  ...SACRAMENTOS.map(([, chave, nome, apelidos]): Celebracao => ({
    chave: `sacramento:${chave}`,
    nome,
    curto: nome,
    categoria: "sacramentos",
    quando: "Pelo tipo da celebração",
    grau: null,
    cor: null,
    comuns: [],
    apelidos,
  })),
];

const PORCHAVE = new Map(CATALOGO.map((c) => [c.chave, c]));

export const celebracaoDoCatalogo = (chave: string) => PORCHAVE.get(chave);
export const nomeCurto = (chave: string) => PORCHAVE.get(chave)?.curto ?? chave;
/** Comuns que a celebração usa (para "Comum dos Mártires" valer em Santa Inês). */
export const comunsDa = (chave: string): Comum[] =>
  chave.startsWith("comum:") ? [] : (PORCHAVE.get(chave)?.comuns ?? []);

/** A celebração de uma das missas dela ("tempo:natal:noite" → "tempo:natal"); null nas demais. */
export const maeDa = (chave: string): string | null => PORCHAVE.get(chave)?.mae ?? null;

/** As missas de uma celebração, na ordem do dia (do Natal: Vigília, Noite, Aurora e Dia); vazio nas demais. */
export const missasDa = (chave: string): Celebracao[] => MISSAS_DELAS.filter((c) => c.mae === chave);

const DA_MISSA: Record<QualMissa, string> = {
  vigilia: "da Vigília",
  noite: "da Noite",
  aurora: "da Aurora",
  dia: "do Dia",
};

/**
 * Onde a música da celebração vale também, para a ficha dela (a página da música e o formulário): "e nas
 * missas da Vigília, da Noite, da Aurora e do Dia", "e na Vigília de Pentecostes". Sem as que a indicação já
 * cita (`ja`); null na celebração sem outras missas.
 */
export function nasMissasDa(chave: string, ja: (string | null)[] = []): string | null {
  const todas = missasDa(chave);
  const missas = todas.filter((c) => !ja.includes(c.chave));
  if (missas.length === 0) return null;
  // A vigília sozinha pelo nome ("Vigília de Pentecostes"); as do Natal pelo que as distingue.
  if (todas.length === 1) return `e na ${missas[0].nome}`;
  const nomes = missas.map((c) => DA_MISSA[c.qual!]);
  if (nomes.length === 1) return `e na missa ${nomes[0]}`;
  return `e nas missas ${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
}

const ROTULO_DO_GRAU: Record<GrauNoCatalogo, string> = {
  solenidade: "Solenidade",
  festa: "Festa",
  memoria: "Memória",
  memoria_facultativa: "Memória facultativa",
  domingo: "Domingo",
};

/**
 * O grau e os Comuns da celebração, no cartão da montagem: "Memória · Comum dos Pastores", "Memória
 * facultativa · Comum das Virgens ou dos Santos e Santas", "Festa · Comum dos Mártires". A solenidade é só
 * "Solenidade": a missa dela é própria (São José não "usa" o Comum dos Santos, embora as músicas dele sirvam
 * nela). Vazio nos domingos, nos Comuns, nos sacramentos e nas missas fora do catálogo. É o
 * `detalheDaCelebracao` do Cantate sem a data.
 */
export function grauEComunsDa(chave: string): string {
  const c = PORCHAVE.get(chave);
  if (!c || c.categoria === "comuns") return "";
  if (c.grau === "solenidade") return ROTULO_DO_GRAU.solenidade;
  const comuns = c.comuns
    .map((x) => NOME_DO_COMUM[x])
    .join(" ou ")
    .replace(/ ou Comum (d[aeo]s?) /g, " ou $1 ");
  return [c.grau && c.grau !== "domingo" ? ROTULO_DO_GRAU[c.grau] : "", comuns].filter(Boolean).join(" · ");
}

/**
 * A celebração pede os seus cantos, e não os do tempo, nos momentos próprios (entrada, comunhão...): é uma
 * solenidade, festa ou memória celebrada dentro do tempo — os santos, Nossa Senhora, Finados e, no Tempo
 * Comum, a Trindade, Corpus Christi, o Sagrado Coração e Cristo Rei. Não pedem os domingos nem as celebrações
 * que formam os tempos fortes (Natal, Epifania, Páscoa, Pentecostes...): nelas, os cantos do tempo são os
 * próprios. (Do Cantate; as memórias que viram comemoração ficam por conta de `contextoDaMissa`.)
 */
export function pedeCantosProprios(chave: string): boolean {
  const c = PORCHAVE.get(chave);
  if (!c || c.grau === "domingo") return false;
  return c.categoria === "santos" || c.categoria === "maria" || (c.categoria === "comum" && c.grau !== null);
}
