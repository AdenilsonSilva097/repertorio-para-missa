"use client";

import type { ReactNode } from "react";
import type { Song } from "chordsheetjs";
import { linhasDaCifra, partesDoRotulo } from "@/lib/cifra-linhas";
import { MARCA_NO_COMECO, MARCA_NO_FIM } from "@/lib/cifras";
import { cn } from "@/lib/utils";

/** A marca destacada: o número da estrofe ("1.") ou o "R." do refrão. */
function Marca({ marca }: { marca: string }) {
  const refrao = !/^\d/.test(marca);
  return (
    <abbr
      data-marca={refrao ? "refrao" : "estrofe"}
      title={refrao ? "Refrão" : undefined}
      className="font-bold text-primary no-underline print:text-black"
    >
      {marca}
    </abbr>
  );
}

/**
 * O texto com as marcas dos livros de canto destacadas (como no Cantate): no começo da linha, o número da
 * estrofe ou o "R." antes do refrão; no fim (ou sozinho na linha), o "R." de "volta o refrão".
 */
function comMarcas(texto: string, { comeco = true, fim = true } = {}): ReactNode {
  let resto = texto;
  const noComeco = comeco ? MARCA_NO_COMECO.exec(resto) : null;
  if (noComeco) resto = resto.slice(noComeco[0].length);
  const noFim = fim ? MARCA_NO_FIM.exec(resto) : null;
  if (noFim) resto = resto.slice(0, noFim.index);
  if (!noComeco && !noFim) return texto;
  return (
    <>
      {noComeco && (
        <>
          {noComeco[1]}
          <Marca marca={noComeco[2]} />
        </>
      )}
      {resto}
      {noFim && (
        <>
          {noFim[1]}
          <Marca marca={noFim[2]} />
          {noFim[3]}
        </>
      )}
    </>
  );
}

/**
 * Desenha a cifra digitada: no modo "cifra", cada acorde fica sobre a sílaba em que entra e a linha quebra
 * sem desalinhar; no modo "letra", só o texto. O refrão fica destacado com uma barra à esquerda, e as
 * marcas dos livros de canto ("1.", "R.") em negrito.
 */
export function Cifra({
  musica,
  modo = "cifra",
  rotulos = true,
  className,
}: {
  musica: Song;
  modo?: "cifra" | "letra";
  /** Os rótulos das seções ("REFRÃO"); a prévia da letra os deixa de fora (cada linha conta). */
  rotulos?: boolean;
  className?: string;
}) {
  const linhas = linhasDaCifra(musica, modo).filter((l) => rotulos || l.tipo !== "rotulo");
  // O número de cada linha de letra ou de acordes (`data-linha`, de 1 em diante): a tela cheia da cifra acha
  // por ele, na prévia, a linha em que o cursor estava no texto (e o contrário).
  const numeros: number[] = [];
  let n = 0;
  for (const l of linhas) numeros.push(l.tipo === "letra" || l.tipo === "acordes" ? ++n : 0);
  return (
    <div className={cn("text-base leading-snug", className)}>
      {linhas.map((linha, i) => {
        if (linha.tipo === "rotulo") {
          // "Versículo · Mc 1,15": a referência fica como está ("MC 1,15" não se lê como referência).
          const [principal, referencia] = partesDoRotulo(linha.texto);
          return (
            <p
              key={i}
              className="mb-1 mt-3 break-after-avoid text-xs font-bold uppercase tracking-wide text-muted-foreground first:mt-0"
            >
              {principal}
              {referencia && <span className="normal-case tracking-normal">{referencia}</span>}
            </p>
          );
        }
        if (linha.tipo === "espaco") return <div key={i} className="h-3" aria-hidden />;
        // A marca do começo no primeiro trecho com letra; a do fim no último (a linha pode acabar num
        // acorde sem letra).
        const primeiro = linha.tipo === "letra" ? -1 : linha.pares.findIndex((p) => p.letra?.trim());
        const ultimo = linha.tipo === "letra" ? -1 : linha.pares.findLastIndex((p) => p.letra?.trim());
        const conteudo =
          linha.tipo === "letra" ? (
            <p className="whitespace-pre-wrap">{comMarcas(linha.texto)}</p>
          ) : (
            // Impressa, a linha não se parte entre duas folhas (o acorde ficava numa e a sílaba na outra).
            <p className="flex break-inside-avoid flex-wrap items-end">
              {linha.pares.map((par, j) => (
                <span key={j} className="inline-flex flex-col">
                  <span className="min-h-[1.3em] pr-1 text-[0.9em] font-bold text-dourado-texto print:text-black">
                    {par.acorde || " "}
                  </span>
                  <span className="whitespace-pre">
                    {par.letra
                      ? comMarcas(par.letra, { comeco: j === primeiro, fim: j === ultimo })
                      : " "}
                  </span>
                </span>
              ))}
            </p>
          );
        return linha.refrao ? (
          <div key={i} data-linha={numeros[i]} className="border-l-[3px] border-primary/30 pl-3">
            {conteudo}
          </div>
        ) : (
          <div key={i} data-linha={numeros[i]}>
            {conteudo}
          </div>
        );
      })}
    </div>
  );
}
