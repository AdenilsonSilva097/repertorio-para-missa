"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { EllipsisVertical } from "lucide-react";
import { cn } from "@/lib/utils";

export type AcaoDoMenu = {
  rotulo: string;
  icone?: ReactNode;
  aoEscolher: () => void;
  /** Ação que apaga: em vermelho, separada das outras. */
  perigo?: boolean;
  desabilitada?: boolean;
};

/**
 * O menu ⋮: as ações que não precisam ficar à vista (excluir, sobretudo), longe do botão principal. Fecha
 * com Esc, ao tocar fora ou ao escolher.
 */
export function MenuDeAcoes({ acoes, rotulo = "Mais ações" }: { acoes: AcaoDoMenu[]; rotulo?: string }) {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => {
      if (!caixa.current?.contains(e.target as Node)) setAberto(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setAberto(false);
      botao.current?.focus();
    };
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [aberto]);

  const comuns = acoes.filter((a) => !a.perigo);
  const perigosas = acoes.filter((a) => a.perigo);

  return (
    <div ref={caixa} className="relative">
      <button
        ref={botao}
        type="button"
        aria-label={rotulo}
        title={rotulo}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-controls={aberto ? id : undefined}
        onClick={() => setAberto((v) => !v)}
        className={cn(
          "flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
          aberto && "bg-accent text-foreground"
        )}
      >
        <EllipsisVertical className="h-5 w-5" />
      </button>
      {aberto && (
        <div
          id={id}
          role="menu"
          className="absolute right-0 top-11 z-40 min-w-48 rounded-xl border bg-popover p-1 text-popover-foreground shadow-lg animate-in fade-in-0 zoom-in-95"
        >
          {[...comuns, ...perigosas].map((a, i) => (
            <div key={a.rotulo}>
              {a.perigo && i === comuns.length && comuns.length > 0 && <div className="my-1 border-t" />}
              <button
                type="button"
                role="menuitem"
                disabled={a.desabilitada}
                onClick={() => {
                  setAberto(false);
                  a.aoEscolher();
                }}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm transition-colors hover:bg-accent disabled:opacity-50 [&_svg]:h-4 [&_svg]:w-4",
                  a.perigo && "text-destructive"
                )}
              >
                {a.icone}
                {a.rotulo}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
