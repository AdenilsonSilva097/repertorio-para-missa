"use client";

import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Tom com os botões de baixar e subir meio tom ("− G +"). */
export function SeletorDeTom({
  tom,
  aoMudar,
  compacto = false,
}: {
  tom: string;
  /** +1 sobe meio tom; −1 desce. */
  aoMudar: (delta: number) => void;
  compacto?: boolean;
}) {
  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        variant="outline"
        size="icon"
        className={compacto ? "h-8 w-8" : undefined}
        aria-label="Baixar meio tom"
        title="Baixar meio tom"
        onClick={() => aoMudar(-1)}
      >
        <Minus />
      </Button>
      <span
        role="status"
        aria-label="Tom"
        className={cn(
          "min-w-10 text-center font-bold text-blue-700 dark:text-blue-400",
          compacto ? "text-sm" : "text-lg"
        )}
      >
        {tom}
      </span>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className={compacto ? "h-8 w-8" : undefined}
        aria-label="Subir meio tom"
        title="Subir meio tom"
        onClick={() => aoMudar(1)}
      >
        <Plus />
      </Button>
    </div>
  );
}
