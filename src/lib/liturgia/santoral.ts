/**
 * Próprio dos Santos: o Calendário Romano Geral e o próprio do Brasil, com o grau de cada celebração.
 * Nomes como no Diretório da Liturgia da CNBB. A cor é vermelha para mártires, apóstolos e evangelistas
 * e branca para os demais, salvo quando indicada.
 *
 * S = solenidade, F = festa, M = memória, m = memória facultativa.
 */
import type { Comum, CorLiturgica } from "./tipos";

export type Transferencia =
  /** São Pedro e São Paulo: domingo entre 28/6 e 4/7. */
  | "domingo_entre_28_6_e_4_7"
  /**
   * Assunção: domingo seguinte, quando 15/8 não cai num domingo (Diretórios 2024 a 2026: quinta, sexta e
   * sábado). Com 15/8 numa segunda ainda não há caso conferido; o próximo é 2033.
   */
  | "domingo_seguinte"
  /** Todos os Santos: domingo seguinte, mas fica no dia 1º se esse domingo for o de Finados. */
  | "todos_os_santos";

export type EntradaDoSantoral = {
  /**
   * Chave no catálogo das músicas: "santo:10-28"; quando há mais de um santo no dia, com o primeiro nome
   * ("santo:01-20:fabiano", "santo:01-20:sebastiao"). Não muda se o Diretório mudar o resto do nome.
   */
  chave: string;
  /** "MM-DD" */
  data: string;
  nome: string;
  grau: "S" | "F" | "M" | "m" | "Finados";
  cor: CorLiturgica;
  outraCor?: "preto";
  /** Solenidades e festas do Senhor (precedem as dos santos). */
  senhor?: boolean;
  /** Celebrações de Nossa Senhora (desempate entre solenidades). */
  maria?: boolean;
  /** Próprio do Brasil (vem depois do Calendário Geral na precedência). */
  brasil?: boolean;
  /**
   * Comuns que o Missal Romano (3ª edição, CNBB 2023) indica, quando diferem da regra pelo título
   * (`comunsDoSanto`). Conferido santo a santo no Missal.
   */
  comuns?: Comum[];
  preceito?: boolean;
  transferencia?: Transferencia;
  /** Nome da missa vespertina da vigília, quando o Missal traz uma. */
  vigilia?: string;
  /** No Brasil, a Imaculada fica no dia 8 mesmo num domingo do Advento (Diretório 2024). */
  venceDomingoDoAdvento?: boolean;
};

type Entrada = Omit<EntradaDoSantoral, "chave">;
type Extra = Partial<Omit<EntradaDoSantoral, "chave" | "data" | "nome" | "grau">>;

const VERMELHO = /mártir|Apóstol|Evangelista|Martírio|Inocentes/i;

function e(
  data: string,
  grau: EntradaDoSantoral["grau"],
  nome: string,
  extra: Extra = {},
): Entrada {
  return { data, grau, nome, cor: VERMELHO.test(nome) ? "vermelho" : "branco", ...extra };
}

const branco = { cor: "branco" as const };

