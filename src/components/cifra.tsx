"use client";

import type { Song } from "chordsheetjs";
import { linhasDaCifra } from "@/lib/cifra-linhas";
import { cn } from "@/lib/utils";

/**
 * Desenha a cifra digitada: no modo "cifra", cada acorde fica sobre a sílaba em que entra e a linha quebra
 * sem desalinhar; no modo "letra", só o texto. O refrão fica destacado com uma barra à esquerda.
 */
export function Cifra({
  musica,
  modo = "cifra",
  className,
}: {
  musica: Song;
  modo?: "cifra" | "letra";
  className?: string;
}) {
  const linhas = linhasDaCifra(musica, modo);
  return (
    <div className={cn("text-base leading-snug", className)}>
      {linhas.map((linha, i) => {
        if (linha.tipo === "rotulo")
          return (
            <p
              key={i}
              className="mb-1 mt-3 break-after-avoid text-xs font-bold uppercase tracking-wide text-muted-foreground first:mt-0"
            >
              {linha.texto}
            </p>
          );
        if (linha.tipo === "espaco") return <div key={i} className="h-3" aria-hidden />;
        const conteudo =
          linha.tipo === "letra" ? (
            <p className="whitespace-pre-wrap">{linha.texto}</p>
          ) : (
            // Impressa, a linha não se parte entre duas folhas (o acorde ficava numa e a sílaba na outra).
            <p className="flex break-inside-avoid flex-wrap items-end">
              {linha.pares.map((par, j) => (
                <span key={j} className="inline-flex flex-col">
                  <span className="min-h-[1.3em] pr-1 text-[0.9em] font-bold text-blue-700 dark:text-blue-400 print:text-black">
                    {par.acorde || " "}
                  </span>
                  <span className="whitespace-pre">{par.letra || " "}</span>
                </span>
              ))}
            </p>
          );
        return linha.refrao ? (
          <div key={i} className="border-l-[3px] border-primary/30 pl-3">
            {conteudo}
          </div>
        ) : (
          <div key={i}>{conteudo}</div>
        );
      })}
    </div>
  );
}
