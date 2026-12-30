"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleUser, FolderOpen, ListMusic, Music, type LucideIcon } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Logo } from "@/components/logo";
import { useNovidades } from "@/components/novidades";
import { cn } from "@/lib/utils";

type Aba = {
  href: string;
  rotulo: string;
  icone: LucideIcon;
  ativa: (caminho: string) => boolean;
};

/** As telas do app. Usuários (admin) fica dentro de Conta; Momentos, dentro de Músicas. */
const ABAS: Aba[] = [
  { href: "/", rotulo: "Montar", icone: ListMusic, ativa: (p) => p === "/" },
  { href: "/repertorios", rotulo: "Salvos", icone: FolderOpen, ativa: (p) => p.startsWith("/repertorios") },
  {
    href: "/musicas",
    rotulo: "Músicas",
    icone: Music,
    ativa: (p) => p.startsWith("/musicas") || p.startsWith("/momentos") || p.startsWith("/cadastro"),
  },
  {
    href: "/conta",
    rotulo: "Conta",
    icone: CircleUser,
    ativa: (p) => p.startsWith("/conta") || p.startsWith("/admin"),
  },
];

/** Telas sem as abas de baixo: o login e as de foco (nova e editar música, ler a cifra). A música tem as abas. */
const semAbasNoCaminho = (p: string) =>
  p === "/login" || p.startsWith("/cifra/") || p === "/musicas/nova" || /^\/musicas\/[^/]+\/editar$/.test(p);

/**
 * Esconde as abas de baixo enquanto `ativo` (telas de foco, como "Revisar e gerar"). Some também o espaço
 * que elas ocupam (`--altura-abas`), e as barras fixas da tela descem para o pé.
 */
export function useSemAbas(ativo = true) {
  useEffect(() => {
    if (!ativo) return;
    const raiz = document.documentElement;
    raiz.dataset.semAbas = "";
    return () => {
      delete raiz.dataset.semAbas;
    };
  }, [ativo]);
}

/** Campo que abre o teclado do celular. */
function abreTeclado(alvo: EventTarget | null): boolean {
  if (!(alvo instanceof HTMLElement)) return false;
  if (alvo instanceof HTMLInputElement)
    return !["checkbox", "radio", "button", "submit", "reset", "file", "range", "color"].includes(alvo.type);
  return alvo.matches("textarea, select, [contenteditable='true']");
}

/**
 * No celular, com o teclado aberto, as abas saem da frente (subiam junto com ele e cobriam o campo).
 * Marca `data-teclado` no <html> enquanto um campo de texto tem o foco.
 */
function useAbasForaDoTeclado() {
  useEffect(() => {
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    const raiz = document.documentElement;
    const entrou = (e: FocusEvent) => {
      if (abreTeclado(e.target)) raiz.dataset.teclado = "";
    };
    const saiu = () => {
      // O foco pode ir direto para outro campo: confere depois que ele chega.
      setTimeout(() => {
        if (!abreTeclado(document.activeElement)) delete raiz.dataset.teclado;
      }, 0);
    };
    document.addEventListener("focusin", entrou);
    document.addEventListener("focusout", saiu);
    return () => {
      document.removeEventListener("focusin", entrou);
      document.removeEventListener("focusout", saiu);
      delete raiz.dataset.teclado;
    };
  }, []);
}

/** Quantos repertórios faltam abrir, na aba Salvos (o leitor de tela ouve o nome da aba com o número). */
function Numero({ total, className }: { total: number; className?: string }) {
  if (total === 0) return null;
  return (
    <span
      aria-hidden
      className={cn(
        "flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-dourado-texto px-1 text-[11px] font-bold leading-none tabular-nums text-background",
        className
      )}
    >
      {total > 9 ? "9+" : total}
    </span>
  );
}

