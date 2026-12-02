"use client";

import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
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

  if (!esperando || depois) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-[calc(var(--altura-abas)+5.5rem)] z-[45] mx-auto flex max-w-md items-center gap-2 rounded-2xl border bg-card p-3 shadow-lg sm:inset-x-auto sm:bottom-auto sm:right-6 sm:top-20 sm:w-96 print:hidden"
    >
      <p className="flex-1 text-sm">Há uma versão nova do app.</p>
      <Button variant="ghost" size="sm" onClick={() => setDepois(true)} disabled={atualizando}>
        Depois
      </Button>
      <Button size="sm" onClick={atualizar} disabled={atualizando}>
        <RefreshCw className={atualizando ? "animate-spin" : undefined} aria-hidden />
        Atualizar
      </Button>
    </div>
  );
}
