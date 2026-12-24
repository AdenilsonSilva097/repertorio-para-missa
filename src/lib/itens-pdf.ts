/**
 * Os itens do PDF do repertório: o PDF da cifra ou da partitura (no Storage), a cifra ou a letra digitada (o
 * servidor desenha a cifra já no tom escolhido) ou, sem nada no formato, só o título. Compartilhado pelo
 * "Revisar e gerar", pelos Salvos e pela página do repertório (lib/folha-pdf.ts).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ItemPdf } from "./merge-pdfs-client";
import { comVersiculo } from "./versiculos";

/** O formato de cada canto no PDF (migração 016: a letra entrou ao lado da cifra e da partitura). */
export type Formato = "letra" | "cifra" | "partitura";

export const FORMATOS: Formato[] = ["letra", "cifra", "partitura"];

/** "Letra", "Cifra", "Partitura"; no plural, para o formato do repertório: "Letras", "Cifras"... */
export const rotuloDoFormato = (f: Formato, plural = false) =>
  ({ letra: "Letra", cifra: "Cifra", partitura: "Partitura" })[f] + (plural ? "s" : "");

/** O formato salvo (`tipo_exportacao`): o de antes da 016 é cifra ou partitura. */
export const formatoDe = (tipo: string | null): Formato =>
  tipo === "partitura" ? "partitura" : tipo === "letra" ? "letra" : "cifra";

/** O que o PDF precisa de cada música (sem o texto, que é buscado só na hora de gerar). */
export type MusicaDoPdf = {
  id: string;
  titulo: string;
  autor_letra: string | null;
  autor_melodia: string | null;
  cifra_pdf_url: string | null;
  partitura_pdf_url: string | null;
  /** O texto digitado tem acordes (016). */
  tem_cifra: boolean;
  /** Há texto digitado, com ou sem acordes (016). */
  tem_letra: boolean;
  tom_original: string | null;
  youtube_url: string | null;
  /** Aclamação (020): a letra é só o refrão, e o versículo vem da missa (lib/versiculos.ts). */
  versiculo_da_missa?: boolean;
};

export const COLUNAS_DA_MUSICA_DO_PDF =
  "id, titulo, autor_letra, autor_melodia, cifra_pdf_url, partitura_pdf_url, tem_cifra, tem_letra, tom_original, youtube_url, versiculo_da_missa";

/** "Letra e melodia: Fulano", "Letra: A · Melodia: B" ou só o que houver. */
export function textoDosAutores(m: {
  autor_letra: string | null;
  autor_melodia: string | null;
}): string {
  const letra = m.autor_letra?.trim();
  const melodia = m.autor_melodia?.trim();
  if (letra && melodia && letra.toLowerCase() === melodia.toLowerCase())
    return `Letra e melodia: ${letra}`;
  return [letra && `Letra: ${letra}`, melodia && `Melodia: ${melodia}`].filter(Boolean).join(" · ");
}

type ComOQueTem = Pick<MusicaDoPdf, "tem_cifra" | "tem_letra" | "cifra_pdf_url" | "partitura_pdf_url">;

/** A música tem algo para o formato? A letra é o texto digitado; a cifra, o texto com acordes ou o PDF. */
export function temFormato(m: ComOQueTem, formato: Formato): boolean {
  if (formato === "letra") return m.tem_letra;
  if (formato === "cifra") return m.tem_cifra || Boolean(m.cifra_pdf_url);
  return Boolean(m.partitura_pdf_url);
}

/**
 * Sem o formato pedido, o próximo (como no Cantate, `pastoral_musica/src/lib/folha.ts`): quem pede a letra
 * recebe a cifra e depois a partitura; quem pede a cifra, a letra e depois a partitura; quem pede a partitura,
 * a cifra e depois a letra.
 */
const PREFERENCIA: Record<Formato, Formato[]> = {
  letra: ["letra", "cifra", "partitura"],
  cifra: ["cifra", "letra", "partitura"],
  partitura: ["partitura", "cifra", "letra"],
};

/** O formato em que a música sai quando se pede `pedido`; null quando não tem nada (sai só o título). */
export const formatoQueSai = (m: ComOQueTem, pedido: Formato): Formato | null =>
  PREFERENCIA[pedido].find((f) => temFormato(m, f)) ?? null;

