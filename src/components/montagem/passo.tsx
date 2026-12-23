"use client";

import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ItemDoRepertorio } from "@/lib/tipos-de-missa";
import { cn } from "@/lib/utils";
import { AvisosDoMomento, CantosDoMomento, type AcoesDoMomento, type DadosDoMomento } from "./momento";

/**
 * O passo do Montar no celular (a C de `docs/proposta-montar-passo-a-passo.html`): um momento por tela, sem as
 * abas. No alto, a seta que volta à lista dos momentos, a missa com "3 de 11", o nome do momento e a faixa de
 * progresso (os momentos com canto na cor litúrgica; o atual, contornado; só informa, não se toca). Os cantos
 * são os de sempre (`CantosDoMomento`). Embaixo, fixos, "Anterior" e "Próximo" com o nome do momento; no
 * primeiro, só o "Próximo"; no último, "Revisar e gerar".
 *
 * O "voltar" do celular volta à lista de qualquer momento: "Anterior" e "Próximo" trocam o momento sem pôr
 * entradas na história (a montagem cuida disso).
 */
export function PassoDoMomento({
  dados,
  itens,
  contexto,
  tempo,
  acoes,
  totalDeCantos,
  aoVoltar,
  aoAnterior,
  aoProximo,
  aoRevisar,
}: {
  dados: DadosDoMomento;
  /** Todos os momentos, na ordem (a faixa de progresso e o anterior). */
  itens: ItemDoRepertorio[];
  /** A missa ou o tempo ("2º Domingo do Advento", "Tempo do Advento"). */
  contexto: string;
  tempo: string | null;
  acoes: AcoesDoMomento;
  /** Os cantos escolhidos em todo o repertório (sem nenhum, não há o que revisar). */
  totalDeCantos: number;
  aoVoltar: () => void;
  aoAnterior: () => void;
  aoProximo: () => void;
  aoRevisar: () => void;
}) {
  const { item, posicao, proximo, escolhidas } = dados;
  const anterior = itens[posicao - 1] ?? null;
  const n = escolhidas.length;

  return (
    <>
      <header className="sticky top-[var(--altura-aviso)] z-30 -mx-4 mb-3 border-b bg-background/95 px-4 pb-3 pt-1.5 backdrop-blur supports-[backdrop-filter]:bg-background/80 print:hidden sm:static sm:mx-0 sm:mb-5 sm:border-0 sm:bg-transparent sm:px-0 sm:pt-0 sm:backdrop-blur-none">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={aoVoltar}
            aria-label="Todos os momentos"
            title="Todos os momentos"
            className="-ml-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs text-muted-foreground">
              {contexto} · {posicao + 1} de {itens.length}
            </p>
            <h1 className="truncate font-serif text-xl font-semibold leading-tight tracking-tight sm:text-[1.75rem]">
              {item.rotulo}
            </h1>
          </div>
        </div>
        <div aria-hidden className="mt-2.5 flex gap-[3px]">
          {itens.map((i, k) => (
            <span
              key={i.id}
              className={cn(
                "h-1.5 flex-1 rounded-full",
                i.musicas.length > 0 ? "bg-liturgica" : "bg-border",
                k === posicao && "ring-[1.5px] ring-primary ring-offset-2 ring-offset-background"
              )}
            />
          ))}
        </div>
      </header>

      <p className="mb-2 px-1 text-xs text-muted-foreground" aria-live="polite">
        {n === 0 ? "Nenhum canto escolhido ainda" : `${n} ${n === 1 ? "escolhido" : "escolhidos"}`}
      </p>
      <AvisosDoMomento dados={dados} acoes={acoes} className="mb-3" />
      <CantosDoMomento key={item.id} dados={dados} tempo={tempo} acoes={acoes} />

      <nav
        aria-label="Momentos"
        className="fixed inset-x-0 bottom-[var(--altura-abas)] z-30 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-background/85 print:hidden"
      >
        <div className={cn("mx-auto grid max-w-lg gap-2 px-4 py-3", anterior ? "grid-cols-2" : "grid-cols-1")}>
          {anterior && (
            <Button type="button" variant="outline" className="h-[52px] min-w-0 gap-1.5 px-3" onClick={aoAnterior}>
              <ChevronLeft />
              <Rotulo de="Anterior" nome={anterior.rotulo} alinhar="esquerda" />
            </Button>
          )}
          {proximo ? (
            <Button type="button" className="h-[52px] min-w-0 gap-1.5 px-3" onClick={aoProximo}>
              <Rotulo de="Próximo" nome={proximo.rotulo} alinhar={anterior ? "direita" : "centro"} />
              <ChevronRight />
            </Button>
          ) : (
            <Button
              type="button"
              className="h-[52px] min-w-0 gap-1.5 px-3"
              onClick={aoRevisar}
              disabled={totalDeCantos === 0}
            >
              <Rotulo de="Pronto" nome="Revisar e gerar" alinhar={anterior ? "direita" : "centro"} />
              <ChevronRight />
            </Button>
          )}
        </div>
      </nav>
    </>
  );
}

/** As duas linhas do botão: "Próximo" pequeno em cima, o nome do momento embaixo. */
function Rotulo({ de, nome, alinhar }: { de: string; nome: string; alinhar: "esquerda" | "direita" | "centro" }) {
  return (
    <span
      className={cn(
        "flex min-w-0 flex-1 flex-col leading-tight",
        alinhar === "esquerda" ? "text-left" : alinhar === "direita" ? "text-right" : "text-center"
      )}
    >
      <span className="text-[11px] font-medium opacity-75">{de}</span>
      <span className="truncate">{nome}</span>
    </span>
  );
}
