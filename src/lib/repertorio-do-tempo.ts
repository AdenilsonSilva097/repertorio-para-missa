/**
 * O repertório de um tempo inteiro ("Tempo do Advento", migração 016): montado como o de uma missa, com os
 * momentos de um domingo, mas só com as músicas do tempo e as de todas as missas. As de uma missa (o 1º
 * Domingo, o Gaudete, a Imaculada) ficam de fora.
 *
 * No Montar, o tempo faz o papel da missa: `missaDoTempo` é uma "missa" que não está no banco (o id
 * "tempo:Advento" nunca vai para uma consulta; o repertório salvo guarda `tempo`, com `missa_id` nulo), com
 * uma chave que o catálogo não conhece ("tempo-inteiro:Advento"): sem Comum, sem grau, sem cantos próprios.
 * Por isso `contextoDaMissa` e `encaixeNaMissa` servem como estão.
 */
import { TEMPOS_LITURGICOS } from "./constants";
import { TEMPO_DAS_SEMANAS } from "./fontes";
import type { MissaDoCadastro } from "./missas";

/** Os tempos que têm repertório do tempo: os das músicas (o Tríduo não é um tempo das músicas). */
export const TEMPOS_DO_REPERTORIO = TEMPOS_LITURGICOS;

const PREFIXO_DO_ID = "tempo:";
const PREFIXO_DA_CHAVE = "tempo-inteiro:";

/** O nome do repertório do tempo, como a tela o mostra: "Tempo do Advento", "Tempo da Quaresma". */
export function nomeDoTempoInteiro(tempo: string): string {
  if (tempo === "Advento") return "Tempo do Advento";
  if (tempo === "Quaresma") return "Tempo da Quaresma";
  return tempo;
}

/** O id do tempo na montagem ("tempo:Advento"): no lugar do id da missa. */
export const idDoTempo = (tempo: string) => `${PREFIXO_DO_ID}${tempo}`;

/** O tempo do id da montagem; null quando é o id de uma missa. */
export function tempoDoId(id: string | null | undefined): string | null {
  if (!id?.startsWith(PREFIXO_DO_ID)) return null;
  const tempo = id.slice(PREFIXO_DO_ID.length);
  return TEMPOS_DO_REPERTORIO.includes(tempo) ? tempo : null;
}

/** A chave do tempo inteiro é "tempo-inteiro:<tempo>"? (a Sequência no Tempo Pascal, `temSequencia`) */
export const ehTempoInteiro = (chave: string | null | undefined) => Boolean(chave?.startsWith(PREFIXO_DA_CHAVE));

/** O tempo inteiro como a montagem o usa no lugar da missa. */
export function missaDoTempo(tempo: string): MissaDoCadastro {
  return {
    id: idDoTempo(tempo),
    nome: nomeDoTempoInteiro(tempo),
    tempo,
    tempos: [tempo],
    chave: `${PREFIXO_DA_CHAVE}${tempo}`,
  };
}

/**
 * As semanas mais indicadas, curtas, para a etiqueta do canto: "semana 2", "semanas 1 e 2", "semanas 5 a 8";
 * na Quaresma, a semana 0 é a das Cinzas.
 */
export function semanasCurtas(tempo: string, de: number, ate: number): string {
  const daQuaresma = TEMPO_DAS_SEMANAS[tempo] === "quaresma";
  const nome = (n: number) => (daQuaresma && n === 0 ? "Cinzas" : String(n));
  if (daQuaresma && de === 0) {
    if (ate === 0) return "Cinzas";
    return ate === 1 ? "Cinzas e semana 1" : `Cinzas à semana ${ate}`;
  }
  if (de === ate) return `semana ${nome(de)}`;
  return ate === de + 1 ? `semanas ${de} e ${ate}` : `semanas ${de} a ${ate}`;
}
