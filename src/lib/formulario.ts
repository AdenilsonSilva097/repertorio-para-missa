import type { KeyboardEvent } from "react";

/**
 * Para o `onKeyDown` do formulário da música: o Enter num campo de uma linha (título, autor...) enviaria o
 * formulário e salvaria a música pela metade. Assim, só o botão salva. Os campos que usam o Enter para
 * outra coisa (fonte, momento novo) tratam o Enter antes (o evento chega aqui já com `preventDefault`).
 */
export function evitarEnterQueSalva(e: KeyboardEvent<HTMLFormElement>) {
  if (e.key === "Enter" && e.target instanceof HTMLInputElement && e.target.form === e.currentTarget)
    e.preventDefault();
}
