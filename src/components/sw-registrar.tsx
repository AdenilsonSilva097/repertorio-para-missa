"use client";

import { useEffect, useRef, useState } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { escutarInstalacao } from "@/lib/instalacao";

// O quanto antes (ao carregar este módulo, no navegador): o aviso de que dá para instalar o app pode
// chegar logo no começo, antes de a tela inicial aparecer.
escutarInstalacao();

/**
 * Registra o service worker (public/sw.js) e avisa quando há versão nova, como no Cantate: a versão nova
 * fica esperando e só assume com o "Atualizar", que recarrega a tela. Não atualiza sozinho para não
 * recarregar no meio de uma celebração; "Depois" esconde o aviso até a próxima abertura do app.
 *
 * O app fica aberto horas no celular: ao voltar para ele, procura versão nova. No `yarn dev` não há service
 * worker (ele guardava o JavaScript antigo entre uma mudança e outra); o que já estiver registrado sai.
 */
export function ServiceWorkerRegistrar() {
  const [esperando, setEsperando] = useState<ServiceWorker | null>(null);
  const [depois, setDepois] = useState(false);
  const [atualizando, setAtualizando] = useState(false);
  // Só recarrega quando a troca veio do "Atualizar" (na primeira visita a troca também acontece).
  const pediuAtualizar = useRef(false);
  const faixa = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const sw = navigator.serviceWorker;

    if (process.env.NODE_ENV !== "production") {
      sw.getRegistrations()
        .then((registros) => registros.forEach((r) => void r.unregister()))
        .catch(() => {});
      return;
    }

    let registro: ServiceWorkerRegistration | undefined;
    // Uma versão nova terminou de instalar e há uma versão no ar: ela fica esperando o "Atualizar".
    const vigiar = (novo: ServiceWorker | null) => {
      if (!novo) return;
      const conferir = () => {
        if (novo.state === "installed" && sw.controller) setEsperando(novo);
      };
      conferir();
      novo.addEventListener("statechange", conferir);
    };

    sw.register("/sw.js")
      .then((r) => {
        registro = r;
        if (r.waiting && sw.controller) setEsperando(r.waiting);
        vigiar(r.installing);
        r.addEventListener("updatefound", () => vigiar(r.installing));
      })
      .catch(() => {
        // O registro falhou: o app funciona do mesmo jeito, só sem o service worker.
      });

    const aoVoltar = () => {
      if (document.visibilityState === "visible") registro?.update().catch(() => {});
    };
    const aoTrocar = () => {
      if (!pediuAtualizar.current) return;
      pediuAtualizar.current = false;
      window.location.reload();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    sw.addEventListener("controllerchange", aoTrocar);
    return () => {
      document.removeEventListener("visibilitychange", aoVoltar);
      sw.removeEventListener("controllerchange", aoTrocar);
    };
  }, []);

  function atualizar() {
    if (!esperando) return;
    pediuAtualizar.current = true;
    setAtualizando(true);
    esperando.postMessage({ tipo: "ATUALIZAR" });
    // Se a versão nova não assumir (raro), recarrega assim mesmo: a tela nova vem da rede.
    setTimeout(() => window.location.reload(), 5000);
  }

  const mostrar = !!esperando && !depois;

  /* A faixa fica presa no alto, e o que também fica preso lá (o cabeçalho de cada tela, a barra do
     computador) desce a altura dela: `--altura-aviso` no <html>, medida aqui (o texto quebra em telas
     estreitas). */
  useEffect(() => {
    const el = faixa.current;
    if (!mostrar || !el) return;
    const raiz = document.documentElement;
    const medir = () => raiz.style.setProperty("--altura-aviso", `${el.offsetHeight}px`);
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => {
      observador.disconnect();
      raiz.style.removeProperty("--altura-aviso");
    };
  }, [mostrar]);

  if (!mostrar) return null;

  /* No alto de todas as telas, em marinho, acima do cabeçalho: não cobre nada (as barras fixas e as abas
     ficam embaixo) e não se confunde com o conteúdo. O cartão branco de antes boiava no meio da lista. */
  return (
    <div
      ref={faixa}
      role="status"
      className="sticky top-0 z-40 bg-primary text-primary-foreground shadow-md animate-in slide-in-from-top duration-300 print:hidden"
    >
      <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-2.5 sm:gap-3 sm:px-6">
        <span
          aria-hidden
          className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-foreground/15 min-[400px]:flex"
        >
          <Sparkles className="h-5 w-5 text-dourado" />
        </span>
        <p className="min-w-0 flex-1 text-sm font-semibold leading-snug">
          {atualizando ? "Atualizando o app..." : "Há uma versão nova do app."}
        </p>
        <button
          type="button"
          onClick={() => setDepois(true)}
          disabled={atualizando}
          className="h-11 shrink-0 rounded-lg border border-primary-foreground/40 px-3 text-sm font-medium transition-colors hover:bg-primary-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dourado disabled:opacity-50"
        >
          Depois
        </button>
        <button
          type="button"
          onClick={atualizar}
          disabled={atualizando}
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-lg bg-primary-foreground px-4 text-sm font-semibold text-primary transition-colors hover:bg-primary-foreground/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dourado disabled:opacity-70"
        >
          <RefreshCw className={atualizando ? "h-4 w-4 animate-spin" : "h-4 w-4"} aria-hidden />
          Atualizar
        </button>
      </div>
    </div>
  );
}
