"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Check, CirclePlay, FileMusic, FileText, Music2 } from "lucide-react";
import { IconeDaObservacao } from "@/components/observacao";
import { lerFontes, rotuloDaFonte } from "@/lib/fontes";
import { autoresCurtos } from "@/lib/musicas";
import type { Encaixe } from "@/lib/missas";
import { cn } from "@/lib/utils";
import type { Musica } from "./tipos";

const botaoPequeno =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border bg-card px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [&_svg]:h-3.5 [&_svg]:w-3.5";

/**
 * Um canto do momento. Tocar no canto marca e desmarca; embaixo, só o que a música tem, com texto: ouvir
 * (YouTube), a cifra (a digitada, no tom escolhido, ou o PDF) e a partitura. A cifra digitada abre no
 * próprio app (outra aba sairia do app instalado) e o "voltar" volta à montagem, que fica guardada na
 * sessão; o YouTube e os PDFs abrem fora.
 *
 * Com observação (migração 015), o ícone no canto de cima, à direita, com um toque só dele, abre o texto.
 * É um atalho: quem escolhe sem ter lido vê a observação antes (a montagem pede a confirmação). Por isso o
 * ícone pode ficar sozinho, sem texto (a exceção à regra dos botões).
 *
 * `fora`: escolhida (num repertório salvo, ou antes de trocar o tempo) e não sugerida nesta missa (ou neste
 * tempo): a etiqueta cinza. Vem no alto do momento, para dar para ver e desmarcar.
 *
 * A música só com a letra (sem acordes, migração 016) tem o botão "Letra", que abre a letra no app.
 *
 * Na Aclamação, a música cujo versículo vem da missa (migração 020) abre a cifra e a letra com o versículo da
 * montagem (`versiculo`, o id, no endereço); `children` vem embaixo dos botões (o aviso dos acordes que faltam).
 */
export function LinhaDoCanto({
  musica,
  escolhida,
  tom,
  fora,
  versiculo,
  aoAlternar,
  aoVerObservacao,
  children,
}: {
  /** A sugerida (com o porquê) ou, fora das sugestões, só a música. */
  musica: Musica & { encaixe?: Encaixe };
  escolhida: boolean;
  /** Tom da cifra digitada no repertório (o escolhido ou o original). */
  tom: string | null;
  /** A etiqueta de quando ela não é sugerida aqui ("Fora das sugestões desta missa"). */
  fora?: string;
  /** O versículo da Aclamação que a cifra e a letra abrem depois do refrão. */
  versiculo?: string | null;
  aoAlternar: () => void;
  aoVerObservacao: () => void;
  children?: ReactNode;
}) {
  const fontes = lerFontes(musica.fontes).map(rotuloDaFonte);
  const autores = autoresCurtos(musica);
  const temLinks = Boolean(
    musica.youtube_url || musica.tem_letra || musica.cifra_pdf_url || musica.partitura_pdf_url
  );
  // Só a letra (sem acordes): o botão "Letra", que abre a letra no app.
  const soLetra = musica.tem_letra && !musica.tem_cifra;
  const comVersiculo = versiculo && musica.versiculo_da_missa ? `versiculo=${encodeURIComponent(versiculo)}` : "";
  const endereco = (...partes: string[]) => {
    const busca = [...partes, comVersiculo].filter(Boolean).join("&");
    return `/cifra/${musica.id}${busca ? `?${busca}` : ""}`;
  };

  return (
    <div
      className={cn(
        "rounded-xl border transition-colors",
        escolhida ? "border-liturgica/70 bg-liturgica/[0.07]" : "bg-background hover:bg-accent/40"
      )}
    >
      <div className="flex items-start">
        <button
          type="button"
          aria-pressed={escolhida}
          onClick={aoAlternar}
          // min-h-11: a música sem autor, fonte nem etiqueta (uma linha só) ficava com 39 px de toque.
          className={cn(
            "flex min-h-11 min-w-0 flex-1 items-start gap-3 px-3 pt-3 text-left",
            temLinks ? "pb-2" : "pb-3"
          )}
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
            {/* A etiqueta do porquê; a das de todas as missas (no repertório do tempo), em cinza. */}
            {musica.encaixe?.motivo && (
              <span
                className={cn(
                  "mt-1 inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold",
                  musica.encaixe.nivel === 6
                    ? "border bg-muted text-muted-foreground"
                    : "bg-dourado-suave text-dourado-texto"
                )}
              >
                {musica.encaixe.motivo}
              </span>
            )}
            {fora && (
              <span className="mt-1 inline-flex whitespace-nowrap rounded-full border bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                {fora}
              </span>
            )}
          </span>
        </button>
        {/* O ícone da observação: um toque só dele, de 44 px (o círculo dourado é menor). */}
        {musica.observacao && (
          <button
            type="button"
            onClick={aoVerObservacao}
            aria-label={`Observação de "${musica.titulo}"`}
            title="Ver a observação"
            className="group mr-0.5 mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-dourado-texto"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-dourado-suave transition-colors group-hover:bg-dourado/25">
              <IconeDaObservacao aria-hidden className="h-4 w-4" />
            </span>
          </button>
        )}
      </div>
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
          {soLetra && (
            <Link href={endereco("modo=letra")} className={botaoPequeno} title="A letra, no app">
              <FileText />
              Letra
            </Link>
          )}
          {musica.tem_cifra ? (
            <Link
              href={endereco(tom ? `tom=${encodeURIComponent(tom)}` : "")}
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
      {children}
    </div>
  );
}
