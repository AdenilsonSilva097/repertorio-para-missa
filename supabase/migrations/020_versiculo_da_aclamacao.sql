-- ============================================================
-- 020 — O versículo da Aclamação ao Evangelho
-- ============================================================
-- Proposta em docs/proposta-versiculo-da-aclamacao.html (decisões do usuário, 2026-12-22 e 23).
--
-- Um Aleluia serve em qualquer missa, mas o versículo muda de missa para missa (e, nos domingos, com o ano
-- A, B ou C). Antes, quem cadastrava a melodia com o versículo de uma missa o via sair em todas.
--
-- Três peças, guardadas separadas e reaproveitadas:
-- 1. A música guarda só o refrão: `musicas.versiculo_da_missa` diz que o versículo vem de cada missa.
-- 2. O versículo da missa (`versiculos`): um por missa e ano (`da_missa`), lido uma vez da API não oficial
--    (supabase/versiculos/) ou escrito por quem monta. Nas missas em que ele muda a cada celebração (o
--    Casamento, as memórias com as leituras do dia), o versículo escrito vale só no repertório
--    (`da_missa` falso) e aparece nos "Já usados nesta missa".
-- 3. Os acordes do versículo (`cifras_do_versiculo`): um por música e versículo, postos uma vez por quem
--    canta, no tom original da música.
--
-- `repertorios.versiculo_id`: o versículo da celebração, só nas missas em que ele muda a cada vez (nas
-- outras, ele vem da missa e do ano). `salvar_repertorio` o recebe em `p_versiculo_id`.
-- `versiculos_da_api`: tudo o que a API tem, dia a dia, sem acesso pelo app (só o script e o SQL).
--
-- Quem mexe (decisão do usuário): qualquer um que monta escreve o versículo que falta e põe os acordes
-- que faltam; só editor e admin corrigem o que outra pessoa escreveu ou pôs. A origem ('api' ou 'app')
-- nunca aparece na tela: serve para apagar de uma vez o que veio da API, se um dia for preciso.
--
-- O "Aleluia Festival" da produção, com o versículo da Imaculada dentro da letra, é separado aqui.
-- Idempotente: pode rodar de novo.
-- ============================================================

-- ------------------------------------------------------------
-- 1. A música: o versículo vem da missa
-- ------------------------------------------------------------
ALTER TABLE public.musicas ADD COLUMN IF NOT EXISTS versiculo_da_missa BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.musicas.versiculo_da_missa IS
  'Aclamação (020): a letra guarda só o refrão, e o versículo vem de cada missa (versiculos, cifras_do_versiculo).';

-- ------------------------------------------------------------
-- 2. Os versículos
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.versiculos (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  missa_id      UUID NOT NULL REFERENCES public.missas(id) ON DELETE CASCADE,
  -- A, B ou C; nulo = vale em todos os anos.
  ano_liturgico TEXT,
  texto         TEXT NOT NULL,
  referencia    TEXT,
  -- Verdadeiro: o versículo da missa (um por missa e ano), que vem sozinho no Montar. Falso: escrito para
  -- uma celebração (o Casamento), fica nos "Já usados nesta missa".
  da_missa      BOOLEAN NOT NULL DEFAULT true,
  origem        TEXT NOT NULL DEFAULT 'app',
  criado_por    UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
  editado_por   UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  editado_em    TIMESTAMPTZ,
  CONSTRAINT chk_versiculos_ano CHECK (ano_liturgico IS NULL OR ano_liturgico IN ('A', 'B', 'C')),
  CONSTRAINT chk_versiculos_texto CHECK (btrim(texto) <> '' AND char_length(texto) <= 600),
  CONSTRAINT chk_versiculos_referencia
    CHECK (referencia IS NULL OR (btrim(referencia) <> '' AND char_length(referencia) <= 60)),
  CONSTRAINT chk_versiculos_origem CHECK (origem IN ('api', 'app'))
);

COMMENT ON TABLE public.versiculos IS
  'O versículo da Aclamação de cada missa e ano (da_missa), ou de uma celebração (020).';
