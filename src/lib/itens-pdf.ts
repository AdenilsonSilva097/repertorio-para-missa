/**
 * Os itens do PDF unificado: o PDF da cifra ou da partitura (no Storage) ou a cifra digitada, que o
 * servidor desenha já no tom escolhido. Compartilhado pela tela inicial e pelos repertórios salvos.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ItemPdf } from "./merge-pdfs-client";

export type Formato = "cifra" | "partitura";

/** O que o PDF precisa de cada música (sem o texto da cifra, que é buscado só na hora de gerar). */
export type MusicaDoPdf = {
  id: string;
  titulo: string;
  autor_letra: string | null;
  autor_melodia: string | null;
  cifra_pdf_url: string | null;
  partitura_pdf_url: string | null;
  tem_cifra: boolean;
  tom_original: string | null;
};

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

/** A música tem algo para o formato? (a cifra pode ser o PDF ou a digitada) */
export function temFormato(m: MusicaDoPdf, formato: Formato): boolean {
  return formato === "cifra" ? m.tem_cifra || Boolean(m.cifra_pdf_url) : Boolean(m.partitura_pdf_url);
}

/** No formato cifra, a cifra digitada (que muda de tom) vale mais que o PDF da cifra. */
export const usaCifraDigitada = (m: MusicaDoPdf, formato: Formato) =>
  formato === "cifra" && m.tem_cifra;

/** O texto (ChordPro) das cifras digitadas, por id da música. */
export async function buscarCifras(
  supabase: SupabaseClient,
  ids: string[]
): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await supabase
    .from("musicas")
    .select("id, cifra_chordpro")
    .in("id", ids);
  if (error) throw new Error(`Erro ao buscar as cifras: ${error.message}`);
  return new Map(
    (data ?? [])
      .filter((m) => m.cifra_chordpro)
      .map((m) => [m.id as string, m.cifra_chordpro as string])
  );
}

/** O item do PDF de uma música num formato; null quando não há nada para esse formato. */
export function itemDoPdf(
  m: MusicaDoPdf,
  formato: Formato,
  tom: string | null,
  cifras: Map<string, string>
): ItemPdf | null {
  if (usaCifraDigitada(m, formato)) {
    const chordpro = cifras.get(m.id);
    if (chordpro)
      return {
        cifra: {
          titulo: m.titulo,
          autores: textoDosAutores(m) || null,
          chordpro,
          tomOriginal: m.tom_original,
          tom,
        },
      };
  }
  const url = formato === "cifra" ? m.cifra_pdf_url : m.partitura_pdf_url;
  return url ? { url } : null;
}
