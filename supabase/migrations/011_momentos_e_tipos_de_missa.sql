-- ============================================================
-- Repertório para Missa — momentos editáveis e tipos de missa
-- Executar no SQL Editor do Supabase APÓS as migrações 009 e 010.
-- ============================================================
--
-- 1. Momentos da paróquia (`momentos_paroquia`): além dos momentos da missa
--    (Entrada, Ato Penitencial... fixos no app), a paróquia cria os seus
--    ("Homenagem às mães"). Editor e admin criam, renomeiam, juntam e apagam
--    (só os que nenhuma música usa).
-- 2. Vários momentos por música (`musicas.momentos`, TEXT[]): o nome do momento
--    da missa ("Entrada") ou "p:<id>" do momento da paróquia. Cada música
--    existente fica com o momento que já tinha; "Ação de Graças" passa a se
--    chamar "Pós-comunhão". Entram o "Kyrie" (depois do ato penitencial) e a
--    "Sequência" (Páscoa e Pentecostes). A coluna antiga `momento` fica, sem uso,
--    só para a transição: enquanto o app antigo estiver no ar, o que ele gravar
--    nela vai também para `momentos`.
-- 3. Repertório com tipo de missa e ordem: `repertorios.tipo_missa`
--    ('dominical' = domingo, solenidade ou festa; 'ferial'; 'livre') e, em
--    `repertorio_musicas`, o `momento` (o nome mostrado) e a `posicao` (a ordem
--    no PDF). Os repertórios antigos ficam 'dominical', na ordem dos momentos.
--    A mesma música pode entrar em dois momentos.
-- 4. `salvar_repertorio` grava o tom, o momento e a posição de cada música e o
--    tipo de missa (`p_tipo_missa`, opcional: a chamada antiga, sem ele, continua
--    funcionando).
--
-- Idempotente: pode ser executada de novo.