COMMENT ON COLUMN public.versiculos.origem IS
  '''api'' (o script de supabase/versiculos/) ou ''app''. Nunca aparece na tela.';

-- Um versículo da missa por missa e ano (nulo = todos os anos).
CREATE UNIQUE INDEX IF NOT EXISTS versiculos_um_por_missa_e_ano
  ON public.versiculos (missa_id, (coalesce(ano_liturgico, '')))
  WHERE da_missa;
CREATE INDEX IF NOT EXISTS versiculos_da_missa_idx ON public.versiculos (missa_id);

-- ------------------------------------------------------------
-- 3. Os acordes do versículo, por música
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cifras_do_versiculo (
  musica_id    UUID NOT NULL REFERENCES public.musicas(id) ON DELETE CASCADE,
  versiculo_id UUID NOT NULL REFERENCES public.versiculos(id) ON DELETE CASCADE,
  -- O versículo com os acordes, em ChordPro, no tom original da música.
  cifra        TEXT NOT NULL,
  criado_por   UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_em    TIMESTAMPTZ NOT NULL DEFAULT now(),
  editado_por  UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  editado_em   TIMESTAMPTZ,
  PRIMARY KEY (musica_id, versiculo_id),
  CONSTRAINT chk_cifras_do_versiculo_cifra CHECK (btrim(cifra) <> '' AND char_length(cifra) <= 4000)
);

COMMENT ON TABLE public.cifras_do_versiculo IS
  'Onde caem os acordes de uma música da Aclamação num versículo, em ChordPro no tom original (020).';

CREATE INDEX IF NOT EXISTS cifras_do_versiculo_versiculo_idx ON public.cifras_do_versiculo (versiculo_id);

-- ------------------------------------------------------------
-- 4. Quem escreveu e quando: o banco preenche (o app não escolhe), e a origem vinda do app é sempre 'app'
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.autoria_do_versiculo()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.criado_por := auth.uid();
    NEW.criado_em := now();
    NEW.editado_por := NULL;
    NEW.editado_em := NULL;
    -- Só o SQL (o script, sem login) grava 'api'.
    IF TG_TABLE_NAME = 'versiculos' AND auth.uid() IS NOT NULL THEN
      NEW.origem := 'app';
    END IF;
    RETURN NEW;
  END IF;

  NEW.criado_por := OLD.criado_por;
  NEW.criado_em := OLD.criado_em;
  NEW.editado_por := auth.uid();
  NEW.editado_em := now();
  IF TG_TABLE_NAME = 'versiculos' THEN
    -- De que missa e ano é, e se é da missa, não muda depois (corrige-se o texto e a referência).
    IF auth.uid() IS NOT NULL THEN
      NEW.origem := OLD.origem;
      NEW.missa_id := OLD.missa_id;
      NEW.ano_liturgico := OLD.ano_liturgico;
      NEW.da_missa := OLD.da_missa;
    END IF;
  ELSE
    NEW.musica_id := OLD.musica_id;
    NEW.versiculo_id := OLD.versiculo_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_autoria_do_versiculo ON public.versiculos;
CREATE TRIGGER trg_autoria_do_versiculo
  BEFORE INSERT OR UPDATE ON public.versiculos
  FOR EACH ROW EXECUTE FUNCTION public.autoria_do_versiculo();

DROP TRIGGER IF EXISTS trg_autoria_da_cifra_do_versiculo ON public.cifras_do_versiculo;
CREATE TRIGGER trg_autoria_da_cifra_do_versiculo
  BEFORE INSERT OR UPDATE ON public.cifras_do_versiculo
  FOR EACH ROW EXECUTE FUNCTION public.autoria_do_versiculo();

-- ------------------------------------------------------------
-- 5. RLS: todos leem; qualquer um que monta escreve o que falta; corrige o que é seu, ou editor e admin
-- ------------------------------------------------------------
ALTER TABLE public.versiculos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cifras_do_versiculo ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Leitura autenticada de versículos" ON public.versiculos;
CREATE POLICY "Leitura autenticada de versículos"
  ON public.versiculos FOR SELECT
  TO authenticated
  USING (public.user_ativo());

DROP POLICY IF EXISTS "Quem monta escreve o versículo" ON public.versiculos;
CREATE POLICY "Quem monta escreve o versículo"
  ON public.versiculos FOR INSERT
  TO authenticated
  WITH CHECK (public.user_ativo());

DROP POLICY IF EXISTS "Quem escreveu, editor ou admin corrige o versículo" ON public.versiculos;
CREATE POLICY "Quem escreveu, editor ou admin corrige o versículo"
  ON public.versiculos FOR UPDATE
  TO authenticated
  USING (public.user_ativo() AND (public.user_role() IN ('admin', 'editor') OR criado_por = auth.uid()))
  WITH CHECK (public.user_ativo());

DROP POLICY IF EXISTS "Editor ou admin apaga o versículo" ON public.versiculos;
CREATE POLICY "Editor ou admin apaga o versículo"
  ON public.versiculos FOR DELETE
  TO authenticated
  USING (public.user_ativo() AND public.user_role() IN ('admin', 'editor'));

DROP POLICY IF EXISTS "Leitura autenticada dos acordes do versículo" ON public.cifras_do_versiculo;
CREATE POLICY "Leitura autenticada dos acordes do versículo"
  ON public.cifras_do_versiculo FOR SELECT
  TO authenticated
  USING (public.user_ativo());

DROP POLICY IF EXISTS "Quem monta põe os acordes do versículo" ON public.cifras_do_versiculo;
CREATE POLICY "Quem monta põe os acordes do versículo"
  ON public.cifras_do_versiculo FOR INSERT
  TO authenticated
  WITH CHECK (public.user_ativo());

DROP POLICY IF EXISTS "Quem pôs, editor ou admin muda os acordes" ON public.cifras_do_versiculo;
CREATE POLICY "Quem pôs, editor ou admin muda os acordes"
  ON public.cifras_do_versiculo FOR UPDATE
  TO authenticated
  USING (public.user_ativo() AND (public.user_role() IN ('admin', 'editor') OR criado_por = auth.uid()))
  WITH CHECK (public.user_ativo());

DROP POLICY IF EXISTS "Quem pôs, editor ou admin tira os acordes" ON public.cifras_do_versiculo;
CREATE POLICY "Quem pôs, editor ou admin tira os acordes"
  ON public.cifras_do_versiculo FOR DELETE
  TO authenticated
  USING (public.user_ativo() AND (public.user_role() IN ('admin', 'editor') OR criado_por = auth.uid()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.versiculos TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cifras_do_versiculo TO authenticated;
REVOKE ALL ON public.versiculos FROM anon;
REVOKE ALL ON public.cifras_do_versiculo FROM anon;

-- ------------------------------------------------------------
-- 6. O que a API tem, dia a dia (sem acesso pelo app)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.versiculos_da_api (
  data          DATE NOT NULL,
  -- O id da celebração na API ("3-domingo-do-tempo-comum") e o nome dela.
  celebracao    TEXT NOT NULL,
  nome          TEXT,
  principal     BOOLEAN,
  texto         TEXT,
  refrao        TEXT,
  referencia    TEXT,
  -- A referência do Evangelho: mostra se a memória usou as leituras do dia de semana.
  evangelho     TEXT,
  -- A missa do catálogo que o script achou para o dia, e o ano (nulos: sem missa no app).
  chave         TEXT,
  ano_liturgico TEXT,
  lido_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (data, celebracao)
);

COMMENT ON TABLE public.versiculos_da_api IS
  'A aclamação de cada dia, como a API não oficial devolveu (020; supabase/versiculos/). O app não lê.';

ALTER TABLE public.versiculos_da_api ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.versiculos_da_api FROM anon, authenticated;

-- ------------------------------------------------------------
-- 7. O versículo do repertório salvo (só nas missas em que ele muda a cada celebração)
-- ------------------------------------------------------------
ALTER TABLE public.repertorios
  ADD COLUMN IF NOT EXISTS versiculo_id UUID REFERENCES public.versiculos(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.repertorios.versiculo_id IS
  'O versículo da Aclamação desta celebração (020), nas missas em que ele muda a cada vez; nas outras, nulo.';

-- ------------------------------------------------------------
-- 8. salvar_repertorio com o versículo
-- ------------------------------------------------------------
-- A assinatura da 019 sai (um parâmetro a mais criaria uma sobrecarga, e o PostgREST não saberia qual chamar).
-- Com p_versiculo_id de valor padrão, as chamadas do app antigo (sem ele) caem nesta e não o apagam.
DROP FUNCTION IF EXISTS public.salvar_repertorio(UUID, TEXT, UUID, TEXT, JSONB, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.salvar_repertorio(
  p_repertorio_id   UUID,        -- NULL = criar novo; preenchido = atualizar
  p_nome            TEXT,
  p_missa_id        UUID,        -- usado apenas na criação (nulo no repertório do tempo)
  p_tipo_exportacao TEXT,        -- padrão a nível de repertório (fallback)
  p_musicas         JSONB,       -- na ordem: [{ "id", "tipo", "tom", "momento" }]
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

GRANT EXECUTE ON FUNCTION public.salvar_repertorio(UUID, TEXT, UUID, TEXT, JSONB, TEXT, TEXT, TEXT, TEXT)
  TO authenticated;

-- ------------------------------------------------------------
-- 9. O "Aleluia Festival": o versículo da Imaculada sai da letra e vira os acordes dele naquela missa
-- ------------------------------------------------------------
-- Na produção, a letra tem o refrão com o rótulo ({comment: REFRÃO}, o "[REFRÃO]" da tela), uma linha em branco
-- e, depois, o versículo da Imaculada Conceição (Lc 1,28), que saía em toda missa. Fica o refrão; o versículo vai
-- para a missa da Imaculada, e os acordes, para a música nele. O histórico da música registra a edição pelo
-- "Sistema", com a origem. Também serve se a letra tiver sido marcada com {soc} ... {eoc} até a migração rodar.
DO $$
DECLARE
  v_musica UUID;
  v_cifra TEXT;
  v_missa UUID;
  v_versiculo UUID;
  v_refrao TEXT;
  v_verso TEXT;
  v_partes TEXT[];
BEGIN
  SELECT id, cifra_chordpro INTO v_musica, v_cifra
    FROM public.musicas
   WHERE titulo = 'Aleluia Festival'
     AND NOT versiculo_da_missa
     AND (cifra_chordpro ~ '\{eoc\}' OR cifra_chordpro ~* '^\s*\{\s*(comment|c)\s*:\s*refr')
     AND cifra_chordpro ~ 'Maria, alegra-te'
   LIMIT 1;
  IF v_musica IS NULL THEN
    RETURN;
  END IF;
  SELECT id INTO v_missa FROM public.missas WHERE chave = 'santo:12-08';
  IF v_missa IS NULL THEN
    RETURN;
  END IF;

  v_cifra := replace(v_cifra, E'\r', '');
  IF v_cifra ~ '\{eoc\}' THEN
    -- O refrão vai até o último {eoc} (o `.` do Postgres pega a quebra de linha); o versículo é o que vem depois.
    v_refrao := btrim(substring(v_cifra FROM '^(.*\{eoc\})'), E' \n\t');
    v_verso := btrim(substring(v_cifra FROM '^.*\{eoc\}(.*)$'), E' \n\t');
  ELSE
    -- O refrão com o rótulo vai até a primeira linha em branco (como a prévia o lê); o versículo é o resto.
    v_partes := regexp_split_to_array(btrim(v_cifra, E' \n\t'), '\n[ \t]*\n');
    v_refrao := btrim(v_partes[1], E' \n\t');
    v_verso := btrim(array_to_string(v_partes[2:array_length(v_partes, 1)], E'\n\n'), E' \n\t');
  END IF;
  -- O refrão tem mais que o rótulo, e o versículo é o da Imaculada (senão, a letra fica como está).
  IF coalesce(v_verso, '') = '' OR coalesce(v_refrao, '') = '' OR position(E'\n' IN v_refrao) = 0
     OR v_verso !~ 'Maria, alegra-te' THEN
    RETURN;
  END IF;

  SELECT id INTO v_versiculo
    FROM public.versiculos
   WHERE missa_id = v_missa AND da_missa AND ano_liturgico IS NULL;
  IF v_versiculo IS NULL THEN
    INSERT INTO public.versiculos (missa_id, ano_liturgico, texto, referencia, da_missa, origem)
    VALUES (v_missa, NULL, 'Maria, alegra-te, ó cheia de graça, o Senhor é contigo!', 'Lc 1,28', true, 'app')
    RETURNING id INTO v_versiculo;
  END IF;

  INSERT INTO public.cifras_do_versiculo (musica_id, versiculo_id, cifra)
  VALUES (v_musica, v_versiculo, v_verso)
  ON CONFLICT (musica_id, versiculo_id) DO NOTHING;

  PERFORM set_config('app.origem', 'O versículo da Imaculada Conceição saiu da letra (migração 020)', true);
  UPDATE public.musicas
     SET cifra_chordpro = v_refrao,
         versiculo_da_missa = true
   WHERE id = v_musica;
  PERFORM set_config('app.origem', '', true);
END;
$$;
