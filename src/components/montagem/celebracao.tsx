"use client";

import { CalendarSearch, RotateCcw } from "lucide-react";
import { MenuDeAcoes } from "@/components/menu-acoes";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { grauEComunsDa } from "@/lib/catalogo";
import { rotuloNoSeletor, type MissaDoCadastro } from "@/lib/missas";
import { TIPOS_DE_MISSA, type TipoDeMissa } from "@/lib/tipos-de-missa";

/** O que vem antes do nome: o tempo e, nos santos, a data ("Advento · 30/11"). */
function sobreDaMissa(missa: MissaDoCadastro, tempo: string | null): string {
  const rotulo = rotuloNoSeletor(missa);
  const data = rotulo !== missa.nome ? rotulo.split(" · ")[0] : null;
  const onde = tempo ?? (missa.chave?.startsWith("sacramento:") ? "Sacramento" : "Celebração");
  return [onde, data].filter(Boolean).join(" · ");
}

/**
 * A missa escolhida, no alto da montagem: a faixa na cor litúrgica (o `data-cor` vem de quem usa), o
 * nome, o tipo de missa (que define os momentos), o "Trocar", que abre a janela das missas, e, no ⋮,
 * "Começar de novo" (longe do que se toca sempre: apaga a montagem).
 */
export function CartaoDaCelebracao({
  missa,
  tempo,
  tipo,
  semTempo,
  aoTrocarTipo,
  aoTrocarMissa,
  aoComecarDeNovo,
}: {
  missa: MissaDoCadastro;
  /** O tempo das músicas (o escolhido ou o principal da missa). */
  tempo: string | null;
  tipo: TipoDeMissa;
  /** Sacramento sem tempo escolhido: não há músicas do tempo para sugerir. */
  semTempo: boolean;
  aoTrocarTipo: (tipo: TipoDeMissa) => void;
  aoTrocarMissa: () => void;
  aoComecarDeNovo: () => void;
}) {
  const grau = missa.chave ? grauEComunsDa(missa.chave) : "";
  return (
    <section aria-label="Missa escolhida" className="relative rounded-2xl border bg-card py-3.5 pl-5 pr-3">
      {/* A faixa, cortada pelos cantos arredondados; o cartão não corta nada, senão cortava o menu ⋮. */}
      <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
        <span className="absolute inset-y-0 left-0 w-1.5 bg-liturgica" />
      </span>
      <div className="flex items-center gap-1">
        <p className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-liturgica" />
          <span className="truncate">{sobreDaMissa(missa, tempo)}</span>
        </p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-my-1 h-8 px-2.5 font-semibold text-primary"
          onClick={aoTrocarMissa}
        >
          Trocar
        </Button>
        <div className="-my-2 -mr-1.5">
          <MenuDeAcoes
            rotulo="Mais ações da montagem"
            acoes={[{ rotulo: "Começar de novo", icone: <RotateCcw />, aoEscolher: aoComecarDeNovo, perigo: true }]}
          />
        </div>
      </div>
      <h2 className="mt-0.5 pr-2 font-serif text-xl font-semibold leading-snug">{missa.nome}</h2>
      {/* O que a missa é (o grau e o Comum), embaixo do nome; o tipo de missa, que se escolhe, por último. */}
      {grau && <p className="mt-0.5 pr-2 text-sm text-muted-foreground">{grau}</p>}
      <div className="mt-3">
        <Select value={tipo} onValueChange={(v) => aoTrocarTipo(v as TipoDeMissa)}>
          <SelectTrigger aria-label="Tipo de missa" className="h-9 w-auto max-w-full gap-2 rounded-full px-3.5">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TIPOS_DE_MISSA.map((t) => (
              <SelectItem key={t.valor} value={t.valor}>
                {t.rotulo}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {semTempo && (
        <p className="mt-2 pr-2 text-xs text-muted-foreground">
          Aparecem as músicas desta missa e as de todas as missas. Em &ldquo;Trocar&rdquo;, escolha o tempo
          litúrgico para ver também as dele.
        </p>
      )}
    </section>
  );
}

/** Antes de escolher a missa: a pergunta e o botão que abre a janela das missas. */
export function EscolhaAMissa({ aoEscolher }: { aoEscolher: () => void }) {
  return (
    <section className="rounded-2xl border-2 border-dashed bg-card/60 px-5 py-8 text-center">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-secondary text-primary">
        <CalendarSearch className="h-6 w-6" aria-hidden />
      </span>
      <h2 className="mt-3 font-serif text-xl font-semibold">Qual é a missa?</h2>
      <p className="mx-auto mt-1 max-w-xs text-sm text-muted-foreground">
        Os momentos e os cantos sugeridos vêm da celebração e do tempo litúrgico.
      </p>
      <Button type="button" size="lg" className="mt-5 w-full max-w-xs" onClick={aoEscolher}>
        Escolher a missa
      </Button>
    </section>
  );
}
