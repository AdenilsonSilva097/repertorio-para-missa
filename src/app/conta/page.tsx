"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { ChevronRight, Loader2, LogOut, Monitor, Moon, Shield, Sun } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Cabecalho } from "@/components/cabecalho";
import { InstalarApp } from "@/components/instalar-app";
import { NotificacoesDoAparelho } from "@/components/notificacoes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { mudarMeuNome } from "@/lib/pessoas";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { cn } from "@/lib/utils";
import pacote from "../../../package.json";

const PAPEL: Record<string, string> = { leitor: "Leitor", editor: "Editor", admin: "Administrador" };

const TEMAS = [
  { valor: "light", rotulo: "Claro", icone: Sun },
  { valor: "dark", rotulo: "Escuro", icone: Moon },
  { valor: "system", rotulo: "Sistema", icone: Monitor },
] as const;

const semAssinatura = () => () => {};

/** O que é da pessoa: o nome, as notificações, o tema, instalar o app, os usuários (admin) e sair. */
export default function ContaPage() {
  const { perfil, user, isAdmin, loading, signOut } = useAuth();
  const [saindo, setSaindo] = useState(false);
  const { theme, setTheme } = useTheme();
  // O tema escolhido só se sabe no navegador (no servidor, nenhum botão fica marcado).
  const noNavegador = useSyncExternalStore(semAssinatura, () => true, () => false);
  const nome = perfil?.nome || user?.email || "Usuário";
  const email = perfil?.email ?? user?.email ?? "";

  return (
    <div className="mx-auto max-w-lg px-4 pb-8 sm:py-8">
      <Cabecalho titulo="Conta" descricao="Seu nome, as notificações, o tema e a saída" />

      <section className="rounded-xl border bg-card p-4">
        <div className="flex items-center gap-3">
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
        </div>
        {perfil?.ativo && <MeuNome nome={perfil.nome?.trim() ?? ""} />}
      </section>

      {/* A conta desativada não recebe nada. */}
      {perfil?.ativo !== false && (
        <Grupo titulo="Notificações">
          <NotificacoesDoAparelho />
        </Grupo>
      )}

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

      <Button
        variant="outline"
        className="mt-8 w-full"
        size="lg"
        disabled={saindo}
        onClick={() => {
          setSaindo(true);
          void signOut();
        }}
      >
        {saindo ? <Loader2 className="animate-spin" /> : <LogOut />}
        Sair
      </Button>
    </div>
  );
}

/** O nome que as outras pessoas veem nos repertórios de quem está na conta (023); o do Google pode ser um apelido. */
function MeuNome({ nome }: { nome: string }) {
  const { recarregarPerfil } = useAuth();
  const id = useId();
  const campo = useRef<HTMLInputElement>(null);
  const [editando, setEditando] = useState(false);
  const [novo, setNovo] = useState(nome);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (editando) campo.current?.select();
  }, [editando]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (novo.trim() === nome) {
      setEditando(false);
      return;
    }
    setErro(null);
    setSalvando(true);
    try {
      await mudarMeuNome(createSupabaseBrowser(), novo);
      await recarregarPerfil();
      setEditando(false);
    } catch (err) {
      setErro(err instanceof Error ? err.message : "O nome não foi salvo.");
    } finally {
      setSalvando(false);
    }
  }

  if (!editando)
    return (
      <div className="mt-3 flex items-center gap-3 border-t pt-3">
        <p className="min-w-0 flex-1 text-xs text-muted-foreground">
          {nome ? "É o nome que aparece nos repertórios que os outros veem." : "Sua conta está sem nome: os outros não sabem de quem são os seus repertórios."}
        </p>
        <Button
          variant="outline"
          className="h-11 shrink-0"
          onClick={() => {
            setNovo(nome);
            setErro(null);
            setEditando(true);
          }}
        >
          {nome ? "Mudar o nome" : "Escrever o nome"}
        </Button>
      </div>
    );

  return (
    <form onSubmit={(e) => void salvar(e)} className="mt-3 border-t pt-3">
      <label htmlFor={id} className="text-sm font-medium">
        Seu nome
      </label>
      <Input
        ref={campo}
        id={id}
        autoFocus
        value={novo}
        maxLength={60}
        autoComplete="name"
        onChange={(e) => setNovo(e.target.value)}
        className="mt-1.5 h-11 text-base"
      />
      {erro && (
        <p role="alert" className="mt-1.5 text-xs font-medium text-red-700 dark:text-red-400">
          {erro}
        </p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" className="h-11" disabled={salvando} onClick={() => setEditando(false)}>
          Cancelar
        </Button>
        <Button type="submit" className="h-11" disabled={salvando || novo.trim().length < 2}>
          {salvando && <Loader2 className="animate-spin" />}
          Salvar
        </Button>
      </div>
    </form>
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
