/**
 * A folha "Gerar PDF" (components/gerar-pdf.tsx): as escolhas (o papel, o jeito, o que incluir, a numeração, o
 * "Ouvir", o título e o subtítulo), guardadas no aparelho, e o PDF feito com elas. O PDF não fica guardado:
 * é feito na hora, no "Revisar e gerar", nos Salvos e na página do repertório.
 *
 * Os padrões: no repertório do tempo, A4, em colunas (o folheto de igreja), com as letras; no da missa, o de
 * antes, A4, uma música por folha, no formato salvo.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CorDoPdf, OpcoesDoPdf } from "./folheto-pdf";
import {
  buscarCifras,
  FORMATOS,
  formatoQueSai,
  itemDoPdf,
  precisamDoTexto,
  type Formato,
  type MusicaDoPdf,
} from "./itens-pdf";
import type { CorLiturgica } from "./liturgia";
import { gerarPdfMesclado, type MergeProgresso } from "./merge-pdfs-client";

/** O repertório de uma missa ou de um tempo inteiro: cada um com as suas escolhas guardadas. */
export type TipoDoRepertorio = "missa" | "tempo";

/**
 * Os cantos do Ordinário, para o interruptor da folha. O ato penitencial entra (decisão do usuário, 2026-12-04,
 * como no folheto da paróquia), embora os documentos não o contem no Ordinário (Musicam Sacram 34; IGMR 52).
 */
export const MOMENTOS_DO_ORDINARIO = ["Ato Penitencial", "Kyrie", "Glória", "Santo", "Cordeiro"];

export type EscolhasDoPdf = {
  papel: "a4" | "celular";
  jeito: "folheto" | "uma";
  ordinario: boolean;
  aclamacao: boolean;
  numerar: boolean;
  /** O botão "Ouvir" (só no celular). */
  ouvir: boolean;
  /** O tamanho da letra no A4 em colunas, em pontos (`TAMANHO_DA_LETRA`). */
  tamanhoLetra: number;
  /** O nome da paróquia, por exemplo: o mesmo nos dois tipos de repertório. */
  subtitulo: string;
};

/**
 * O tamanho da letra no A4 em colunas (pt), de 1 em 1. Nos outros jeitos não muda: no "Uma por folha" a letra
 * se ajusta para caber, e no celular a pessoa amplia. A rota confere com estes mesmos limites.
 */
export const TAMANHO_DA_LETRA = { menor: 9, maior: 14, padrao: 11 } as const;

/** O tamanho, se for um dos que a folha oferece; senão, null. */
export const tamanhoDaLetraValido = (v: unknown): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= TAMANHO_DA_LETRA.menor && v <= TAMANHO_DA_LETRA.maior
    ? v
    : null;

const PADRAO: Record<TipoDoRepertorio, Omit<EscolhasDoPdf, "subtitulo">> = {
  tempo: {
    papel: "a4",
    jeito: "folheto",
    ordinario: true,
    aclamacao: true,
    numerar: true,
    ouvir: true,
    tamanhoLetra: TAMANHO_DA_LETRA.padrao,
  },
  missa: {
    papel: "a4",
    jeito: "uma",
    ordinario: true,
    aclamacao: true,
    numerar: true,
    ouvir: true,
    tamanhoLetra: TAMANHO_DA_LETRA.padrao,
  },
};

// No localStorage (o aparelho), não na sessão: o "Sair" esquece a sessão, não as escolhas do PDF.
const CHAVE_DAS_ESCOLHAS = (tipo: TipoDoRepertorio) => `repertorio-pdf-${tipo}`;
const CHAVE_DO_SUBTITULO = "repertorio-pdf-subtitulo";

