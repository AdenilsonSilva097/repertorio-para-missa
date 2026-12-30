"use client";

import { Globe, LockKeyhole, UsersRound } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Quem vê o repertório (023): só o dono, com quem ele compartilhar, ou todos (qualquer pessoa que entrar no app). No
 * "Revisar e gerar", ao salvar um novo ("Só eu"); na folha do "Compartilhar" (`comPessoas`), "Quem eu escolher".
 */
export function QuemVe({
  paraTodos,
  aoMudar,
  comPessoas = false,
  desabilitado = false,
  className,
}: {
  paraTodos: boolean;
  aoMudar: (paraTodos: boolean) => void;
  comPessoas?: boolean;
  desabilitado?: boolean;
  className?: string;
}) {
  const opcoes = [
    comPessoas
      ? { valor: false, rotulo: "Quem eu escolher", icone: UsersRound }
      : { valor: false, rotulo: "Só eu", icone: LockKeyhole },
    { valor: true, rotulo: "Todos", icone: Globe },
  ];
  return (
    <div className={className}>
      <div role="group" aria-label="Quem vê" className="flex overflow-hidden rounded-lg border bg-background">
        {opcoes.map(({ valor, rotulo, icone: Icone }) => {
          const ativo = paraTodos === valor;
          return (
            <button
              key={rotulo}
              type="button"
              aria-pressed={ativo}
              disabled={desabilitado}
              onClick={() => !ativo && aoMudar(valor)}
              className={cn(
                "flex min-h-11 flex-1 items-center justify-center gap-2 px-2 text-sm font-medium leading-tight transition-colors disabled:opacity-60 [&+&]:border-l",
                ativo ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
              )}
            >
              <Icone className="h-4 w-4 shrink-0" aria-hidden />
              {rotulo}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 px-0.5 text-xs text-muted-foreground">
        {paraTodos
          ? "Qualquer pessoa que entrar no app vê. Só você altera e exclui."
          : comPessoas
            ? "Só você e as pessoas com quem compartilhar."
            : "Só você vê. Depois de salvar, dá para compartilhar com quem quiser."}
      </p>
    </div>
  );
}
