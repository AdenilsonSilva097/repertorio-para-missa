"use client";

import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";
import { BANCO_LOCAL, SENHA_DE_TESTE, USUARIOS_DE_TESTE } from "@/lib/banco-local";
import { useState } from "react";

/** Só no banco local de testes (lib/banco-local.ts): entrar como um usuário do seed, sem Google. */
function EntrarNoBancoLocal() {
  const [entrando, setEntrando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function entrar(email: string) {
    setEntrando(email);
    setErro(null);
    const { error } = await createSupabaseBrowser().auth.signInWithPassword({
      email,
      password: SENHA_DE_TESTE,
    });
    if (error) {
      setErro(error.message);
      setEntrando(null);
      return;
    }
    // O middleware manda para a tela inicial ou para o endereço aberto antes de entrar.
    window.location.assign("/login");
  }

  return (
    <div className="space-y-3 rounded-lg border border-dashed border-amber-400 bg-amber-50 p-4 dark:border-amber-700 dark:bg-amber-950/40">
      <p className="text-sm font-medium text-amber-900 dark:text-amber-200">
        Banco local de testes: entrar como
      </p>
      <div className="grid grid-cols-2 gap-2">
        {USUARIOS_DE_TESTE.map((u) => (
          <Button
            key={u.email}
            variant="outline"
            size="sm"
            onClick={() => entrar(u.email)}
            disabled={entrando !== null}
            title={`${u.nome} · ${u.email}`}
          >
            {entrando === u.email ? "Entrando..." : u.rotulo}
          </Button>
        ))}
      </div>
      {erro && <p className="text-xs text-red-700 dark:text-red-400">{erro}</p>}
    </div>
  );
}

export default function LoginPage() {
  const [loading, setLoading] = useState<string | null>(null);
  const supabase = createSupabaseBrowser();

  async function handleLogin(provider: "google" | "facebook") {
    setLoading(provider);
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) {
      console.error("Erro ao fazer login:", error.message);
      setLoading(null);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-8">
        {/* Header */}
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-primary/10">
            <Logo centralizado className="h-14 w-14" />
          </div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight">Repertório para Missa</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Faça login para acessar o sistema
          </p>
        </div>

        {/* Botões de login */}
        <div className="space-y-3">
          <Button
            className="w-full"
            size="lg"
            variant="outline"
            onClick={() => handleLogin("google")}
            disabled={loading !== null}
          >
            {loading === "google" ? (
              <span className="animate-spin mr-2">⏳</span>
            ) : (
              <svg className="mr-2 h-5 w-5" viewBox="0 0 24 24">
                <path
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
                  fill="#4285F4"
                />
                <path
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  fill="#34A853"
                />
                <path
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  fill="#FBBC05"
                />
                <path
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  fill="#EA4335"
                />
              </svg>
            )}
            Entrar com Google
          </Button>

          <Button
            className="w-full"
            size="lg"
            variant="outline"
            onClick={() => handleLogin("facebook")}
            disabled={loading !== null}
          >
            {loading === "facebook" ? (
              <span className="animate-spin mr-2">⏳</span>
            ) : (
              <svg className="mr-2 h-5 w-5" viewBox="0 0 24 24" fill="#1877F2">
                <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
              </svg>
            )}
            Entrar com Facebook
          </Button>
        </div>

        <p className="text-center text-xs text-muted-foreground">
          Ao entrar, você será direcionado para a página de autenticação do provedor selecionado.
        </p>

        {BANCO_LOCAL && <EntrarNoBancoLocal />}
      </div>
    </div>
  );
}