/** As escolhas guardadas neste aparelho (ou as do padrão). */
export function lerEscolhas(tipo: TipoDoRepertorio): EscolhasDoPdf {
  const padrao = { ...PADRAO[tipo], subtitulo: "" };
  try {
    const guardadas = JSON.parse(localStorage.getItem(CHAVE_DAS_ESCOLHAS(tipo)) ?? "{}") as Partial<EscolhasDoPdf>;
    const sim = (v: unknown, p: boolean) => (typeof v === "boolean" ? v : p);
    return {
      papel: guardadas.papel === "celular" || guardadas.papel === "a4" ? guardadas.papel : padrao.papel,
      jeito: guardadas.jeito === "uma" || guardadas.jeito === "folheto" ? guardadas.jeito : padrao.jeito,
      ordinario: sim(guardadas.ordinario, padrao.ordinario),
      aclamacao: sim(guardadas.aclamacao, padrao.aclamacao),
      numerar: sim(guardadas.numerar, padrao.numerar),
      ouvir: sim(guardadas.ouvir, padrao.ouvir),
      tamanhoLetra: tamanhoDaLetraValido(guardadas.tamanhoLetra) ?? padrao.tamanhoLetra,
      subtitulo: localStorage.getItem(CHAVE_DO_SUBTITULO) ?? "",
    };
  } catch {
    return padrao;
  }
}

export function guardarEscolhas(tipo: TipoDoRepertorio, { subtitulo, ...resto }: EscolhasDoPdf) {
  try {
    localStorage.setItem(CHAVE_DAS_ESCOLHAS(tipo), JSON.stringify(resto));
    localStorage.setItem(CHAVE_DO_SUBTITULO, subtitulo.trim());
  } catch {
    // Sem armazenamento: as escolhas valem só desta vez.
  }
}

/** A cor da missa ou do tempo no papel: o branco vira dourado (a faixa leva texto branco); sem cor, o marinho. */
export function corDoPdf(cor: CorLiturgica | null | undefined): CorDoPdf {
  if (cor === "roxo" || cor === "rosa" || cor === "verde" || cor === "vermelho") return cor;
  return cor === "branco" ? "dourado" : "azul";
}

/** Um canto do repertório na folha: o momento (o nome mostrado), a música, o formato pedido e o tom. */
export type CantoDaFolha = {
  momento: string;
  musica: MusicaDoPdf;
  formato: Formato;
  /** O tom da cifra digitada (null: o original). */
  tom: string | null;
  /** O versículo da Aclamação (020), em ChordPro, para depois do refrão (`blocoDoVersiculo`); sem ele, só o refrão. */
  versiculo?: string | null;
  /** O recado para quem toca este canto neste repertório (021, lib/anotacao.ts). */
  anotacao?: string | null;
};

/** Os cantos que entram no PDF: sem o Ordinário e sem a Aclamação, quando a folha os tira. */
export function cantosQueEntram(cantos: CantoDaFolha[], e: Pick<EscolhasDoPdf, "ordinario" | "aclamacao">) {
  return cantos.filter(
    (c) => (e.ordinario || !MOMENTOS_DO_ORDINARIO.includes(c.momento)) && (e.aclamacao || c.momento !== "Aclamação")
  );
}

const NOME: Record<Formato, string> = { letra: "letra", cifra: "cifra", partitura: "partitura" };

/**
 * O aviso da folha, antes de gerar: os cantos que não têm o formato pedido e como saem. "2 sem letra: saem 1
 * com a cifra e 1 só com o título." Vazio quando todos saem como foram pedidos.
 */
