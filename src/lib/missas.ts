/**
 * As missas (tabela `missas`) e a sugestão de músicas para a missa escolhida.
 *
 * O repertório é de uma MISSA, não de uma data. Na tela inicial escolhe-se o tempo e, nele, a missa:
 * cada missa aparece nos tempos de `missas.tempos` (migração 009). Os domingos e solenidades ficam no
 * seu tempo; Nossa Senhora e os santos, em todos os tempos em que podem cair (calculado pelo motor
 * litúrgico, lib/liturgia); os sacramentos, em todos menos o Tríduo; os Comuns, em nenhum (servem só
 * para marcar músicas no cadastro).
 */
import { celebracaoDoCatalogo, comunsDa, nomeCurto, pedeCantosProprios } from "./catalogo";
import { indicacaoDaFonte, lerFontes } from "./fontes";
import { TEMPOS_DAS_MISSAS } from "./constants";
import type { CorLiturgica } from "./liturgia";

/** Uma linha da tabela `missas` (a celebração). */
export type MissaDoCadastro = {
  id: string;
  nome: string;
  /** Tempo principal (onde o santo cai mais vezes); null nos Comuns e nos sacramentos. */
  tempo: string | null;
  /** Tempos em que a missa aparece na tela inicial (vazio nos Comuns). */
  tempos: string[];
  /** Chave da celebração no catálogo ("tempo:comum-15", "santo:11-22"); null nas criadas à mão. */
  chave: string | null;
};

/** Colunas de `missas` para `MissaDoCadastro`. */
export const COLUNAS_MISSA = "id, nome, tempo, tempos, chave";

// ------------------------------------------------------------------------------------------------
// Seletores
// ------------------------------------------------------------------------------------------------

const MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

type Tipo = "proprio" | "solenidade" | "maria" | "santos" | "comuns" | "sacramentos" | "semana";

function tipoDaMissa(m: Pick<MissaDoCadastro, "chave">): Tipo {
  const chave = m.chave ?? "";
  if (chave.startsWith("semana:")) return "semana";
  if (chave.startsWith("comum:")) return "comuns";
  if (chave.startsWith("sacramento:")) return "sacramentos";
  const celebracao = celebracaoDoCatalogo(chave);
  // Solenidades de data fixa (São José, Assunção, Todos os Santos...): com os domingos do tempo.
  if (celebracao?.grau === "solenidade" && (celebracao.categoria === "maria" || celebracao.categoria === "santos"))
    return "solenidade";
  if (celebracao?.categoria === "maria") return "maria";
  if (celebracao?.categoria === "santos") return "santos";
  // Domingos, solenidades e festas do Senhor; e as missas criadas à mão (sem chave).
  return "proprio";
}

/** Dia e mês dos santos de data fixa ("santo:11-22" → 22/11); null nas celebrações móveis. */
function dataDaMissa(m: Pick<MissaDoCadastro, "chave">): { dia: number; mes: number } | null {
  const r = /^santo:(\d{2})-(\d{2})/.exec(m.chave ?? "");
  return r ? { mes: Number(r[1]), dia: Number(r[2]) } : null;
}

const doisDigitos = (n: number) => String(n).padStart(2, "0");

/** Nome no seletor: santos e Nossa Senhora com a data, "22/11 · Santa Cecília". */
export function rotuloNoSeletor(m: Pick<MissaDoCadastro, "nome" | "chave">): string {
  const d = dataDaMissa(m);
  return d ? `${doisDigitos(d.dia)}/${doisDigitos(d.mes)} · ${m.nome}` : m.nome;
}

/** Para listas e cartões: "Cristo Rei — Tempo Comum"; sem o tempo quando a missa é de vários. */
export function rotuloDaMissa(m: Pick<MissaDoCadastro, "nome" | "tempos">): string {
  return m.tempos?.length === 1 ? `${m.nome} — ${m.tempos[0]}` : m.nome;
}

/**
 * As missas em grupos para os seletores, na ordem de `missas.ordem`.
 *
 * Com `tempo` (tela inicial), só as missas desse tempo: "Domingos e solenidades" (as do tempo e, no
 * fim, as solenidades de data fixa, pela data), "Nossa Senhora", "Santos · Março" (pela data; no Tempo
 * do Natal, dezembro antes de janeiro), "Sacramentos" e "Dia de semana". Sem `tempo` (cadastro), todas:
 * um grupo por tempo (com as solenidades de data fixa no tempo principal), depois Nossa Senhora, os
 * santos por mês, os Comuns e os sacramentos.
 */
