// Constantes de domínio compartilhadas.
// IMPORTANTE: os valores DEVEM corresponder exatamente aos dados do banco
// (`musicas.tempo_liturgico`, `missas.tempo`/`tempos`). Manter centralizado aqui evita
// divergências entre telas (ex.: 'Páscoa' no front x 'Tempo Pascal' no banco).
// Os momentos da missa estão em `lib/momentos.ts`.

// Tempos litúrgicos das músicas (`musicas.tempo_liturgico`) — valores idênticos
// aos de `missas.tempo` e `missas.tempos`.
export const TEMPOS_LITURGICOS = [
  "Advento",
  "Tempo do Natal",
  "Tempo Comum",
  "Quaresma",
  "Tempo Pascal",
];

// Tempos do seletor da tela inicial, na ordem do ano litúrgico: os das músicas e
// o Tríduo Pascal (só as três celebrações do Tríduo; nenhuma música é "do Tríduo").
// Cada missa aparece nos tempos de `missas.tempos` (migração 009).
export const TEMPOS_DAS_MISSAS = [
  "Advento",
  "Tempo do Natal",
  "Quaresma",
  "Tríduo Pascal",
  "Tempo Pascal",
  "Tempo Comum",
];

// Rótulo curto de cada tempo, só para a tela (as fichas do seletor de missa): o valor continua o de
// TEMPOS_DAS_MISSAS ('Tempo Pascal', não 'Páscoa').
const ROTULO_CURTO_DO_TEMPO: Record<string, string> = {
  Advento: "Advento",
  "Tempo do Natal": "Natal",
  Quaresma: "Quaresma",
  "Tríduo Pascal": "Tríduo",
  "Tempo Pascal": "Páscoa",
  "Tempo Comum": "Comum",
};

export const rotuloCurtoDoTempo = (tempo: string) => ROTULO_CURTO_DO_TEMPO[tempo] ?? tempo;

/** O tempo depois de "em": "no Advento", "na Quaresma". */
export const noTempo = (tempo: string) => `${tempo === "Quaresma" ? "na" : "no"} ${tempo}`;
