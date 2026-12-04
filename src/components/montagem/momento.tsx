"use client";

import { useState } from "react";
import { ArrowUpDown, Check, ChevronDown, Trash2 } from "lucide-react";
import { Aviso } from "@/components/aviso";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Aviso as AvisoDaMissa, ItemDoRepertorio } from "@/lib/tipos-de-missa";
import { cn } from "@/lib/utils";
import { LinhaDoCanto } from "./canto";
import type { Musica, Sugerida } from "./tipos";

/** O que a tela sabe de um momento do repertório (calculado na montagem). */
export type DadosDoMomento = {
  item: ItemDoRepertorio;
  /** Posição do momento no repertório. */
  posicao: number;
  /** Os cantos que servem nele, do mais próprio ao mais geral. */
  cantos: Sugerida[];
  /**
   * Os escolhidos que não servem nele (de um repertório salvo, ou depois de trocar o tempo), e os que foram
   * desmarcados depois: ficam no alto, com a etiqueta, até a montagem acabar (dá para voltar atrás).
   */
  fora: Musica[];
  /** A etiqueta deles: "Fora das sugestões desta missa" (ou "deste tempo", no repertório do tempo). */
  etiquetaDeFora: string;
  /** Solenidade, festa ou memória: quantos do tempo ficaram de fora (ou estão à mostra, se pediu). */
  doTempo: number;
  mostrandoTempo: boolean;
  escolhidas: Musica[];
  avisos: AvisoDaMissa[];
  /** Os outros momentos (para mover este para depois de um deles). */
  outros: ItemDoRepertorio[];
};

export type AcoesDoMomento = {
  /** Marca ou desmarca; marcar a música com observação ainda não lida pede a confirmação antes. */
  alternarCanto: (itemId: string, musicaId: string) => void;
  /** O ícone da observação: abre o texto e, se a música não foi escolhida, deixa escolher dali. */
  verObservacao: (itemId: string, musica: Musica) => void;
  alternarTempo: (itemId: string) => void;
  mover: (itemId: string, para: number) => void;
  remover: (itemId: string) => void;
  tomDe: (m: Musica) => string | null;
};

/**
 * A linha do momento: a marca (na cor litúrgica, quando já tem canto), o nome e o que foi escolhido.
 * No celular abre e fecha o momento; no computador (`lista`), escolhe o momento da coluna da direita.
 */