export function gruposDasMissas<T extends MissaDoCadastro>(
  missas: T[],
  tempo: string | null = null,
): { grupo: string; missas: T[] }[] {
  const lista = tempo ? missas.filter((m) => m.tempos.includes(tempo)) : missas;
  // Posição no ano: no Tempo do Natal, os santos de janeiro vêm depois dos de dezembro.
  const posicao = (m: T) => {
    const d = dataDaMissa(m);
    if (!d) return 9999;
    return (tempo === "Tempo do Natal" && d.mes <= 6 ? d.mes + 12 : d.mes) * 100 + d.dia;
  };
  const grupoDe = (m: T): { ordem: number; nome: string } => {
    switch (tipoDaMissa(m)) {
      case "proprio":
      case "solenidade":
      case "semana": {
        if (tempo)
          return tipoDaMissa(m) === "semana"
            ? { ordem: 50, nome: "Dia de semana" }
            : { ordem: 10, nome: "Domingos e solenidades" };
        const i = TEMPOS_DAS_MISSAS.indexOf(m.tempo ?? "");
        return { ordem: i >= 0 ? i : TEMPOS_DAS_MISSAS.length, nome: m.tempo ?? "Outras missas" };
      }
      case "maria":
        return { ordem: 20, nome: "Nossa Senhora" };
      case "santos": {
        const mes = Math.floor(posicao(m) / 100);
        return mes < 99
          ? { ordem: 30 + mes / 100, nome: `Santos · ${MESES[(mes - 1) % 12]}` }
          : { ordem: 31, nome: "Santos" };
      }
      case "comuns":
        return { ordem: 40, nome: "Comuns" };
      case "sacramentos":
        return { ordem: 45, nome: "Sacramentos" };
    }
  };
  // Dentro do grupo: as do tempo na ordem do ano, as solenidades de data fixa pela data, o dia de
  // semana por último; Nossa Senhora e santos pela data.
  const dentroDoGrupo = (m: T) => {
    const t = tipoDaMissa(m);
    if (t === "solenidade") return 10000 + posicao(m);
    if (t === "semana") return 20000;
    return t === "maria" || t === "santos" ? posicao(m) : 0;
  };
  const comChave = lista.map((m, i) => ({ m, i, g: grupoDe(m), k: dentroDoGrupo(m) }));
  comChave.sort((a, b) => a.g.ordem - b.g.ordem || a.k - b.k || a.i - b.i);

  const grupos: { grupo: string; missas: T[] }[] = [];
  for (const { m, g } of comChave) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo?.grupo === g.nome) ultimo.missas.push(m);
    else grupos.push({ grupo: g.nome, missas: [m] });
  }
  return grupos;
}

// ------------------------------------------------------------------------------------------------
// Cor litúrgica (a faixa do cartão da missa, as marcas e os pontos do seletor)
// ------------------------------------------------------------------------------------------------

/** A cor de cada tempo (as fichas do seletor e as missas sem cor no catálogo). No Tríduo, a da Paixão. */
const COR_DO_TEMPO: Record<string, CorLiturgica> = {
  Advento: "roxo",
  "Tempo do Natal": "branco",
  Quaresma: "roxo",
  "Tríduo Pascal": "vermelho",
  "Tempo Pascal": "branco",
  "Tempo Comum": "verde",
};

export const corDoTempo = (tempo: string | null): CorLiturgica | null =>
  tempo ? (COR_DO_TEMPO[tempo] ?? null) : null;

/**
 * A cor litúrgica da missa: a do catálogo (o 3º Domingo do Advento é rosa; Santo André, vermelho); sem
 * ela ("Dia de semana do Advento", as missas criadas à mão), a do tempo escolhido ou do tempo principal.
 * Os sacramentos e os Comuns não têm cor própria.
 */
export function corDaMissa(
  m: Pick<MissaDoCadastro, "chave" | "tempo">,
  tempo: string | null,
): CorLiturgica | null {
  const chave = m.chave ?? "";
  const doCatalogo = chave ? celebracaoDoCatalogo(chave)?.cor : null;
  if (doCatalogo) return doCatalogo;
  if (chave.startsWith("sacramento:") || chave.startsWith("comum:")) return null;
  return corDoTempo(tempo || m.tempo);
}

// ------------------------------------------------------------------------------------------------
// Contexto e sugestão das músicas
// ------------------------------------------------------------------------------------------------

/** O que a missa escolhida é, para casar com as músicas. */
export type Contexto = {
  missaId: string;
  /** Chave da missa escolhida ("tempo:comum-15"); null nas missas sem chave (criadas à mão). */
  chave: string | null;
  /** Comuns que a celebração usa, como chaves de missa: "comum:martires". */
  comuns: string[];
  /** Valor de `musicas.tempo_liturgico` ("Tempo Comum"); null se não se sabe (sacramento sem tempo). */
  tempo: string | null;
  /** Semana do tempo, pelo número do domingo (0 na Quarta-feira de Cinzas); null nas demais missas. */
  semana: number | null;
  /** A missa pede os seus cantos nos momentos próprios (`pedeCantosProprios`, fora das comemorações). */
  cantosProprios: boolean;
};

