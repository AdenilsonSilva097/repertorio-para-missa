"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";

/**
 * O que perguntar antes de uma ação que não se desfaz (excluir, começar de novo...) ou que pede leitura antes
 * (escolher a música com observação, no Montar).
 */
export type PedidoDeConfirmacao = {
  /** Em cima do título, pequeno: do que se trata ("Observação"). */
  sobretitulo?: string;
  /** A pergunta: "Excluir "Preparai os caminhos"?". */
  titulo: string;
  /** O que acontece, em uma ou duas frases. */
  texto?: ReactNode;
  /**
   * O botão que faz, com o verbo da ação ("Excluir", "Começar de novo", "Escolher"); nunca "OK". Sem ele, a
   * janela só mostra (a observação de uma música já escolhida), com o botão de fechar.
   */
  acao?: string;
  /** Apaga ou desfaz: o botão em vermelho. */
  perigo?: boolean;
  /** O botão que não faz: "Cancelar" (o padrão) ou "Fechar", quando a janela foi aberta só para ler. */
  cancelar?: string;
};

type Confirmar = (pedido: PedidoDeConfirmacao) => Promise<boolean>;

const ContextoDaConfirmacao = createContext<Confirmar>(async () => false);

/**
 * A confirmação do app, no lugar do `confirm()` do navegador (que não se pode estilizar e, no celular, é a
 * caixa do sistema): `if (!(await confirmar({ titulo, texto, acao, perigo: true }))) return;`.
 */
export const useConfirmar = () => useContext(ContextoDaConfirmacao);

/** Guarda a pergunta aberta e a mostra por cima de tudo (no layout, uma vez para o app inteiro). */
export function ConfirmacaoProvider({ children }: { children: ReactNode }) {
  const [pedido, setPedido] = useState<PedidoDeConfirmacao | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const confirmar = useCallback<Confirmar>((novo) => {
    // Uma pergunta nova no lugar de outra ainda aberta: a anterior fica sem resposta, vale "não".
    resolver.current?.(false);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setPedido(novo);
    });
  }, []);

  const responder = useCallback((ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setPedido(null);
  }, []);

  return (
    <ContextoDaConfirmacao.Provider value={confirmar}>
      {children}
      {pedido && createPortal(<JanelaDeConfirmacao pedido={pedido} aoResponder={responder} />, document.body)}
    </ContextoDaConfirmacao.Provider>
  );
}

/** Marca, no `history.state`, a entrada que a confirmação aberta pôs na história. */
const NA_HISTORIA = "confirmacaoAberta";

/**
 * No celular, uma folha que sobe de baixo, com os botões largos perto do polegar (a ação em cima, "Cancelar"
 * embaixo); no computador, uma janela pequena no meio, os botões à direita. O "voltar" do celular, o Esc e o
 * toque fora cancelam. O foco começa em "Cancelar" (o Enter sem querer não apaga nada) e não sai da janela.
 */
function JanelaDeConfirmacao({
  pedido,
  aoResponder,
}: {
  pedido: PedidoDeConfirmacao;
  aoResponder: (ok: boolean) => void;
}) {
  const base = useId();
  const janela = useRef<HTMLDivElement>(null);
  const cancelar = useRef<HTMLButtonElement>(null);
  // A resposta escolhida espera a história voltar: quem perguntou só segue (e às vezes navega, como depois de
  // excluir) com a entrada da janela já fora da história.
  const escolhida = useRef<boolean | null>(null);
  const responder = useRef(aoResponder);
  useEffect(() => {
    responder.current = aoResponder;
  }, [aoResponder]);

  useEffect(() => {
    const antes = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Sem rolar: a folha ainda está subindo (fora da tela) e o navegador rolava a página para mostrar o botão.
    cancelar.current?.focus({ preventScroll: true });
    if (!history.state?.[NA_HISTORIA]) history.pushState({ ...history.state, [NA_HISTORIA]: true }, "");
    const aoVoltar = () => responder.current(escolhida.current ?? false);
    window.addEventListener("popstate", aoVoltar);
    return () => {
      window.removeEventListener("popstate", aoVoltar);
      document.body.style.overflow = overflow;
      // O foco volta para onde estava (o item do menu ⋮ já saiu da tela: aí fica onde o navegador puser).
      if (antes?.isConnected) antes.focus({ preventScroll: true });
    };
  }, []);

  function escolher(ok: boolean) {
    if (escolhida.current !== null) return; // dois toques seguidos
    escolhida.current = ok;
    if (history.state?.[NA_HISTORIA]) history.back();
    else responder.current(ok);
  }

  function teclas(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      escolher(false);
      return;
    }
    if (e.key !== "Tab") return;
    // O Tab passa só pelos botões da janela.
    const botoes = [...(janela.current?.querySelectorAll<HTMLElement>("button") ?? [])];
    const atual = botoes.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    const proximo = (atual + (e.shiftKey ? -1 : 1) + botoes.length) % botoes.length;
    botoes[proximo]?.focus();
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4">
      <div aria-hidden className="absolute inset-0 bg-black/50 animate-in fade-in-0" onClick={() => escolher(false)} />
      <div
        ref={janela}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${base}-titulo`}
        aria-describedby={pedido.texto ? `${base}-texto` : undefined}
        onKeyDown={teclas}
        className="relative w-full rounded-t-2xl border-t bg-background px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-lg animate-in slide-in-from-bottom duration-200 sm:max-w-sm sm:rounded-2xl sm:border sm:p-6 sm:fade-in-0 sm:zoom-in-95 sm:slide-in-from-bottom-0"
      >
        {/* A alça da folha (só no celular). */}
        <div aria-hidden className="mx-auto mb-4 h-1 w-10 rounded-full bg-muted-foreground/30 sm:hidden" />
        {pedido.sobretitulo && (
          <p className="mb-0.5 text-[11px] font-semibold uppercase tracking-wider text-dourado-texto">
            {pedido.sobretitulo}
          </p>
        )}
        <h2 id={`${base}-titulo`} className="font-serif text-lg font-semibold leading-snug">
          {pedido.titulo}
        </h2>
        {pedido.texto && (
          <p id={`${base}-texto`} className="mt-1.5 text-sm text-muted-foreground">
            {pedido.texto}
          </p>
        )}
        <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
          {pedido.acao && (
            <Button
              type="button"
              size="lg"
              variant={pedido.perigo ? "destructive" : "default"}
              className="w-full sm:w-auto"
              onClick={() => escolher(true)}
            >
              {pedido.acao}
            </Button>
          )}
          <Button
            ref={cancelar}
            type="button"
            size="lg"
            variant="outline"
            className="w-full sm:w-auto"
            onClick={() => escolher(false)}
          >
            {pedido.cancelar ?? "Cancelar"}
          </Button>
        </div>
      </div>
    </div>
  );
}
