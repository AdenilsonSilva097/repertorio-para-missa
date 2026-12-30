"use client";

import { useState } from "react";
import { ArrowUpDown, Check, CheckCheck, ChevronRight, Trash2 } from "lucide-react";
import { Aviso } from "@/components/aviso";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { dosAnos, type AnoLiturgico } from "@/lib/ano-liturgico";
import type { Aviso as AvisoDaMissa, ItemDoRepertorio } from "@/lib/tipos-de-missa";
import { cn } from "@/lib/utils";
import { LinhaDoCanto } from "./canto";
import type { Musica, Sugerida } from "./tipos";
import { AvisoDosAcordes, QuadroDoVersiculo, type VersiculoDaMontagem } from "./versiculo";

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
  /**
   * Os de `fora` que servem aqui em outro ano litúrgico (o salvo de outro ano): os anos de cada um. A etiqueta diz
   * "Fora das sugestões: é do Ano B".
   */
  foraPeloAno: Record<string, AnoLiturgico[]>;
  /** O ano litúrgico da montagem, quando aparece (lib/ano-liturgico.ts). */
  ano: AnoLiturgico | null;
  /**
   * Os cantos deste momento que ficaram de fora só pelo ano (servem em outro), sem os escolhidos: "Mais 2 cantos,
   * dos Anos A e B". Null sem o ano ou sem nenhum.
   */
  deOutrosAnos: { total: number; anos: AnoLiturgico[] } | null;
  /** Solenidade, festa ou memória: quantos do tempo ficaram de fora (ou estão à mostra, se pediu). */
  doTempo: number;
  mostrandoTempo: boolean;
  escolhidas: Musica[];
  avisos: AvisoDaMissa[];
  /** Os outros momentos (para mover este para depois de um deles). */
  outros: ItemDoRepertorio[];
  /** O momento seguinte (o botão "Próximo" no pé); null no último. */
  proximo: ItemDoRepertorio | null;
  /**
   * No repertório do tempo, os cantos em dois grupos: os do tempo (que dá para marcar de uma vez) e os de todas
   * as missas (um a um). Null no da missa.
   */
  grupos: { doTempo: Sugerida[]; deTodas: Sugerida[] } | null;
  /**
   * Na Aclamação, o versículo da missa (migração 020): o quadro em cima dos cantos e o aviso dos acordes embaixo do
   * escolhido. Null nos outros momentos, no repertório do tempo e sem música cujo versículo vem da missa.
   */
  versiculo: VersiculoDaMontagem | null;
};

export type AcoesDoMomento = {
  /** Marca ou desmarca; marcar a música com observação ainda não lida pede a confirmação antes. */
  alternarCanto: (itemId: string, musicaId: string) => void;
  /**
   * "Marcar as 3" do repertório do tempo: marca as que faltam (as observações ainda não lidas numa confirmação
   * só, antes) ou, com todas marcadas, desmarca só elas.
   */
  alternarVarios: (itemId: string, musicaIds: string[]) => void;
  /** Abre o momento (o "Próximo"). */
  abrir: (itemId: string) => void;
  /** O ícone da observação: abre o texto e, se a música não foi escolhida, deixa escolher dali. */
  verObservacao: (itemId: string, musica: Musica) => void;
  alternarTempo: (itemId: string) => void;
  mover: (itemId: string, para: number) => void;
  remover: (itemId: string) => void;
  /** O tom do canto (o escolhido no momento ou o original da música). */
  tomDe: (itemId: string, m: Musica) => string | null;
};

/**
 * A linha do momento: a marca (na cor litúrgica, quando já tem canto), o nome e o que foi escolhido (com dois ou
 * mais, a conta antes dos títulos: "5 escolhidos · Eis que de longe, ..."; a linha corta o resto).
 * No celular é uma linha da lista dos momentos, com a seta: abre o passo do momento. No computador (`coluna`),
 * escolhe o momento da coluna da direita (`atual`: o que está nela).
 */
