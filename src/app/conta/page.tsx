"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { ChevronRight, LogOut, Monitor, Moon, Shield, Sun } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Cabecalho } from "@/components/cabecalho";
import { InstalarApp } from "@/components/instalar-app";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import pacote from "../../../package.json";

const PAPEL: Record<string, string> = { leitor: "Leitor", editor: "Editor", admin: "Administrador" };

const TEMAS = [
  { valor: "light", rotulo: "Claro", icone: Sun },
  { valor: "dark", rotulo: "Escuro", icone: Moon },
  { valor: "system", rotulo: "Sistema", icone: Monitor },
] as const;

const semAssinatura = () => () => {};

/** O que é da pessoa: o tema, instalar o app, os usuários (admin) e sair. */
export default function ContaPage() {
  const { perfil, user, isAdmin, loading, signOut } = useAuth();
  const { theme, setTheme } = useTheme();
  // O tema escolhido só se sabe no navegador (no servidor, nenhum botão fica marcado).
  const noNavegador = useSyncExternalStore(semAssinatura, () => true, () => false);
  const nome = perfil?.nome || user?.email || "Usuário";
  const email = perfil?.email ?? user?.email ?? "";

  return (
    <div className="mx-auto max-w-lg px-4 pb-8 sm:py-8">
      <Cabecalho titulo="Conta" descricao="Tema, instalação do app e saída" />

      <section className="flex items-center gap-3 rounded-xl border bg-card p-4">
        {loading ? (
          <span className="h-11 w-11 shrink-0 animate-pulse rounded-full bg-muted" />
        ) : (
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-base font-semibold text-primary-foreground">
            {nome[0]?.toUpperCase()}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{loading ? "Carregando..." : nome}</p>
          <p className="truncate text-sm text-muted-foreground">
            {email}
            {perfil && ` · ${PAPEL[perfil.role] ?? perfil.role}`}
          </p>
        </div>
      </section>

      <Grupo titulo="Aparência">
        <div role="group" aria-label="Tema" className="flex overflow-hidden rounded-lg border bg-card">
          {TEMAS.map((t) => {
            const ativo = noNavegador && theme === t.valor;
            const Icone = t.icone;
            return (
              <button
                key={t.valor}
                type="button"
                aria-pressed={ativo}
                onClick={() => setTheme(t.valor)}
                className={cn(
                  "flex h-11 flex-1 items-center justify-center gap-2 text-sm font-medium transition-colors [&+&]:border-l",
                  ativo ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
                )}
              >
                <Icone className="h-4 w-4" />
                {t.rotulo}
              </button>
            );
          })}
        </div>
      </Grupo>

      {isAdmin && (
        <Grupo titulo="Administração">
          <Link
            href="/admin/usuarios"
            className="flex min-h-12 items-center gap-3 rounded-lg border bg-card px-4 text-sm font-medium transition-colors hover:bg-accent"
          >
            <Shield className="h-4 w-4 text-muted-foreground" />
            <span className="flex-1">Usuários e papéis</span>
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          </Link>
        </Grupo>
      )}

      <Grupo titulo="Aplicativo">
        <InstalarApp naConta />
        <p className="mt-3 text-xs text-muted-foreground">Repertório para Missa · versão {pacote.version}</p>
      </Grupo>

      <Button variant="outline" className="mt-8 w-full" size="lg" onClick={() => void signOut()}>
        <LogOut />
        Sair
      </Button>
    </div>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{titulo}</h2>
      {children}
    </section>
  );
}
