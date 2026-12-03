/**
 * O repertório salvo de volta à montagem ("Editar" e "Usar em outra missa", na página do repertório,
 * e "Começar por ele", no Montar) e o PDF dele (os Salvos e a página do repertório).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { gerarPdfMesclado, type ItemPdf, type MergeProgresso } from "./merge-pdfs-client";
import { buscarCifras, itemDoPdf, usaCifraDigitada, type Formato, type MusicaDoPdf } from "./itens-pdf";
import { momentoComONome, rotuloDoMomento, type MomentoDaParoquia } from "./momentos";
import {
  lugarNaMissa,
  momentosDoTipo,
  novoItem,
  tipoSugerido,
  TIPOS_DE_MISSA,
  type ItemDoRepertorio,
  type TipoDeMissa,
} from "./tipos-de-missa";

/** Uma linha de `repertorio_musicas`. Nas do app antigo (antes da 011), sem momento nem posição. */
export type MusicaDoSalvo = {
  musica_id: string;
  momento: string | null;
  posicao: number | null;
  tipo_exportacao: string;
  tom: string | null;
};

export type RepertorioSalvo = {
  id: string;
  nome: string;
  missa_id: string;
  tipo_exportacao: string;
  tipo_missa: string | null;
  updated_at: string;
  repertorio_musicas: MusicaDoSalvo[];
};

export const COLUNAS_DO_SALVO =
  "id, nome, missa_id, tipo_exportacao, tipo_missa, updated_at, repertorio_musicas(musica_id, momento, posicao, tipo_exportacao, tom)";

export const formatoDe = (tipo: string | null): Formato => (tipo === "partitura" ? "partitura" : "cifra");

/** Na ordem em que foram salvas (a posição); as do app antigo, sem posição, no fim, como vieram. */
export function emOrdem<T extends Pick<MusicaDoSalvo, "posicao">>(linhas: T[]): T[] {
  return linhas
    .map((linha, i) => ({ linha, i }))
    .sort((a, b) => (a.linha.posicao ?? Infinity) - (b.linha.posicao ?? Infinity) || a.i - b.i)
    .map(({ linha }) => linha);
}

/** O que a montagem guarda de cada música. */
export type MontagemDoSalvo = {
  tipo: TipoDeMissa;
  itens: ItemDoRepertorio[];
  formato: Formato;
  tipoPorMusica: Record<string, Formato>;
  tomPorMusica: Record<string, string>;
};

/** Os momentos que o salvo guarda pelo nome: o da missa, o da paróquia que ainda tem o nome ou um de outro nome. */
function momentoDoNome(nome: string, daParoquia: MomentoDaParoquia[]) {
  const valor = momentoComONome(nome, daParoquia);
  return valor ? { momento: valor, rotulo: rotuloDoMomento(valor, daParoquia) } : { momento: null, rotulo: nome };
}

/**
 * O salvo como montagem, na `missa` (a do salvo ou, em "Usar em outra missa", outra):
 * - os momentos do salvo, na ordem salva, cada um com os seus cantos (o momento da paróquia renomeado depois
 *   volta como um de outro nome);
 * - os momentos do modelo do tipo de missa que o salvo não tem (ele guarda só os momentos com canto) entram
 *   vazios no lugar deles (`lugarNaMissa`);
 * - os cantos do app antigo, sem momento, vão para o 1º momento deles na montagem; sem nenhum, para "Outros
 *   cantos", no fim;
 * - o formato de cada canto (só quando difere do formato do repertório) e o tom (só quando não é o original).
 *
 * O tipo é o salvo; em outra missa, o da missa nova (`tipoSugerido`), menos o "livre", que fica. As músicas que
 * já não existem ficam de fora (`musicaDe` devolve undefined).
 */
