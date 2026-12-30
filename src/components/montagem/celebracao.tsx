"use client";

import { useState, type ReactNode } from "react";
import { CalendarSearch, ChevronRight, FolderOpen, Loader2, RotateCcw } from "lucide-react";
import { MenuDeAcoes } from "@/components/menu-acoes";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { grauEComunsDa } from "@/lib/catalogo";
import { corDoTempo, rotuloNoSeletor, type MissaDoCadastro } from "@/lib/missas";
import { idDoTempo, nomeDoTempoInteiro, TEMPOS_DO_REPERTORIO } from "@/lib/repertorio-do-tempo";
import { deQuem } from "@/lib/pessoas";
import type { ProximaMissa } from "@/lib/proximas-missas";
import { TIPOS_DE_MISSA, type TipoDeMissa } from "@/lib/tipos-de-missa";
import { cn } from "@/lib/utils";

/**
 * O que vem antes do nome: o tempo e, nos santos, a data fixa da celebração ("Advento · 30/11"). Nunca a data
 * de um dia: o repertório é da missa, em qualquer ano.
 */
function sobreDaMissa(missa: MissaDoCadastro, tempo: string | null): string {
  const rotulo = rotuloNoSeletor(missa);
  const fixa = rotulo !== missa.nome ? rotulo.split(" · ")[0] : null;
  const onde = tempo ?? (missa.chave?.startsWith("sacramento:") ? "Sacramento" : "Celebração");
  return [onde, fixa].filter(Boolean).join(" · ");
}

/**
 * A missa escolhida, no alto da montagem: a faixa na cor litúrgica (o `data-cor` vem de quem usa), o
 * nome, o tipo de missa (que define os momentos), o "Trocar", que abre a janela das missas, e, no ⋮,
 * "Começar de novo" (longe do que se toca sempre: apaga a montagem). Aberta de um repertório salvo, diz de qual.
 *
 * No repertório do tempo (`tempoInteiro`), o tempo no lugar da missa: sem o tipo de missa (os momentos são os de
 * um domingo) e com o que entra nas sugestões.
 *
 * O ano litúrgico confirmado (`ano`, o `SeletorDoAno`) fica ao lado do tipo de missa; os dois com 44 px.
 */
export function CartaoDaCelebracao({
  missa,
  tempo,
  salvo,
  tipo,
  tempoInteiro,
  semTempo,
  ano = null,
  aoTrocarTipo,
  aoTrocarMissa,
  aoComecarDeNovo,
}: {
  missa: MissaDoCadastro;
  /** O tempo das músicas (o escolhido ou o principal da missa). */
  tempo: string | null;
  /** O repertório salvo de onde a montagem veio; `de`: quem o montou, quando foi outra pessoa. */
  salvo: { nome: string; de?: string | null } | null;
  tipo: TipoDeMissa;
  /** O repertório de um tempo inteiro: o tempo ("Advento"); null no de uma missa. */
  tempoInteiro: string | null;
  /** Sacramento sem tempo escolhido: não há músicas do tempo para sugerir. */
  semTempo: boolean;
  /** O seletor do ano litúrgico, já confirmado (components/montagem/ano.tsx); null quando o ano não aparece. */
  ano?: ReactNode;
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
          <span className="truncate">{tempoInteiro ? "Repertório do tempo" : sobreDaMissa(missa, tempo)}</span>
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
      {tempoInteiro && (
        <p className="mt-0.5 pr-2 text-sm text-muted-foreground">
          As músicas {tempoInteiro === "Quaresma" ? "da" : "do"} {tempoInteiro} e as de todas as missas
        </p>
      )}
      {salvo && (
        <p className="mt-1.5 flex items-center gap-1.5 pr-2 text-xs text-muted-foreground">
          <FolderOpen className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 truncate">
            Do salvo <strong className="font-semibold text-foreground">{salvo.nome}</strong>
            {salvo.de && `, de ${salvo.de}`}
          </span>
        </p>
      )}
      {(!tempoInteiro || ano) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {!tempoInteiro && (
            <Select value={tipo} onValueChange={(v) => aoTrocarTipo(v as TipoDeMissa)}>
              <SelectTrigger aria-label="Tipo de missa" className="h-11 w-auto max-w-full gap-2 rounded-full px-3.5">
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
          )}
          {ano}
        </div>
      )}
      {semTempo && (
        <p className="mt-2 pr-2 text-xs text-muted-foreground">
          Aparecem as músicas desta missa e as de todas as missas. Em &ldquo;Trocar&rdquo;, escolha o tempo
          litúrgico para ver também as dele.
        </p>
      )}
    </section>
  );
}

