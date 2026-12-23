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
  /** Quando cantar: os momentos e onde valem (lib/indicacoes.ts). */
  indicacoes: unknown;
  fontes: unknown;
  /** O texto digitado tem acordes (016). */
  tem_cifra: boolean;
  /** Há texto digitado, com ou sem acordes (016): a letra. */
  tem_letra: boolean;
  tom_original: string | null;
  /** A orientação de uso (migração 015): no Montar, aparece antes de escolher a música. */
  observacao: string | null;
  /** Aclamação (020): a letra é só o refrão, e o versículo vem da missa (lib/versiculos.ts). */
  versiculo_da_missa: boolean;
};

/** Música que serve num momento da missa escolhida, com o porquê (própria, do Comum, da semana...). */
export type Sugerida = Musica & { encaixe: Encaixe };

export const COLUNAS_MUSICA =
  "id, titulo, autor_letra, autor_melodia, momentos, youtube_url, cifra_pdf_url, partitura_pdf_url, indicacoes, fontes, tem_cifra, tem_letra, tom_original, observacao, versiculo_da_missa";
