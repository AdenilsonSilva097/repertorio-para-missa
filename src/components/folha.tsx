"use client";

import {
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useAreaVisivel } from "@/components/use-area-visivel";
import { cn } from "@/lib/utils";

/** Fechar a folha de dentro dela; `depois` roda com a entrada dela já fora da história (para navegar, por exemplo). */
export type ControleDaFolha = { sair: (depois?: () => void) => void };

/**
 * A moldura de uma folha: no celular, sobe de baixo; no computador, uma janela no meio. O "voltar", o Esc, o X e o
 * toque fora fecham; o foco não sai dela, e volta para onde estava. Com o teclado do celular aberto, a folha fica na
 * parte da tela que se vê, e o rodapé, logo em cima dele.
 */
export function Folha({
  ref,
  marca,
  sobre,
  titulo,
  detalhe,
  alta = false,
  rodape,
  aoFechar,
  children,
}: {
  ref?: Ref<ControleDaFolha>;
  /** O nome da entrada que a folha põe na história (`history.state`): um para cada folha. */
  marca: string;
  /** Pequeno, em cima do título. */
  sobre?: string;
  titulo: string;
  /** Embaixo do título, numa linha. */
  detalhe?: ReactNode;
  /** No celular, sempre com a altura toda: o conteúdo que muda (uma busca) não a faz subir e descer. */
  alta?: boolean;
  /** Os botões, sempre à mostra embaixo. */
  rodape?: ReactNode;
  aoFechar: () => void;
  children: ReactNode;
}) {
  const base = useId();
  const janela = useRef<HTMLDivElement>(null);
  const fecharBotao = useRef<HTMLButtonElement>(null);
  const area = useAreaVisivel();
  const fechar = useRef(aoFechar);
  const depoisDeFechar = useRef<(() => void) | null>(null);
  useEffect(() => {
    fechar.current = aoFechar;
  }, [aoFechar]);

  /* a história, a rolagem da página e o foco */
  useEffect(() => {
    const antes = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // No computador, o campo marcado com `data-foco`; no celular, não: o teclado cobriria a folha ao abrir.
    const campo = window.matchMedia("(pointer: fine)").matches
      ? janela.current?.querySelector<HTMLElement>("[data-foco]")
      : null;
    (campo ?? fecharBotao.current)?.focus({ preventScroll: true });
    if (!history.state?.[marca]) history.pushState({ ...history.state, [marca]: true }, "");
    const aoVoltar = () => {
      // Fechou uma janela aberta por cima (a confirmação): a folha continua.
      if (history.state?.[marca]) return;
      const depois = depoisDeFechar.current;
      depoisDeFechar.current = null;
      fechar.current();
      depois?.();
    };
    window.addEventListener("popstate", aoVoltar);
    return () => {
      window.removeEventListener("popstate", aoVoltar);
      document.body.style.overflow = overflow;
      if (antes?.isConnected) antes.focus({ preventScroll: true });
    };
  }, [marca]);

  function sair(depois?: () => void) {
    depoisDeFechar.current = depois ?? null;
    if (history.state?.[marca]) {
      history.back();
      return;
    }
    depoisDeFechar.current = null;
    fechar.current();
    depois?.();
  }
  useImperativeHandle(ref, () => ({ sair }));

  function teclas(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      sair();
      return;
    }
    if (e.key !== "Tab") return;
    const focaveis = [
      ...(janela.current?.querySelectorAll<HTMLElement>(
        "button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled])"
      ) ?? []),
    ];
    if (focaveis.length === 0) return;
    const atual = focaveis.indexOf(document.activeElement as HTMLElement);
    if (e.shiftKey ? atual <= 0 : atual === focaveis.length - 1) {
      e.preventDefault();
      focaveis[e.shiftKey ? focaveis.length - 1 : 0].focus();
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-50">
      <div aria-hidden className="absolute inset-0 bg-black/50 animate-in fade-in-0" onClick={() => sair()} />
      <div
        className="pointer-events-none absolute inset-x-0 flex items-end justify-center sm:items-center sm:p-4"
        style={area ? { top: area.topo, height: area.altura } : { top: 0, bottom: 0 }}
      >
        <div
          ref={janela}
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${base}-titulo`}
          onKeyDown={teclas}
          className={cn(
            "pointer-events-auto relative flex max-h-[calc(100%-1.5rem)] w-full flex-col rounded-t-2xl border-t bg-card shadow-lg animate-in slide-in-from-bottom duration-200",
            "sm:max-h-full sm:max-w-md sm:rounded-2xl sm:border sm:fade-in-0 sm:zoom-in-95 sm:slide-in-from-bottom-0",
            alta && "h-[calc(100%-1.5rem)] sm:h-[42rem]"
          )}
        >
          {/* A alça da folha (só no celular). */}
          <div aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-muted-foreground/30 sm:hidden" />
          <div className="flex shrink-0 items-start gap-2 border-b px-4 pb-2.5 pt-1.5 sm:pt-3">
            <div className="min-w-0 flex-1 pt-1.5">
              {sobre && (
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{sobre}</p>
              )}
              <h2 id={`${base}-titulo`} className="font-serif text-lg font-semibold leading-snug">
                {titulo}
              </h2>
              {detalhe && <p className="truncate text-xs text-muted-foreground">{detalhe}</p>}
            </div>
            <button
              ref={fecharBotao}
              type="button"
              onClick={() => sair()}
              aria-label="Fechar"
              className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">{children}</div>
          {rodape && (
            <div className="shrink-0 space-y-2 border-t px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
              {rodape}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
