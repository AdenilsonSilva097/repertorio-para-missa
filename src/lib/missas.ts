/**
 * As missas (tabela `missas`) e a sugestão de músicas para a missa escolhida.
 *
 * O repertório é de uma MISSA, não de uma data. Na tela inicial escolhe-se o tempo e, nele, a missa:
 * cada missa aparece nos tempos de `missas.tempos` (migração 009). Os domingos e solenidades ficam no
 * seu tempo; Nossa Senhora e os santos, em todos os tempos em que podem cair (calculado pelo motor
 * litúrgico, lib/liturgia); os sacramentos, em todos menos o Tríduo; os Comuns, em nenhum (servem só
 * para marcar músicas no cadastro).
 */
import { ANOS_LITURGICOS, anosRestritos, type AnoLiturgico } from "./ano-liturgico";
import { celebracaoDoCatalogo, comunsDa, maeDa, nomeCurto, pedeCantosProprios } from "./catalogo";
import { lerFontes, type Fonte } from "./fontes";
import { ampliacoes, lerIndicacoes, type Indicacao } from "./indicacoes";
import { TEMPOS_DAS_MISSAS } from "./constants";
import type { Comum, CorLiturgica } from "./liturgia";
import { ehTempoInteiro, semanasCurtas } from "./repertorio-do-tempo";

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
  /**
   * Numa das missas de uma celebração (as do Natal, a da vigília), a chave da celebração ("tempo:natal"): a
   * música dela serve aqui também. Null nas demais.
   */
  mae: string | null;
  /** Comuns que a celebração usa, como chaves de missa: "comum:martires". */
  comuns: string[];
  /**
   * Memória de um Comum particular (mártires, pastores, doutores, virgens): nela vale sempre também o Comum
   * dos Santos e Santas, "que trata da santidade em geral" (Missal, Próprio dos Santos, n. 3d). Nas
   * solenidades e festas, não: a missa delas é própria (n. 2).
   */
  santosEmGeral: boolean;
  /** Valor de `musicas.tempo_liturgico` ("Tempo Comum"); null se não se sabe (sacramento sem tempo). */
  tempo: string | null;
  /** Semana do tempo, pelo número do domingo (0 na Quarta-feira de Cinzas); null nas demais missas. */
  semana: number | null;
  /** A missa pede os seus cantos nos momentos próprios (`pedeCantosProprios`, fora das comemorações). */
  cantosProprios: boolean;
  /**
   * O repertório de um tempo inteiro (lib/repertorio-do-tempo.ts): só as do tempo e as de todas as missas, com
   * a etiqueta do tempo (e as semanas mais indicadas) e a de todas as missas.
   */
  tempoInteiro: boolean;
  /**
   * O ano litúrgico da montagem (lib/ano-liturgico.ts): a indicação que não vale nele fica de fora. Null quando o
   * ano não aparece (a missa cujas leituras não mudam, sem música de um ano só) e fora do Montar (a lista).
   */
  ano: AnoLiturgico | null;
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

/** Os Comuns de uma santidade particular; nas memórias deles, o dos Santos e Santas vale também. */
export const COMUNS_PARTICULARES: Comum[] = ["martires", "pastores", "doutores", "virgens"];

/**
 * O tempo é o escolhido na tela (Santo André no Advento traz as músicas do Advento; no Tempo Comum, as
 * do Tempo Comum); sem tempo escolhido, o tempo principal da missa. Mas numa solenidade, festa ou memória,
 * as do tempo saem dos momentos próprios (`tempoForaDasSugestoes`).
 */
