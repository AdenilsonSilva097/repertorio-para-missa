-- ============================================================
-- 019 — O ano litúrgico (A, B ou C): nas indicações das músicas e no repertório salvo
-- ============================================================
-- Proposta em docs/proposta-ano-liturgico.html (decisões do usuário, 2026-12-22).
--
-- 1. Cada indicação de `musicas.indicacoes` (013) pode ter `anos`: os anos litúrgicos em que ela vale,
--    quando não são os três ("anos": ["C"]: o Salmo do 2º Domingo do Advento no Ano C). Sem o campo, vale
--    nos três: as músicas de hoje continuam como estão. A regra do banco (`indicacoes_validas`) passa a
--    conferir o campo: uma lista de "A", "B" e "C", sem repetir, com ao menos um.
-- 2. O app antigo (até a 0.6.x) não conhece os anos: ao refazer a indicação pelas colunas de antes, o
--    trigger mantém os anos que ela tinha.
-- 3. `repertorios.ano_liturgico`: o ano do repertório salvo (A, B, C ou nulo, quando o ano não apareceu
--    na montagem).
-- 4. `salvar_repertorio` recebe o ano (`p_ano_liturgico`): 'A', 'B' ou 'C'; '' = sem ano. Sem ele (NULL,
--    a chamada do app antigo), o ano gravado fica como estava.
--
-- O histórico das músicas registra os anos dentro de `indicacoes`, como o resto do "Quando cantar".
-- Idempotente: pode rodar de novo.
-- ============================================================

COMMENT ON COLUMN public.musicas.indicacoes IS
  'Quando cantar: [{momentos, abrangencia, tempo_liturgico, missas, semana_de, semana_ate, anos?}] (013; anos: 019).';

-- ------------------------------------------------------------
-- 1. A regra das indicações, com os anos
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.indicacoes_validas(v JSONB)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  i JSONB;
  v_de JSONB;
  v_ate JSONB;
  v_semanas BOOLEAN;