/**
 * Os tempos das músicas, para o repertório do tempo inteiro ("Ou um tempo inteiro"): o ponto da cor de cada um e,
 * nos que já têm repertório do tempo salvo, a marca. O Tríduo não entra: não é um tempo das músicas.
 */
function TemposInteiros({
  comSalvo,
  aoEscolherTempo,
}: {
  comSalvo: (id: string) => boolean;
  aoEscolherTempo: (tempo: string) => void;
}) {
  return (
    <div className="space-y-2">
      <h3 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        Ou um tempo inteiro
      </h3>
      <div className="grid grid-cols-2 gap-2">
        {TEMPOS_DO_REPERTORIO.map((t, i) => (
          <button
            key={t}
            type="button"
            data-cor={corDoTempo(t) ?? undefined}
            onClick={() => aoEscolherTempo(t)}
            aria-label={`${nomeDoTempoInteiro(t)}: o repertório do tempo${comSalvo(idDoTempo(t)) ? " (com repertório salvo)" : ""}`}
            className={cn(
              "flex min-h-11 items-center gap-2 rounded-xl border bg-card px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-accent/50",
              // O quinto ocupa a linha toda.
              i === TEMPOS_DO_REPERTORIO.length - 1 && TEMPOS_DO_REPERTORIO.length % 2 === 1 && "col-span-2"
            )}
          >
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-liturgica" />
            <span className="min-w-0 flex-1 leading-snug">{t}</span>
            {comSalvo(idDoTempo(t)) && <FolderOpen className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />}
          </button>
        ))}
      </div>
      <p className="px-1 text-xs text-muted-foreground">
        Para o repertório do tempo: as músicas do tempo e as de todas as missas.
      </p>
    </div>
  );
}

/**
 * Antes de escolher a missa: a pergunta, as missas dos próximos dias (calculadas pelo motor litúrgico, com a
 * etiqueta "Salvo" nas que já têm repertório), o botão que abre a janela das missas e, embaixo, "Ou um tempo
 * inteiro" (o repertório do tempo). Sem as próximas (a lista vazia), o botão e os tempos.
 */
