"use client";

import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * A barra fixa da montagem, logo acima das abas: quantos cantos já foram escolhidos e o botão que leva a
 * "Revisar e gerar". Fica sempre à vista, para ninguém precisar rolar até o fim atrás do PDF.
 */
export function BarraDaMontagem({
  total,
  preenchidos,
  momentos,
  aoRevisar,
}: {
  total: number;
  preenchidos: number;
  momentos: number;
  aoRevisar: () => void;
}) {
  return (
    <div className="fixed inset-x-0 bottom-[var(--altura-abas)] z-30 border-t bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85 print:hidden">
      <div className="mx-auto flex max-w-lg items-center gap-3 px-4 py-2.5 lg:max-w-5xl">
        <div className="min-w-0 flex-1" aria-live="polite">
          <p className="text-sm font-semibold">
            {total === 0 ? "Nenhum canto ainda" : `${total} ${total === 1 ? "canto" : "cantos"}`}
          </p>
          <p className="text-xs text-muted-foreground">
            {preenchidos} de {momentos} {momentos === 1 ? "momento" : "momentos"}
          </p>
        </div>
        <Button type="button" size="lg" className="px-5" onClick={aoRevisar} disabled={total === 0}>
          Revisar e gerar
          <ChevronRight />
        </Button>
      </div>
    </div>
  );
}