const ENTRADAS: Entrada[] = [
  // Janeiro (1º: Santa Maria, Mãe de Deus, no Próprio do Tempo)
  e("01-02", "M", "Santos Basílio Magno e Gregório Nazianzeno, bispos e doutores da Igreja"),
  e("01-03", "m", "Santíssimo Nome de Jesus"),
  e("01-07", "m", "São Raimundo de Penaforte, presbítero"),
  e("01-13", "m", "Santo Hilário, bispo e doutor da Igreja"),
  e("01-17", "M", "Santo Antão, abade"),
  e("01-20", "m", "São Fabiano, papa e mártir"),
  e("01-20", "m", "São Sebastião, mártir"),
  e("01-21", "M", "Santa Inês, virgem e mártir"),
  e("01-22", "m", "São Vicente, diácono e mártir"),
  e("01-24", "M", "São Francisco de Sales, bispo e doutor da Igreja"),
  e("01-25", "F", "Conversão de São Paulo, Apóstolo", branco),
  e("01-26", "M", "Santos Timóteo e Tito, bispos"),
  e("01-27", "m", "Santa Ângela Merici, virgem", { comuns: ["virgens", "santos"] }),
  e("01-28", "M", "Santo Tomás de Aquino, presbítero e doutor da Igreja"),
  e("01-31", "M", "São João Bosco, presbítero", { comuns: ["pastores", "santos"] }),

  // Fevereiro
  e("02-02", "F", "Apresentação do Senhor", { senhor: true }),
  e("02-03", "m", "São Brás, bispo e mártir"),
  e("02-03", "m", "Santo Oscar, bispo"),
  e("02-05", "M", "Santa Águeda, virgem e mártir"),
  e("02-06", "M", "São Paulo Miki e companheiros, mártires"),
  e("02-08", "m", "São Jerônimo Emiliani, presbítero", { comuns: ["santos"] }),
  e("02-08", "m", "Santa Josefina Bakhita, virgem"),
  e("02-10", "M", "Santa Escolástica, virgem", { comuns: ["virgens", "santos"] }),
  e("02-11", "m", "Bem-aventurada Virgem Maria de Lourdes", { maria: true }),
  e("02-14", "M", "São Cirilo, monge, e São Metódio, bispo"),
  e("02-17", "m", "Os Sete Santos Fundadores dos Servitas"),
  e("02-21", "m", "São Pedro Damião, bispo e doutor da Igreja"),
  e("02-22", "F", "Cátedra de São Pedro, Apóstolo", branco),
  e("02-23", "M", "São Policarpo, bispo e mártir"),
  e("02-27", "m", "São Gregório de Narek, abade e doutor da Igreja"),

  // Março
  e("03-04", "m", "São Casimiro"),
  e("03-07", "M", "Santas Perpétua e Felicidade, mártires"),
  e("03-08", "m", "São João de Deus, religioso"),
  e("03-09", "m", "Santa Francisca Romana, religiosa"),
  e("03-17", "m", "São Patrício, bispo"),
  e("03-18", "m", "São Cirilo de Jerusalém, bispo e doutor da Igreja"),
  e("03-19", "S", "São José, esposo da Bem-aventurada Virgem Maria, padroeiro da Igreja universal"),
  e("03-23", "m", "São Turíbio de Mogrovejo, bispo"),
  e("03-25", "S", "Anunciação do Senhor", { senhor: true }),

  // Abril
  e("04-02", "m", "São Francisco de Paula, eremita"),
  e("04-04", "m", "Santo Isidoro, bispo e doutor da Igreja"),
  e("04-05", "m", "São Vicente Ferrer, presbítero"),
  e("04-07", "M", "São João Batista de la Salle, presbítero", { comuns: ["pastores", "santos"] }),
  e("04-11", "M", "Santo Estanislau, bispo e mártir"),
  e("04-13", "m", "São Martinho I, papa e mártir"),
  e("04-21", "m", "Santo Anselmo, bispo e doutor da Igreja"),
  e("04-23", "m", "São Jorge, mártir"),
  e("04-23", "m", "Santo Adalberto, bispo e mártir"),
  e("04-24", "m", "São Fidélis de Sigmaringa, presbítero e mártir"),
  e("04-25", "F", "São Marcos, Evangelista"),
  e("04-28", "m", "São Pedro Chanel, presbítero e mártir"),
  e("04-28", "m", "São Luís Maria Grignion de Montfort, presbítero"),
  e("04-29", "M", "Santa Catarina de Sena, virgem e doutora da Igreja"),
  e("04-30", "m", "São Pio V, papa"),

  // Maio
  e("05-01", "m", "São José Operário"),
  e("05-02", "M", "Santo Atanásio, bispo e doutor da Igreja"),
  e("05-03", "F", "Santos Filipe e Tiago, Apóstolos"),
  e("05-10", "m", "São João de Ávila, presbítero e doutor da Igreja"),
  e("05-12", "m", "Santos Nereu e Aquiles, mártires"),
  e("05-12", "m", "São Pancrácio, mártir"),
  e("05-13", "m", "Bem-aventurada Virgem Maria de Fátima", { maria: true }),
  e("05-14", "F", "São Matias, Apóstolo"),
  e("05-18", "m", "São João I, papa e mártir"),
  e("05-20", "m", "São Bernardino de Sena, presbítero", { comuns: ["pastores", "santos"] }),
  e("05-21", "m", "São Cristóvão Magalhães, presbítero, e companheiros, mártires"),
  e("05-22", "m", "Santa Rita de Cássia, religiosa"),
  e("05-25", "m", "São Beda, o Venerável, presbítero e doutor da Igreja", {
    comuns: ["doutores", "santos"],
  }),
  e("05-25", "m", "São Gregório VII, papa"),
  e("05-25", "m", "Santa Maria Madalena de Pazzi, virgem", { comuns: ["virgens", "santos"] }),
  e("05-26", "M", "São Filipe Néri, presbítero"),
  e("05-27", "m", "Santo Agostinho de Cantuária, bispo"),
  e("05-29", "m", "São Paulo VI, papa"),
  e("05-31", "F", "Visitação da Bem-aventurada Virgem Maria", { maria: true }),

  // Junho
  e("06-01", "M", "São Justino, mártir"),
  e("06-02", "m", "Santos Marcelino e Pedro, mártires"),
  e("06-03", "M", "São Carlos Lwanga e companheiros, mártires"),
  e("06-05", "M", "São Bonifácio, bispo e mártir"),
  e("06-06", "m", "São Norberto, bispo", { comuns: ["pastores", "santos"] }),
  // No Brasil, Santo Efrém passa para o dia 8 (o 9 é de São José de Anchieta).
  e("06-08", "m", "Santo Efrém, diácono e doutor da Igreja"),
  e("06-09", "M", "São José de Anchieta, presbítero", { brasil: true }),
  e("06-11", "M", "São Barnabé, Apóstolo"),
  e("06-13", "M", "Santo Antônio de Pádua, presbítero e doutor da Igreja", {
    comuns: ["pastores", "doutores", "santos"],
  }),
  e("06-19", "m", "São Romualdo, abade"),
  e("06-21", "M", "São Luís Gonzaga, religioso"),
  e("06-22", "m", "São Paulino de Nola, bispo"),
  e("06-22", "m", "Santos João Fisher, bispo, e Tomás More, mártires"),
  e("06-24", "S", "Natividade de São João Batista", { vigilia: "Vigília de São João Batista" }),
  e("06-27", "m", "São Cirilo de Alexandria, bispo e doutor da Igreja"),
  e("06-28", "M", "Santo Irineu, bispo e mártir"),
  e("06-29", "S", "Santos Pedro e Paulo, Apóstolos", {
    transferencia: "domingo_entre_28_6_e_4_7",
    vigilia: "Vigília dos Santos Apóstolos Pedro e Paulo",
  }),
  e("06-30", "m", "Santos Protomártires da Igreja de Roma"),

  // Julho
  e("07-03", "F", "São Tomé, Apóstolo"),
  e("07-04", "m", "Santa Isabel de Portugal"),
  e("07-05", "m", "Santo Antônio Maria Zaccaria, presbítero", { comuns: ["pastores", "santos"] }),
  e("07-06", "m", "Santa Maria Goretti, virgem e mártir"),
  // No Brasil, Santo Agostinho Zhao Rong passa para o dia 8 (o 9 é de Santa Paulina).
  e("07-08", "m", "Santo Agostinho Zhao Rong, presbítero, e companheiros, mártires"),
  e("07-09", "M", "Santa Paulina do Coração Agonizante de Jesus, virgem", { brasil: true }),
  e("07-11", "M", "São Bento, abade"),
  e("07-13", "m", "Santo Henrique"),
  e("07-14", "m", "São Camilo de Lellis, presbítero", { comuns: ["santos"] }),
  e("07-15", "M", "São Boaventura, bispo e doutor da Igreja"),
  e("07-16", "F", "Bem-aventurada Virgem Maria do Monte Carmelo", { maria: true, brasil: true }),
  e("07-17", "M", "Bem-aventurado Inácio de Azevedo, presbítero, e companheiros, mártires", {
    brasil: true,
  }),
  e("07-20", "m", "Santo Apolinário, bispo e mártir"),
  e("07-21", "m", "São Lourenço de Brindisi, presbítero e doutor da Igreja", {
    comuns: ["pastores", "doutores", "santos"],
  }),
  e("07-22", "F", "Santa Maria Madalena"),
  e("07-23", "m", "Santa Brígida, religiosa"),
  e("07-24", "m", "São Charbel Makhluf, presbítero", { comuns: ["pastores", "santos"] }),
  e("07-25", "F", "São Tiago, Apóstolo"),
  e("07-26", "M", "São Joaquim e Sant’Ana, pais da Bem-aventurada Virgem Maria"),
  e("07-29", "M", "Santos Marta, Maria e Lázaro"),
  e("07-30", "m", "São Pedro Crisólogo, bispo e doutor da Igreja"),
  e("07-31", "M", "Santo Inácio de Loyola, presbítero"),

  // Agosto
  e("08-01", "M", "Santo Afonso Maria de Ligório, bispo e doutor da Igreja"),
  e("08-02", "m", "Santo Eusébio de Vercelli, bispo"),
  e("08-02", "m", "São Pedro Julião Eymard, presbítero", { comuns: ["pastores", "santos"] }),
  e("08-04", "M", "São João Maria Vianney, presbítero"),
  e("08-05", "m", "Dedicação da Basílica de Santa Maria Maior", { maria: true }),
  e("08-06", "F", "Transfiguração do Senhor", { senhor: true }),
  e("08-07", "m", "São Sisto II, papa, e companheiros, mártires"),
  e("08-07", "m", "São Caetano, presbítero", { comuns: ["pastores", "santos"] }),
  e("08-08", "M", "São Domingos, presbítero"),
  e("08-09", "m", "Santa Teresa Benedita da Cruz, virgem e mártir"),
  e("08-10", "F", "São Lourenço, diácono e mártir"),
  e("08-11", "M", "Santa Clara, virgem", { comuns: ["virgens", "santos"] }),
  e("08-12", "m", "Santa Joana Francisca de Chantal, religiosa"),
  // No Brasil, Santos Ponciano e Hipólito passam para o dia 12 (o 13 é de Santa Dulce).
  e("08-12", "m", "Santos Ponciano, papa, e Hipólito, presbítero, mártires", {
    comuns: ["martires", "pastores"],
  }),
  e("08-13", "M", "Santa Dulce Lopes Pontes, virgem", { brasil: true }),
  e("08-14", "M", "São Maximiliano Maria Kolbe, presbítero e mártir"),
  e("08-15", "S", "Assunção da Bem-aventurada Virgem Maria", {
    maria: true,
    transferencia: "domingo_seguinte",
    vigilia: "Vigília da Assunção da Bem-aventurada Virgem Maria",
  }),
  e("08-16", "m", "Santo Estêvão da Hungria"),
  e("08-19", "m", "São João Eudes, presbítero", { comuns: ["pastores", "santos"] }),
  e("08-20", "M", "São Bernardo, abade e doutor da Igreja"),
  e("08-21", "M", "São Pio X, papa"),
  e("08-22", "M", "Bem-aventurada Virgem Maria Rainha", { maria: true }),
  e("08-23", "F", "Santa Rosa de Lima, virgem, padroeira da América Latina", { brasil: true }),
  e("08-24", "F", "São Bartolomeu, Apóstolo"),
  e("08-25", "m", "São Luís de França"),
  e("08-25", "m", "São José de Calasanz, presbítero", { comuns: ["pastores", "santos"] }),
  e("08-27", "M", "Santa Mônica"),
  e("08-28", "M", "Santo Agostinho, bispo e doutor da Igreja"),
  e("08-29", "M", "Martírio de São João Batista"),

  // Setembro
  e("09-03", "M", "São Gregório Magno, papa e doutor da Igreja"),
  e("09-08", "F", "Natividade da Bem-aventurada Virgem Maria", { maria: true }),
  e("09-09", "m", "São Pedro Claver, presbítero", { comuns: ["pastores", "santos"] }),
  e("09-12", "m", "Santíssimo Nome de Maria", { maria: true }),
  e("09-13", "M", "São João Crisóstomo, bispo e doutor da Igreja"),
  e("09-14", "F", "Exaltação da Santa Cruz", { senhor: true, cor: "vermelho" }),
  e("09-15", "M", "Bem-aventurada Virgem Maria das Dores", { maria: true }),
  e("09-16", "M", "Santos Cornélio, papa, e Cipriano, bispo, mártires", {
    comuns: ["martires", "pastores"],
  }),
  e("09-17", "m", "São Roberto Belarmino, bispo e doutor da Igreja"),
  e("09-17", "m", "Santa Hildegarda de Bingen, virgem e doutora da Igreja", {
    comuns: ["virgens", "santos"],
  }),
  e("09-19", "m", "São Januário, bispo e mártir"),
  e(
    "09-20",
    "M",
    "Santos André Kim Taegon, presbítero, Paulo Chong Hasang e companheiros, mártires",
  ),
  e("09-21", "F", "São Mateus, Apóstolo e Evangelista"),
  e("09-23", "M", "São Pio de Pietrelcina, presbítero", { comuns: ["pastores", "santos"] }),
  e("09-26", "m", "Santos Cosme e Damião, mártires"),
  e("09-27", "M", "São Vicente de Paulo, presbítero"),
  e("09-28", "m", "São Venceslau, mártir"),
  e("09-28", "m", "São Lourenço Ruiz e companheiros, mártires"),
  e("09-29", "F", "Santos Miguel, Gabriel e Rafael, Arcanjos"),
  e("09-30", "M", "São Jerônimo, presbítero e doutor da Igreja"),

  // Outubro
  e("10-01", "M", "Santa Teresa do Menino Jesus, virgem e doutora da Igreja"),
  e("10-02", "M", "Santos Anjos da Guarda"),
  e(
    "10-03",
    "M",
    "Santos André de Soveral e Ambrósio Francisco Ferro, presbíteros, Mateus Moreira e companheiros, mártires",
    { brasil: true },
  ),
  e("10-04", "M", "São Francisco de Assis"),
  e("10-05", "m", "São Benedito, o Negro, religioso", { brasil: true }),
  // No Brasil, Santa Faustina passa para o dia 6 (o 5 é de São Benedito).
  e("10-06", "m", "São Bruno, presbítero", { comuns: ["pastores", "santos"] }),
  e("10-06", "m", "Santa Faustina Kowalska, virgem", { comuns: ["virgens", "santos"] }),
  e("10-07", "M", "Bem-aventurada Virgem Maria do Rosário", { maria: true }),
  e("10-09", "m", "São Dionísio, bispo, e companheiros, mártires"),
  e("10-09", "m", "São João Leonardi, presbítero", { comuns: ["pastores", "santos"] }),
  e("10-11", "m", "São João XXIII, papa"),
  e("10-12", "S", "Bem-aventurada Virgem Maria da Conceição Aparecida", {
    maria: true,
    brasil: true,
  }),
  e("10-14", "m", "São Calisto I, papa e mártir"),
  e("10-15", "M", "Santa Teresa de Jesus, virgem e doutora da Igreja"),
  e("10-16", "m", "Santa Edviges, religiosa"),
  e("10-16", "m", "Santa Margarida Maria Alacoque, virgem"),
  e("10-17", "M", "Santo Inácio de Antioquia, bispo e mártir"),
  e("10-18", "F", "São Lucas, Evangelista"),
  e("10-19", "m", "São Pedro de Alcântara, presbítero", { brasil: true }),
  e("10-19", "m", "Santos João de Brébeuf e Isaac Jogues, presbíteros, e companheiros, mártires"),
  e("10-19", "m", "São Paulo da Cruz, presbítero"),
  e("10-22", "m", "São João Paulo II, papa"),
  e("10-23", "m", "São João de Capistrano, presbítero", { comuns: ["pastores", "santos"] }),
  e("10-24", "m", "Santo Antônio Maria Claret, bispo"),
  e("10-25", "M", "Santo Antônio de Sant’Ana Galvão, religioso", { brasil: true }),
  e("10-28", "F", "Santos Simão e Judas, Apóstolos"),

  // Novembro
  e("11-01", "S", "Todos os Santos", { transferencia: "todos_os_santos" }),
  e("11-02", "Finados", "Comemoração de Todos os Fiéis Defuntos", {
    cor: "roxo",
    outraCor: "preto",
  }),
  e("11-03", "m", "São Martinho de Lima, religioso"),
  e("11-04", "M", "São Carlos Borromeu, bispo"),
  e("11-09", "F", "Dedicação da Basílica do Latrão", { senhor: true }),
  e("11-10", "M", "São Leão Magno, papa e doutor da Igreja"),
  e("11-11", "M", "São Martinho de Tours, bispo"),
  e("11-12", "M", "São Josafá, bispo e mártir"),
  e("11-15", "m", "Santo Alberto Magno, bispo e doutor da Igreja"),
  e("11-16", "m", "Santa Margarida da Escócia"),
  e("11-16", "m", "Santa Gertrudes, virgem", { comuns: ["virgens", "santos"] }),
  e("11-17", "M", "Santa Isabel da Hungria, religiosa"),
  e("11-18", "m", "Dedicação das Basílicas de São Pedro e São Paulo, Apóstolos", branco),
  e(
    "11-19",
    "M",
    "Santos Roque González, Afonso Rodríguez e João de Castillo, presbíteros e mártires",
    {
      brasil: true,
    },
  ),
  e("11-21", "M", "Apresentação da Bem-aventurada Virgem Maria", { maria: true }),
  e("11-22", "M", "Santa Cecília, virgem e mártir"),
  e("11-23", "m", "São Clemente I, papa e mártir"),
  e("11-23", "m", "São Columbano, abade", { comuns: ["pastores", "santos"] }),
  e("11-24", "M", "Santo André Dung-Lac, presbítero, e companheiros, mártires"),
  e("11-25", "m", "Santa Catarina de Alexandria, virgem e mártir"),
  e("11-30", "F", "Santo André, Apóstolo"),

  // Dezembro
  e("12-03", "M", "São Francisco Xavier, presbítero"),
  e("12-04", "m", "São João Damasceno, presbítero e doutor da Igreja"),
  e("12-06", "m", "São Nicolau, bispo"),
  e("12-07", "M", "Santo Ambrósio, bispo e doutor da Igreja"),
  e("12-08", "S", "Imaculada Conceição da Bem-aventurada Virgem Maria", {
    maria: true,
    preceito: true,
    venceDomingoDoAdvento: true,
  }),
  e("12-09", "m", "São João Diego Cuauhtlatoatzin"),
  e("12-10", "m", "Bem-aventurada Virgem Maria de Loreto", { maria: true }),
  e("12-11", "m", "São Dâmaso I, papa"),
  e("12-12", "F", "Bem-aventurada Virgem Maria de Guadalupe, padroeira principal da América", {
    maria: true,
    brasil: true,
  }),
  e("12-13", "M", "Santa Luzia, virgem e mártir"),
  e("12-14", "M", "São João da Cruz, presbítero e doutor da Igreja"),
  e("12-21", "m", "São Pedro Canísio, presbítero e doutor da Igreja"),
  e("12-23", "m", "São João Câncio, presbítero", { comuns: ["pastores", "santos"] }),
  e("12-26", "F", "Santo Estêvão, protomártir"),
  e("12-27", "F", "São João, Apóstolo e Evangelista", branco),
  e("12-28", "F", "Santos Inocentes, mártires"),
  e("12-29", "m", "São Tomás Becket, bispo e mártir"),
  e("12-31", "m", "São Silvestre I, papa"),
];

