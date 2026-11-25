/**
 * Liga o motor litúrgico (lib/liturgia) às tabelas do app: a data escolhida vira a celebração do dia
 * (a linha de `missas` com a mesma `chave`), e as músicas são sugeridas da mais própria à mais geral.
 *
 * Valores de tempo: o app usa os nomes de `musicas.tempo_liturgico` ("Tempo Comum", "Tempo Pascal"...);
 * o motor, os seus ("tempo_comum", "pascoa"...). `tempoDoDia` faz a ponte.
 */
import { celebracaoDoCatalogo, comunsDa, nomeCurto } from "./catalogo";
import { indicacaoDaFonte, lerFontes } from "./fontes";
import { diaLiturgico, type CorLiturgica, type DiaLiturgico } from "./liturgia";
import { TEMPOS_LITURGICOS } from "./constants";

/** Uma linha da tabela `missas` (a celebração). */
export type MissaDoCadastro = { id: string; nome: string; tempo: string; chave: string | null };

// ------------------------------------------------------------------------------------------------
// Datas
// ------------------------------------------------------------------------------------------------

const doisDigitos = (n: number) => String(n).padStart(2, "0");
const emTexto = (d: Date) =>
  `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;

/** O próprio dia, se hoje é domingo; senão, o próximo domingo ("AAAA-MM-DD", no fuso do aparelho). */
export function proximoDomingo(agora = new Date()): string {
  const d = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
  return emTexto(d);
}

const valida = (data: string) => /^\d{4}-\d{2}-\d{2}$/.test(data) && Number(data.slice(0, 4)) >= 1900;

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

/**
 * As missas em grupos para os seletores, na ordem do ano litúrgico (`missas.ordem`). Os santos (são mais
 * de duzentos) vêm separados por mês: "Santos e festas · Março".
 */
export function gruposDasMissas<T extends MissaDoCadastro>(
  missas: T[],
): { grupo: string; missas: T[] }[] {
  const grupos: { grupo: string; missas: T[] }[] = [];
  for (const m of missas) {
    const mes = m.tempo === "Santos e festas" && /^santo:\d{2}-/.test(m.chave ?? "")
      ? Number(m.chave!.slice(6, 8))
      : null;
    const grupo = mes ? `${m.tempo} · ${MESES[mes - 1]}` : m.tempo;
    const g = grupos.find((x) => x.grupo === grupo);
    if (g) g.missas.push(m);
    else grupos.push({ grupo, missas: [m] });
  }
  return grupos;
}

/** "domingo, 30/11/2026". */
export function dataPorExtenso(data: string): string {
  const [a, m, d] = data.split("-").map(Number);
  return new Date(a, m - 1, d).toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

// ------------------------------------------------------------------------------------------------
// A celebração da data
// ------------------------------------------------------------------------------------------------

const TRIDUO = new Set(["tempo:quinta-santa", "tempo:sexta-paixao", "tempo:vigilia-pascal"]);

/** O tempo do dia com o nome usado no app (`musicas.tempo_liturgico` e o grupo das missas). */
export function tempoDoDia(dia: Pick<DiaLiturgico, "tempo" | "chave" | "nome">): string {
  switch (dia.tempo) {
    case "advento":
      return "Advento";
    case "natal":
      return "Tempo do Natal";
    case "quaresma":
      return "Quaresma";
    case "pascoa":
      return "Tempo Pascal";
    case "tempo_comum":
      return "Tempo Comum";
    case "semana_santa":
      // Ramos, os dias de semana e a Missa do Crisma ainda são da Quaresma; da Ceia em diante, Tríduo.
      return (dia.chave && TRIDUO.has(dia.chave)) || dia.nome === "Sábado Santo"
        ? "Tríduo Pascal"
        : "Quaresma";
  }
}

/** Chave da missa "Dia de semana do …" (migração 009) para os dias sem celebração própria. */
export function chaveDoDiaDeSemana(dia: Pick<DiaLiturgico, "tempo">): string {
  switch (dia.tempo) {
    case "advento":
      return "semana:advento";
    case "natal":
      return "semana:natal";
    case "pascoa":
      return "semana:pascoa";
    case "tempo_comum":
      return "semana:tempo-comum";
    default:
      return "semana:quaresma";
  }
}

const TEMPO_DO_DIA_DE_SEMANA: Record<string, string> = {
  "semana:advento": "Advento",
  "semana:natal": "Tempo do Natal",
  "semana:quaresma": "Quaresma",
  "semana:pascoa": "Tempo Pascal",
  "semana:tempo-comum": "Tempo Comum",
};

/** Uma celebração possível na data: a do dia, uma memória à escolha ou a missa da tarde (vespertina). */
export type CelebracaoDaData = {
  /** Chave da missa (`missas.chave`). */
  chave: string;
  /** Para o botão: "33º Domingo do Tempo Comum", "Santa Cecília", "À tarde: 1º Domingo do Advento". */
  rotulo: string;
  /** Nome completo, como no Diretório: "Santa Cecília, virgem e mártir". */
  nome: string;
  cor: CorLiturgica;
  /** O dia litúrgico que vale para essa missa (a da tarde de sábado já é a do domingo). */
  dia: DiaLiturgico;
  quando: "dia" | "memoria" | "tarde";
};

/**
 * As celebrações possíveis numa data ("AAAA-MM-DD") e a escolhida por padrão: a do dia; no sábado e na
 * Quinta-feira Santa, a da tarde (a missa vespertina do domingo, a Ceia do Senhor), que é a que costuma
 * ter canto. Data inválida: null.
 */
export function celebracoesDaData(
  data: string,
): { opcoes: CelebracaoDaData[]; padrao: number } | null {
  if (!valida(data)) return null;
  const [a, m, d] = data.split("-").map(Number);
  let manha: DiaLiturgico;
  let tarde: DiaLiturgico;
  try {
    manha = diaLiturgico(new Date(a, m - 1, d, 10));
    tarde = diaLiturgico(new Date(a, m - 1, d, 19));
  } catch {
    return null;
  }

  const opcoes: CelebracaoDaData[] = [];
  const incluir = (o: CelebracaoDaData) => {
    if (!opcoes.some((x) => x.chave === o.chave)) opcoes.push(o);
  };
  // Nos botões, o nome curto do catálogo ("Cristo Rei"); nos dias sem celebração, o nome do dia.
  const curto = (dia: DiaLiturgico) => (dia.chave && celebracaoDoCatalogo(dia.chave)?.curto) || dia.nome;
  // Sábado Santo: não há missa durante o dia, só a Vigília Pascal à noite.
  const semMissaDeDia = manha.nome === "Sábado Santo";
  if (!semMissaDeDia)
    incluir({
      chave: manha.chave ?? chaveDoDiaDeSemana(manha),
      rotulo: curto(manha),
      nome: manha.nome,
      cor: manha.cor,
      dia: manha,
      quando: "dia",
    });
  for (const o of manha.opcoes)
    incluir({
      chave: o.chave,
      rotulo: nomeCurto(o.chave),
      nome: o.nome,
      cor: o.cor,
      dia: manha,
      quando: "memoria",
    });
  const temTarde = tarde.data !== manha.data || tarde.chave !== manha.chave || tarde.vigilia;
  if (temTarde || semMissaDeDia)
    incluir({
      chave: tarde.chave ?? chaveDoDiaDeSemana(tarde),
      // A vigília tem nome próprio ("Vigília do Natal"); a missa vespertina do domingo, o do domingo.
      rotulo: semMissaDeDia || tarde.vigilia ? tarde.nome : `À tarde: ${curto(tarde)}`,
      nome: tarde.nome,
      cor: tarde.cor,
      dia: tarde,
      quando: "tarde",
    });

  const sabado = new Date(a, m - 1, d).getDay() === 6;
  const tardeIdx = opcoes.findIndex((o) => o.quando === "tarde");
  const padrao =
    tardeIdx >= 0 && (sabado || semMissaDeDia || manha.chave === "tempo:missa-crisma") ? tardeIdx : 0;
  return { opcoes, padrao };
}

// ------------------------------------------------------------------------------------------------
// Contexto e sugestão das músicas
// ------------------------------------------------------------------------------------------------

/** O que a celebração escolhida é, para casar com as músicas. */
export type Contexto = {
  missaId: string;
  /** Chave da missa escolhida ("tempo:comum-15"); null nas missas sem chave (criadas à mão). */
  chave: string | null;
  /** Comuns que a celebração usa, como chaves de missa: "comum:martires". */
  comuns: string[];
  /** Valor de `musicas.tempo_liturgico` ("Tempo Comum"); null se não se sabe (santo sem data). */
  tempo: string | null;
  /** Semana do tempo (0 na Quaresma, de Cinzas ao sábado); null se não se sabe. */
  semana: number | null;
};

/** Semana pelo número do domingo da chave: "tempo:comum-15" → 15; "tempo:cinzas" → 0. */
function semanaDaChave(chave: string | null): number | null {
  if (chave === "tempo:cinzas") return 0;
  const n = /^tempo:(?:advento|quaresma|pascoa|comum)-(\d+)$/.exec(chave ?? "")?.[1];
  return n ? Number(n) : null;
}

/**
 * Com data, o tempo e a semana são os do dia (a missa pode ter sido trocada à mão: uma festa transferida
 * para o domingo continua no tempo desse domingo). Sem data, vêm do grupo da missa e do número do domingo.
 */
export function contextoDaMissa(missa: MissaDoCadastro, dia: DiaLiturgico | null): Contexto {
  const comuns = missa.chave ? comunsDa(missa.chave).map((c) => `comum:${c}`) : [];
  const base = { missaId: missa.id, chave: missa.chave, comuns };
  if (dia) return { ...base, tempo: tempoDoDia(dia), semana: dia.semana ?? 0 };
  const tempo =
    (missa.chave && TEMPO_DO_DIA_DE_SEMANA[missa.chave]) ||
    (TEMPOS_LITURGICOS.includes(missa.tempo) || missa.tempo === "Tríduo Pascal" ? missa.tempo : null);
  return { ...base, tempo, semana: semanaDaChave(missa.chave) };
}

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
 * A música serve nesta celebração? Null quando não serve (uma música só de Cristo Rei num domingo
 * comum). Uma música de missa específica vale também nas celebrações da sua fonte (o Comum dos Santos
 * do Gradual Simples serve nos Comuns dos Pastores, dos Doutores e dos Santos).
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