BEGIN
  IF jsonb_typeof(v) IS DISTINCT FROM 'array' OR jsonb_array_length(v) = 0 THEN
    RETURN false;
  END IF;
  FOR i IN SELECT e FROM jsonb_array_elements(v) AS e LOOP
    IF jsonb_typeof(i) <> 'object'
       OR jsonb_typeof(i->'momentos') IS DISTINCT FROM 'array'
       OR jsonb_typeof(i->'missas') IS DISTINCT FROM 'array' THEN
      RETURN false;
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(i->'momentos') AS x WHERE jsonb_typeof(x) <> 'string')
       OR NOT public.momentos_validos(ARRAY(SELECT jsonb_array_elements_text(i->'momentos'))) THEN
      RETURN false;
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(i->'missas') AS x
       WHERE jsonb_typeof(x) <> 'string'
          OR x #>> '{}' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    ) THEN
      RETURN false;
    END IF;

    -- Os anos (019): sem o campo (ou nulo), os três; com ele, ao menos um, só A, B e C, sem repetir.
    IF jsonb_typeof(i->'anos') IS NOT NULL AND jsonb_typeof(i->'anos') <> 'null' THEN
      IF jsonb_typeof(i->'anos') <> 'array'
         OR jsonb_array_length(i->'anos') = 0
         OR EXISTS (
           SELECT 1 FROM jsonb_array_elements(i->'anos') AS x
            WHERE jsonb_typeof(x) <> 'string' OR x #>> '{}' NOT IN ('A', 'B', 'C')
         )
         OR (SELECT count(DISTINCT x) FROM jsonb_array_elements(i->'anos') AS x) <> jsonb_array_length(i->'anos')
      THEN
        RETURN false;
      END IF;
    END IF;

    v_de := coalesce(i->'semana_de', 'null'::jsonb);
    v_ate := coalesce(i->'semana_ate', 'null'::jsonb);
    v_semanas := jsonb_typeof(v_de) <> 'null' OR jsonb_typeof(v_ate) <> 'null';

    CASE i->>'abrangencia'
      WHEN 'todas' THEN
        IF jsonb_array_length(i->'missas') > 0 OR i->>'tempo_liturgico' IS NOT NULL OR v_semanas THEN
          RETURN false;
        END IF;
      WHEN 'tempo_liturgico' THEN
        IF coalesce(i->>'tempo_liturgico', '') = '' OR jsonb_array_length(i->'missas') > 0 THEN
          RETURN false;
        END IF;
        IF v_semanas AND NOT (
          jsonb_typeof(v_de) = 'number' AND jsonb_typeof(v_ate) = 'number'
          AND (v_de #>> '{}')::NUMERIC = trunc((v_de #>> '{}')::NUMERIC)
          AND (v_ate #>> '{}')::NUMERIC = trunc((v_ate #>> '{}')::NUMERIC)
          AND (v_de #>> '{}')::NUMERIC BETWEEN 0 AND 34
          AND (v_ate #>> '{}')::NUMERIC BETWEEN (v_de #>> '{}')::NUMERIC AND 34
        ) THEN
          RETURN false;
        END IF;
      WHEN 'data_especifica' THEN
        IF jsonb_array_length(i->'missas') = 0 OR i->>'tempo_liturgico' IS NOT NULL OR v_semanas THEN
          RETURN false;
        END IF;
      ELSE
        RETURN false;
    END CASE;
  END LOOP;
  RETURN true;
END;
$$;

-- ------------------------------------------------------------
-- 2. O trigger do "Quando cantar": o app antigo não apaga os anos
--    (o mesmo da 013, com o passo dos anos no fim do ramo do app antigo)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.musicas_quando_cantar()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_antigo BOOLEAN;
  v_missas JSONB;
  v_primeira JSONB;
  v_faltando TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_antigo := NEW.indicacoes IS NULL OR NEW.indicacoes = '[]'::jsonb;
  ELSE
    -- Mudou só alguma das colunas de antes: é o app antigo (ou o SQL de antes).
    IF NEW.indicacoes IS DISTINCT FROM OLD.indicacoes THEN
      v_antigo := false;
    ELSIF (NEW.momentos, NEW.abrangencia, NEW.tempo_liturgico, NEW.missa_id, NEW.semana_de, NEW.semana_ate)
          IS DISTINCT FROM
          (OLD.momentos, OLD.abrangencia, OLD.tempo_liturgico, OLD.missa_id, OLD.semana_de, OLD.semana_ate) THEN
      v_antigo := true;
    ELSE
      -- Nada de "quando cantar" mudou (o título, a cifra...).
      RETURN NEW;
    END IF;
  END IF;

  IF v_antigo THEN
    IF TG_OP = 'UPDATE' AND jsonb_array_length(OLD.indicacoes) > 1 THEN
      RAISE EXCEPTION 'A música "%" tem momentos em missas diferentes: atualize o app para editá-la.', OLD.titulo
        USING HINT = 'Toque em "Atualizar" no aviso de versão nova, ou recarregue a página.';
    END IF;
    IF NEW.abrangencia = 'data_especifica' THEN
      -- A mesma missa de antes: ficam as fichas que já estavam (a 013 pode ter posto a da fonte).
      IF TG_OP = 'UPDATE' AND OLD.abrangencia = 'data_especifica'
         AND NEW.missa_id IS NOT DISTINCT FROM OLD.missa_id THEN
        v_missas := OLD.indicacoes->0->'missas';
      ELSE
        v_missas := public.missas_do_app_antigo(NEW.missa_id, NEW.fontes);
      END IF;
    ELSE
      v_missas := '[]'::jsonb;
    END IF;
    NEW.indicacoes := jsonb_build_array(jsonb_build_object(
      'momentos', to_jsonb(coalesce(NEW.momentos, '{}'::TEXT[])),
      'abrangencia', NEW.abrangencia,
      'tempo_liturgico', CASE WHEN NEW.abrangencia = 'tempo_liturgico' THEN NEW.tempo_liturgico END,
      'missas', v_missas,
      'semana_de', CASE WHEN NEW.abrangencia = 'tempo_liturgico' THEN NEW.semana_de END,
      'semana_ate', CASE WHEN NEW.abrangencia = 'tempo_liturgico' THEN NEW.semana_ate END
    ));
    -- Os anos (019), que o app antigo não mostra nem grava: ficam os que a indicação tinha.
    IF TG_OP = 'UPDATE' AND jsonb_typeof(OLD.indicacoes->0->'anos') = 'array' THEN
      NEW.indicacoes := jsonb_set(NEW.indicacoes, '{0,anos}', OLD.indicacoes->0->'anos');
    END IF;
  END IF;

  IF NOT public.indicacoes_validas(NEW.indicacoes) THEN
    RAISE EXCEPTION 'Quando cantar inválido: confira os momentos, onde a música vale e os anos em cada indicação.'
      USING DETAIL = NEW.indicacoes::TEXT;
  END IF;

  SELECT x INTO v_faltando
    FROM jsonb_array_elements(NEW.indicacoes) AS e(i),
         jsonb_array_elements_text(e.i->'missas') AS x
   WHERE NOT EXISTS (SELECT 1 FROM public.missas mi WHERE mi.id = x::UUID)
   LIMIT 1;
  IF v_faltando IS NOT NULL THEN
    RAISE EXCEPTION 'Missa que não existe nas indicações da música: %', v_faltando;
  END IF;

  -- `momentos`: os de todas as indicações, na ordem em que aparecem.
  NEW.momentos := ARRAY(
    SELECT s.m
      FROM (
        SELECT t.m, min(e.n * 1000 + t.k) AS primeira
          FROM jsonb_array_elements(NEW.indicacoes) WITH ORDINALITY AS e(i, n),
               jsonb_array_elements_text(e.i->'momentos') WITH ORDINALITY AS t(m, k)
         GROUP BY t.m
      ) s
     ORDER BY s.primeira
  );

  -- O resto, da 1ª indicação (os CHECKs de antes continuam valendo).
  v_primeira := NEW.indicacoes->0;
  NEW.abrangencia := (v_primeira->>'abrangencia')::public.abrangencia_musica;
  NEW.tempo_liturgico := v_primeira->>'tempo_liturgico';
  NEW.missa_id := (v_primeira->'missas'->>0)::UUID;
  NEW.semana_de := (v_primeira->>'semana_de')::INTEGER;
  NEW.semana_ate := (v_primeira->>'semana_ate')::INTEGER;
  RETURN NEW;
END;
$$;

-- ------------------------------------------------------------
-- 3. O ano do repertório salvo
-- ------------------------------------------------------------
ALTER TABLE public.repertorios ADD COLUMN IF NOT EXISTS ano_liturgico TEXT;

ALTER TABLE public.repertorios DROP CONSTRAINT IF EXISTS chk_repertorios_ano_liturgico;
ALTER TABLE public.repertorios ADD CONSTRAINT chk_repertorios_ano_liturgico
  CHECK (ano_liturgico IS NULL OR ano_liturgico IN ('A', 'B', 'C'));

COMMENT ON COLUMN public.repertorios.ano_liturgico IS
  'O ano litúrgico da montagem (A, B ou C); nulo quando o ano não apareceu (as leituras da missa não mudam).';

-- ------------------------------------------------------------
-- 4. salvar_repertorio com o ano
-- ------------------------------------------------------------
-- A assinatura da 016 sai: um parâmetro a mais criaria uma sobrecarga, e o PostgREST não saberia qual
-- chamar. Como p_ano_liturgico tem valor padrão, a chamada do app antigo (sem ele) cai nesta.
DROP FUNCTION IF EXISTS public.salvar_repertorio(UUID, TEXT, UUID, TEXT, JSONB, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.salvar_repertorio(
  p_repertorio_id   UUID,        -- NULL = criar novo; preenchido = atualizar
  p_nome            TEXT,
  p_missa_id        UUID,        -- usado apenas na criação (nulo no repertório do tempo)
  p_tipo_exportacao TEXT,        -- padrão a nível de repertório (fallback)
  p_musicas         JSONB,       -- na ordem: [{ "id", "tipo", "tom", "momento" }]
  p_tipo_missa      TEXT DEFAULT NULL,
  p_tempo           TEXT DEFAULT NULL,  -- usado apenas na criação (o repertório do tempo)
  p_ano_liturgico   TEXT DEFAULT NULL   -- 'A', 'B', 'C'; '' = sem ano; NULL (o app antigo) = fica o que estava
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_id UUID;
BEGIN
  IF p_repertorio_id IS NULL THEN
    INSERT INTO public.repertorios (nome, missa_id, tempo, tipo_exportacao, tipo_missa, ano_liturgico)
    VALUES (
      p_nome,
      p_missa_id,
      p_tempo,
      p_tipo_exportacao,
      -- O repertório do tempo não tem tipo de missa.
      CASE WHEN p_tempo IS NULL THEN COALESCE(p_tipo_missa, 'dominical') END,
      NULLIF(p_ano_liturgico, '')
    )
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.repertorios
    SET nome = p_nome,
        tipo_exportacao = p_tipo_exportacao,
        tipo_missa = CASE WHEN tempo IS NULL THEN COALESCE(p_tipo_missa, tipo_missa) END,
        ano_liturgico = CASE WHEN p_ano_liturgico IS NULL THEN ano_liturgico ELSE NULLIF(p_ano_liturgico, '') END,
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

GRANT EXECUTE ON FUNCTION public.salvar_repertorio(UUID, TEXT, UUID, TEXT, JSONB, TEXT, TEXT, TEXT) TO authenticated;
