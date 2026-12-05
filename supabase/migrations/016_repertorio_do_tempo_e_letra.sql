-- ============================================================
-- 016 — Repertório do tempo e a música só com a letra
--
-- 1. A música pode ter só a letra, como no Cantate. O texto continua em `musicas.cifra_chordpro`:
--    com acordes ("[G]Preparai"), é cifra e letra; sem acordes, só letra.
--    - `tem_cifra` passa a ser "tem acordes" (antes era "tem texto");
--    - `tem_letra` (nova) é "tem texto".
--    As duas são geradas pelo banco. Em produção, a única música com texto tem acordes: nada muda
--    nela. O app antigo só vê a diferença numa música nova cadastrada sem acordes (ela fica sem o
--    botão Cifra e, no PDF de cifra, sai com o PDF ou fica de fora, como uma música sem cifra).
--    O histórico (012/013) deixa as duas de fora, como já deixava a `tem_cifra`.
--
-- 2. O repertório pode ser de um tempo inteiro ("Tempo do Advento"), além do de uma missa:
--    - `repertorios.tempo` (novo): um dos tempos das músicas (`TEMPOS_LITURGICOS`, lib/constants.ts);
--    - `repertorios.missa_id` deixa de ser obrigatório: tem de haver a missa ou o tempo, nunca os dois;
--    - `tipo_missa` fica nulo no repertório do tempo (a montagem usa os momentos de um domingo).
--    As policies não mudam: o repertório continua de qualquer usuário autenticado e ativo.
--
-- 3. O formato `letra` entra ao lado de `cifra` e `partitura` (`repertorio_musicas.tipo_exportacao`).
--
-- 4. `salvar_repertorio` recebe o tempo (`p_tempo`, opcional: a chamada do app antigo, sem ele,
--    continua valendo e salva o repertório da missa, como antes).
--
-- Idempotente: pode rodar de novo.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Cifra (com acordes) e letra (o texto)
-- ------------------------------------------------------------
-- Coluna gerada não muda de expressão com ALTER em todas as versões: sai e volta. Gerada e STORED,
-- ela é recalculada para todas as linhas sem disparar os triggers de linha (o histórico não registra).
ALTER TABLE public.musicas DROP COLUMN IF EXISTS tem_cifra;
ALTER TABLE public.musicas
  ADD COLUMN tem_cifra BOOLEAN
  GENERATED ALWAYS AS (coalesce(cifra_chordpro ~ '\[[^\]]+\]', false)) STORED;

ALTER TABLE public.musicas DROP COLUMN IF EXISTS tem_letra;
ALTER TABLE public.musicas
  ADD COLUMN tem_letra BOOLEAN
  GENERATED ALWAYS AS (coalesce(length(btrim(cifra_chordpro)), 0) > 0) STORED;

COMMENT ON COLUMN public.musicas.tem_cifra IS 'Calculada: o texto (cifra_chordpro) tem acordes.';
COMMENT ON COLUMN public.musicas.tem_letra IS 'Calculada: há texto em cifra_chordpro (com ou sem acordes).';

-- O histórico: as duas colunas geradas ficam de fora do "o que mudou" (o texto já aparece em
-- `cifra_chordpro`). O resto da função é o da 013.
CREATE OR REPLACE FUNCTION public.musicas_registrar_historico()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER            -- escreve no histórico, que ninguém mais pode escrever
SET search_path = public
AS $$
DECLARE
  -- Fora do "o que mudou": o id, as datas, as colunas geradas, a obsoleta (`momento`) e as calculadas
  -- a partir das indicações (013).
  v_fora CONSTANT TEXT[] := ARRAY[
    'id', 'created_at', 'updated_at', 'tem_cifra', 'tem_letra', 'momento',
    'momentos', 'abrangencia', 'tempo_liturgico', 'missa_id', 'semana_de', 'semana_ate'
  ];
  v_alteracoes JSONB;
  v_usuario UUID := auth.uid();
  v_nome TEXT;
  v_id UUID;
  v_titulo TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_id := OLD.id;
    v_titulo := OLD.titulo;
    v_alteracoes := to_jsonb(OLD);
  ELSE
    v_id := NEW.id;
    v_titulo := NEW.titulo;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    SELECT jsonb_object_agg(n.key, jsonb_build_object('de', o.value, 'para', n.value))
      INTO v_alteracoes
      FROM jsonb_each(to_jsonb(NEW)) AS n
      JOIN jsonb_each(to_jsonb(OLD)) AS o ON o.key = n.key
     WHERE n.value IS DISTINCT FROM o.value
       AND n.key <> ALL (v_fora);

    -- Salvou sem mudar nada: não registra.
    IF v_alteracoes IS NULL THEN
      RETURN NULL;
    END IF;
  END IF;

  IF v_usuario IS NOT NULL THEN
    SELECT coalesce(nullif(trim(p.nome), ''), nullif(p.email, ''))
      INTO v_nome
      FROM public.perfis p
     WHERE p.id = v_usuario;
  END IF;

  INSERT INTO public.musicas_historico
    (musica_id, titulo, operacao, usuario_id, usuario_nome, origem, alteracoes)
  VALUES (
    v_id,
    v_titulo,
    CASE TG_OP WHEN 'INSERT' THEN 'criou' WHEN 'UPDATE' THEN 'editou' ELSE 'excluiu' END,
    v_usuario,
    v_nome,
    nullif(current_setting('app.origem', true), ''),
    v_alteracoes
  );

  RETURN NULL;
