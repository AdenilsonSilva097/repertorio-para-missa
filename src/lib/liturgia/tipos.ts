export type TempoLiturgico =
  "advento" | "natal" | "quaresma" | "semana_santa" | "pascoa" | "tempo_comum";
export type CorLiturgica = "roxo" | "rosa" | "branco" | "verde" | "vermelho";

/**
 * Grau da celebração, como no Diretório: solenidade, festa, memória, memória facultativa e comemoração
 * (Finados, e as memórias que caem nos dias de semana privilegiados). Domingo e dia de semana sem
 * celebração de santo ficam com o grau do próprio dia.
 */
export type Grau =
  | "solenidade"
  | "festa"
  | "memoria"
  | "memoria_facultativa"
  | "comemoracao"
  | "domingo"
  | "dia_de_semana";

/** Missa votiva (IGMR 374-376 e as notas do Diretório): pode, só por necessidade pastoral, ou não pode. */
export type Votiva = "permitida" | "necessidade" | "proibida";

/** Uma celebração à escolha no dia (memória facultativa ou comemoração). */
export type Opcao = { nome: string; grau: Grau; cor: CorLiturgica; chave: string };

/**
 * Comuns do Missal (e o dos Apóstolos, que é da Liturgia das Horas): os textos usados nos santos sem missa
 * própria. As músicas podem ser marcadas num Comum e servem em toda celebração que o usa.
 */
export type Comum =
  "maria" | "apostolos" | "martires" | "pastores" | "doutores" | "virgens" | "santos" | "dedicacao";

export type DiaLiturgico = {
  /** Data litúrgica (a missa de sábado à tarde já é a do domingo), "AAAA-MM-DD". */
  data: string;
  tempo: TempoLiturgico;
  /** Nome do dia, sempre preenchido: "Santa Teresa de Jesus", "4ª-feira da 28ª Semana do Tempo Comum". */
  nome: string;
  grau: Grau;
  /** Precedência na Tabela dos dias litúrgicos (NALC 59): 1 (Tríduo pascal) a 13 (dia de semana comum). */
  precedencia: number;
  /**
   * Chave da celebração no catálogo das músicas ([catalogo.ts](../catalogo.ts)): "tempo:cristo-rei",
   * "tempo:comum-15", "santo:10-28". Null nos dias de semana sem celebração própria.
   */
  chave: string | null;
  cor: CorLiturgica;
  /** A outra cor permitida: "roxo ou róseo" (Gaudete, Laetare), "roxo ou preto" (Finados). */
  outraCor: CorLiturgica | "preto" | null;
  /** Ano litúrgico dominical. */
  ano: "A" | "B" | "C";
  /** Ano das leituras dos dias de semana. */
  anoPar: "I" | "II";
  /** Semana do tempo (Advento, Quaresma, Páscoa, Tempo Comum); null no Natal e no Tríduo. */
  semana: number | null;
  /** Semana do Saltério (Liturgia das Horas). */
  salterio: 1 | 2 | 3 | 4;
  /** Dia santo de guarda no Brasil (domingos, Natal, 1º de janeiro, Corpus Christi e Imaculada). */
  preceito: boolean;
  gloria: boolean;
  creio: boolean;
  votiva: Votiva;
  /** Memórias facultativas e comemorações que podem ser celebradas no lugar do dia. */
  opcoes: Opcao[];
  /** Missa vespertina da vigília (Natal, Epifania, Ascensão, Pentecostes, São João Batista, Pedro e Paulo, Assunção). */
  vigilia: boolean;
};