/**
 * Memória que, no tempo escolhido, é só comemoração: na Quaresma e de 17 a 31/12 (fim do Advento e oitava
 * do Natal) a missa é a do dia, e do santo só se diz a coleta; os cantos são os do tempo.
 */
function soComemoracao(chave: string, tempo: string | null): boolean {
  const grau = celebracaoDoCatalogo(chave)?.grau;
  if (grau !== "memoria" && grau !== "memoria_facultativa") return false;
  if (tempo === "Quaresma") return true;
  const d = dataDaMissa({ chave });
  return d !== null && d.mes === 12 && d.dia >= 17;
}

/** Semana pelo número do domingo da chave: "tempo:comum-15" → 15; "tempo:cinzas" → 0. */
function semanaDaChave(chave: string | null): number | null {
  if (chave === "tempo:cinzas") return 0;
  const n = /^tempo:(?:advento|quaresma|pascoa|comum)-(\d+)$/.exec(chave ?? "")?.[1];
  return n ? Number(n) : null;
}

/**
 * O tempo é o escolhido na tela (Santo André no Advento traz as músicas do Advento; no Tempo Comum, as
 * do Tempo Comum); sem tempo escolhido, o tempo principal da missa. Mas numa solenidade, festa ou memória,
 * as do tempo saem dos momentos próprios (`tempoForaDasSugestoes`).
 */
export function contextoDaMissa(missa: MissaDoCadastro, tempo: string | null): Contexto {
  const comuns = missa.chave ? comunsDa(missa.chave).map((c) => `comum:${c}`) : [];
  const doTempo = tempo || missa.tempo;
  return {
    missaId: missa.id,
    chave: missa.chave,
    comuns,
    tempo: doTempo,
    semana: semanaDaChave(missa.chave),
    cantosProprios: Boolean(
      missa.chave && pedeCantosProprios(missa.chave) && !soComemoracao(missa.chave, doTempo)
    ),
  };
}

/** Momentos em que a celebração pede os seus cantos; o Ordinário, o salmo e a aclamação ficam como estão. */
const MOMENTOS_PROPRIOS = ["Entrada", "Ofertório", "Comunhão", "Pós-comunhão", "Final"];

/**
 * Numa solenidade, festa ou memória, as músicas do tempo saem da entrada, do ofertório, da comunhão, da
 * pós-comunhão e do canto final (Corpus Christi não sugere as do Tempo Comum); quem monta pode mostrá-las.
 */
export const tempoForaDasSugestoes = (momento: string | null, ctx: Contexto | null) =>
  Boolean(ctx?.cantosProprios && momento !== null && MOMENTOS_PROPRIOS.includes(momento));

export type MusicaParaSugerir = {
  abrangencia: "todas" | "tempo_liturgico" | "data_especifica";
  tempo_liturgico: string | null;
  missa_id: string | null;
  semana_de: number | null;
  semana_ate: number | null;
  fontes: unknown;
};

/** Por que a música serve: 1 própria, 2 do Comum, 3 do tempo nesta semana, 4 do tempo, 5 todas. */
export type Encaixe = { nivel: number; motivo: string | null };

/**
 * A música serve nesta missa? Null quando não serve (uma música só de Cristo Rei num domingo comum).
 * Uma música de missa específica vale também nas celebrações da sua fonte (o Comum dos Santos do
 * Gradual Simples serve nos Comuns dos Pastores, dos Doutores e dos Santos).
 */
export function encaixe(
  m: MusicaParaSugerir,
  ctx: Contexto,
  chaveDaMissa: (id: string) => string | null,
): Encaixe | null {
  if (m.abrangencia === "todas") return { nivel: 5, motivo: null };
  if (m.abrangencia === "tempo_liturgico") {
    if (!ctx.tempo || m.tempo_liturgico !== ctx.tempo) return null;
    const indicada =
      ctx.semana != null &&
      m.semana_de != null &&
      m.semana_ate != null &&
      ctx.semana >= m.semana_de &&
      ctx.semana <= m.semana_ate;
    return indicada ? { nivel: 3, motivo: "Indicada nesta semana" } : { nivel: 4, motivo: null };
  }

  if (m.missa_id === ctx.missaId) return { nivel: 1, motivo: "Própria" };
  const chaves = [
    m.missa_id ? chaveDaMissa(m.missa_id) : null,
    ...lerFontes(m.fontes).flatMap((f) => indicacaoDaFonte(f).celebracoes ?? []),
  ].filter((c): c is string => Boolean(c));
  if (ctx.chave && chaves.includes(ctx.chave)) return { nivel: 1, motivo: "Própria" };
  const comum = chaves.find((c) => ctx.comuns.includes(c));
  if (comum) return { nivel: 2, motivo: nomeCurto(comum) };
  return null;
}