export function CabecalhoDoMomento({
  dados,
  atual = false,
  coluna = false,
  aoClicar,
}: {
  dados: DadosDoMomento;
  atual?: boolean;
  coluna?: boolean;
  aoClicar: () => void;
}) {
  const { item, escolhidas, cantos, ano, deOutrosAnos } = dados;
  const feito = escolhidas.length > 0;
  return (
    <button
      type="button"
      onClick={aoClicar}
      aria-current={coluna && atual ? "step" : undefined}
      className={cn(
        "flex w-full items-center gap-3 text-left",
        coluna ? "min-h-12 px-3 py-2" : "min-h-14 px-4 py-2.5 transition-colors hover:bg-accent/50"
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
            ? `${escolhidas.length > 1 ? `${escolhidas.length} escolhidos · ` : ""}${escolhidas.map((m) => m.titulo).join(", ")}`
            : cantos.length === 0
              ? deOutrosAnos && ano
                ? `Nenhum canto no Ano ${ano}`
                : "Nenhum canto cadastrado"
              : `${cantos.length} ${cantos.length === 1 ? "canto" : "cantos"}`}
        </span>
      </span>
      {!coluna && <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />}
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

/** "Do Advento", "Da Quaresma", "Do Tempo Pascal": o título do grupo das músicas do tempo. */
const doTempoDe = (tempo: string) => (tempo === "Quaresma" ? "Da Quaresma" : `Do ${tempo}`);

/**
 * Os cantos do momento e, no pé, mover ou remover o momento. Sem avanço automático: o momento só muda quando se
 * pede, e dá para escolher mais de um canto. No computador (`comProximo`), o "Próximo" fica depois dos cantos; no
 * celular, ele está na barra de baixo do passo.
 *
 * No repertório do tempo, os cantos vêm em dois grupos: os do tempo, com "Marcar as 3" (o folheto do tempo
 * costuma levar todos), e os de todas as missas, que se escolhem um a um (marcar todas encheria o folheto do
 * Advento de músicas que não são dele).
 */
export function CantosDoMomento({
  dados,
  tempo,
  acoes,
  comProximo = false,
}: {
  dados: DadosDoMomento;
  /** O tempo das músicas (para o aviso das que ficaram de fora e o título do grupo do tempo). */
  tempo: string | null;
  acoes: AcoesDoMomento;
  comProximo?: boolean;
}) {
  const { item, cantos, fora, doTempo, mostrandoTempo, outros, posicao, proximo, grupos, ano, deOutrosAnos, versiculo } =
    dados;
  const [arrumando, setArrumando] = useState(false);

  /* Na Aclamação, a cifra abre com o versículo, e o escolhido diz se faltam os acordes dele no versículo. */
  const doVersiculo = (m: Musica) => ({
    versiculo: versiculo?.atual?.id ?? null,
    children: versiculo && item.musicas.includes(m.id) ? <AvisoDosAcordes v={versiculo} musica={m} /> : null,
  });

  const linha = (m: Sugerida) => (
    <LinhaDoCanto
      key={m.id}
      musica={m}
      escolhida={item.musicas.includes(m.id)}
      tom={acoes.tomDe(item.id, m)}
      aoAlternar={() => acoes.alternarCanto(item.id, m.id)}
      aoVerObservacao={() => acoes.verObservacao(item.id, m)}
      {...doVersiculo(m)}
    />
  );

  /* O título do grupo e, no do tempo com dois ou mais, "Marcar as 3" (ou, com todas marcadas, "Desmarcar as 3"). */
  const grupo = (titulo: string, lista: Sugerida[], comBotao: boolean) => {
    if (lista.length === 0) return null;
    const ids = lista.map((m) => m.id);
    const todas = ids.every((id) => item.musicas.includes(id));
    return (
      <section aria-label={titulo} className="space-y-2 pt-1">
        <div className="flex min-h-11 items-center justify-between gap-2 pl-1">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {titulo} · {lista.length}
          </h3>
          {comBotao && lista.length > 1 && (
            <Button
              type="button"
              variant="outline"
              className="h-11 shrink-0 px-3"
              onClick={() => acoes.alternarVarios(item.id, ids)}
            >
              {!todas && <CheckCheck />}
              {todas ? `Desmarcar as ${lista.length}` : `Marcar as ${lista.length}`}
            </Button>
          )}
        </div>
        {lista.map(linha)}
      </section>
    );
  };

  return (
    <div className="space-y-2">
      {/* Na Aclamação, o versículo da missa: um só para o momento (é da missa, não da música). */}
      {versiculo && <QuadroDoVersiculo v={versiculo} />}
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
          tom={acoes.tomDe(item.id, m)}
          fora={
            dados.foraPeloAno[m.id]
              ? `Fora das sugestões: é ${dosAnos(dados.foraPeloAno[m.id])}`
              : dados.etiquetaDeFora
          }
          aoAlternar={() => acoes.alternarCanto(item.id, m.id)}
          aoVerObservacao={() => acoes.verObservacao(item.id, m)}
          {...doVersiculo(m)}
        />
      ))}
      {cantos.length === 0 && fora.length === 0 && (
        <p className="rounded-xl border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
          {deOutrosAnos && ano
            ? `Nenhuma música deste momento no Ano ${ano}.`
            : "Nenhuma música cadastrada para este momento."}
        </p>
      )}
      {grupos ? (
        <>
          {grupo(tempo ? doTempoDe(tempo) : "Do tempo", grupos.doTempo, true)}
          {grupo("De todas as missas", grupos.deTodas, false)}
        </>
      ) : (
        cantos.map(linha)
      )}

      {/* Os que só servem em outro ano: some deles sem explicação, e ninguém acharia que o Salmo do Ano A sumiu. */}
      {deOutrosAnos && (
        <p className="rounded-xl border border-dashed px-3 py-2.5 text-xs text-muted-foreground">
          Mais {deOutrosAnos.total} {deOutrosAnos.total === 1 ? "canto" : "cantos"}, {dosAnos(deOutrosAnos.anos)}. Para{" "}
          {deOutrosAnos.total === 1 ? "vê-lo" : "vê-los"}, troque o ano no cartão da missa.
        </p>
      )}

      {comProximo && proximo && (
        <Button
          type="button"
          variant="outline"
          className="mt-1 h-11 w-full"
          onClick={() => acoes.abrir(proximo.id)}
        >
          <span className="truncate">
            Próximo: <span className="font-semibold">{proximo.rotulo}</span>
          </span>
          <ChevronRight />
        </Button>
      )}

      {arrumando ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/50 p-2">
          {outros.length > 0 && (
            <Select value={String(posicao)} onValueChange={(v) => acoes.mover(item.id, Number(v))}>
              <SelectTrigger className="h-11 min-w-40 flex-1 text-sm" aria-label={`Posição de ${item.rotulo}`}>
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
            className="h-11 text-destructive hover:text-destructive"
            onClick={() => acoes.remover(item.id)}
          >
            <Trash2 />
            Remover
          </Button>
          <Button type="button" variant="ghost" className="h-11" onClick={() => setArrumando(false)}>
            Pronto
          </Button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setArrumando(true)}
          className="inline-flex h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <ArrowUpDown className="h-3.5 w-3.5" />
          Mover ou remover o momento
        </button>
      )}
    </div>
  );
}