export function contextoDaMissa(missa: MissaDoCadastro, tempo: string | null): Contexto {
  const doCatalogo = missa.chave ? comunsDa(missa.chave) : [];
  const grau = missa.chave ? celebracaoDoCatalogo(missa.chave)?.grau : null;
  const doTempo = tempo || missa.tempo;
  return {
    missaId: missa.id,
    chave: missa.chave,
    mae: missa.chave ? maeDa(missa.chave) : null,
    comuns: doCatalogo.map((c) => `comum:${c}`),
    santosEmGeral:
      (grau === "memoria" || grau === "memoria_facultativa") &&
      !doCatalogo.includes("santos") &&
      doCatalogo.some((c) => COMUNS_PARTICULARES.includes(c)),
    tempo: doTempo,
    semana: semanaDaChave(missa.chave),
    cantosProprios: Boolean(
      missa.chave && pedeCantosProprios(missa.chave) && !soComemoracao(missa.chave, doTempo)
    ),
    tempoInteiro: ehTempoInteiro(missa.chave),
    ano: null,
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
  /** `musicas.indicacoes` (migração 013). */
  indicacoes: unknown;
  fontes: unknown;
};

/**
 * Por que a música serve: 1 própria, 1.5 da celebração numa das missas dela (a do Natal na Missa da Noite, a de
 * Pentecostes na vigília), 2 do Comum, 3 do Comum dos Santos e Santas numa memória de outro Comum
 * (`santosEmGeral`), 4 do tempo nesta semana, 5 do tempo, 6 todas.
 */
export type Encaixe = { nivel: number; motivo: string | null };

/** Como a música serve na missa: o encaixe de cada momento e o melhor deles (o momento de outro nome). */
export type EncaixeNaMissa = { porMomento: Map<string, Encaixe>; melhor: Encaixe };

const PROPRIA: Encaixe = { nivel: 1, motivo: "Própria" };

/** A etiqueta das de todas as missas no repertório do tempo (o Montar a pinta de cinza: é o nível 6). */
export const MOTIVO_TODAS = "Todas as missas";

/**
 * Uma indicação serve nesta missa, no ano da montagem? A de outro ano não serve; a de alguns anos, no ano dela,
 * ganha o ano na etiqueta ("Própria · Ano C"; "Ano C", sem outra etiqueta).
 */
function encaixeDaIndicacao(
  ind: Indicacao,
  ctx: Contexto,
  fontes: Fonte[],
  chaveDaMissa: (id: string) => string | null,
): Encaixe | null {
  const anos = anosRestritos(ind.anos);
  if (ctx.ano && anos && !anos.includes(ctx.ano)) return null;
  const e = encaixeEmQualquerAno(ind, ctx, fontes, chaveDaMissa);
  if (!e || !ctx.ano || !anos) return e;
  const ano = `Ano ${ctx.ano}`;
  return { ...e, motivo: e.motivo ? `${e.motivo} · ${ano}` : ano };
}

/**
 * Uma indicação serve nesta missa (sem olhar o ano)? "Missas": própria quando cita a missa (ou a celebração dela, pela fonte
 * que amplia uma ficha), do Comum quando uma ficha é um Comum que a celebração usa. A etiqueta do Comum é a
 * ficha da música ("Comum dos Santos e Santas"), também quando a fonte a leva a outro Comum: a música é do
 * Comum dos Santos e só serve também ao dos Pastores.
 */
function encaixeEmQualquerAno(
  ind: Indicacao,
  ctx: Contexto,
  fontes: Fonte[],
  chaveDaMissa: (id: string) => string | null,
): Encaixe | null {
  if (ind.momentos.length === 0) return null;
  if (ind.abrangencia === "todas") return { nivel: 6, motivo: ctx.tempoInteiro ? MOTIVO_TODAS : null };
  if (ind.abrangencia === "tempo_liturgico") {
    if (!ctx.tempo || ind.tempo_liturgico !== ctx.tempo) return null;
    // No repertório do tempo, a etiqueta é o tempo, com as semanas mais indicadas ("Advento · semanas 1 e 2").
    if (ctx.tempoInteiro)
      return {
        nivel: 5,
        motivo:
          ind.semana_de != null && ind.semana_ate != null
            ? `${ctx.tempo} · ${semanasCurtas(ctx.tempo, ind.semana_de, ind.semana_ate)}`
            : ctx.tempo,
      };
    const indicada =
      ctx.semana != null &&
      ind.semana_de != null &&
      ind.semana_ate != null &&
      ctx.semana >= ind.semana_de &&
      ctx.semana <= ind.semana_ate;
    return indicada ? { nivel: 4, motivo: "Indicada nesta semana" } : { nivel: 5, motivo: null };
  }

  // O repertório do tempo não leva as músicas de uma missa (o 1º Domingo, o Gaudete, a Imaculada).
  if (ctx.tempoInteiro) return null;
  if (ind.missas.includes(ctx.missaId)) return PROPRIA;
  const chaves = ind.missas.map(chaveDaMissa);
  const amplia = ampliacoes(ind, fontes, chaveDaMissa);
  if (ctx.chave && (chaves.includes(ctx.chave) || amplia.some((a) => a.extras.includes(ctx.chave!))))
    return PROPRIA;
  // Numa das missas da celebração (as do Natal, a da vigília), a música da celebração, com o nome dela ("Natal"),
  // depois das desta missa. A de uma das missas não vale na celebração nem nas outras missas dela.
  if (ctx.mae && (chaves.includes(ctx.mae) || amplia.some((a) => a.extras.includes(ctx.mae!))))
    return { nivel: 1.5, motivo: nomeCurto(ctx.mae) };
  const comum = chaves.find((c) => c !== null && ctx.comuns.includes(c));
  if (comum) return { nivel: 2, motivo: nomeCurto(comum) };
  const pelaFonte = amplia.find((a) => a.extras.some((c) => ctx.comuns.includes(c)));
  if (pelaFonte) return { nivel: 2, motivo: nomeCurto(chaveDaMissa(pelaFonte.ficha) ?? "") };
  // Só a ficha do Comum dos Santos e Santas (não o que a fonte amplia: a do Comum das Virgens, que o
  // Gradual Simples leva ao dos Santos, não chega por aí à memória de um pastor).
  if (ctx.santosEmGeral && chaves.includes("comum:santos"))
    return { nivel: 3, motivo: nomeCurto("comum:santos") };
  return null;
}

/**
 * A música serve nesta missa? Null quando não serve (uma música só de Cristo Rei num domingo comum). Cada
 * indicação vale nos seus momentos, e cada momento fica com o melhor encaixe. A missa citada pelo nome vence
 * o Comum: se uma indicação cita esta missa (ou a celebração dela, numa das missas da celebração), as que
 * chegam a ela só pelo Comum ficam de fora (São João Batista usa o Comum dos Santos, mas lá "O justo crescerá"
 * é só Ofertório, também na vigília). "Todas" e "Um tempo" somam.
 */
export function encaixeNaMissa(
  m: MusicaParaSugerir,
  ctx: Contexto,
  chaveDaMissa: (id: string) => string | null,
): EncaixeNaMissa | null {
  const fontes = lerFontes(m.fontes);
  const encaixes = lerIndicacoes(m.indicacoes).map((ind) => ({
    ind,
    e: encaixeDaIndicacao(ind, ctx, fontes, chaveDaMissa),
  }));
  const citada = encaixes.some(({ e }) => e !== null && e.nivel < 2);
  const porMomento = new Map<string, Encaixe>();
  let melhor: Encaixe | null = null;
  for (const { ind, e } of encaixes) {
    if (!e || (citada && (e.nivel === 2 || e.nivel === 3))) continue;
    for (const momento of ind.momentos) {
      const atual = porMomento.get(momento);
      if (!atual || e.nivel < atual.nivel) porMomento.set(momento, e);
    }
    if (!melhor || e.nivel < melhor.nivel) melhor = e;
  }
  return melhor ? { porMomento, melhor } : null;
}

/**
 * A música tem, nesta missa, uma indicação de alguns anos só? Com uma delas, o ano aparece no Montar também
 * numa missa cujas leituras não mudam (o dia de semana do Advento, com um canto do tempo só no Ano C).
 */
export function temIndicacaoDeAlgunsAnos(
  m: MusicaParaSugerir,
  ctx: Contexto,
  chaveDaMissa: (id: string) => string | null,
): boolean {
  const fontes = lerFontes(m.fontes);
  const semAno = { ...ctx, ano: null };
  return lerIndicacoes(m.indicacoes).some(
    (ind) => anosRestritos(ind.anos) !== null && encaixeDaIndicacao(ind, semAno, fontes, chaveDaMissa) !== null,
  );
}

/**
 * Os anos em que a música serviria no momento (null: o momento de outro nome, que aceita qualquer um), nesta
 * missa: a que ficou de fora pelo ano ("Mais 2 cantos, dos Anos A e B") ou foi escolhida noutro ano (o salvo de
 * outro ano: "é do Ano B").
 */
export function anosEmQueServe(
  m: MusicaParaSugerir,
  ctx: Contexto,
  chaveDaMissa: (id: string) => string | null,
  momento: string | null,
): AnoLiturgico[] {
  return ANOS_LITURGICOS.filter((ano) => {
    const e = encaixeNaMissa(m, { ...ctx, ano }, chaveDaMissa);
    return e !== null && (momento === null || e.porMomento.has(momento));
  });
}

/**
 * O encaixe que o Montar mostra (a lista das músicas, com a missa escolhida): o do momento escolhido, ou o
 * melhor dos momentos. Como no Montar, numa solenidade, festa ou memória as do tempo não aparecem nos momentos
 * próprios (`tempoForaDasSugestoes`). Null quando a música não aparece em nenhum.
 */
export function encaixeAMostrar(e: EncaixeNaMissa, ctx: Contexto, momento: string | null): Encaixe | null {
  let melhor: Encaixe | null = null;
  for (const [m, encaixe] of e.porMomento) {
    if (momento && m !== momento) continue;
    if ((encaixe.nivel === 4 || encaixe.nivel === 5) && tempoForaDasSugestoes(m, ctx)) continue;
    if (!melhor || encaixe.nivel < melhor.nivel) melhor = encaixe;
  }
  return melhor;
}

/**
 * A indicação vale no tempo (o filtro Tempo da lista das músicas)? "Um tempo" naquele tempo, ou "Missas" com
 * uma missa que cai nele (`tempos`: no Advento, os domingos, o dia de semana, a Imaculada, Santo André). Os
 * sacramentos caem em qualquer tempo e não contam; os Comuns não têm tempo (e a fonte que amplia a ficha só
 * liga Comuns entre si). "Todas" fica de fora: na lista, as de todas as missas têm a ficha delas.
 */
export function valeNoTempo(
  ind: Indicacao,
  tempo: string,
  missaDe: (id: string) => MissaDoCadastro | undefined,
): boolean {
  if (ind.abrangencia === "tempo_liturgico") return ind.tempo_liturgico === tempo;
  if (ind.abrangencia !== "data_especifica") return false;
  return ind.missas.some((id) => {
    const m = missaDe(id);
    return Boolean(m && tipoDaMissa(m) !== "sacramentos" && m.tempos.includes(tempo));
  });
}
