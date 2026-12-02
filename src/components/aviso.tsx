"use client";

import type { ReactNode } from "react";
import { CircleAlert, CircleCheck, TriangleAlert, X } from "lucide-react";
import { cn } from "@/lib/utils";

/** A mensagem de retorno das telas: sucesso, erro ou um alerta que não impede de seguir. */
export type Mensagem = { tipo: "sucesso" | "erro" | "alerta"; texto: string };

const ESTILO: Record<Mensagem["tipo"], string> = {
  sucesso:
    "border-green-200 bg-green-50 text-green-800 dark:border-green-800 dark:bg-green-950/40 dark:text-green-300",
  erro: "border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300",
  alerta:
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
};

const ICONE = { sucesso: CircleCheck, erro: CircleAlert, alerta: TriangleAlert };

const CHAVE_DO_RECADO = "repertorio-recado";

/** Deixa uma mensagem para a próxima tela ("Música salva", depois de voltar à lista). */
export function deixarRecado(mensagem: Mensagem) {
  try {
    sessionStorage.setItem(CHAVE_DO_RECADO, JSON.stringify(mensagem));
  } catch {
    // Sem armazenamento: a próxima tela só não mostra o recado.
  }
}

/** Pega (e apaga) a mensagem que a tela anterior deixou. */
export function pegarRecado(): Mensagem | null {
  try {
    const valor = sessionStorage.getItem(CHAVE_DO_RECADO);
    sessionStorage.removeItem(CHAVE_DO_RECADO);
    return valor ? (JSON.parse(valor) as Mensagem) : null;
  } catch {
    return null;
  }
}

/**
 * A mensagem de sucesso, erro ou alerta (o bloco que antes cada tela copiava). `children` entra depois do
 * texto (um botão de "Remover", por exemplo); `aoFechar` mostra o X.
 */
export function Aviso({
  mensagem,
  aoFechar,
  className,
  children,
}: {
  mensagem: Mensagem | null;
  aoFechar?: () => void;
  className?: string;
  children?: ReactNode;
}) {
  if (!mensagem) return null;
  const Icone = ICONE[mensagem.tipo];
  return (
    <div
      role={mensagem.tipo === "erro" ? "alert" : "status"}
      className={cn("flex items-start gap-2.5 rounded-lg border p-3 text-sm", ESTILO[mensagem.tipo], className)}
    >
      <Icone className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        {mensagem.texto}
        {children}
      </div>
      {aoFechar && (
        <button
          type="button"
          onClick={aoFechar}
          aria-label="Fechar a mensagem"
          className="-m-1 rounded-md p-1 opacity-70 transition-opacity hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
