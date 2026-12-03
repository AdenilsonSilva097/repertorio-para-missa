-- ============================================================
-- 015 — Observação da música (`musicas.observacao`)
--
-- Uma orientação de uso, em texto livre, para quem escolhe a música: o que os momentos, as missas e
-- as semanas não dizem. Por exemplo: "Esta música pode ser usada até o dia 16 de dezembro, quando se
-- encerra a primeira dimensão do Advento" (o app não tem datas: o repertório é da missa, não do dia).
-- Não é para "como tocar" (refrão duas vezes, capotraste).
--
-- O app a mostra na página da música (no cartão "Quando cantar") e, no Montar, antes de escolher a
-- música (o ícone no canto do card e, para quem escolhe sem ter lido, a confirmação com o texto).
-- Até 300 caracteres; vazia fica nula (o app grava `trim() || null`).
--
-- As policies não mudam: é uma coluna da tabela que editor e admin já gravam. O histórico (012/013)
-- a registra sozinho (grava toda coluna que mudou). O app antigo não a envia: o update dele não a apaga.
--
-- Idempotente: pode rodar de novo.
-- ============================================================

ALTER TABLE public.musicas ADD COLUMN IF NOT EXISTS observacao TEXT;

-- Até 300 caracteres e não só espaços e quebras de linha (o vazio é nulo).
ALTER TABLE public.musicas DROP CONSTRAINT IF EXISTS chk_musicas_observacao;
ALTER TABLE public.musicas ADD CONSTRAINT chk_musicas_observacao
  CHECK (observacao IS NULL OR (char_length(observacao) <= 300 AND btrim(observacao, E' \t\r\n') <> ''));

COMMENT ON COLUMN public.musicas.observacao IS
  'Orientação de uso para quem escolhe a música (até 300 caracteres; nula = sem observação).';