export function montagemDoSalvo(
  salvo: RepertorioSalvo,
  missa: { id: string; chave: string | null },
  musicaDe: (id: string) => { momentos: string[]; tom_original: string | null } | undefined,
  daParoquia: MomentoDaParoquia[],
): MontagemDoSalvo {
  const tipoDoSalvo = TIPOS_DE_MISSA.find((t) => t.valor === salvo.tipo_missa)?.valor ?? null;
  const tipo: TipoDeMissa =
    missa.id === salvo.missa_id ? (tipoDoSalvo ?? tipoSugerido(missa)) : tipoDoSalvo === "livre" ? "livre" : tipoSugerido(missa);
  const linhas = emOrdem(salvo.repertorio_musicas).filter((l) => musicaDe(l.musica_id));

  const itens: ItemDoRepertorio[] = [];
  const por = (item: ItemDoRepertorio, musicaId: string) => {
    if (!item.musicas.includes(musicaId)) item.musicas.push(musicaId);
  };
  for (const l of linhas) {
    if (l.momento === null) continue;
    const { momento, rotulo } = momentoDoNome(l.momento, daParoquia);
    let item = itens.find((i) => (momento ? i.momento === momento : i.momento === null && i.rotulo === rotulo));
    if (!item) {
      item = novoItem(momento, rotulo);
      itens.push(item);
    }
    por(item, l.musica_id);
  }

  for (const m of momentosDoTipo(tipo, missa)) {
    if (itens.some((i) => i.momento === m)) continue;
    itens.splice(lugarNaMissa(itens, m) ?? itens.length, 0, novoItem(m, m));
  }

  let outros: ItemDoRepertorio | null = null;
  for (const l of linhas) {
    if (l.momento !== null) continue;
    const dela = musicaDe(l.musica_id)?.momentos ?? [];
    const item = itens.find((i) => i.momento !== null && dela.includes(i.momento));
    if (item) por(item, l.musica_id);
    else {
      outros ??= novoItem(null, "Outros cantos");
      por(outros, l.musica_id);
    }
  }
  if (outros) itens.push(outros);

  const formato = formatoDe(salvo.tipo_exportacao);
  const tipoPorMusica: Record<string, Formato> = {};
  const tomPorMusica: Record<string, string> = {};
  for (const l of linhas) {
    const f = formatoDe(l.tipo_exportacao);
    if (f !== formato) tipoPorMusica[l.musica_id] = f;
    if (l.tom && l.tom !== musicaDe(l.musica_id)?.tom_original) tomPorMusica[l.musica_id] = l.tom;
  }
  return { tipo, itens, formato, tipoPorMusica, tomPorMusica };
}

// ------------------------------------------------------------------------------------------------
// O pedido de abrir o salvo no Montar (da página do repertório para a tela inicial)
// ------------------------------------------------------------------------------------------------

/**
 * "Editar" (só o id) ou "Usar em outra missa" (com a missa e o tempo escolhidos na janela). Vai pela
 * sessão, não pelo endereço: tirar o `?repertorio=` do endereço depois atrapalhava o "voltar" do Next.
 */
export type PedidoDeAbertura = { id: string; missaId?: string; tempo?: string | null };

const CHAVE_DA_ABERTURA = "repertorio-abrir";

export function pedirAbertura(pedido: PedidoDeAbertura) {
  try {
    sessionStorage.setItem(CHAVE_DA_ABERTURA, JSON.stringify(pedido));
  } catch {
    // Sem armazenamento: o Montar abre como estava.
  }
}

/** Pega (e apaga) o pedido: o Montar abre o salvo uma vez só. */
export function pegarAbertura(): PedidoDeAbertura | null {
  try {
    const valor = sessionStorage.getItem(CHAVE_DA_ABERTURA);
    sessionStorage.removeItem(CHAVE_DA_ABERTURA);
    const pedido = valor ? (JSON.parse(valor) as PedidoDeAbertura) : null;
    return pedido && typeof pedido.id === "string" ? pedido : null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------------------------------------
// O PDF do salvo
// ------------------------------------------------------------------------------------------------

export const COLUNAS_DA_MUSICA_DO_PDF =
  "id, titulo, autor_letra, autor_melodia, cifra_pdf_url, partitura_pdf_url, tem_cifra, tom_original";

/**
 * O PDF de novo, como foi salvo: na ordem das posições, cada música no formato salvo (cifra ou partitura) e a
 * cifra digitada no tom salvo. Erro (com o texto para a tela) quando não há músicas ou nada para o PDF.
 */
export async function pdfDoSalvo(
  supabase: SupabaseClient,
  salvas: Pick<MusicaDoSalvo, "musica_id" | "posicao" | "tipo_exportacao" | "tom">[],
  aoProgredir: (p: MergeProgresso) => void,
): Promise<Blob> {
  const linhas = emOrdem(salvas);
  const ids = [...new Set(linhas.map((l) => l.musica_id))];
  if (ids.length === 0) throw new Error("Este repertório não tem músicas.");

  const { data, error } = await supabase.from("musicas").select(COLUNAS_DA_MUSICA_DO_PDF).in("id", ids);
  if (error) throw new Error(`Erro ao carregar as músicas: ${error.message}`);
  const porId = new Map(((data ?? []) as MusicaDoPdf[]).map((m) => [m.id, m]));

  const cifras = await buscarCifras(
    supabase,
    linhas
      .filter((l) => {
        const m = porId.get(l.musica_id);
        return m && usaCifraDigitada(m, formatoDe(l.tipo_exportacao));
      })
      .map((l) => l.musica_id),
  );
  const itens = linhas
    .map((l) => {
      const m = porId.get(l.musica_id);
      return m ? itemDoPdf(m, formatoDe(l.tipo_exportacao), l.tom, cifras) : null;
    })
    .filter((i): i is ItemPdf => i !== null);
  if (itens.length === 0) throw new Error("Nenhuma música possui PDF no formato salvo.");

  const { blob } = await gerarPdfMesclado(itens, aoProgredir);
  return blob;
}

/** Baixa o arquivo com o nome do repertório. */
export function baixarPdf(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${nome.replace(/[^a-zA-Z0-9À-ú\s_-]/g, "")}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
