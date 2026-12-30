"use client";

import { useSyncExternalStore } from "react";

/**
 * A parte da tela que se vê: com o teclado aberto, a de cima dele (no iPhone e no Chrome do Android o teclado não
 * encolhe a página, só o que se vê). A tela cheia da cifra e as folhas com campo seguem essa altura, e assim o que
 * fica embaixo delas aparece logo em cima do teclado.
 */
function assinarArea(aviso: () => void) {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  vv.addEventListener("resize", aviso);
  vv.addEventListener("scroll", aviso);
  return () => {
    vv.removeEventListener("resize", aviso);
    vv.removeEventListener("scroll", aviso);
  };
}
const lerArea = () => {
  const vv = window.visualViewport;
  return vv ? `${Math.round(vv.offsetTop)} ${Math.round(vv.height)}` : "";
};

/** Nulo na renderização do servidor e nos navegadores que não contam. */
export function useAreaVisivel(): { topo: number; altura: number } | null {
  const area = useSyncExternalStore(assinarArea, lerArea, () => "");
  if (!area) return null;
  const [topo, altura] = area.split(" ").map(Number);
  return { topo, altura };
}
