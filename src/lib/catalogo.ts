/**
 * Catálogo das celebrações (portado do Cantate): o Próprio do Tempo, todos os santos do calendário do
 * Brasil, os Comuns do Missal e os sacramentos. Cada celebração tem uma chave estável, a mesma que o motor
 * litúrgico dá a cada dia (`DiaLiturgico.chave`) e a mesma da coluna `missas.chave` (migração 009): é por
 * ela que a data escolhida casa com a missa cadastrada.
 *
 * Chaves: "tempo:cristo-rei", "tempo:comum-15", "santo:10-28", "santo:01-20:sebastiao", "comum:martires",
 * "sacramento:casamento".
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
};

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
const LITURGICAS = [...TEMPO, ...SANTOS];

export const CATALOGO: Celebracao[] = [
  ...LITURGICAS,
  ...COMUNS.map(([comum, descricao, apelidos]): Celebracao => {
    const quantas = LITURGICAS.filter((c) => c.comuns.includes(comum)).length;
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