/**
 * A navegação do app: no celular, as abas fixas embaixo (Montar, Salvos, Músicas, Conta); no computador,
 * a barra do alto com o nome do app, as mesmas abas e o avatar (que leva a Conta). Sem menus suspensos.
 * As abas são as mesmas para todos os papéis (o que muda é o que cada tela mostra): nada pula enquanto o
 * perfil carrega. A dos Salvos tem o número dos repertórios que compartilharam com a pessoa e ela ainda não abriu.
 */
export function Navegacao() {
  const caminho = usePathname();
  const { perfil, loading } = useAuth();
  const { porVer } = useNovidades();
  useSemAbas(semAbasNoCaminho(caminho));
  useAbasForaDoTeclado();

  if (caminho === "/login") return null;

  const inicial = (perfil?.nome?.[0] ?? perfil?.email?.[0] ?? "").toUpperCase();
  const novosNa = (a: Aba) => (a.href === "/repertorios" ? porVer : 0);
  const nomeDa = (a: Aba) => (novosNa(a) > 0 ? `${a.rotulo}, ${porVer} ${porVer === 1 ? "novo" : "novos"}` : undefined);

  return (
    <>
      {/* Computador: a barra do alto */}
      <header className="sticky top-[var(--altura-aviso)] z-30 hidden border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:block print:hidden">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-6 px-6">
          <Link href="/" className="flex shrink-0 items-center gap-2.5">
            <Logo className="h-7 w-auto" />
            <span className="font-serif text-lg font-semibold tracking-tight">Repertório para Missa</span>
          </Link>
          <nav aria-label="Telas do app" className="flex flex-1 items-center gap-1">
            {ABAS
              .filter((a) => a.href !== "/conta")
              .map((a) => {
                const ativa = a.ativa(caminho);
                const Icone = a.icone;
                return (
                  <Link
                    key={a.href}
                    href={a.href}
                    aria-current={ativa ? "page" : undefined}
                    aria-label={nomeDa(a)}
                    className={cn(
                      "inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                      ativa
                        ? "bg-secondary text-secondary-foreground"
                        : "text-muted-foreground hover:bg-accent hover:text-foreground"
                    )}
                  >
                    <Icone className="h-4 w-4" />
                    {a.rotulo}
                    <Numero total={novosNa(a)} />
                  </Link>
                );
              })}
          </nav>
          <Link
            href="/conta"
            aria-label="Conta"
            title={perfil?.email ?? "Conta"}
            aria-current={caminho.startsWith("/conta") ? "page" : undefined}
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold ring-offset-background transition-shadow hover:ring-2 hover:ring-ring hover:ring-offset-2",
              loading ? "animate-pulse bg-muted" : "bg-primary text-primary-foreground",
              caminho.startsWith("/conta") && "ring-2 ring-ring ring-offset-2"
            )}
          >
            {loading ? null : inicial || <CircleUser className="h-5 w-5" />}
          </Link>
        </div>
      </header>

      {/* Celular: as abas embaixo */}
      <nav
        data-abas=""
        aria-label="Telas do app"
        className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-background/85 sm:hidden print:hidden"
      >
        <div className="mx-auto flex h-[3.75rem] max-w-lg items-stretch">
          {ABAS.map((a) => {
            const ativa = a.ativa(caminho);
            const Icone = a.icone;
            return (
              <Link
                key={a.href}
                href={a.href}
                aria-current={ativa ? "page" : undefined}
                aria-label={nomeDa(a)}
                className={cn(
                  "flex flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
                  ativa ? "text-foreground" : "text-muted-foreground"
                )}
              >
                <span
                  className={cn(
                    "relative flex h-7 w-14 items-center justify-center rounded-full transition-colors",
                    ativa && "bg-secondary text-primary"
                  )}
                >
                  <Icone className="h-5 w-5" />
                  <Numero total={novosNa(a)} className="absolute left-[calc(50%+4px)] top-[-3px]" />
                </span>
                {a.rotulo}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
