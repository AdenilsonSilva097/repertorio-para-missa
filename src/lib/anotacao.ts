/**
 * A anotação de um canto do repertório (migração 021): o recado para quem toca naquela missa ("Capotraste na 3ª
 * casa"). Não é a observação da música (015), que vale em todas as missas e ajuda a escolher o canto. É do canto num
 * momento: a mesma música na entrada e no final pode ter uma em cada.
 */

/** O CHECK `chk_repertorio_musicas_anotacao`. */
export const LIMITE_DA_ANOTACAO = 120;

/** Onde a montagem guarda a anotação: o momento (o id do item) e a música. */
export const chaveDaAnotacao = (itemId: string, musicaId: string) => `${itemId}|${musicaId}`;

/** Numa linha, sem espaços sobrando; null quando não há o que guardar. */
export const anotacaoLimpa = (texto: string | null | undefined): string | null =>
  texto?.replace(/\s+/g, " ").trim() || null;
