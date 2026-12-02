"use client";

import { useCallback, useSyncExternalStore } from "react";

/** As larguras de tela do Tailwind que mudam o leiaute (não só o estilo). */
export const TELA = {
  /** Computador: a montagem em duas colunas. */
  lg: "(min-width: 1024px)",
  /** Computador largo: a cifra ao lado da prévia no cadastro da música (como no Cantate). */
  xl: "(min-width: 1280px)",
} as const;

/**
 * A consulta de mídia vale agora? Para o que o CSS não resolve sozinho (outra estrutura na tela, não só
 * outro estilo). No servidor e na hidratação é falso: a tela começa no leiaute do celular.
 */
export function useMidia(consulta: string): boolean {
  const assinar = useCallback(
    (aviso: () => void) => {
      const midia = window.matchMedia(consulta);
      midia.addEventListener("change", aviso);
      return () => midia.removeEventListener("change", aviso);
    },
    [consulta]
  );
  return useSyncExternalStore(assinar, () => window.matchMedia(consulta).matches, () => false);
}
