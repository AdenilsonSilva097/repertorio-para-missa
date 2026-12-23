/**
 * Rótulos de uma música para as telas (a lista, a música e o Montar): os autores, onde ela vale e o filtro
 * do que ela tem. O PDF usa o texto longo dos autores (`textoDosAutores`, em lib/itens-pdf.ts).
 */
import { anosEmOrdem, anosRestritos, rotuloDosAnos, type AnoLiturgico } from "@/lib/ano-liturgico";
import { nasMissasDa, NOME_DO_COMUM } from "@/lib/catalogo";
import { lerFontes, rotuloCurtoDaFonte, textoIndicada, type Fonte } from "@/lib/fontes";
import { ampliacoes, juntar, nasCelebracoes, type Indicacao } from "@/lib/indicacoes";
import type { Comum, CorLiturgica } from "@/lib/liturgia";
import { COMUNS_PARTICULARES, corDaMissa, corDoTempo, rotuloDaMissa } from "@/lib/missas";

/**
 * Os autores em pouco espaço: "Pe. Tiago Rocha" (letra e melodia da mesma pessoa), "L: Ir. Clara Mendes ·
 * M: Frei Bento Lima", "M: Pe. Tiago Rocha" (só a melodia); vazio sem autor. Distingue as músicas de
 * título igual.
 */
export function autoresCurtos(m: { autor_letra: string | null; autor_melodia: string | null }): string {
  const letra = m.autor_letra?.trim();
  const melodia = m.autor_melodia?.trim();
  if (letra && melodia && letra.toLowerCase() === melodia.toLowerCase()) return letra;
  return [letra && `L: ${letra}`, melodia && `M: ${melodia}`].filter(Boolean).join(" · ");
}

/**
 * Um lugar onde a indicação vale, para as telas: o texto, a cor (o ponto), o que a fonte amplia e, na ficha
 * do Comum dos Santos e Santas, as memórias a que ela chega.
 */
export type Destino = {
  chave: string;
  /** "Todas as missas", "Advento, mais indicada na 2ª semana", "Cristo Rei — Tempo Comum". */
  texto: string;
  /** A cor do tempo ou da missa (a do catálogo: o 3º Domingo do Advento é rosa); "Todas" não tem. */
  cor: CorLiturgica | null;
  /** "e, pelo Gradual Simples, no Comum dos Pastores e no Comum dos Doutores da Igreja". */
  amplia: string | null;
  /**
   * "e, nas memórias, nos Comuns dos Mártires e das Virgens": a ficha do Comum dos Santos e Santas vale também
   * nas memórias dos outros Comuns (`santosEmGeral`, lib/missas.ts), qualquer que seja a fonte. Sem os Comuns
   * a que a fonte ou outra ficha da indicação já a leva.
   */
  nasMemorias: string | null;
  /**
   * "e nas missas da Vigília, da Noite, da Aurora e do Dia", "e na Vigília de Pentecostes": a ficha da celebração
   * vale também nas missas dela (lib/missas.ts), menos as que a indicação já cita.
   */
  nasMissas: string | null;
};

/** "no Comum dos Mártires", "nos Comuns dos Mártires, dos Pastores e das Virgens". */
function nosComuns(comuns: Comum[]): string {
  const nomes = comuns.map((c) => NOME_DO_COMUM[c].replace(/^Comum /, ""));
  return nomes.length === 1 ? `no Comum ${nomes[0]}` : `nos Comuns ${juntar(nomes)}`;
}

/**
 * Onde uma indicação vale: todas as missas, o tempo (com as semanas) ou cada missa, com o que a fonte amplia,
 * no Comum dos Santos e Santas as memórias dos outros Comuns e, na celebração com mais de uma missa (o Natal, as
 * vigílias), as missas dela.
 */
export function destinosDaIndicacao(
  ind: Indicacao,
  missaPorId: (id: string) => MissaParaRotulo | undefined,
  fontes: Fonte[],
): Destino[] {
  if (ind.abrangencia === "todas")
    return [
      { chave: "todas", texto: "Todas as missas", cor: null, amplia: null, nasMemorias: null, nasMissas: null },
    ];
  if (ind.abrangencia === "tempo_liturgico")
    return [
      {
        chave: "tempo",
        texto: [ind.tempo_liturgico ?? "—", textoIndicada(ind.tempo_liturgico, ind.semana_de, ind.semana_ate)]
          .filter(Boolean)
          .join(", "),
        cor: corDoTempo(ind.tempo_liturgico),
        amplia: null,
        nasMemorias: null,
        nasMissas: null,
      },
    ];
  const amplia = ampliacoes(ind, fontes, (id) => missaPorId(id)?.chave ?? null);
  const chaves = ind.missas.map((id) => missaPorId(id)?.chave ?? null);
  return ind.missas.map((id) => {
    const m = missaPorId(id);
    const daFicha = amplia.filter((a) => a.ficha === id);
    let nasMemorias: string | null = null;
    if (m?.chave === "comum:santos") {
      const ja = new Set([...chaves, ...daFicha.flatMap((a) => a.extras)]);
      const outros = COMUNS_PARTICULARES.filter((c) => !ja.has(`comum:${c}`));
      if (outros.length) nasMemorias = `e, nas memórias, ${nosComuns(outros)}`;
    }
    return {
      chave: id,
      texto: m ? rotuloDaMissa(m) : "Missa que não existe mais",
      cor: m ? corDaMissa(m, null) : null,
      amplia: daFicha.length
        ? daFicha.map((a) => `e, pelo ${rotuloCurtoDaFonte(a.fonte)}, ${nasCelebracoes(a.extras)}`).join("; ")
        : null,
      nasMemorias,
      nasMissas: m?.chave ? nasMissasDa(m.chave, chaves) : null,
    };
  });
}