-- ------------------------------------------------------------
-- 1. Momentos da paróquia
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.momentos_paroquia (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome       TEXT NOT NULL CHECK (length(btrim(nome)) BETWEEN 1 AND 60),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_momentos_paroquia_nome
  ON public.momentos_paroquia (lower(btrim(nome)));

ALTER TABLE public.momentos_paroquia ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Leitura de momentos da paróquia" ON public.momentos_paroquia;
CREATE POLICY "Leitura de momentos da paróquia"
  ON public.momentos_paroquia FOR SELECT TO authenticated
  USING (public.user_ativo());

DROP POLICY IF EXISTS "Editor/Admin cria momentos" ON public.momentos_paroquia;
CREATE POLICY "Editor/Admin cria momentos"
  ON public.momentos_paroquia FOR INSERT TO authenticated
  WITH CHECK (public.user_role() IN ('admin', 'editor') AND public.user_ativo());

DROP POLICY IF EXISTS "Editor/Admin renomeia momentos" ON public.momentos_paroquia;
CREATE POLICY "Editor/Admin renomeia momentos"
  ON public.momentos_paroquia FOR UPDATE TO authenticated
  USING (public.user_role() IN ('admin', 'editor') AND public.user_ativo())
  WITH CHECK (public.user_role() IN ('admin', 'editor') AND public.user_ativo());

DROP POLICY IF EXISTS "Editor/Admin apaga momentos" ON public.momentos_paroquia;
CREATE POLICY "Editor/Admin apaga momentos"
  ON public.momentos_paroquia FOR DELETE TO authenticated
  USING (public.user_role() IN ('admin', 'editor') AND public.user_ativo());

-- ------------------------------------------------------------
-- 2. Vários momentos por música
-- ------------------------------------------------------------
-- O CHECK sai enquanto a lista e os dados mudam, e volta no fim.
ALTER TABLE public.musicas DROP CONSTRAINT IF EXISTS chk_musicas_momentos;

CREATE OR REPLACE FUNCTION public.momentos_validos(m TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT coalesce(bool_and(
    x IN ('Entrada', 'Ato Penitencial', 'Kyrie', 'Glória', 'Salmo', 'Sequência', 'Aclamação',
          'Ofertório', 'Santo', 'Cordeiro', 'Comunhão', 'Pós-comunhão', 'Final')
    OR x ~ '^p:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ), true)
  FROM unnest(m) AS x
$$;

-- O momento do app antigo (enum `momento_missa`) com o nome de agora.
CREATE OR REPLACE FUNCTION public.momento_do_app_antigo(m public.momento_missa)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE WHEN m::TEXT = 'Ação de Graças' THEN 'Pós-comunhão' ELSE m::TEXT END
$$;

ALTER TABLE public.musicas ADD COLUMN IF NOT EXISTS momentos TEXT[] NOT NULL DEFAULT '{}';
UPDATE public.musicas
SET momentos = ARRAY[public.momento_do_app_antigo(momento)]
WHERE momentos = '{}' AND momento IS NOT NULL;
UPDATE public.musicas
SET momentos = array_replace(momentos, 'Ação de Graças', 'Pós-comunhão')
WHERE 'Ação de Graças' = ANY (momentos);

ALTER TABLE public.musicas
  ADD CONSTRAINT chk_musicas_momentos CHECK (public.momentos_validos(momentos));
CREATE INDEX IF NOT EXISTS idx_musicas_momentos ON public.musicas USING GIN (momentos);

-- A coluna antiga: opcional e sem uso no app novo.
ALTER TABLE public.musicas ALTER COLUMN momento DROP NOT NULL;
COMMENT ON COLUMN public.musicas.momento IS 'Obsoleta desde a 011: use momentos.';

-- Transição: o app antigo grava só `momento`; o valor vai também para `momentos`.
CREATE OR REPLACE FUNCTION public.musicas_momentos_do_app_antigo()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.momentos = '{}' AND NEW.momento IS NOT NULL THEN
    NEW.momentos := ARRAY[public.momento_do_app_antigo(NEW.momento)];
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_musicas_momentos_do_app_antigo ON public.musicas;
CREATE TRIGGER trg_musicas_momentos_do_app_antigo
  BEFORE INSERT OR UPDATE ON public.musicas
  FOR EACH ROW EXECUTE FUNCTION public.musicas_momentos_do_app_antigo();

-- Não apaga o momento da paróquia que alguma música usa (junte com outro antes).
CREATE OR REPLACE FUNCTION public.impedir_apagar_momento_em_uso()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.musicas WHERE ('p:' || OLD.id) = ANY (momentos)) THEN
    RAISE EXCEPTION 'O momento "%" ainda é usado por músicas.', OLD.nome;
  END IF;
  RETURN OLD;
END;
$$;
DROP TRIGGER IF EXISTS trg_impedir_apagar_momento_em_uso ON public.momentos_paroquia;
CREATE TRIGGER trg_impedir_apagar_momento_em_uso
  BEFORE DELETE ON public.momentos_paroquia
  FOR EACH ROW EXECUTE FUNCTION public.impedir_apagar_momento_em_uso();

-- Junta um momento da paróquia com outro (ou com um momento da missa, p_para =
-- 'Entrada'): as músicas passam para o outro, sem repetir, e ele some.
CREATE OR REPLACE FUNCTION public.juntar_momentos(p_de UUID, p_para TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_de TEXT := 'p:' || p_de;
BEGIN
  IF p_para = v_de OR NOT public.momentos_validos(ARRAY[p_para]) THEN
    RAISE EXCEPTION 'Momento de destino inválido: %', p_para;
  END IF;

  UPDATE public.musicas mu
  SET momentos = (
        SELECT array_agg(x ORDER BY primeira)
        FROM (
          SELECT x, min(n) AS primeira
          FROM unnest(array_replace(mu.momentos, v_de, p_para)) WITH ORDINALITY AS t(x, n)
          GROUP BY x
        ) s
      ),
      updated_at = now()
  WHERE v_de = ANY (mu.momentos);

  DELETE FROM public.momentos_paroquia WHERE id = p_de;
END;
$$;

GRANT EXECUTE ON FUNCTION public.juntar_momentos(UUID, TEXT) TO authenticated;

-- ------------------------------------------------------------
-- 3. Repertório: tipo de missa, momento e posição de cada música
-- ------------------------------------------------------------
ALTER TABLE public.repertorios ADD COLUMN IF NOT EXISTS tipo_missa TEXT;
ALTER TABLE public.repertorios DROP CONSTRAINT IF EXISTS chk_repertorios_tipo_missa;
ALTER TABLE public.repertorios
  ADD CONSTRAINT chk_repertorios_tipo_missa
  CHECK (tipo_missa IS NULL OR tipo_missa IN ('dominical', 'ferial', 'livre'));
UPDATE public.repertorios SET tipo_missa = 'dominical' WHERE tipo_missa IS NULL;

ALTER TABLE public.repertorio_musicas ADD COLUMN IF NOT EXISTS momento TEXT;
ALTER TABLE public.repertorio_musicas ADD COLUMN IF NOT EXISTS posicao INTEGER;

-- Os repertórios antigos: o momento da música e a ordem dos momentos da missa.
UPDATE public.repertorio_musicas rm
SET momento = s.momento, posicao = s.posicao
FROM (
  SELECT rm2.id,
         mu.momentos[1] AS momento,
         row_number() OVER (
           PARTITION BY rm2.repertorio_id
           ORDER BY array_position(
                      ARRAY['Entrada', 'Ato Penitencial', 'Kyrie', 'Glória', 'Salmo', 'Sequência',
                            'Aclamação', 'Ofertório', 'Santo', 'Cordeiro', 'Comunhão', 'Pós-comunhão',
                            'Final'],
                      mu.momentos[1]),
                    mu.titulo
         ) AS posicao
  FROM public.repertorio_musicas rm2
  JOIN public.musicas mu ON mu.id = rm2.musica_id
) s
WHERE rm.id = s.id AND rm.posicao IS NULL;
UPDATE public.repertorio_musicas SET momento = 'Pós-comunhão' WHERE momento = 'Ação de Graças';

-- A mesma música pode entrar em dois momentos (ex.: Comunhão e Pós-comunhão).
ALTER TABLE public.repertorio_musicas
  DROP CONSTRAINT IF EXISTS repertorio_musicas_repertorio_id_musica_id_key;

-- ------------------------------------------------------------
-- 4. salvar_repertorio com tom, momento, posição e tipo de missa
-- ------------------------------------------------------------
-- A assinatura da 008 (…, JSONB) sai: um parâmetro a mais criaria uma
-- sobrecarga, e o PostgREST não saberia qual chamar. Como p_tipo_missa tem
-- valor padrão, a chamada antiga (sem ele) cai nesta.
DROP FUNCTION IF EXISTS public.salvar_repertorio(UUID, TEXT, UUID, TEXT, JSONB);

CREATE OR REPLACE FUNCTION public.salvar_repertorio(
  p_repertorio_id   UUID,        -- NULL = criar novo; preenchido = atualizar
  p_nome            TEXT,
  p_missa_id        UUID,        -- usado apenas na criação
  p_tipo_exportacao TEXT,        -- padrão a nível de repertório (fallback)
  p_musicas         JSONB,       -- na ordem: [{ "id", "tipo", "tom", "momento" }]
  p_tipo_missa      TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_id UUID;
BEGIN
  IF p_repertorio_id IS NULL THEN
    INSERT INTO public.repertorios (nome, missa_id, tipo_exportacao, tipo_missa)
    VALUES (p_nome, p_missa_id, p_tipo_exportacao, COALESCE(p_tipo_missa, 'dominical'))
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.repertorios
    SET nome = p_nome,
        tipo_exportacao = p_tipo_exportacao,
        tipo_missa = COALESCE(p_tipo_missa, tipo_missa),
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

GRANT EXECUTE ON FUNCTION public.salvar_repertorio(UUID, TEXT, UUID, TEXT, JSONB, TEXT) TO authenticated;
