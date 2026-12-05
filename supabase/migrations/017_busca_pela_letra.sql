-- ============================================================
-- 017 — Busca pela letra
--
-- Na lista das músicas, a busca acha também pela letra: quem lembra o refrão e não o título
-- (pedido do usuário, 2026-12-05). A lista não carrega o texto das músicas (seria a letra de todas a
-- cada vez que a tela abre); o app pede ao banco só as que têm, na letra, todas as palavras buscadas.
--
-- 1. `texto_da_letra(chordpro)`: o texto sem os acordes ("Pre[G]parai" → "Preparai") e sem as
--    marcações do ChordPro ({soc}, {eoc}, {c: ...}).
-- 2. `sem_acento(texto)`: sem acento e em minúsculas, como o `semAcento` do app (lib/momentos.ts).
--    Troca uma letra por uma: a posição no texto continua a mesma.
-- 3. `buscar_na_letra(busca)`: as músicas com todas as palavras da busca na letra e, de cada uma, a
--    linha da letra que tem mais delas (o trecho que a lista mostra). SECURITY INVOKER: valem as
--    policies de `musicas` (só quem está ativo lê).
--
-- Sem coluna nova: nada muda no histórico (012) nem no app antigo. São poucas centenas de músicas;
-- tirar os acordes na hora da busca leva milissegundos.
--
-- Idempotente: pode rodar de novo.
-- ============================================================

CREATE OR REPLACE FUNCTION public.texto_da_letra(p_chordpro TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''  -- só funções do próprio Postgres (o painel de segurança do Supabase pede)
AS $$
  SELECT regexp_replace(
           regexp_replace(
             regexp_replace(coalesce(p_chordpro, ''), '\[[^\]]*\]', '', 'g'),  -- os acordes
             '\{[^}]*\}', '', 'g'),                                          -- as marcações
           '[ \t]+', ' ', 'g');
$$;

CREATE OR REPLACE FUNCTION public.sem_acento(p_texto TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''  -- só funções do próprio Postgres (o painel de segurança do Supabase pede)
AS $$
  SELECT lower(translate(
    coalesce(p_texto, ''),
    'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ',
    'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN'));
$$;

CREATE OR REPLACE FUNCTION public.buscar_na_letra(p_busca TEXT)
RETURNS TABLE (id UUID, trecho TEXT)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH termos AS (
    -- As palavras da busca, sem acento e sem pontuação ("senhor," acha "Senhor").
    SELECT coalesce(array_agg(t), '{}') AS lista
    FROM unnest(regexp_split_to_array(
           btrim(regexp_replace(public.sem_acento(p_busca), '[^a-z0-9]+', ' ', 'g')), ' ')) AS t
    WHERE t <> ''
  ),
  letras AS (
    SELECT m.id, public.texto_da_letra(m.cifra_chordpro) AS letra
    FROM public.musicas m
    WHERE coalesce(btrim(m.cifra_chordpro), '') <> ''
  )
  SELECT l.id,
         (SELECT btrim(x.linha)
            FROM regexp_split_to_table(l.letra, '\r?\n') WITH ORDINALITY AS x(linha, n)
           WHERE btrim(x.linha) <> ''
           ORDER BY (SELECT count(*) FROM unnest(termos.lista) AS t
                      WHERE position(t IN public.sem_acento(x.linha)) > 0) DESC,
                    x.n
           LIMIT 1) AS trecho
  FROM letras l, termos
  WHERE cardinality(termos.lista) > 0
    AND NOT EXISTS (SELECT 1 FROM unnest(termos.lista) AS t
                     WHERE position(t IN public.sem_acento(l.letra)) = 0);
$$;

REVOKE ALL ON FUNCTION public.buscar_na_letra(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buscar_na_letra(TEXT) TO authenticated;

-- A API (PostgREST) passa a ver a função nova.
NOTIFY pgrst, 'reload schema';
