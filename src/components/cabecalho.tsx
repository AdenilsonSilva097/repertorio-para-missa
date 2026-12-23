"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/utils";

// 44 px (o alvo de toque); a margem de −10 px deixa a seta onde ficava com 40 px.
const botaoVoltar =
  "-ml-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground";

/**
 * O cabeçalho das telas. No celular é a barra do alto (fica presa em cima, com o voltar e as ações): o app
 * não tem outra barra lá, só as abas embaixo. No computador, onde a barra do app com as abas fica em cima,
 * é só o título da tela, com a descrição.
 *
 * `voltar` (endereço) ou `aoVoltar` (ação) mostram a seta; `logo` põe o ícone do app antes do título (no
 * celular, na tela inicial).
 */
export function Cabecalho({
  titulo,
  descricao,
  voltar,
  aoVoltar,
  acoes,
  logo = false,
  className,
}: {
  titulo: ReactNode;
  descricao?: ReactNode;
  voltar?: string;
  aoVoltar?: () => void;
  acoes?: ReactNode;
  logo?: boolean;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "sticky top-[var(--altura-aviso)] z-30 -mx-4 mb-4 flex min-h-14 items-center gap-2 border-b bg-background/95 px-4 py-2 backdrop-blur supports-[backdrop-filter]:bg-background/80 print:hidden",
        "sm:static sm:mx-0 sm:mb-6 sm:min-h-0 sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 sm:backdrop-blur-none",
        className
      )}
    >
      {voltar ? (
        <Link href={voltar} className={botaoVoltar} aria-label="Voltar" title="Voltar">
          <ArrowLeft className="h-5 w-5" />
        </Link>
      ) : aoVoltar ? (
        <button type="button" onClick={aoVoltar} className={botaoVoltar} aria-label="Voltar" title="Voltar">
          <ArrowLeft className="h-5 w-5" />
        </button>
      ) : null}
      {logo && <Logo className="h-6 w-auto sm:hidden" />}
      <div className="min-w-0 flex-1">
        <h1 className="truncate font-serif text-lg font-semibold leading-tight tracking-tight sm:text-[1.75rem]">
          {titulo}
        </h1>
        {descricao && <p className="mt-1 hidden text-sm text-muted-foreground sm:block">{descricao}</p>}
      </div>
      {acoes && <div className="flex shrink-0 items-center gap-1">{acoes}</div>}
    </header>
  );
}
