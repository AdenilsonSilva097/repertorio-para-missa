-- ============================================================
-- 012 — Histórico das músicas: quem cadastrou, quem editou e o que mudou
--
-- Um trigger registra em `musicas_historico` cada cadastro, edição e exclusão de música, venha de
-- onde vier (o formulário, o "Juntar com" dos momentos, o app antigo, o SQL Editor): o app não tem
-- como pular o registro nem escrever um falso. Quem fez vem de auth.uid() (o login da requisição);
-- sem login (SQL Editor, migração, seed) fica nulo e a tela mostra "Sistema".
--
-- As músicas cadastradas antes desta migração não têm registro de quem as cadastrou.
-- Idempotente: pode rodar de novo.
-- ============================================================

-- ------------------------------------------------------------
-- 1. A tabela do histórico
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.musicas_historico (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  musica_id    UUID NOT NULL,   -- sem FK: o registro fica depois que a música é excluída
  titulo       TEXT NOT NULL,   -- o título naquele momento
  operacao     TEXT NOT NULL CHECK (operacao IN ('criou', 'editou', 'excluiu')),
  usuario_id   UUID,            -- nulo: sem login (SQL Editor, migração, seed)
  usuario_nome TEXT,            -- cópia do nome (ou do e-mail): fica se o perfil mudar ou sumir
  origem       TEXT,            -- de onde veio, quando não foi o formulário ("Juntou o momento ...")
  em           TIMESTAMPTZ NOT NULL DEFAULT now(),
  alteracoes   JSONB            -- editou: {"titulo": {"de": "...", "para": "..."}}; excluiu: a linha inteira
);

CREATE INDEX IF NOT EXISTS idx_musicas_historico_musica
  ON public.musicas_historico (musica_id, em DESC);

COMMENT ON TABLE public.musicas_historico IS
  'Quem cadastrou, editou e excluiu cada música e o que mudou. Só o trigger trg_musicas_historico escreve.';

-- ------------------------------------------------------------
-- 2. updated_at de verdade (o app não o envia ao editar)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.musicas_atualizado_em()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_musicas_atualizado_em ON public.musicas;
CREATE TRIGGER trg_musicas_atualizado_em
  BEFORE UPDATE ON public.musicas
  FOR EACH ROW EXECUTE FUNCTION public.musicas_atualizado_em();

-- ------------------------------------------------------------
-- 3. O registro: cadastro, edição (só o que mudou) e exclusão (a linha inteira)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.musicas_registrar_historico()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER            -- escreve no histórico, que ninguém mais pode escrever
SET search_path = public
AS $$
DECLARE
  -- Fora do "o que mudou": o id, as datas, a coluna calculada e a obsoleta (a 011 a copia para `momentos`).
  v_fora CONSTANT TEXT[] := ARRAY['id', 'created_at', 'updated_at', 'tem_cifra', 'momento'];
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

    -- As semanas vão juntas: a tela mostra "da 5ª à 8ª semana".
    IF v_alteracoes ?| ARRAY['semana_de', 'semana_ate'] THEN
      v_alteracoes := v_alteracoes || jsonb_build_object(
        'semana_de',  jsonb_build_object('de', to_jsonb(OLD.semana_de),  'para', to_jsonb(NEW.semana_de)),
        'semana_ate', jsonb_build_object('de', to_jsonb(OLD.semana_ate), 'para', to_jsonb(NEW.semana_ate))
      );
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

DROP TRIGGER IF EXISTS trg_musicas_historico ON public.musicas;
CREATE TRIGGER trg_musicas_historico
  AFTER INSERT OR UPDATE OR DELETE ON public.musicas
  FOR EACH ROW EXECUTE FUNCTION public.musicas_registrar_historico();

-- ------------------------------------------------------------
-- 4. RLS: editor e admin ativos leem; ninguém escreve, altera nem apaga (só o trigger)
-- ------------------------------------------------------------
ALTER TABLE public.musicas_historico ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Editor/Admin leem o histórico das músicas" ON public.musicas_historico;
CREATE POLICY "Editor/Admin leem o histórico das músicas"
  ON public.musicas_historico FOR SELECT
  TO authenticated
  USING (public.user_role() IN ('admin', 'editor') AND public.user_ativo());

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.musicas_historico FROM anon, authenticated;
GRANT SELECT ON public.musicas_historico TO authenticated;

-- ------------------------------------------------------------
-- 5. "Juntar com" (tela Momentos): o histórico diz de onde veio a mudança
--    O mesmo da 011, com a origem; o updated_at fica com o trigger.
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
  SET momentos = (
        SELECT array_agg(x ORDER BY primeira)
        FROM (
          SELECT x, min(n) AS primeira
          FROM unnest(array_replace(mu.momentos, v_de, p_para)) WITH ORDINALITY AS t(x, n)
          GROUP BY x
        ) s
      )
  WHERE v_de = ANY (mu.momentos);

  PERFORM set_config('app.origem', '', true);

  DELETE FROM public.momentos_paroquia WHERE id = p_de;
END;
$$;

GRANT EXECUTE ON FUNCTION public.juntar_momentos(UUID, TEXT) TO authenticated;
