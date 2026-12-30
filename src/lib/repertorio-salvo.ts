/**
 * O repertório salvo de volta à montagem ("Editar" e "Usar em outra missa", na página do repertório,
 * e "Começar por ele", no Montar) e os cantos dele para a folha do PDF (os Salvos e a página do repertório).
 * O salvo é de uma missa (`missa_id`) ou, desde a 016, de um tempo inteiro (`tempo`).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CantoDaFolha } from "./folha-pdf";
import { COLUNAS_DA_MUSICA_DO_PDF, formatoDe, type Formato, type MusicaDoPdf } from "./itens-pdf";
import { momentoComONome, rotuloDoMomento, type MomentoDaParoquia } from "./momentos";
import { COLUNAS_DO_RECEBIDO, type Recebido } from "./pessoas";
import { idDoTempo } from "./repertorio-do-tempo";
import {
  chaveDoCanto,
  lugarNaMissa,
  momentosDoTipo,
  novoItem,
  tipoSugerido,
  TIPOS_DE_MISSA,
  type ItemDoRepertorio,
  type TipoDeMissa,
} from "./tipos-de-missa";
import { blocoDoCanto, versiculoDoSalvo, type VersiculoDoSalvo } from "./versiculos";

/** Uma linha de `repertorio_musicas`. Nas do app antigo (antes da 011), sem momento nem posição. */
export type MusicaDoSalvo = {
  musica_id: string;
  momento: string | null;
  posicao: number | null;
  tipo_exportacao: string;
  tom: string | null;
  /** O recado para quem toca este canto (021). */
  anotacao: string | null;
};

/** De quem é e quem vê (023). */
export type DonoDoSalvo = {
  /** Quem está com o app aberto é o dono: só ele edita, exclui e compartilha. */
  meu: boolean;
  /** Nulo quando a conta de quem montou foi apagada (o repertório de todos fica, sem dono). */
  nome_do_dono: string | null;
  /** Qualquer pessoa que entrar no app vê; falso = só o dono e com quem ele compartilhou. */
  para_todos: boolean;
  /** Para o dono, todos com quem compartilhou; para os outros, só a própria linha (ou nenhuma). */
  repertorio_pessoas: Recebido[];
};
export const COLUNAS_DO_DONO = `meu, nome_do_dono, para_todos, ${COLUNAS_DO_RECEBIDO}`;

/** O que quem está com o app aberto recebeu deste repertório; nulo no dele e no que está só em "Todos". */
export const recebidoDe = (rep: Pick<DonoDoSalvo, "meu" | "repertorio_pessoas">): Recebido | null =>
  rep.meu ? null : (rep.repertorio_pessoas[0] ?? null);

export type RepertorioSalvo = DonoDoSalvo & {
  id: string;
  nome: string;
  /** A missa; nula no repertório do tempo. */
  missa_id: string | null;
  /** O tempo inteiro (016); nulo no repertório da missa. */
  tempo: string | null;
  tipo_exportacao: string;
  tipo_missa: string | null;
  /** O ano litúrgico da montagem (019: A, B ou C); nulo quando o ano não apareceu. */
  ano_liturgico: string | null;
  /**
   * O versículo da Aclamação escolhido para esta celebração (020), nas missas em que ele muda; nulo nas outras (o
   * versículo vem da missa, no ano salvo) e sem ele.
   */
  versiculo_id?: string | null;
  updated_at: string;
  repertorio_musicas: MusicaDoSalvo[];
};

export const COLUNAS_DO_SALVO = `id, nome, missa_id, tempo, tipo_exportacao, tipo_missa, ano_liturgico, versiculo_id, updated_at, ${COLUNAS_DO_DONO}, repertorio_musicas(musica_id, momento, posicao, tipo_exportacao, tom, anotacao)`;

/** O id do salvo na montagem: o da missa ou, no repertório do tempo, "tempo:Advento" (`idDoTempo`). */
export const idNaMontagem = (rep: { missa_id: string | null; tempo: string | null }) =>
  rep.missa_id ?? (rep.tempo ? idDoTempo(rep.tempo) : "");

/** Na ordem em que foram salvas (a posição); as do app antigo, sem posição, no fim, como vieram. */
export function emOrdem<T extends Pick<MusicaDoSalvo, "posicao">>(linhas: T[]): T[] {
  return linhas
    .map((linha, i) => ({ linha, i }))
    .sort((a, b) => (a.linha.posicao ?? Infinity) - (b.linha.posicao ?? Infinity) || a.i - b.i)
    .map(({ linha }) => linha);
}

