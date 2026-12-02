"use client";

import Link from "next/link";
import { Check, CirclePlay, FileMusic, Music2 } from "lucide-react";
import { lerFontes, rotuloDaFonte } from "@/lib/fontes";
import { cn } from "@/lib/utils";
import type { Sugerida } from "./tipos";

const botaoPequeno =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border bg-card px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [&_svg]:h-3.5 [&_svg]:w-3.5";

/**
 * Um canto do momento. Tocar no canto marca e desmarca; embaixo, só o que a música tem, com texto: ouvir
 * (YouTube), a cifra (a digitada, no tom escolhido, ou o PDF) e a partitura. Tudo abre em outra aba, para
 * não perder a montagem.
 */
export function LinhaDoCanto({
  musica,
  escolhida,
  tom,
  aoAlternar,
}: {
  musica: Sugerida;
  escolhida: boolean;
  /** Tom da cifra digitada no repertório (o escolhido ou o original). */
  tom: string | null;
  aoAlternar: () => void;
}) {
  const fontes = lerFontes(musica.fontes).map(rotuloDaFonte);
  const autores = [
    musica.autor_letra && `L: ${musica.autor_letra}`,
    musica.autor_melodia && `M: ${musica.autor_melodia}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const temLinks = Boolean(
    musica.youtube_url || musica.tem_cifra || musica.cifra_pdf_url || musica.partitura_pdf_url
  );

  return (
    <div
      className={cn(
        "rounded-xl border transition-colors",
        escolhida ? "border-liturgica/70 bg-liturgica/[0.07]" : "bg-background hover:bg-accent/40"
      )}
    >
      <button
        type="button"
        aria-pressed={escolhida}
        onClick={aoAlternar}
        className={cn("flex w-full items-start gap-3 px-3 pt-3 text-left", temLinks ? "pb-2" : "pb-3")}
      >
        <span
          aria-hidden
          className={cn(
            "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors",
            escolhida ? "border-liturgica bg-liturgica text-background" : "border-muted-foreground/50"
          )}
        >
          {escolhida && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium leading-snug">{musica.titulo}</span>
          {autores && <span className="block truncate text-xs text-muted-foreground">{autores}</span>}
          {fontes.length > 0 && (
            <span className="block truncate text-xs text-muted-foreground">{fontes.join(" · ")}</span>
          )}
          {musica.encaixe.motivo && (
            <span className="mt-1 inline-flex whitespace-nowrap rounded-full bg-dourado-suave px-2 py-0.5 text-[11px] font-semibold text-dourado-texto">
              {musica.encaixe.motivo}
            </span>
          )}
        </span>
      </button>
      {temLinks && (
        <div className="flex flex-wrap gap-1.5 pb-3 pl-11 pr-3">
          {musica.youtube_url && (
            <a
              href={musica.youtube_url}
              target="_blank"
              rel="noopener noreferrer"
              className={botaoPequeno}
              title={`Ouvir "${musica.titulo}" no YouTube`}
            >
              <CirclePlay />
              Ouvir
            </a>
          )}
          {musica.tem_cifra ? (
            <Link
              href={`/cifra/${musica.id}${tom ? `?tom=${encodeURIComponent(tom)}` : ""}`}
              target="_blank"
              className={botaoPequeno}
              title={tom ? `Cifra em texto, no tom ${tom}` : "Cifra em texto"}
            >
              <Music2 />
              Cifra{tom ? ` · ${tom}` : ""}
            </Link>
          ) : (
            musica.cifra_pdf_url && (
              <a
                href={musica.cifra_pdf_url}
                target="_blank"
                rel="noopener noreferrer"
                className={botaoPequeno}
                title="Cifra em PDF"
              >
                <Music2 />
                Cifra
              </a>
            )
          )}
          {musica.partitura_pdf_url && (
            <a
              href={musica.partitura_pdf_url}
              target="_blank"
              rel="noopener noreferrer"
              className={botaoPequeno}
              title="Partitura em PDF"
            >
              <FileMusic />
              Partitura
            </a>
          )}
        </div>
      )}
    </div>
  );
}
