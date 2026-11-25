-- ============================================================
-- Repertório para Missa — salvar_repertorio com a data e o tom de cada música
-- Executar no SQL Editor do Supabase APÓS as migrações 009 e 010.
-- ============================================================
--
-- Mudanças em relação à 008:
--   - `p_data` (opcional): a data da celebração, gravada em `repertorios.data`.
--     Na atualização, sem data informada, a data que o repertório já tinha fica.
--   - Cada música de `p_musicas` pode trazer "tom" (o tom escolhido para a cifra
--     digitada), gravado em `repertorio_musicas.tom`.
--
-- A assinatura antiga (…, JSONB) é removida: um parâmetro a mais criaria uma
-- sobrecarga (overload) e o PostgREST não saberia qual chamar.

DROP FUNCTION IF EXISTS public.salvar_repertorio(UUID, TEXT, UUID, TEXT, JSONB);

CREATE OR REPLACE FUNCTION public.salvar_repertorio(
  p_repertorio_id   UUID,        -- NULL = criar novo; preenchido = atualizar
  p_nome            TEXT,
  p_missa_id        UUID,        -- usado apenas na criação
  p_tipo_exportacao TEXT,        -- padrão a nível de repertório (fallback)
  p_musicas         JSONB,       -- [{ "id": uuid, "tipo": "cifra"|"partitura", "tom": "G"|null }]
  p_data            DATE DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_id UUID;
BEGIN
  IF p_repertorio_id IS NULL THEN
    -- Criação
    INSERT INTO public.repertorios (nome, missa_id, tipo_exportacao, data)
    VALUES (p_nome, p_missa_id, p_tipo_exportacao, p_data)
    RETURNING id INTO v_id;
  ELSE
    -- Atualização do existente
    UPDATE public.repertorios
    SET nome = p_nome,
        tipo_exportacao = p_tipo_exportacao,
        data = COALESCE(p_data, data),
        updated_at = now()
    WHERE id = p_repertorio_id
    RETURNING id INTO v_id;

    IF v_id IS NULL THEN
      RAISE EXCEPTION 'Repertório não encontrado ou sem permissão: %', p_repertorio_id;
    END IF;

    -- Substitui o conjunto de músicas
    DELETE FROM public.repertorio_musicas WHERE repertorio_id = v_id;
  END IF;

  -- Insere as músicas selecionadas com seu formato e tom (se houver).
  IF p_musicas IS NOT NULL AND jsonb_array_length(p_musicas) > 0 THEN
    INSERT INTO public.repertorio_musicas (repertorio_id, musica_id, tipo_exportacao, tom)
    SELECT v_id,
           (e->>'id')::UUID,
           COALESCE(e->>'tipo', p_tipo_exportacao),
           NULLIF(e->>'tom', '')
    FROM jsonb_array_elements(p_musicas) AS e;
  END IF;

  RETURN v_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.salvar_repertorio(UUID, TEXT, UUID, TEXT, JSONB, DATE) TO authenticated;