END;
$$;

-- ------------------------------------------------------------
-- 2. O repertório do tempo
-- ------------------------------------------------------------
ALTER TABLE public.repertorios ADD COLUMN IF NOT EXISTS tempo TEXT;

ALTER TABLE public.repertorios DROP CONSTRAINT IF EXISTS chk_repertorios_tempo;
ALTER TABLE public.repertorios ADD CONSTRAINT chk_repertorios_tempo
  CHECK (tempo IS NULL OR tempo IN ('Advento', 'Tempo do Natal', 'Tempo Comum', 'Quaresma', 'Tempo Pascal'));

ALTER TABLE public.repertorios ALTER COLUMN missa_id DROP NOT NULL;

-- A missa ou o tempo: um dos dois, nunca os dois nem nenhum.
ALTER TABLE public.repertorios DROP CONSTRAINT IF EXISTS chk_repertorios_missa_ou_tempo;
ALTER TABLE public.repertorios ADD CONSTRAINT chk_repertorios_missa_ou_tempo
  CHECK (num_nonnulls(missa_id, tempo) = 1);

COMMENT ON COLUMN public.repertorios.tempo IS
  'Repertório de um tempo inteiro (o tempo); nulo no repertório de uma missa (missa_id).';

-- ------------------------------------------------------------
-- 3. O formato "letra"
-- ------------------------------------------------------------
ALTER TABLE public.repertorio_musicas
  DROP CONSTRAINT IF EXISTS repertorio_musicas_tipo_exportacao_check;
ALTER TABLE public.repertorio_musicas
  ADD CONSTRAINT repertorio_musicas_tipo_exportacao_check
  CHECK (tipo_exportacao IN ('letra', 'cifra', 'partitura'));

-- ------------------------------------------------------------
-- 4. salvar_repertorio com o tempo
-- ------------------------------------------------------------
-- A assinatura da 011 sai: um parâmetro a mais criaria uma sobrecarga, e o PostgREST não saberia
-- qual chamar. Como p_tempo tem valor padrão, a chamada antiga (sem ele) cai nesta.
DROP FUNCTION IF EXISTS public.salvar_repertorio(UUID, TEXT, UUID, TEXT, JSONB, TEXT);

CREATE OR REPLACE FUNCTION public.salvar_repertorio(
  p_repertorio_id   UUID,        -- NULL = criar novo; preenchido = atualizar
  p_nome            TEXT,
  p_missa_id        UUID,        -- usado apenas na criação (nulo no repertório do tempo)
  p_tipo_exportacao TEXT,        -- padrão a nível de repertório (fallback)
  p_musicas         JSONB,       -- na ordem: [{ "id", "tipo", "tom", "momento" }]
  p_tipo_missa      TEXT DEFAULT NULL,
  p_tempo           TEXT DEFAULT NULL   -- usado apenas na criação (o repertório do tempo)
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_id UUID;
BEGIN
  IF p_repertorio_id IS NULL THEN
    INSERT INTO public.repertorios (nome, missa_id, tempo, tipo_exportacao, tipo_missa)
    VALUES (
      p_nome,
      p_missa_id,
      p_tempo,
      p_tipo_exportacao,
      -- O repertório do tempo não tem tipo de missa.
      CASE WHEN p_tempo IS NULL THEN COALESCE(p_tipo_missa, 'dominical') END
    )
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.repertorios
    SET nome = p_nome,
        tipo_exportacao = p_tipo_exportacao,
        tipo_missa = CASE WHEN tempo IS NULL THEN COALESCE(p_tipo_missa, tipo_missa) END,
        updated_at = now()
    WHERE id = p_repertorio_id
    RETURNING id INTO v_id;

    IF v_id IS NULL THEN
      RAISE EXCEPTION 'Repertório não encontrado ou sem permissão: %', p_repertorio_id;
    END IF;

    DELETE FROM public.repertorio_musicas WHERE repertorio_id = v_id;
  END IF;

  IF p_musicas IS NOT NULL AND jsonb_array_length(p_musicas) > 0 THEN
    INSERT INTO public.repertorio_musicas
      (repertorio_id, musica_id, tipo_exportacao, tom, momento, posicao)
    SELECT v_id,
           (e->>'id')::UUID,
           COALESCE(e->>'tipo', p_tipo_exportacao),
           NULLIF(e->>'tom', ''),
           NULLIF(e->>'momento', ''),
           n::INTEGER
    FROM jsonb_array_elements(p_musicas) WITH ORDINALITY AS t(e, n);
  END IF;

  RETURN v_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.salvar_repertorio(UUID, TEXT, UUID, TEXT, JSONB, TEXT, TEXT) TO authenticated;
