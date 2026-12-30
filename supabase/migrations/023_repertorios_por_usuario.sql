-- ============================================================
-- 023: repertórios de cada um, compartilhar com alguém e notificações
-- ============================================================
-- Até a 022, todo repertório salvo era de todos: qualquer pessoa com login via, alterava e excluía qualquer um. Agora
-- cada repertório tem um dono, e só ele o altera e exclui (nem o admin mexe no de outra pessoa). Ele nasce visível só
-- para o dono, que pode abri-lo a todos ou compartilhá-lo com quem escolher.
--
-- 1. `repertorios.dono` e `repertorios.para_todos`. Os que já existiam ficam para todos, no nome do primeiro admin.
-- 2. `repertorio_pessoas`: com quem cada um foi compartilhado, o recado e o que falta ver ("Novo", "Alterado").
-- 3. As policies: vê quem montou, quem recebeu ou, no "para todos", qualquer pessoa ativa; altera e exclui só o dono.
-- 4. As pessoas: desde a 022 cada um só lê o próprio perfil. Achar alguém (pelo nome ou pelo e-mail inteiro) e ver o
--    nome do dono passam por funções que devolvem só o nome, nunca o e-mail. Cada um pode mudar o próprio nome.
-- 5. `salvar_repertorio` com `p_para_todos`.
-- 6. As notificações: os aparelhos de cada pessoa e o que o servidor precisa para avisar. Só o servidor do app lê os
--    aparelhos: a função pede um segredo, que o banco conhece só pelo resumo (`segredos_do_servidor`).
-- 7. Apagar a conta de quem escreveu um versículo (020), que falhava.
--
-- Idempotente. Aplicar ANTES de publicar o app novo. O app antigo continua funcionando: o que ele salva é do dono e só
-- ele vê, e o que é de outra pessoa ele não altera ("Repertório não encontrado ou sem permissão").

-- ------------------------------------------------------------
-- 1. O dono e quem vê
-- ------------------------------------------------------------
-- Os de antes só são acertados quando a coluna nasce: rodar a migração de novo não muda o dono de ninguém.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'repertorios' AND column_name = 'dono'
  ) THEN
    ALTER TABLE public.repertorios
      ADD COLUMN dono UUID REFERENCES public.perfis(id) ON DELETE SET NULL,
      ADD COLUMN para_todos BOOLEAN NOT NULL DEFAULT false;
    UPDATE public.repertorios
       SET para_todos = true,
           dono = (SELECT id FROM public.perfis WHERE role = 'admin' AND ativo ORDER BY created_at, id LIMIT 1);
    ALTER TABLE public.repertorios ALTER COLUMN dono SET DEFAULT auth.uid();
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS repertorios_dono ON public.repertorios (dono);

COMMENT ON COLUMN public.repertorios.dono IS
  'Quem montou (023): só ele altera e exclui. Nulo quando a conta foi apagada: quem já via continua vendo.';
COMMENT ON COLUMN public.repertorios.para_todos IS
  'Qualquer pessoa ativa vê (023). Falso: só o dono e as pessoas de `repertorio_pessoas`.';

-- ------------------------------------------------------------
-- 2. As tabelas novas: com quem foi compartilhado e os aparelhos para avisar
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.repertorio_pessoas (
  repertorio_id UUID NOT NULL REFERENCES public.repertorios(id) ON DELETE CASCADE,
  pessoa_id     UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- O último aviso do dono: o do compartilhar e, depois, os de mudança.
  avisado_em    TIMESTAMPTZ NOT NULL DEFAULT now(),
  recado        TEXT CHECK (recado IS NULL OR (btrim(recado) <> '' AND char_length(recado) <= 120)),
  visto_em      TIMESTAMPTZ,
  -- O sinal na aba Salvos: ainda não abriu ("Novo"), ou não abriu desde o último aviso ("Alterado").
  por_ver       BOOLEAN GENERATED ALWAYS AS (visto_em IS NULL OR visto_em < avisado_em) STORED,
  PRIMARY KEY (repertorio_id, pessoa_id)
);

CREATE INDEX IF NOT EXISTS repertorio_pessoas_pessoa ON public.repertorio_pessoas (pessoa_id);

COMMENT ON TABLE public.repertorio_pessoas IS
  'Com quem o dono compartilhou o repertório (023). Só as funções escrevem; o dono e a própria pessoa podem tirar.';

