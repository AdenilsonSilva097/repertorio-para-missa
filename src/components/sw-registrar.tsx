"use client";

import { useEffect } from "react";
import { escutarInstalacao } from "@/lib/instalacao";

// O quanto antes (ao carregar este módulo, no navegador): o aviso de que dá para instalar o app pode
// chegar logo no começo, antes de a tela inicial aparecer.
escutarInstalacao();

export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Service worker registration failed — não impede o app de funcionar
      });
    }
  }, []);

  return null;
}
