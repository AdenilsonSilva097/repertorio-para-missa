/**
 * Rótulos de uma música para as telas (a lista, a música e o Montar): os autores, onde ela vale e o que
 * ela tem. O PDF usa o texto longo dos autores (`textoDosAutores`, em lib/itens-pdf.ts).
 */
import { textoIndicada } from "@/lib/fontes";
import type { CorLiturgica } from "@/lib/liturgia";
import { corDaMissa, corDoTempo, rotuloDaMissa } from "@/lib/missas";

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

/** Onde a música vale: "Todas as missas", "Advento, mais indicada na 2ª semana" ou a missa. */
export function ondeVale(m: {
  abrangencia: "todas" | "tempo_liturgico" | "data_especifica";
  tempo_liturgico: string | null;
  semana_de: number | null;
  semana_ate: number | null;
  missas: { nome: string; tempos: string[] } | null;
}): string {
  if (m.abrangencia === "todas") return "Todas as missas";
  if (m.abrangencia === "tempo_liturgico")
    return [m.tempo_liturgico, textoIndicada(m.tempo_liturgico, m.semana_de, m.semana_ate)]
      .filter(Boolean)
      .join(", ");
  return m.missas ? rotuloDaMissa(m.missas) : "—";
}

/**
 * A cor litúrgica de onde a música vale (o ponto ao lado de "Em quais missas"): a do tempo ou a da missa
 * (a do catálogo: o 3º Domingo do Advento é rosa). "Todas as missas" não tem cor.
 */
export function corDaMusica(m: {
  abrangencia: "todas" | "tempo_liturgico" | "data_especifica";
  tempo_liturgico: string | null;
  missas: { chave: string | null; tempo: string | null } | null;
}): CorLiturgica | null {
  if (m.abrangencia === "tempo_liturgico") return corDoTempo(m.tempo_liturgico);
  if (m.abrangencia === "data_especifica" && m.missas) return corDaMissa(m.missas, null);
  return null;
}

/** "cifra, partitura, vídeo": só o que a música tem (a cifra digitada ou em PDF); vazio se nada. */
export function oQueTem(m: {
  tem_cifra: boolean;
  cifra_pdf_url: string | null;
  partitura_pdf_url: string | null;
  youtube_url: string | null;
}): string {
  return [
    (m.tem_cifra || m.cifra_pdf_url) && "cifra",
    m.partitura_pdf_url && "partitura",
    m.youtube_url && "vídeo",
  ]
    .filter(Boolean)
    .join(", ");
}
