-- ============================================================
-- 022: papel e acesso, só o admin altera; cada um lê o próprio perfil
-- ============================================================
-- A regra "Atualização do próprio perfil" (002) era para o nome, mas a policy vale para a linha inteira: qualquer
-- pessoa com login podia, por uma chamada direta à API, virar admin ou, desativada, se reativar. E a leitura liberava
-- o nome e o e-mail de todos para todos. As telas nunca usaram isso: cada um lê o próprio perfil (AuthProvider), e só
-- a tela de usuários, do admin, lê e altera os dos outros.
--
-- 1. Ler: o próprio perfil (também o desativado, para a tela dizer que está sem acesso); todos, só o admin ativo.
-- 2. Criar, alterar e apagar: só o admin ativo. O admin desativado perde também esse poder. O perfil de quem entra
--    pela primeira vez continua vindo do gatilho `handle_new_user`, que não depende destas policies.
-- 3. Na criação, sai o "ou ainda não há nenhum perfil" (002): com a leitura restrita, quem não tem perfil veria a
--    tabela vazia e se criaria admin.
--
-- As regras usam `user_role()` e `user_ativo()`, e não um SELECT em `perfis`: com a leitura restrita, uma policy de
-- `perfis` que consulta `perfis` dá "infinite recursion".
--
-- Idempotente. Só muda policies: não altera dados, e o app publicado continua igual (não precisa publicar junto).

ALTER TABLE public.perfis ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Atualização do próprio perfil" ON public.perfis;

DROP POLICY IF EXISTS "Leitura de perfis autenticados" ON public.perfis;
DROP POLICY IF EXISTS "Cada um lê o próprio perfil; o admin, todos" ON public.perfis;
CREATE POLICY "Cada um lê o próprio perfil; o admin, todos"
  ON public.perfis FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR (public.user_ativo() AND public.user_role() = 'admin'));

DROP POLICY IF EXISTS "Admin insere perfis" ON public.perfis;
CREATE POLICY "Admin insere perfis"
  ON public.perfis FOR INSERT
  TO authenticated
  WITH CHECK (public.user_ativo() AND public.user_role() = 'admin');

DROP POLICY IF EXISTS "Admin atualiza qualquer perfil" ON public.perfis;
CREATE POLICY "Admin atualiza qualquer perfil"
  ON public.perfis FOR UPDATE
  TO authenticated
  USING (public.user_ativo() AND public.user_role() = 'admin')
  WITH CHECK (public.user_ativo() AND public.user_role() = 'admin');

DROP POLICY IF EXISTS "Admin deleta perfis" ON public.perfis;
CREATE POLICY "Admin deleta perfis"
  ON public.perfis FOR DELETE
  TO authenticated
  USING (public.user_ativo() AND public.user_role() = 'admin');