export function CabecalhoDoMomento({
  dados,
  aberto,
  lista = false,
  aoClicar,
}: {
  dados: DadosDoMomento;
  aberto: boolean;
  lista?: boolean;
  aoClicar: () => void;
}) {
  const { item, escolhidas, cantos } = dados;
  const feito = escolhidas.length > 0;
  return (
    <button
      type="button"
      onClick={aoClicar}
      aria-expanded={lista ? undefined : aberto}
      aria-current={lista && aberto ? "step" : undefined}
      className={cn(
        "flex w-full items-center gap-3 text-left",
        lista ? "min-h-12 px-3 py-2" : "min-h-14 px-4 py-2.5"
      )}
    >
      <span
        aria-hidden
        className={cn(
          "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
          feito ? "border-liturgica bg-liturgica text-background" : "border-border"
        )}
      >
        {feito && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{item.rotulo}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {feito
            ? escolhidas.map((m) => m.titulo).join(", ")
            : cantos.length === 0
              ? "Nenhum canto cadastrado"
              : `${cantos.length} ${cantos.length === 1 ? "canto" : "cantos"}`}
        </span>
      </span>
      {!lista && (
        <ChevronDown
          aria-hidden
          className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", aberto && "rotate-180")}
        />
      )}
    </button>
  );
}

/** Avisos do tempo litúrgico no momento (Glória no Advento, "Aleluia" na Quaresma), com o "Remover". */
export function AvisosDoMomento({
  dados,
  acoes,
  className,
}: {
  dados: DadosDoMomento;
  acoes: AcoesDoMomento;
  className?: string;
}) {
  if (dados.avisos.length === 0) return null;
  return (
    <div className={cn("space-y-2", className)}>
      {dados.avisos.map((a) => (
        <Aviso key={a.texto} mensagem={{ tipo: "alerta", texto: a.texto }} className="p-2.5 text-xs">
          {a.remover && (
            <>
              {" "}
              <button
                type="button"
                className="font-semibold underline underline-offset-2"
                onClick={() => acoes.remover(dados.item.id)}
              >
                Remover o {dados.item.rotulo}
              </button>
            </>
          )}
        </Aviso>
      ))}
    </div>
  );
}

/** Os cantos do momento e, no pé, mover ou remover o momento. */
export function CantosDoMomento({
  dados,
  tempo,
  acoes,
}: {
  dados: DadosDoMomento;
  /** O tempo das músicas (para o aviso das que ficaram de fora). */
  tempo: string | null;
  acoes: AcoesDoMomento;
}) {
  const { item, cantos, fora, doTempo, mostrandoTempo, outros, posicao } = dados;
  const [arrumando, setArrumando] = useState(false);

  return (
    <div className="space-y-2">
      {/* Solenidade, festa ou memória: as do tempo, só se pedir */}
      {doTempo > 0 && (
        <p className="px-1 text-xs text-muted-foreground">
          {mostrandoTempo ? "Mostrando também" : "Nesta celebração, fora das sugestões:"}{" "}
          {doTempo === 1 ? "1 música" : `${doTempo} músicas`} do tempo ({tempo}).{" "}
          <button
            type="button"
            className="font-semibold text-foreground underline underline-offset-2"
            onClick={() => acoes.alternarTempo(item.id)}
          >
            {mostrandoTempo ? "Esconder" : "Mostrar"}
          </button>
        </p>
      )}
      {fora.map((m) => (
        <LinhaDoCanto
          key={m.id}
          musica={m}
          escolhida={item.musicas.includes(m.id)}
          tom={acoes.tomDe(m)}
          fora={dados.etiquetaDeFora}
          aoAlternar={() => acoes.alternarCanto(item.id, m.id)}
          aoVerObservacao={() => acoes.verObservacao(item.id, m)}
        />
      ))}
      {cantos.length === 0 && fora.length === 0 && (
        <p className="rounded-xl border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
          Nenhuma música cadastrada para este momento.
        </p>
      )}
      {cantos.map((m) => (
        <LinhaDoCanto
          key={m.id}
          musica={m}
          escolhida={item.musicas.includes(m.id)}
          tom={acoes.tomDe(m)}
          aoAlternar={() => acoes.alternarCanto(item.id, m.id)}
          aoVerObservacao={() => acoes.verObservacao(item.id, m)}
        />
      ))}

      {arrumando ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/50 p-2">
          {outros.length > 0 && (
            <Select value={String(posicao)} onValueChange={(v) => acoes.mover(item.id, Number(v))}>
              <SelectTrigger className="h-9 min-w-40 flex-1 text-sm" aria-label={`Posição de ${item.rotulo}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="0">No começo</SelectItem>
                {outros.map((o, k) => (
                  <SelectItem key={o.id} value={String(k + 1)}>
                    Depois de {o.rotulo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-destructive hover:text-destructive"
            onClick={() => acoes.remover(item.id)}
          >
            <Trash2 />
            Remover
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setArrumando(false)}>
            Pronto
          </Button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setArrumando(true)}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <ArrowUpDown className="h-3.5 w-3.5" />
          Mover ou remover o momento
        </button>
      )}
    </div>
  );
}

/** O momento no celular: um item do acordeão. */
export function Momento({
  dados,
  aberto,
  tempo,
  aoClicar,
  acoes,
}: {
  dados: DadosDoMomento;
  aberto: boolean;
  tempo: string | null;
  aoClicar: () => void;
  acoes: AcoesDoMomento;
}) {
  return (
    <li
      id={`momento-${dados.item.id}`}
      className={cn(
        "scroll-mt-20 overflow-hidden rounded-xl border bg-card transition-shadow",
        aberto && "shadow-sm ring-1 ring-primary/15"
      )}
    >
      <CabecalhoDoMomento dados={dados} aberto={aberto} aoClicar={aoClicar} />
      <AvisosDoMomento dados={dados} acoes={acoes} className="mx-3 mb-3" />
      {aberto && (
        <div className="px-3 pb-3">
          <CantosDoMomento dados={dados} tempo={tempo} acoes={acoes} />
        </div>
      )}
    </li>
  );
}