export function EscolhaAMissa({
  proximas,
  comSalvo,
  aoEscolherProxima,
  aoEscolherTempo,
  aoEscolher,
}: {
  proximas: ProximaMissa[];
  comSalvo: (missaId: string) => boolean;
  aoEscolherProxima: (p: ProximaMissa) => void;
  aoEscolherTempo: (tempo: string) => void;
  aoEscolher: () => void;
}) {
  const tempos = <TemposInteiros comSalvo={comSalvo} aoEscolherTempo={aoEscolherTempo} />;
  if (proximas.length === 0)
    return (
      <div className="space-y-5">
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
      {tempos}
      </div>
    );

  return (
    <section className="space-y-3">
      <div className="px-1">
        <h2 className="font-serif text-xl font-semibold">Qual é a missa?</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Os momentos e os cantos sugeridos vêm da celebração e do tempo litúrgico.
        </p>
      </div>
      <div className="overflow-hidden rounded-2xl border bg-card">
        <h3 className="px-4 pb-2 pt-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Nos próximos dias
        </h3>
        <ul>
          {proximas.map((p) => (
            <li key={p.missa.id} className="border-t">
              <button
                type="button"
                data-cor={p.cor ?? undefined}
                onClick={() => aoEscolherProxima(p)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50"
              >
                <span aria-hidden className={cn("h-2.5 w-2.5 shrink-0 rounded-full", p.cor ? "bg-liturgica" : "bg-border")} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {p.quando}
                  </span>
                  <span className="block font-serif font-semibold leading-snug">{p.missa.nome}</span>
                  {p.detalhe && <span className="block text-xs text-muted-foreground">{p.detalhe}</span>}
                </span>
                {comSalvo(p.missa.id) && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold text-primary">
                    <FolderOpen className="h-3 w-3" aria-hidden />
                    Salvo
                  </span>
                )}
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </div>
      <Button type="button" variant="outline" size="lg" className="w-full" onClick={aoEscolher}>
        <CalendarSearch />
        Escolher outra missa
      </Button>
      <div className="pt-3">{tempos}</div>
    </section>
  );
}

/** Um repertório salvo, no resumo do Montar (a faixa e as etiquetas "Salvo"): de uma missa ou de um tempo. */
export type ResumoDoSalvo = {
  id: string;
  nome: string;
  missa_id: string | null;
  tempo: string | null;
  /** O ano litúrgico do salvo (019); nulo quando o ano não apareceu na montagem. */
  ano_liturgico: string | null;
  updated_at: string;
  cantos: number;
  /** É de quem está com o app aberto (023); os outros, com o nome de quem montou. */
  meu: boolean;
  nome_do_dono: string | null;
};

const detalheDoSalvo = (s: ResumoDoSalvo) =>
  [
    deQuem(s.nome_do_dono, s.meu),
    `${s.cantos} ${s.cantos === 1 ? "canto" : "cantos"}`,
    s.ano_liturgico && `Ano ${s.ano_liturgico}`,
    new Date(s.updated_at).toLocaleDateString("pt-BR"),
  ]
    .filter(Boolean)
    .join(" · ");

/**
 * A montagem ainda vazia de uma missa que já tem repertório salvo: começar por ele (o do ano passado, para o
 * deste ano). Com dois ou mais, "Escolher um" abre a lista: os de quem monta primeiro, depois os dos outros (que
 * compartilharam ou deixaram para todos), cada grupo do mais recente ao mais antigo. Some quando se
 * escolhe o primeiro canto; "Agora não" a fecha nesta missa. Os dois botões têm 44 px e dividem a largura (um X
 * seria pequeno para o dedo, e um botão sem borda pareceria texto).
 */
export function ComecarPeloSalvo({
  salvos,
  doTempo = false,
  abrindo,
  aoComecar,
  aoFechar,
}: {
  /** Os salvos da missa (ou do tempo), na ordem em que aparecem (ao menos um). */
  salvos: ResumoDoSalvo[];
  /** O repertório do tempo: "para este tempo". */
  doTempo?: boolean;
  /** O que está sendo aberto (o botão espera). */
  abrindo: string | null;
  aoComecar: (id: string) => void;
  /** "Agora não": a faixa some nesta missa (quem quer começar do zero). */
  aoFechar: () => void;
}) {
  const [escolhendo, setEscolhendo] = useState(false);
  const [primeiro] = salvos;
  const um = salvos.length === 1;
  return (
    <section
      aria-label="Repertório salvo"
      className="flex items-start gap-3 rounded-2xl border border-primary/20 bg-secondary px-4 py-3"
    >
      <FolderOpen className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">
          {um ? "Já há um repertório salvo" : `Já há ${salvos.length} repertórios salvos`}{" "}
          {doTempo ? "para este tempo" : "para esta missa"}
        </p>
        {um && (
          <p className="text-xs text-muted-foreground">
            {primeiro.nome} · {detalheDoSalvo(primeiro)}
          </p>
        )}
        {escolhendo ? (
          <ul className="mt-2 divide-y overflow-hidden rounded-xl border bg-card">
            {salvos.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  disabled={abrindo !== null}
                  onClick={() => aoComecar(s.id)}
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-left transition-colors hover:bg-accent/50 disabled:opacity-60"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium leading-snug">{s.nome}</span>
                    <span className="block text-xs text-muted-foreground">{detalheDoSalvo(s)}</span>
                  </span>
                  {abrindo === s.id ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  )}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-3 grid auto-cols-fr grid-flow-col gap-2">
          {!escolhendo && (
            <Button
              type="button"
              className="h-11 px-3"
              disabled={abrindo !== null}
              onClick={() => (um ? aoComecar(primeiro.id) : setEscolhendo(true))}
            >
              {abrindo && <Loader2 className="animate-spin" />}
              {um ? "Começar por ele" : "Escolher um"}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            className="h-11 px-3"
            disabled={abrindo !== null}
            onClick={aoFechar}
          >
            Agora não
          </Button>
        </div>
      </div>
    </section>
  );
}
