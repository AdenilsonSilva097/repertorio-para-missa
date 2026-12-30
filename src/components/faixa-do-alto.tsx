"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Os botões da faixa: o secundário, com borda, e o principal. */
export const BOTAO_DA_FAIXA =
  "h-11 shrink-0 rounded-lg border border-primary-foreground/40 px-3 text-sm font-medium transition-colors hover:bg-primary-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dourado disabled:opacity-50";
export const BOTAO_PRINCIPAL_DA_FAIXA =
  "inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-primary-foreground px-4 text-sm font-semibold text-primary transition-colors hover:bg-primary-foreground/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dourado disabled:opacity-70";

/**
 * A faixa de aviso do app: a versão nova (sw-registrar.tsx) ou a mudança de endereço (endereco-antigo.tsx), uma por
 * vez. No alto de todas as telas, em marinho, acima do cabeçalho: não cobre nada (as barras fixas e as abas ficam
 * embaixo) e não se confunde com o conteúdo. O cartão branco de antes boiava no meio da lista.
 *
 * Ela fica presa no alto, e o que também fica preso lá (o cabeçalho de cada tela, a barra do computador) desce a
 * altura dela: `--altura-aviso` no <html>, medida aqui (o texto quebra em telas estreitas).
 */
export function FaixaDoAlto({
  icone,
  botoes,
  alta = false,
  children,
}: {
  icone: ReactNode;
  botoes: ReactNode;
  /** Com mais texto: no celular, os botões vão para uma linha embaixo dele. */
  alta?: boolean;
  children: ReactNode;
}) {
  const faixa = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = faixa.current;
    if (!el) return;
    const raiz = document.documentElement;
    const medir = () => raiz.style.setProperty("--altura-aviso", `${el.offsetHeight}px`);
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => {
      observador.disconnect();
      raiz.style.removeProperty("--altura-aviso");
    };
  }, []);

  return (
    <div
      ref={faixa}
      role="status"
      className="sticky top-0 z-40 bg-primary text-primary-foreground shadow-md animate-in slide-in-from-top duration-300 print:hidden"
    >
      <div
        className={cn(
          "mx-auto flex max-w-5xl items-center gap-2 px-4 py-2.5 sm:gap-3 sm:px-6",
          alta && "max-sm:flex-col max-sm:items-stretch max-sm:gap-2.5"
        )}
      >
        <span
          aria-hidden
          className={cn(
            "hidden h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-foreground/15",
            alta ? "sm:flex" : "min-[400px]:flex"
          )}
        >
          {icone}
        </span>
        <div className="min-w-0 flex-1 text-sm leading-snug">{children}</div>
        <div className={cn("flex shrink-0 gap-2 sm:gap-3", alta && "max-sm:*:flex-1")}>{botoes}</div>
      </div>
    </div>
  );
}