const TITULOS = /^(?:(?:São|Santo|Santa|Santos|Santas|Bem-aventurad[oa]|Os|Sete)\s+)+/;
const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");

export const SANTORAL: EntradaDoSantoral[] = ENTRADAS.map((e) => {
  const doDia = ENTRADAS.filter((x) => x.data === e.data).length;
  const nome = slug(e.nome.replace(TITULOS, "").split(/[\s,]/)[0]);
  return { ...e, chave: doDia === 1 ? `santo:${e.data}` : `santo:${e.data}:${nome}` };
});

/**
 * Comuns de um santo: os que o Missal indica (`comuns`) ou, quando ele tem missa toda própria e não indica,
 * pelo título ("bispo" → Pastores, "virgem e mártir" → Mártires e Virgens, "abade" → Santos e Santas).
 */
export function comunsDoSanto(e: Entrada): Comum[] {
  if (e.comuns) return e.comuns;
  const n = e.nome;
  if (/^Dedicação/.test(n))
    return e.maria ? ["maria"] : /Apóstolos/.test(n) ? ["dedicacao", "apostolos"] : ["dedicacao"];
  if (e.maria) return ["maria"];
  if (e.senhor || e.grau === "Finados" || /Anjo|Arcanjo|Nome de Jesus/.test(n)) return [];
  // Grupos de mártires ("…, presbítero, e companheiros, mártires") usam só o Comum dos Mártires.
  if (/, mártires$/.test(n)) return ["martires"];
  const c: Comum[] = [];
  if (/Apóstol|Evangelista/.test(n)) c.push("apostolos");
  if (/mártir|Martírio|Inocentes/i.test(n)) c.push("martires");
  if (/\bpapas?\b|\bbispos?\b|presbíteros?\b/.test(n)) c.push("pastores");
  if (/doutor/.test(n)) c.push("doutores");
  if (/\bvirgem\b|\bvirgens\b/.test(n)) c.push("virgens");
  if (/religios|abade|monge|eremita|Fundadores/.test(n) || c.length === 0) c.push("santos");
  return c;
}
