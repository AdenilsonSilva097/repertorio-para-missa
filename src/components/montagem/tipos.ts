import type { Encaixe } from "@/lib/missas";

/** A música na montagem do repertório (sem o texto da cifra, que só é lido ao gerar o PDF). */
export type Musica = {
  id: string;
  titulo: string;
  autor_letra: string | null;
  autor_melodia: string | null;
  momentos: string[];
  youtube_url: string | null;
  cifra_pdf_url: string | null;
  partitura_pdf_url: string | null;
  abrangencia: "todas" | "tempo_liturgico" | "data_especifica";
  tempo_liturgico: string | null;
  missa_id: string | null;
  semana_de: number | null;
  semana_ate: number | null;
  fontes: unknown;
  tem_cifra: boolean;
  tom_original: string | null;
};

/** Música que serve na missa escolhida, com o porquê (própria, do Comum, da semana...). */
export type Sugerida = Musica & { encaixe: Encaixe };

export const COLUNAS_MUSICA =
  "id, titulo, autor_letra, autor_melodia, momentos, youtube_url, cifra_pdf_url, partitura_pdf_url, abrangencia, tempo_liturgico, missa_id, semana_de, semana_ate, fontes, tem_cifra, tom_original";
