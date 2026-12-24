-- ============================================================
-- 021: a anotação de cada canto do repertório
-- ============================================================
-- Um recado curto para quem toca ("Capotraste na 3ª casa", "Só as estrofes 1 e 3"), escrito no "Revisar e gerar" e
-- guardado no canto daquele repertório. Não é a observação da música (015), que vale em todas as missas.
--
-- 1. `repertorio_musicas.anotacao`: até 120 caracteres; nula = sem anotação, nunca só espaços.
-- 2. `salvar_repertorio`: cada canto de `p_musicas` traz a "anotacao". A assinatura não muda. O canto que chega sem a
--    chave (o app antigo) mantém a anotação que tinha naquele momento; com ela nula ou vazia, a anotação sai.
--
-- Idempotente. A RLS não muda: valem as policies de `repertorio_musicas`. Aplicar ANTES de publicar o app novo.

ALTER TABLE public.repertorio_musicas ADD COLUMN IF NOT EXISTS anotacao TEXT;

ALTER TABLE public.repertorio_musicas DROP CONSTRAINT IF EXISTS chk_repertorio_musicas_anotacao;
ALTER TABLE public.repertorio_musicas ADD CONSTRAINT chk_repertorio_musicas_anotacao
  CHECK (anotacao IS NULL OR (btrim(anotacao) <> '' AND char_length(anotacao) <= 120));

COMMENT ON COLUMN public.repertorio_musicas.anotacao IS
  'O recado para quem toca este canto neste repertório (021): "Capotraste na 3ª casa". Até 120 caracteres.';

CREATE OR REPLACE FUNCTION public.salvar_repertorio(
  p_repertorio_id   UUID,        -- NULL = criar novo; preenchido = atualizar
  p_nome            TEXT,
  p_missa_id        UUID,        -- usado apenas na criação (nulo no repertório do tempo)
  p_tipo_exportacao TEXT,        -- padrão a nível de repertório (fallback)
  p_musicas         JSONB,       -- na ordem: [{ "id", "tipo", "tom", "momento", "anotacao" }]
  p_tipo_missa      TEXT DEFAULT NULL,
  p_tempo           TEXT DEFAULT NULL,  -- usado apenas na criação (o repertório do tempo)
  p_ano_liturgico   TEXT DEFAULT NULL,  -- 'A', 'B', 'C'; '' = sem ano; NULL (o app antigo) = fica o que estava
  p_versiculo_id    TEXT DEFAULT NULL   -- o id do versículo; '' = sem; NULL (o app antigo) = fica o que estava
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_id UUID;
  v_anotacoes JSONB := '{}'::JSONB;  -- as de antes, por "música|momento"
BEGIN
  IF p_repertorio_id IS NULL THEN
    INSERT INTO public.repertorios (nome, missa_id, tempo, tipo_exportacao, tipo_missa, ano_liturgico, versiculo_id)
    VALUES (
      p_nome,
      p_missa_id,
      p_tempo,
      p_tipo_exportacao,
      -- O repertório do tempo não tem tipo de missa.
      CASE WHEN p_tempo IS NULL THEN COALESCE(p_tipo_missa, 'dominical') END,
      NULLIF(p_ano_liturgico, ''),
      NULLIF(p_versiculo_id, '')::UUID
    )
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.repertorios
    SET nome = p_nome,
        tipo_exportacao = p_tipo_exportacao,
        tipo_missa = CASE WHEN tempo IS NULL THEN COALESCE(p_tipo_missa, tipo_missa) END,
        ano_liturgico = CASE WHEN p_ano_liturgico IS NULL THEN ano_liturgico ELSE NULLIF(p_ano_liturgico, '') END,
        versiculo_id = CASE WHEN p_versiculo_id IS NULL THEN versiculo_id ELSE NULLIF(p_versiculo_id, '')::UUID END,
        updated_at = now()
    WHERE id = p_repertorio_id
    RETURNING id INTO v_id;

    IF v_id IS NULL THEN
      RAISE EXCEPTION 'Repertório não encontrado ou sem permissão: %', p_repertorio_id;
    END IF;

    SELECT COALESCE(jsonb_object_agg(musica_id || '|' || COALESCE(momento, ''), anotacao), '{}'::JSONB)
      INTO v_anotacoes
      FROM public.repertorio_musicas
     WHERE repertorio_id = v_id AND anotacao IS NOT NULL;

    DELETE FROM public.repertorio_musicas WHERE repertorio_id = v_id;
  END IF;

  IF p_musicas IS NOT NULL AND jsonb_array_length(p_musicas) > 0 THEN
    INSERT INTO public.repertorio_musicas
      (repertorio_id, musica_id, tipo_exportacao, tom, momento, posicao, anotacao)
    SELECT v_id,
           (e->>'id')::UUID,
           COALESCE(e->>'tipo', p_tipo_exportacao),
           NULLIF(e->>'tom', ''),
           NULLIF(e->>'momento', ''),
           n::INTEGER,
           CASE WHEN e ? 'anotacao' THEN NULLIF(btrim(e->>'anotacao'), '')
                ELSE v_anotacoes->>((e->>'id') || '|' || COALESCE(e->>'momento', '')) END
    FROM jsonb_array_elements(p_musicas) WITH ORDINALITY AS t(e, n);
  END IF;

  RETURN v_id;
END;
$$;