/** O salvo como montagem. O formato, o tom e a anotação são de cada canto (`chaveDoCanto`). */
export type MontagemDoSalvo = {
  tipo: TipoDeMissa;
  itens: ItemDoRepertorio[];
  formato: Formato;
  formatoPorCanto: Record<string, Formato>;
  tomPorCanto: Record<string, string>;
  anotacoes: Record<string, string>;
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
 * - o formato de cada canto (só quando difere do formato do repertório), o tom (só quando não é o original) e a
 *   anotação (021), no momento dele: a mesma música na entrada e no final pode ter um tom em cada.
 *
 * O tipo é o salvo; em outra missa, o da missa nova (`tipoSugerido`), menos o "livre", que fica. O repertório do
 * tempo não tem tipo: o dominical. As músicas que já não existem ficam de fora (`musicaDe` devolve undefined).
 */
export function montagemDoSalvo(
  salvo: RepertorioSalvo,
  missa: { id: string; chave: string | null },
  musicaDe: (id: string) => { momentos: string[]; tom_original: string | null } | undefined,
  daParoquia: MomentoDaParoquia[],
): MontagemDoSalvo {
  const tipoDoSalvo = TIPOS_DE_MISSA.find((t) => t.valor === salvo.tipo_missa)?.valor ?? null;
  const tipo: TipoDeMissa =
    missa.id === idNaMontagem(salvo)
      ? (tipoDoSalvo ?? tipoSugerido(missa))
      : tipoDoSalvo === "livre"
        ? "livre"
        : tipoSugerido(missa);
  const linhas = emOrdem(salvo.repertorio_musicas).filter((l) => musicaDe(l.musica_id));

  const formato = formatoDe(salvo.tipo_exportacao);
  const itens: ItemDoRepertorio[] = [];
  const formatoPorCanto: Record<string, Formato> = {};
  const tomPorCanto: Record<string, string> = {};
  const anotacoes: Record<string, string> = {};
  const por = (item: ItemDoRepertorio, l: MusicaDoSalvo) => {
    if (!item.musicas.includes(l.musica_id)) item.musicas.push(l.musica_id);
    const canto = chaveDoCanto(item.id, l.musica_id);
    const dele = formatoDe(l.tipo_exportacao);
    if (dele !== formato) formatoPorCanto[canto] ??= dele;
    if (l.tom && l.tom !== musicaDe(l.musica_id)?.tom_original) tomPorCanto[canto] ??= l.tom;
    if (l.anotacao) anotacoes[canto] ??= l.anotacao;
  };
  for (const l of linhas) {
    if (l.momento === null) continue;
    const { momento, rotulo } = momentoDoNome(l.momento, daParoquia);
    let item = itens.find((i) => (momento ? i.momento === momento : i.momento === null && i.rotulo === rotulo));
    if (!item) {
      item = novoItem(momento, rotulo);
      itens.push(item);
    }
    por(item, l);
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
    if (item) por(item, l);
    else {
      outros ??= novoItem(null, "Outros cantos");
      por(outros, l);
    }
  }
  if (outros) itens.push(outros);

  return { tipo, itens, formato, formatoPorCanto, tomPorCanto, anotacoes };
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
// Os cantos do salvo, para a folha do PDF
// ------------------------------------------------------------------------------------------------

/**
 * Os cantos do salvo, na ordem das posições: cada um com o momento salvo, o formato e o tom salvos. As linhas do
 * app antigo, sem momento, vão para "Outros cantos"; as músicas que já não existem ficam de fora. Na Aclamação, a
 * música cujo versículo vem da missa leva o versículo do salvo (`doSalvo`, `versiculoDoSalvo`), com os acordes dela.
 */
export function cantosDasLinhas(
  salvas: Pick<MusicaDoSalvo, "musica_id" | "momento" | "posicao" | "tipo_exportacao" | "tom" | "anotacao">[],
  musicaDe: (id: string) => MusicaDoPdf | undefined,
  doSalvo: VersiculoDoSalvo = null,
): CantoDaFolha[] {
  return emOrdem(salvas).flatMap((l) => {
    const musica = musicaDe(l.musica_id);
    return musica
      ? [
          {
            momento: l.momento ?? "Outros cantos",
            musica,
            formato: formatoDe(l.tipo_exportacao),
            tom: l.tom,
            anotacao: l.anotacao,
            versiculo: blocoDoCanto(musica, l.momento, doSalvo),
          },
        ]
      : [];
  });
}

/**
 * Os cantos do salvo (`cantosDasLinhas`), com as músicas e o versículo buscados agora. Erro com o texto para a
 * tela (sem o versículo, o canto sai só com o refrão).
 */
export async function cantosDoSalvo(
  supabase: SupabaseClient,
  rep: Pick<RepertorioSalvo, "missa_id" | "ano_liturgico" | "versiculo_id"> & {
    repertorio_musicas: Pick<MusicaDoSalvo, "musica_id" | "momento" | "posicao" | "tipo_exportacao" | "tom" | "anotacao">[];
  },
): Promise<CantoDaFolha[]> {
  const salvas = rep.repertorio_musicas;
  const ids = [...new Set(salvas.map((l) => l.musica_id))];
  if (ids.length === 0) throw new Error("Este repertório não tem músicas.");
  const [{ data, error }, doSalvo] = await Promise.all([
    supabase.from("musicas").select(COLUNAS_DA_MUSICA_DO_PDF).in("id", ids),
    versiculoDoSalvo(supabase, rep, ids),
  ]);
  if (error) throw new Error(`Erro ao carregar as músicas: ${error.message}`);
  const porId = new Map(((data ?? []) as MusicaDoPdf[]).map((m) => [m.id, m]));
  const cantos = cantosDasLinhas(salvas, (id) => porId.get(id), doSalvo);
  if (cantos.length === 0) throw new Error("As músicas deste repertório não existem mais.");
  return cantos;
}

/** O formato do repertório para a tela, pelo de cada canto: "Letras", "Cifras e partituras"... */
export function rotuloDosFormatos(rep: Pick<RepertorioSalvo, "tipo_exportacao" | "repertorio_musicas">): string {
  const tipos = new Set<Formato>(rep.repertorio_musicas.map((l) => formatoDe(l.tipo_exportacao)));
  if (tipos.size === 0) tipos.add(formatoDe(rep.tipo_exportacao));
  const nomes = (["letra", "cifra", "partitura"] as const)
    .filter((f) => tipos.has(f))
    .map((f) => ({ letra: "letras", cifra: "cifras", partitura: "partituras" })[f]);
  const juntos = nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}` : nomes[0];
  return juntos.charAt(0).toUpperCase() + juntos.slice(1);
}
