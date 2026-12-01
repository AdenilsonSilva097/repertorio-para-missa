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