/** O que a página e a lista sabem de cada missa. */
type MissaParaRotulo = { nome: string; tempos: string[]; chave: string | null; tempo: string | null };

/**
 * Onde a música vale, curto, para a lista: "Todas as missas", "Advento, mais indicada na 2ª semana",
 * "Cristo Rei — Tempo Comum" ou, com mais de um lugar, "São José e mais 2".
 */
export function ondeValeCurto(
  indicacoes: Indicacao[],
  missaPorId: (id: string) => MissaParaRotulo | undefined,
): string {
  // O texto longo (com o tempo da missa e as semanas) e o curto (só o nome), para quando há mais de um lugar.
  const lugares = indicacoes.flatMap((ind): { longo: string; curto: string }[] => {
    if (ind.abrangencia !== "data_especifica")
      return destinosDaIndicacao(ind, missaPorId, []).map((d) => ({
        longo: d.texto,
        curto: ind.tempo_liturgico ?? d.texto,
      }));
    return ind.missas.map((id) => {
      const m = missaPorId(id);
      return m ? { longo: rotuloDaMissa(m), curto: m.nome } : { longo: "—", curto: "—" };
    });
  });
  const unicos = [...new Map(lugares.map((l) => [l.curto, l])).values()];
  if (unicos.length === 0) return "—";
  if (unicos.length === 1) return unicos[0].longo;
  return `${unicos[0].curto} e mais ${unicos.length - 1}`;
}

/**
 * Os anos litúrgicos da música, para o fim da linha da lista ("Ano C", "Anos B e C"): só quando ela não vale nos
 * três (todas as indicações são de alguns anos, e juntas não dão os três). Null: vale em todos.
 */
export function anosDaMusica(indicacoes: Indicacao[]): string | null {
  const anos: AnoLiturgico[] = [];
  for (const ind of indicacoes) {
    const restritos = anosRestritos(ind.anos);
    if (!restritos) return null;
    anos.push(...restritos);
  }
  const juntos = anosRestritos(anosEmOrdem(anos));
  return juntos && juntos.length > 0 ? rotuloDosAnos(juntos) : null;
}

type OQueAMusicaTem = {
  tem_cifra: boolean;
  tem_letra: boolean;
  cifra_pdf_url: string | null;
  partitura_pdf_url: string | null;
  youtube_url: string | null;
  fontes: unknown;
};

type OpcaoDaFicha = { valor: string; rotulo: string; vale: (m: OQueAMusicaTem) => boolean };

/**
 * A ficha "O que tem" da lista das músicas (pedido do usuário, 2026-12-05: na linha, o "cifra, partitura"
 * cortava o "onde vale"). A letra é o texto digitado, com ou sem acordes (a cifra digitada também sai só com a
 * letra); a cifra, a digitada com acordes ou o PDF da cifra.
 */
export const O_QUE_TEM: OpcaoDaFicha[] = [
  { valor: "letra", rotulo: "Tem letra", vale: (m) => m.tem_letra },
  { valor: "cifra", rotulo: "Tem cifra", vale: (m) => m.tem_cifra || Boolean(m.cifra_pdf_url) },
  { valor: "partitura", rotulo: "Tem partitura", vale: (m) => Boolean(m.partitura_pdf_url) },
  { valor: "video", rotulo: "Tem vídeo", vale: (m) => Boolean(m.youtube_url) },
];

/**
 * O que falta no acervo: o 2º grupo da mesma ficha, só para editor e admin, que podem completar (pedido do usuário,
 * 2026-12-05). Junto com o Tempo, "Sem letra" mostra as músicas que faltam digitar para o folheto daquele tempo.
 */
export const O_QUE_FALTA: OpcaoDaFicha[] = [
  ...O_QUE_TEM.map((o) => ({
    valor: `sem-${o.valor}`,
    rotulo: o.rotulo.replace("Tem ", "Sem "),
    vale: (m: OQueAMusicaTem) => !o.vale(m),
  })),
  { valor: "sem-fonte", rotulo: "Sem fonte", vale: (m) => lerFontes(m.fontes).length === 0 },
];

/** A opção da ficha "O que tem" (do que tem ou do que falta) pelo valor guardado. */
export const opcaoDaFicha = (valor: string) => [...O_QUE_TEM, ...O_QUE_FALTA].find((o) => o.valor === valor);