export function avisoDosFormatos(cantos: CantoDaFolha[]): string {
  const porPedido = new Map<Formato, Map<Formato | null, number>>();
  for (const c of cantos) {
    const sai = formatoQueSai(c.musica, c.formato);
    if (sai === c.formato) continue;
    const como = porPedido.get(c.formato) ?? new Map<Formato | null, number>();
    como.set(sai, (como.get(sai) ?? 0) + 1);
    porPedido.set(c.formato, como);
  }
  return [...porPedido]
    .map(([pedido, como]) => {
      const total = [...como.values()].reduce((a, b) => a + b, 0);
      // Na ordem dos formatos (letra, cifra, partitura); "só com o título" por último.
      const ordem = (f: Formato | null) => (f ? FORMATOS.indexOf(f) : FORMATOS.length);
      const partes = [...como].sort(([a], [b]) => ordem(a) - ordem(b)).map(([sai, n]) =>
        sai ? `${total > 1 ? `${n} ` : ""}com a ${NOME[sai]}` : `${total > 1 ? `${n} ` : ""}só com o título`
      );
      const juntas = partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes.at(-1)}` : partes[0];
      return `${total} sem ${NOME[pedido]}: ${total === 1 ? "sai" : "saem"} ${juntas}.`;
    })
    .join(" ");
}

/**
 * O que a folha mostra do repertório no PDF: o título (pode mudar na folha), a chamada, a cor e o ano litúrgico
 * (quando a montagem tem: "Ano C" vai na linha do subtítulo, antes do nome da paróquia).
 */
export type CapaDoPdf = { titulo: string; chamada: string; cor: CorDoPdf; ano?: string | null };

/**
 * O PDF com as escolhas da folha: os cantos que entram, na ordem, cada um no formato em que sai (`formatoQueSai`,
 * como no Cantate), com a letra e a cifra digitadas buscadas agora. Erro (com o texto para a tela) quando nenhum
 * canto entra.
 */
export async function gerarPdfDaFolha(
  supabase: SupabaseClient,
  cantos: CantoDaFolha[],
  escolhas: EscolhasDoPdf,
  capa: CapaDoPdf,
  aoProgredir: (p: MergeProgresso) => void
): Promise<Blob> {
  const entram = cantosQueEntram(cantos, escolhas);
  if (entram.length === 0) throw new Error("Com estas escolhas, nenhum canto entra no PDF.");
  const comFormato = entram.map((c) => ({ ...c, sai: formatoQueSai(c.musica, c.formato) }));
  const textos = await buscarCifras(
    supabase,
    precisamDoTexto(comFormato.map((c) => ({ musica: c.musica, formato: c.sai })))
  );
  const itens = comFormato.map((c) =>
    itemDoPdf(c.musica, c.sai, c.tom, textos, c.momento, c.versiculo ?? null, c.anotacao ?? null)
  );
  const opcoes: OpcoesDoPdf = {
    papel: escolhas.papel,
    jeito: escolhas.jeito,
    numerar: escolhas.numerar,
    ouvir: escolhas.papel === "celular" && escolhas.ouvir,
    tamanhoLetra: escolhas.tamanhoLetra,
    titulo: capa.titulo.trim(),
    subtitulo: [capa.ano && `Ano ${capa.ano}`, escolhas.subtitulo.trim()].filter(Boolean).join(" · "),
    chamada: capa.chamada,
    cor: capa.cor,
  };
  const { blob } = await gerarPdfMesclado(itens, aoProgredir, opcoes);
  return blob;
}

/**
 * O nome do arquivo: "Quaresma — coral" → "Quaresma - coral.pdf" (o travessão sai, o espaço não dobra); o "º" de
 * "2º Domingo", o "#" do tom ("... - F#.pdf", o compartilhar da cifra) e os parênteses de "Água viva (Samaritana)"
 * ficam.
 */
export function nomeDoPdf(nome: string): string {
  const limpo = nome
    .replace(/\s*[—–]\s*/g, " - ")
    .replace(/[^a-zA-Z0-9À-úºª#()\s_-]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return `${limpo || "Repertório"}.pdf`;
}

/** Baixa o arquivo com o nome dado (o de `nomeDoPdf`). */
export function baixarPdf(blob: Blob, arquivo: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = arquivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Não na hora: o Safari do iPhone ainda lê o endereço depois do clique, e o download se perdia.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Abre o PDF da memória numa aba nova, no leitor de PDF do navegador (a página não alcança o arquivo que foi para
 * os downloads). Chamar direto do toque. false: o navegador não abriu.
 */
export function abrirPdf(blob: Blob): boolean {
  const url = URL.createObjectURL(blob);
  const aba = window.open(url, "_blank");
  // A aba nova ainda lê o endereço depois de abrir.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return aba !== null;
}

/** Quando o navegador não abre o PDF. */
export const PDF_NAO_ABRIU = "O navegador não abriu o PDF. Ele está nos downloads deste aparelho.";
