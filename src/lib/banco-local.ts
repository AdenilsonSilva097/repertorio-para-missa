/**
 * Banco local de testes (`supabase start`, com o seed de `supabase/seed.sql`): o app aponta para um
 * Supabase em 127.0.0.1/localhost. Só nele aparecem os botões de entrar como usuário de teste (não há
 * Google no banco local) e o merge de PDFs aceita o Storage em http. Em produção o endereço é https de
 * supabase.co, e tudo isto fica de fora.
 */
export const BANCO_LOCAL = (() => {
  try {
    const { hostname } = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    return hostname === "127.0.0.1" || hostname === "localhost";
  } catch {
    return false;
  }
})();

/** Senha de todos os usuários do seed (só existem no banco local). */
export const SENHA_DE_TESTE = "teste123";

/** Os usuários do seed com que dá para entrar, um de cada papel. */
export const USUARIOS_DE_TESTE = [
  { email: "admin@example.com", rotulo: "Admin", nome: "Ana Admin" },
  { email: "editor@example.com", rotulo: "Editor", nome: "Edu Editor" },
  { email: "leitor@example.com", rotulo: "Leitor", nome: "Lia Leitora" },
  { email: "inativo@example.com", rotulo: "Inativo", nome: "Ivo Inativo (desativado)" },
] as const;
