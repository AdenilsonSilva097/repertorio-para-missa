-- ============================================================
-- 013 — Música em várias missas, com momentos diferentes em cada uma ("indicações")
--
-- "O justo crescerá como a palmeira" é Entrada em São José e no Comum dos Santos e Santas, e
-- Ofertório na Natividade de São João Batista. Cada par "estes momentos, nestas missas" é uma
-- INDICAÇÃO, guardada em `musicas.indicacoes` (JSONB, uma lista):
--
--   [{"momentos": ["Entrada"], "abrangencia": "data_especifica", "tempo_liturgico": null,
--     "missas": ["<id de São José>", "<id do Comum dos Santos e Santas>"],
--     "semana_de": null, "semana_ate": null},
--    {"momentos": ["Ofertório"], "abrangencia": "data_especifica", "tempo_liturgico": null,
--     "missas": ["<id de São João Batista>"], "semana_de": null, "semana_ate": null}]
--
-- Cada indicação é o "Quando cantar" de antes: os momentos e onde valem (todas as missas, um tempo
-- com as semanas mais indicadas, ou missas — agora várias). Na montagem (lib/missas.ts, `encaixe`):
--   · a missa citada pelo nome vence o Comum: em São João Batista (que usa o Comum dos Santos) vale
--     só o Ofertório; "Todas" e "Um tempo" somam;
--   · a fonte amplia a ficha da celebração dela que já está numa indicação: o Comum dos Santos do
--     Gradual Simples, com a ficha "Comum dos Santos e Santas", leva a música também aos Comuns dos
--     Pastores e dos Doutores, com os momentos daquela indicação. A etiqueta na montagem é a ficha
--     da música ("Comum dos Santos e Santas"), nunca o Comum da missa escolhida.
--
-- As colunas de antes ficam, calculadas pelo trigger a partir das indicações, para o app antigo
-- (quem ainda não tocou em "Atualizar") e para as consultas simples:
--   · `momentos`: os de todas as indicações (a lista, os momentos da paróquia em uso);
--   · `abrangencia`, `tempo_liturgico`, `missa_id`, `semana_de`, `semana_ate`: a 1ª indicação.
-- O app antigo que grava essas colunas refaz a indicação (só quando a música tem uma; com mais de
-- uma, pede para atualizar o app).
--
-- Antes, a fonte valia sozinha: uma música de São José com a fonte "Gradual Simples · Comum dos
-- Santos" ia também aos Comuns. Para nada sumir da montagem, a cópia das músicas de hoje põe na
-- indicação a ficha da 1ª celebração de cada fonte que ainda não tem ficha nela.
--
-- Idempotente: pode rodar de novo. Aplicar ANTES de publicar o app novo.
-- ============================================================

-- ------------------------------------------------------------
-- 1. A coluna
-- ------------------------------------------------------------
ALTER TABLE public.musicas
  ADD COLUMN IF NOT EXISTS indicacoes JSONB NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.musicas.indicacoes IS
  'Quando cantar: [{momentos, abrangencia, tempo_liturgico, missas, semana_de, semana_ate}] (013).';
COMMENT ON COLUMN public.musicas.momentos IS
  'Calculada desde a 013: os momentos de todas as indicações.';
COMMENT ON COLUMN public.musicas.abrangencia IS 'Calculada desde a 013: a da 1ª indicação.';
COMMENT ON COLUMN public.musicas.tempo_liturgico IS 'Calculada desde a 013: o da 1ª indicação.';
COMMENT ON COLUMN public.musicas.missa_id IS 'Calculada desde a 013: a 1ª missa da 1ª indicação.';