-- Um aparelho por navegador em que a pessoa ativou as notificações: o endereço que o navegador deu e as chaves para
-- cifrar o aviso. Ninguém lê nem escreve direto: só as funções.
CREATE TABLE IF NOT EXISTS public.aparelhos (
  endereco   TEXT PRIMARY KEY CHECK (endereco LIKE 'https://%' AND char_length(endereco) <= 2000),
  pessoa_id  UUID NOT NULL REFERENCES public.perfis(id) ON DELETE CASCADE,
  chave      TEXT NOT NULL CHECK (char_length(chave) BETWEEN 40 AND 200),
  segredo    TEXT NOT NULL CHECK (char_length(segredo) BETWEEN 10 AND 100),
  usado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS aparelhos_pessoa ON public.aparelhos (pessoa_id);

-- Os avisos que saíram, por dois dias: para ninguém encher o celular de outra pessoa.
CREATE TABLE IF NOT EXISTS public.avisos_enviados (
  de   UUID NOT NULL,
  para UUID NOT NULL,
  em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS avisos_enviados_de ON public.avisos_enviados (de, em);

-- O que só o servidor do app sabe: aqui, só o resumo (SHA-256). A linha 'avisos' entra à parte, ao configurar.
CREATE TABLE IF NOT EXISTS public.segredos_do_servidor (
  nome TEXT PRIMARY KEY,
  hash TEXT NOT NULL
);

ALTER TABLE public.aparelhos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.avisos_enviados ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.segredos_do_servidor ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.aparelhos, public.avisos_enviados, public.segredos_do_servidor FROM anon, authenticated;

COMMENT ON TABLE public.aparelhos IS 'Os aparelhos com as notificações ativadas (023). Só as funções leem e escrevem.';
COMMENT ON TABLE public.avisos_enviados IS 'Os avisos dos últimos dois dias (023), para o limite de envio.';
COMMENT ON TABLE public.segredos_do_servidor IS 'O resumo do que só o servidor do app sabe (023).';

-- As duas perguntas das policies. Sem RLS por dentro (SECURITY DEFINER): uma tabela consultaria a outra sem fim.
CREATE OR REPLACE FUNCTION public.sou_dono(p_repertorio_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.repertorios WHERE id = p_repertorio_id AND dono = auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.compartilhado_comigo(p_repertorio_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.repertorio_pessoas WHERE repertorio_id = p_repertorio_id AND pessoa_id = auth.uid()
  );
$$;

-- ------------------------------------------------------------
-- 3. As policies
-- ------------------------------------------------------------
ALTER TABLE public.repertorios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repertorio_musicas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repertorio_pessoas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Leitura autenticada de repertórios" ON public.repertorios;
DROP POLICY IF EXISTS "Autenticado insere repertórios" ON public.repertorios;
DROP POLICY IF EXISTS "Autenticado atualiza repertórios" ON public.repertorios;
DROP POLICY IF EXISTS "Autenticado exclui repertórios" ON public.repertorios;
DROP POLICY IF EXISTS "Leitura autenticada de repertório_músicas" ON public.repertorio_musicas;
DROP POLICY IF EXISTS "Autenticado insere repertório_músicas" ON public.repertorio_musicas;
DROP POLICY IF EXISTS "Autenticado exclui repertório_músicas" ON public.repertorio_musicas;

DROP POLICY IF EXISTS "Vê quem montou, quem recebeu ou todos" ON public.repertorios;
CREATE POLICY "Vê quem montou, quem recebeu ou todos"
  ON public.repertorios FOR SELECT
  TO authenticated
  USING (
    (SELECT public.user_ativo())
    AND (dono = (SELECT auth.uid()) OR para_todos OR public.compartilhado_comigo(id))
  );

DROP POLICY IF EXISTS "Cada um cria o seu" ON public.repertorios;
CREATE POLICY "Cada um cria o seu"
  ON public.repertorios FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.user_ativo()) AND dono = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Só o dono altera" ON public.repertorios;
CREATE POLICY "Só o dono altera"
  ON public.repertorios FOR UPDATE
  TO authenticated
  USING ((SELECT public.user_ativo()) AND dono = (SELECT auth.uid()))
  WITH CHECK ((SELECT public.user_ativo()) AND dono = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Só o dono exclui" ON public.repertorios;
CREATE POLICY "Só o dono exclui"
  ON public.repertorios FOR DELETE
  TO authenticated
  USING ((SELECT public.user_ativo()) AND dono = (SELECT auth.uid()));

-- Os cantos seguem o repertório: vê quem o vê (a RLS de `repertorios` vale dentro da consulta), muda só o dono.
DROP POLICY IF EXISTS "Vê os cantos quem vê o repertório" ON public.repertorio_musicas;
CREATE POLICY "Vê os cantos quem vê o repertório"
  ON public.repertorio_musicas FOR SELECT
  TO authenticated
  USING (repertorio_id IN (SELECT r.id FROM public.repertorios r));

DROP POLICY IF EXISTS "Só o dono põe cantos" ON public.repertorio_musicas;
CREATE POLICY "Só o dono põe cantos"
  ON public.repertorio_musicas FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.user_ativo()) AND public.sou_dono(repertorio_id));

DROP POLICY IF EXISTS "Só o dono tira cantos" ON public.repertorio_musicas;
CREATE POLICY "Só o dono tira cantos"
  ON public.repertorio_musicas FOR DELETE
  TO authenticated
  USING ((SELECT public.user_ativo()) AND public.sou_dono(repertorio_id));

-- O dono vê com quem compartilhou e tira o acesso; quem recebeu vê só a própria linha e pode sair.
DROP POLICY IF EXISTS "Vê o dono ou a própria pessoa" ON public.repertorio_pessoas;
CREATE POLICY "Vê o dono ou a própria pessoa"
  ON public.repertorio_pessoas FOR SELECT
  TO authenticated
  USING ((SELECT public.user_ativo()) AND (pessoa_id = (SELECT auth.uid()) OR public.sou_dono(repertorio_id)));

DROP POLICY IF EXISTS "Tira o dono ou a própria pessoa" ON public.repertorio_pessoas;
CREATE POLICY "Tira o dono ou a própria pessoa"
  ON public.repertorio_pessoas FOR DELETE
  TO authenticated
  USING ((SELECT public.user_ativo()) AND (pessoa_id = (SELECT auth.uid()) OR public.sou_dono(repertorio_id)));

REVOKE ALL ON public.repertorio_pessoas FROM anon, authenticated;
GRANT SELECT, DELETE ON public.repertorio_pessoas TO authenticated;

-- ------------------------------------------------------------
-- 4. As pessoas
-- ------------------------------------------------------------
-- O que alguém escreve (o recado, o nome) numa linha só: sem quebras, sem caracteres invisíveis, até o limite.
CREATE OR REPLACE FUNCTION public.em_uma_linha(p_texto TEXT, p_limite INTEGER)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT NULLIF(btrim(left(btrim(regexp_replace(
           regexp_replace(coalesce(p_texto, ''), '[\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]', '', 'g'),
           '[[:cntrl:][:space:]]+', ' ', 'g')), p_limite)), '');
$$;

-- "Com quem?": até 8 pessoas ativas, só com o nome. Com "@", o e-mail inteiro; sem, as que têm no nome palavras
-- começadas por todas as da busca, uma delas com 3 letras ou mais ("joao sil" acha João da Silva). A conta que ainda
-- não confirmou o e-mail não aparece: alguém poderia criá-la com o e-mail de outra pessoa.
CREATE OR REPLACE FUNCTION public.procurar_pessoas(p_busca TEXT)
RETURNS TABLE (id UUID, nome TEXT)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_busca TEXT := btrim(coalesce(p_busca, ''));
  v_palavras TEXT[];
BEGIN
  IF NOT public.user_ativo() OR char_length(v_busca) > 200 THEN
    RETURN;
  END IF;

  IF position('@' IN v_busca) > 0 THEN
    RETURN QUERY
      SELECT p.id, p.nome
        FROM auth.users u JOIN public.perfis p ON p.id = u.id
       WHERE lower(u.email) = lower(v_busca) AND u.email_confirmed_at IS NOT NULL
         AND p.ativo AND p.id <> auth.uid();
    RETURN;
  END IF;

  SELECT coalesce(array_agg(t), '{}') INTO v_palavras
    FROM regexp_split_to_table(public.sem_acento(v_busca), '[^a-z0-9]+') AS t
   WHERE t <> '';
  IF NOT EXISTS (SELECT 1 FROM unnest(v_palavras) AS t WHERE char_length(t) >= 3) THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT p.id, p.nome
      FROM public.perfis p JOIN auth.users u ON u.id = p.id
     WHERE p.ativo AND p.id <> auth.uid()
       AND (u.email_confirmed_at IS NOT NULL OR u.last_sign_in_at IS NOT NULL)
       AND NOT EXISTS (
         SELECT 1 FROM unnest(v_palavras) AS t
          WHERE NOT EXISTS (
            SELECT 1 FROM regexp_split_to_table(public.sem_acento(p.nome), '[^a-z0-9]+') AS n
             WHERE starts_with(n, t)))
     ORDER BY public.sem_acento(p.nome), p.id
     LIMIT 8;
END;
$$;

-- Quem já recebeu algo meu, do mais recente para o mais antigo: aparece sem precisar procurar.
CREATE OR REPLACE FUNCTION public.pessoas_recentes()
RETURNS TABLE (id UUID, nome TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.id, p.nome
    FROM public.repertorio_pessoas rp
    JOIN public.repertorios r ON r.id = rp.repertorio_id AND r.dono = auth.uid()
    JOIN public.perfis p ON p.id = rp.pessoa_id AND p.ativo
   WHERE public.user_ativo()
   GROUP BY p.id, p.nome
   ORDER BY max(rp.criado_em) DESC, p.nome
   LIMIT 8;
$$;

-- Para o dono: com quem compartilhou e quem recebe a notificação no aparelho.
CREATE OR REPLACE FUNCTION public.pessoas_do_repertorio(p_repertorio_id UUID)
RETURNS TABLE (id UUID, nome TEXT, com_aviso BOOLEAN)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.id, p.nome, p.ativo AND EXISTS (SELECT 1 FROM public.aparelhos a WHERE a.pessoa_id = p.id)
    FROM public.repertorio_pessoas rp
    JOIN public.perfis p ON p.id = rp.pessoa_id
   WHERE rp.repertorio_id = p_repertorio_id AND public.user_ativo() AND public.sou_dono(p_repertorio_id)
   ORDER BY public.sem_acento(p.nome), p.id;
$$;

-- "É meu", num campo do repertório (`select=...,meu`): o que a tela oferece (editar, excluir, compartilhar) sai daqui.
CREATE OR REPLACE FUNCTION public.meu(p_repertorio public.repertorios)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT coalesce((p_repertorio).dono = auth.uid(), false);
$$;

-- "De Fulano", num campo do repertório (`select=...,nome_do_dono`). Confere de novo se quem pergunta vê o repertório:
-- a linha vem de quem chama, e sem isso daria para perguntar o nome de qualquer conta.
CREATE OR REPLACE FUNCTION public.nome_do_dono(p_repertorio public.repertorios)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.nome
    FROM public.repertorios r JOIN public.perfis p ON p.id = r.dono
   WHERE r.id = (p_repertorio).id AND public.user_ativo()
     AND (r.dono = auth.uid() OR r.para_todos OR public.compartilhado_comigo(r.id));
$$;

CREATE OR REPLACE FUNCTION public.mudar_meu_nome(p_nome TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_nome TEXT := public.em_uma_linha(p_nome, 60);
BEGIN
  IF NOT public.user_ativo() THEN
    RAISE EXCEPTION 'Sua conta está sem acesso.' USING ERRCODE = '42501';
  END IF;
  IF v_nome IS NULL OR char_length(v_nome) < 2 THEN
    RAISE EXCEPTION 'Escreva o seu nome.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.perfis SET nome = v_nome, updated_at = now() WHERE id = auth.uid();
  RETURN v_nome;
END;
$$;

-- ------------------------------------------------------------
-- Compartilhar, avisar e ver
-- ------------------------------------------------------------
-- Devolve só quem passou a ver agora (quem já via continua como estava).
CREATE OR REPLACE FUNCTION public.compartilhar_repertorio(
  p_repertorio_id UUID,
  p_pessoas       UUID[],
  p_recado        TEXT DEFAULT NULL
)
RETURNS SETOF UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.user_ativo() OR NOT public.sou_dono(p_repertorio_id) THEN
    RAISE EXCEPTION 'Só quem montou o repertório pode compartilhá-lo.' USING ERRCODE = '42501';
  END IF;
  IF coalesce(cardinality(p_pessoas), 0) > 100 THEN
    RAISE EXCEPTION 'São no máximo 100 pessoas de uma vez.' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    INSERT INTO public.repertorio_pessoas AS rp (repertorio_id, pessoa_id, recado)
    SELECT p_repertorio_id, p.id, public.em_uma_linha(p_recado, 120)
      FROM public.perfis p
     WHERE p.id = ANY (p_pessoas) AND p.ativo AND p.id <> auth.uid()
    ON CONFLICT ON CONSTRAINT repertorio_pessoas_pkey DO NOTHING
    RETURNING rp.pessoa_id;
END;
$$;

-- "Avisar as 3 pessoas": o repertório volta a aparecer para elas, como alterado, com o recado novo (ou nenhum).
CREATE OR REPLACE FUNCTION public.avisar_da_mudanca(p_repertorio_id UUID, p_recado TEXT DEFAULT NULL)
RETURNS SETOF UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.user_ativo() OR NOT public.sou_dono(p_repertorio_id) THEN
    RAISE EXCEPTION 'Só quem montou o repertório pode avisar da mudança.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    UPDATE public.repertorio_pessoas AS rp
       SET avisado_em = now(), recado = public.em_uma_linha(p_recado, 120)
     WHERE rp.repertorio_id = p_repertorio_id
    RETURNING rp.pessoa_id;
END;
$$;

-- Quem recebeu abriu o repertório (a hora é a do banco: a do aparelho pode estar errada).
CREATE OR REPLACE FUNCTION public.marcar_visto(p_repertorio_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  UPDATE public.repertorio_pessoas SET visto_em = now()
   WHERE repertorio_id = p_repertorio_id AND pessoa_id = auth.uid() AND public.user_ativo()
     AND (visto_em IS NULL OR visto_em < avisado_em);
$$;

-- ------------------------------------------------------------
-- 5. salvar_repertorio com quem vê
-- ------------------------------------------------------------
-- A assinatura muda: a de 9 parâmetros sai, para a API não ficar em dúvida entre as duas. O app antigo chama a nova
-- pelos nomes, sem o último, e o que ele salva nasce só para o dono.
DROP FUNCTION IF EXISTS public.salvar_repertorio(UUID, TEXT, UUID, TEXT, JSONB, TEXT, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.salvar_repertorio(
  p_repertorio_id   UUID,        -- NULL = criar novo; preenchido = atualizar (só o dono)
  p_nome            TEXT,
  p_missa_id        UUID,        -- usado apenas na criação (nulo no repertório do tempo)
  p_tipo_exportacao TEXT,        -- padrão a nível de repertório (fallback)
  p_musicas         JSONB,       -- na ordem: [{ "id", "tipo", "tom", "momento", "anotacao" }]
  p_tipo_missa      TEXT DEFAULT NULL,
  p_tempo           TEXT DEFAULT NULL,  -- usado apenas na criação (o repertório do tempo)
  p_ano_liturgico   TEXT DEFAULT NULL,  -- 'A', 'B', 'C'; '' = sem ano; NULL (o app antigo) = fica o que estava
  p_versiculo_id    TEXT DEFAULT NULL,  -- o id do versículo; '' = sem; NULL (o app antigo) = fica o que estava
  p_para_todos      BOOLEAN DEFAULT NULL -- quem vê: todos ou só o dono (e com quem ele compartilhar); NULL = no novo,
                                         -- só o dono; na atualização, fica como estava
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
    INSERT INTO public.repertorios
      (nome, missa_id, tempo, tipo_exportacao, tipo_missa, ano_liturgico, versiculo_id, para_todos)
    VALUES (
      p_nome,
      p_missa_id,
      p_tempo,
      p_tipo_exportacao,
      -- O repertório do tempo não tem tipo de missa.
      CASE WHEN p_tempo IS NULL THEN COALESCE(p_tipo_missa, 'dominical') END,
      NULLIF(p_ano_liturgico, ''),
      NULLIF(p_versiculo_id, '')::UUID,
      COALESCE(p_para_todos, false)
    )
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.repertorios
    SET nome = p_nome,
        tipo_exportacao = p_tipo_exportacao,
        tipo_missa = CASE WHEN tempo IS NULL THEN COALESCE(p_tipo_missa, tipo_missa) END,
        ano_liturgico = CASE WHEN p_ano_liturgico IS NULL THEN ano_liturgico ELSE NULLIF(p_ano_liturgico, '') END,
        versiculo_id = CASE WHEN p_versiculo_id IS NULL THEN versiculo_id ELSE NULLIF(p_versiculo_id, '')::UUID END,
        para_todos = COALESCE(p_para_todos, para_todos),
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

-- ------------------------------------------------------------
-- 6. As notificações
-- ------------------------------------------------------------
-- O aparelho passa a ser de quem está com o app aberto nele (antes podia ser de outra pessoa, no mesmo navegador).
CREATE OR REPLACE FUNCTION public.guardar_aparelho(p_endereco TEXT, p_chave TEXT, p_segredo TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.user_ativo() THEN
    RAISE EXCEPTION 'Sua conta está sem acesso.' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.aparelhos (endereco, pessoa_id, chave, segredo)
  VALUES (p_endereco, auth.uid(), p_chave, p_segredo)
  ON CONFLICT (endereco) DO UPDATE
    SET pessoa_id = excluded.pessoa_id, chave = excluded.chave, segredo = excluded.segredo, usado_em = now();
  -- No máximo 10 por pessoa: os que não abrem o app há mais tempo saem.
  DELETE FROM public.aparelhos
   WHERE pessoa_id = auth.uid()
     AND endereco NOT IN (
       SELECT a.endereco FROM public.aparelhos a
        WHERE a.pessoa_id = auth.uid() ORDER BY a.usado_em DESC, a.endereco LIMIT 10);
END;
$$;

-- Quem sabe o endereço está com o aparelho na mão (só o navegador dele o conhece): pode desligá-lo também quando quem o
-- ativou foi outra pessoa, que não saiu da conta. O serviço de notificação pode levar dias para dizer que ele acabou.
CREATE OR REPLACE FUNCTION public.esquecer_aparelho(p_endereco TEXT)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM public.aparelhos WHERE endereco = p_endereco;
$$;

CREATE OR REPLACE FUNCTION public.segredo_confere(p_nome TEXT, p_segredo TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.segredos_do_servidor
     WHERE nome = p_nome AND hash = encode(sha256(convert_to(coalesce(p_segredo, ''), 'UTF8')), 'hex'));
$$;

-- Para o servidor do app (`/api/avisar`), com o login de quem compartilhou: o texto e os aparelhos de cada pessoa do
-- repertório (ou só das de `p_pessoas`). O texto sai daqui, e não do pedido: ninguém manda um aviso com outras
-- palavras. Até 6 por hora para a mesma pessoa e 300 por dia de quem manda; acima disso ela fica com "limite", e o
-- repertório continua marcado no app.
CREATE OR REPLACE FUNCTION public.aparelhos_para_avisar(
  p_segredo       TEXT,
  p_repertorio_id UUID,
  p_pessoas       UUID[] DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_eu UUID := auth.uid();
  v_hoje INTEGER;
  v_pessoas JSONB;
BEGIN
  IF NOT public.segredo_confere('avisos', p_segredo) THEN
    RAISE EXCEPTION 'Só o servidor do app pode avisar.' USING ERRCODE = '42501';
  END IF;
  IF NOT public.user_ativo() OR NOT public.sou_dono(p_repertorio_id) THEN
    RAISE EXCEPTION 'Só quem montou o repertório pode avisar.' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.avisos_enviados WHERE em < now() - interval '2 days';
  SELECT count(*) INTO v_hoje FROM public.avisos_enviados WHERE de = v_eu AND em > now() - interval '1 day';

  WITH pessoas AS (
    SELECT rp.pessoa_id, rp.recado, rp.avisado_em > rp.criado_em AS mudou,
           EXISTS (SELECT 1 FROM public.aparelhos a WHERE a.pessoa_id = rp.pessoa_id) AS tem,
           (SELECT count(*) FROM public.avisos_enviados e
             WHERE e.de = v_eu AND e.para = rp.pessoa_id AND e.em > now() - interval '1 hour') AS na_hora
      FROM public.repertorio_pessoas rp
      JOIN public.perfis p ON p.id = rp.pessoa_id AND p.ativo
     WHERE rp.repertorio_id = p_repertorio_id AND (p_pessoas IS NULL OR rp.pessoa_id = ANY (p_pessoas))
  ),
  conferidas AS (
    SELECT q.*,
           q.tem AND q.na_hora < 6
             AND v_hoje + row_number() OVER (PARTITION BY q.tem ORDER BY q.pessoa_id) <= 300 AS vai
      FROM pessoas q
  ),
  registro AS (
    INSERT INTO public.avisos_enviados (de, para) SELECT v_eu, c.pessoa_id FROM conferidas c WHERE c.vai
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', c.pessoa_id,
           'recado', c.recado,
           'mudou', c.mudou,
           'limite', c.tem AND NOT c.vai,
           'aparelhos', CASE WHEN c.vai THEN (
             SELECT jsonb_agg(jsonb_build_object('endereco', a.endereco, 'chave', a.chave, 'segredo', a.segredo))
               FROM public.aparelhos a WHERE a.pessoa_id = c.pessoa_id) ELSE '[]'::JSONB END
         )), '[]'::JSONB)
    INTO v_pessoas
    FROM conferidas c;

  RETURN (
    SELECT jsonb_build_object('dono', p.nome, 'repertorio', r.nome, 'pessoas', v_pessoas)
      FROM public.repertorios r JOIN public.perfis p ON p.id = r.dono
     WHERE r.id = p_repertorio_id
  );
END;
$$;

-- Os que o navegador já não reconhece (o app foi desinstalado, a permissão foi tirada): saem da lista.
CREATE OR REPLACE FUNCTION public.esquecer_aparelhos(p_segredo TEXT, p_enderecos TEXT[])
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.segredo_confere('avisos', p_segredo) THEN
    RAISE EXCEPTION 'Só o servidor do app pode fazer isso.' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.aparelhos WHERE endereco = ANY (p_enderecos);
END;
$$;

-- ------------------------------------------------------------
-- 7. Apagar uma conta
-- ------------------------------------------------------------
-- Os repertórios dela ficam sem dono (quem já via continua vendo). Nos versículos (020), a chave estrangeira também
-- esvazia quem escreveu, mas o gatilho da autoria punha o nome de volta, e a exclusão da conta falhava inteira.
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

  -- Dentro de outro gatilho: é a chave estrangeira esvaziando a conta apagada, e só isso muda.
  IF pg_trigger_depth() > 1 THEN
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

-- ------------------------------------------------------------
-- Quem executa: só quem tem login
-- ------------------------------------------------------------
REVOKE ALL ON FUNCTION
  public.sou_dono(UUID),
  public.compartilhado_comigo(UUID),
  public.em_uma_linha(TEXT, INTEGER),
  public.procurar_pessoas(TEXT),
  public.pessoas_recentes(),
  public.pessoas_do_repertorio(UUID),
  public.meu(public.repertorios),
  public.nome_do_dono(public.repertorios),
  public.mudar_meu_nome(TEXT),
  public.compartilhar_repertorio(UUID, UUID[], TEXT),
  public.avisar_da_mudanca(UUID, TEXT),
  public.marcar_visto(UUID),
  public.salvar_repertorio(UUID, TEXT, UUID, TEXT, JSONB, TEXT, TEXT, TEXT, TEXT, BOOLEAN),
  public.guardar_aparelho(TEXT, TEXT, TEXT),
  public.esquecer_aparelho(TEXT),
  public.segredo_confere(TEXT, TEXT),
  public.aparelhos_para_avisar(TEXT, UUID, UUID[]),
  public.esquecer_aparelhos(TEXT, TEXT[])
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.sou_dono(UUID),
  public.compartilhado_comigo(UUID),
  public.procurar_pessoas(TEXT),
  public.pessoas_recentes(),
  public.pessoas_do_repertorio(UUID),
  public.meu(public.repertorios),
  public.nome_do_dono(public.repertorios),
  public.mudar_meu_nome(TEXT),
  public.compartilhar_repertorio(UUID, UUID[], TEXT),
  public.avisar_da_mudanca(UUID, TEXT),
  public.marcar_visto(UUID),
  public.salvar_repertorio(UUID, TEXT, UUID, TEXT, JSONB, TEXT, TEXT, TEXT, TEXT, BOOLEAN),
  public.guardar_aparelho(TEXT, TEXT, TEXT),
  public.esquecer_aparelho(TEXT),
  public.aparelhos_para_avisar(TEXT, UUID, UUID[]),
  public.esquecer_aparelhos(TEXT, TEXT[])
TO authenticated;

-- A API (PostgREST) passa a ver as colunas e as funções novas.
NOTIFY pgrst, 'reload schema';