/**
 * "25 em letra · 2 em cifra · 2 em partitura · 3 só com o título": como os cantos saem, cada um no formato que
 * sai do pedido (`formatoQueSai`). O `primeiro` vem na frente (o formato pedido). A folha "Gerar PDF" e a página
 * do repertório dizem com as mesmas palavras (o Revisar mostra o que sai em cada canto, sem a contagem).
 */
export function resumoDosFormatos(
  cantos: { musica: ComOQueTem; formato: Formato }[],
  primeiro?: Formato
): string {
  const conta: Record<Formato | "nada", number> = { letra: 0, cifra: 0, partitura: 0, nada: 0 };
  for (const c of cantos) conta[formatoQueSai(c.musica, c.formato) ?? "nada"]++;
  const ordem = primeiro ? [primeiro, ...FORMATOS.filter((f) => f !== primeiro)] : FORMATOS;
  return [
    ...ordem.map((f) => conta[f] > 0 && `${conta[f]} em ${rotuloDoFormato(f).toLowerCase()}`),
    conta.nada > 0 && `${conta.nada} só com o título`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** No formato cifra, a cifra digitada (que muda de tom) vale mais que o PDF da cifra. */
export const usaCifraDigitada = (m: Pick<MusicaDoPdf, "tem_cifra">, formato: Formato | null) =>
  formato === "cifra" && m.tem_cifra;

/** O formato usa o texto digitado (a letra, ou a cifra digitada)? */
const usaTexto = (m: ComOQueTem, formato: Formato | null) =>
  formato === "letra" ? m.tem_letra : usaCifraDigitada(m, formato);

/** O texto (ChordPro) das músicas digitadas, por id da música. */
export async function buscarCifras(
  supabase: SupabaseClient,
  ids: string[]
): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await supabase
    .from("musicas")
    .select("id, cifra_chordpro")
    .in("id", [...new Set(ids)]);
  if (error) throw new Error(`Erro ao buscar as letras e cifras: ${error.message}`);
  return new Map(
    (data ?? [])
      .filter((m) => m.cifra_chordpro)
      .map((m) => [m.id as string, m.cifra_chordpro as string])
  );
}

/** Os ids das músicas cujo texto o PDF vai usar (para `buscarCifras`). */
export const precisamDoTexto = (cantos: { musica: MusicaDoPdf; formato: Formato | null }[]) =>
  cantos.filter((c) => usaTexto(c.musica, c.formato)).map((c) => c.musica.id);

/**
 * O item do PDF de um canto, no formato em que ele sai (`formatoQueSai`), com o que o PDF mostra dele (o
 * momento, o título, os autores, o vídeo); sem nada (`formato` null), só o título. `versiculo`: o versículo da
 * Aclamação (lib/versiculos.ts, `blocoDoVersiculo`), que vai depois do refrão, no mesmo tom da música; a rota
 * não precisa saber dele. `anotacao`: o recado para quem toca (lib/anotacao.ts), em qualquer formato.
 */
export function itemDoPdf(
  m: MusicaDoPdf,
  formato: Formato | null,
  tom: string | null,
  textos: Map<string, string>,
  momento: string,
  versiculo: string | null = null,
  anotacao: string | null = null
): ItemPdf {
  const autores = textoDosAutores(m) || null;
  const dados = { momento, titulo: m.titulo, autores, youtube: m.youtube_url, anotacao };
  const texto = textos.get(m.id);
  const chordpro = texto && comVersiculo(texto, versiculo);
  if (chordpro && usaTexto(m, formato))
    return {
      ...dados,
      cifra: {
        modo: formato === "letra" ? "letra" : "cifra",
        titulo: m.titulo,
        autores,
        chordpro,
        tomOriginal: m.tom_original,
        tom: formato === "cifra" ? tom : null,
      },
    };
  if (formato === "cifra" && m.cifra_pdf_url) return { ...dados, url: m.cifra_pdf_url, formato: "cifra" };
  if (formato === "partitura" && m.partitura_pdf_url)
    return { ...dados, url: m.partitura_pdf_url, formato: "partitura" };
  return { ...dados, soTitulo: true };
}