-- ------------------------------------------------------------
-- 2. As celebrações de uma fonte (as de lib/fontes.ts, `indicacaoDaFonte`)
--    Gradual Simples: a missa do livro → as celebrações (MISSAS_DO_GRADUAL); Gradual Romano e
--    antífona do Missal: a parte já é a chave da celebração.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.celebracoes_da_fonte(f JSONB)
RETURNS TEXT[]
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN f->>'livro' = 'gradual_simples' THEN coalesce((
      SELECT array_agg(g.chave ORDER BY g.n)
        FROM (VALUES
          ('gs:natal', 1, 'tempo:natal'),
          ('gs:sagrada-familia', 1, 'tempo:sagrada-familia'),
          ('gs:epifania', 1, 'tempo:epifania'),
          ('gs:batismo', 1, 'tempo:batismo'),
          ('gs:ramos', 1, 'tempo:ramos'),
          ('gs:missa-crisma', 1, 'tempo:missa-crisma'),
          ('gs:ceia', 1, 'tempo:quinta-santa'),
          ('gs:sexta-paixao', 1, 'tempo:sexta-paixao'),
          ('gs:vigilia-pascal', 1, 'tempo:vigilia-pascal'),
          ('gs:pascoa', 1, 'tempo:pascoa'),
          ('gs:ascensao', 1, 'tempo:ascensao'),
          ('gs:pentecostes', 1, 'tempo:pentecostes'),
          ('gs:trindade', 1, 'tempo:trindade'),
          ('gs:corpus', 1, 'tempo:corpus'),
          ('gs:sagrado-coracao', 1, 'tempo:sagrado-coracao'),
          ('gs:cristo-rei', 1, 'tempo:cristo-rei'),
          ('gs:santo-02-02', 1, 'santo:02-02'),
          ('gs:santo-03-19', 1, 'santo:03-19'),
          ('gs:santo-03-25', 1, 'santo:03-25'),
          ('gs:santo-06-24', 1, 'santo:06-24'),
          ('gs:santo-06-29', 1, 'santo:06-29'),
          ('gs:santo-08-06', 1, 'santo:08-06'),
          ('gs:santo-08-15', 1, 'santo:08-15'),
          ('gs:santo-09-08', 1, 'santo:09-08'),
          ('gs:santo-09-14', 1, 'santo:09-14'),
          ('gs:santo-09-29', 1, 'santo:09-29'),
          ('gs:santo-11-01', 1, 'santo:11-01'),
          ('gs:santo-12-08', 1, 'santo:12-08'),
          ('gs:comum-dedicacao', 1, 'comum:dedicacao'),
          ('gs:comum-maria', 1, 'comum:maria'),
          ('gs:comum-apostolos', 1, 'comum:apostolos'),
          ('gs:comum-martires', 1, 'comum:martires'),
          ('gs:comum-santos', 1, 'comum:santos'),
          ('gs:comum-santos', 2, 'comum:pastores'),
          ('gs:comum-santos', 3, 'comum:doutores'),
          ('gs:comum-santas', 1, 'comum:virgens'),
          ('gs:comum-santas', 2, 'comum:santos'),
          ('gs:casamento', 1, 'sacramento:casamento'),
          ('gs:defuntos', 1, 'sacramento:exequias'),
          ('gs:defuntos', 2, 'santo:11-02')
        ) AS g(parte, n, chave)
       WHERE g.parte = f->>'parte'
    ), '{}')
    WHEN f->>'livro' IN ('gradual_romano', 'missal_romano') AND coalesce(f->>'parte', '') <> ''
      THEN ARRAY[f->>'parte']
    ELSE '{}'::TEXT[]
  END
$$;

-- ------------------------------------------------------------
-- 3. As missas de uma música do jeito antigo (uma missa e as fontes): a missa e, de cada fonte com
--    celebrações que ainda não têm ficha, a 1ª celebração dela que existir em `missas`.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.missas_do_app_antigo(p_missa UUID, p_fontes JSONB)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_missas UUID[];
  v_fonte JSONB;
  v_celebracoes TEXT[];
  v_ficha UUID;
BEGIN
  IF p_missa IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;
  v_missas := ARRAY[p_missa];
  IF jsonb_typeof(p_fontes) = 'array' THEN
    FOR v_fonte IN SELECT f FROM jsonb_array_elements(p_fontes) AS f LOOP
      v_celebracoes := public.celebracoes_da_fonte(v_fonte);
      CONTINUE WHEN cardinality(v_celebracoes) = 0;
      -- Já tem a ficha de uma das celebrações da fonte: a fonte a amplia.
      CONTINUE WHEN EXISTS (
        SELECT 1 FROM public.missas mi WHERE mi.id = ANY (v_missas) AND mi.chave = ANY (v_celebracoes)
      );
      SELECT mi.id INTO v_ficha
        FROM unnest(v_celebracoes) WITH ORDINALITY AS c(chave, k)
        JOIN public.missas mi ON mi.chave = c.chave
       ORDER BY c.k
       LIMIT 1;
      IF v_ficha IS NOT NULL THEN
        v_missas := v_missas || v_ficha;
      END IF;
    END LOOP;
  END IF;
  RETURN to_jsonb(v_missas);
END;
$$;

-- ------------------------------------------------------------
-- 4. A forma das indicações (o CHECK e o trigger)
--    · uma ou mais; cada uma com `momentos` (os de `momentos_validos`) e `missas` (ids);
--    · "todas": sem tempo, missas nem semanas;
--    · "tempo_liturgico": o tempo, sem missas; semanas opcionais (de 0 a 34, de ≤ até);
--    · "data_especifica": ao menos uma missa, sem tempo nem semanas.
--    Momentos vazios passam (como em `momentos` desde a 011): quem exige ao menos um é o formulário.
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
-- 5. As músicas de hoje: uma indicação cada, com as colunas de antes (e a ficha das fontes).
--    Sem registrar no histórico nem mudar o updated_at: é a mesma música, guardada de outro jeito.
-- ------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_musicas_quando_cantar ON public.musicas;
ALTER TABLE public.musicas DISABLE TRIGGER trg_musicas_historico;
ALTER TABLE public.musicas DISABLE TRIGGER trg_musicas_atualizado_em;

UPDATE public.musicas m
   SET indicacoes = jsonb_build_array(jsonb_build_object(
         'momentos', to_jsonb(m.momentos),
         'abrangencia', m.abrangencia,
         'tempo_liturgico', CASE WHEN m.abrangencia = 'tempo_liturgico' THEN m.tempo_liturgico END,
         'missas', CASE WHEN m.abrangencia = 'data_especifica'
                        THEN public.missas_do_app_antigo(m.missa_id, m.fontes)
                        ELSE '[]'::jsonb END,
         'semana_de', CASE WHEN m.abrangencia = 'tempo_liturgico' THEN m.semana_de END,
         'semana_ate', CASE WHEN m.abrangencia = 'tempo_liturgico' THEN m.semana_ate END
       ))
 WHERE m.indicacoes = '[]'::jsonb;

ALTER TABLE public.musicas ENABLE TRIGGER trg_musicas_atualizado_em;
ALTER TABLE public.musicas ENABLE TRIGGER trg_musicas_historico;

ALTER TABLE public.musicas DROP CONSTRAINT IF EXISTS chk_musicas_indicacoes;
ALTER TABLE public.musicas
  ADD CONSTRAINT chk_musicas_indicacoes CHECK (public.indicacoes_validas(indicacoes));

-- ------------------------------------------------------------
-- 6. O trigger: o app antigo, a validação e as colunas calculadas
--    Roda depois do trg_musicas_momentos_do_app_antigo (011), que copia o `momento` do app de antes
--    da 011 para `momentos` (os BEFORE rodam pela ordem do nome).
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
  END IF;

  IF NOT public.indicacoes_validas(NEW.indicacoes) THEN
    RAISE EXCEPTION 'Quando cantar inválido: confira os momentos e onde a música vale em cada indicação.'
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

CREATE TRIGGER trg_musicas_quando_cantar
  BEFORE INSERT OR UPDATE ON public.musicas
  FOR EACH ROW EXECUTE FUNCTION public.musicas_quando_cantar();

-- ------------------------------------------------------------
-- 7. Não apaga a missa que alguma música cita (antes, a FK de `missa_id` apagava a música junto)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.impedir_apagar_missa_em_uso()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.musicas
     WHERE indicacoes @> jsonb_build_array(jsonb_build_object('missas', jsonb_build_array(OLD.id::TEXT)))
  ) THEN
    RAISE EXCEPTION 'A missa "%" ainda é citada por músicas.', OLD.nome;
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_impedir_apagar_missa_em_uso ON public.missas;
CREATE TRIGGER trg_impedir_apagar_missa_em_uso
  BEFORE DELETE ON public.missas
  FOR EACH ROW EXECUTE FUNCTION public.impedir_apagar_missa_em_uso();

-- ------------------------------------------------------------
-- 8. "Juntar com" (tela Momentos): troca o momento dentro das indicações (o trigger refaz `momentos`)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.juntar_momentos(p_de UUID, p_para TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_de TEXT := 'p:' || p_de;
  v_nome_de TEXT;
  v_nome_para TEXT;
BEGIN
  IF p_para = v_de OR NOT public.momentos_validos(ARRAY[p_para]) THEN
    RAISE EXCEPTION 'Momento de destino inválido: %', p_para;
  END IF;

  SELECT nome INTO v_nome_de FROM public.momentos_paroquia WHERE id = p_de;
  v_nome_para := CASE
    WHEN p_para LIKE 'p:%' THEN (SELECT nome FROM public.momentos_paroquia WHERE 'p:' || id = p_para)
    ELSE p_para
  END;
  PERFORM set_config(
    'app.origem',
    format('Juntou o momento "%s" com "%s"', coalesce(v_nome_de, '?'), coalesce(v_nome_para, '?')),
    true
  );

  UPDATE public.musicas mu
     SET indicacoes = (
           SELECT jsonb_agg(
                    jsonb_set(e.i, '{momentos}', (
                      SELECT coalesce(jsonb_agg(s.x ORDER BY s.primeira), '[]'::jsonb)
                        FROM (
                          SELECT u.x, min(u.k) AS primeira
                            FROM (
                              SELECT CASE WHEN t.x = v_de THEN p_para ELSE t.x END AS x, t.k
                                FROM jsonb_array_elements_text(e.i->'momentos') WITH ORDINALITY AS t(x, k)
                            ) u
                           GROUP BY u.x
                        ) s
                    ))
                    ORDER BY e.n)
             FROM jsonb_array_elements(mu.indicacoes) WITH ORDINALITY AS e(i, n)
         )
   WHERE v_de = ANY (mu.momentos);

  PERFORM set_config('app.origem', '', true);

  DELETE FROM public.momentos_paroquia WHERE id = p_de;
END;
$$;

GRANT EXECUTE ON FUNCTION public.juntar_momentos(UUID, TEXT) TO authenticated;

-- ------------------------------------------------------------
-- 9. Histórico (012): o que mudou em "Quando cantar" fica em `indicacoes`; as colunas calculadas
--    a partir dela ficam de fora (os registros antigos, com elas, continuam legíveis na tela).
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.musicas_registrar_historico()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER            -- escreve no histórico, que ninguém mais pode escrever
SET search_path = public
AS $$
DECLARE
  -- Fora do "o que mudou": o id, as datas, a coluna gerada, a obsoleta (`momento`) e as calculadas a
  -- partir das indicações (013).
  v_fora CONSTANT TEXT[] := ARRAY[
    'id', 'created_at', 'updated_at', 'tem_cifra', 'momento',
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
