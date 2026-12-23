"use client";

import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import { BookMarked, BookOpen, Check, ChevronRight, Plus, X } from "lucide-react";
import { JanelaDeVariasMissas } from "@/components/seletor-de-missa";
import { SemanasIndicadas } from "@/components/semanas-indicadas";
import { SeletorDeMomentos } from "@/components/seletor-momentos";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  ANOS_LITURGICOS,
  anosEmOrdem,
  anosRestritos,
  rotuloDosAnos,
  soNosAnos,
  type AnoLiturgico,
} from "@/lib/ano-liturgico";
import { TEMPOS_LITURGICOS } from "@/lib/constants";
import type { Fonte } from "@/lib/fontes";
import {
  ABRANGENCIAS,
  indicacaoEmBranco,
  indicacaoVazia,
  ordinal,
  oQueFalta,
  type Abrangencia,
  type FaltaNaIndicacao,
  type Indicacao,
} from "@/lib/indicacoes";
import { rotuloNoSeletor, type MissaDoCadastro } from "@/lib/missas";
import { ordenarMomentos, rotuloDoMomento, type MomentoDaParoquia } from "@/lib/momentos";
import { destinosDaIndicacao } from "@/lib/musicas";
import { cn } from "@/lib/utils";

/** O que o formulário pede ao "Quando cantar": ao salvar com algo faltando, abrir a indicação e dizer o quê. */
export type AcoesDoQuandoCantar = { mostrarOQueFalta: (i: number) => void };

/** O modal aberto: a indicação (o número; null = uma nova) e o que falta, quando veio do "Salvar". */
type Aberto = { i: number | null; falta: FaltaNaIndicacao | null };

/**
 * "Quando cantar" no cadastro da música: as indicações (lib/indicacoes.ts), cada uma numa linha de resumo
 * (os momentos, onde valem e o que a fonte amplia). Tocar numa linha abre a indicação num modal; "+ Também
 * em outro momento" abre o modal vazio, e a linha só entra no formulário no "Concluir". Na música nova, a 1ª
 * indicação começa em branco ("Escolha os momentos e as missas"): a fonte escolhida antes ainda a preenche.
 */
export function QuandoCantar({
  ref,
  indicacoes,
  aoMudar,
  missas,
  fontes,
  daParoquia,
  aoCriarMomento,
}: {
  ref?: Ref<AcoesDoQuandoCantar>;
  indicacoes: Indicacao[];
  aoMudar: (indicacoes: Indicacao[]) => void;
  /** Todas as missas do cadastro. */
  missas: MissaDoCadastro[];
  fontes: Fonte[];
  daParoquia: MomentoDaParoquia[];
  aoCriarMomento: (nome: string) => Promise<string>;
}) {
  const missaPorId = useMemo(() => new Map(missas.map((m) => [m.id, m])), [missas]);
  const [aberto, setAberto] = useState<Aberto | null>(null);
  // A linha que o "Concluir" acabou de mudar pisca em dourado.
  const [destaque, setDestaque] = useState<number | null>(null);
  const total = indicacoes.length;
  const soAEmBranco = total === 1 && indicacaoEmBranco(indicacoes[0]);

  useImperativeHandle(
    ref,
    () => ({ mostrarOQueFalta: (i) => setAberto({ i, falta: oQueFalta(indicacoes[i]) }) }),
    [indicacoes],
  );

  useEffect(() => {
    if (destaque === null) return;
    const t = setTimeout(() => setDestaque(null), 1800);
    return () => clearTimeout(t);
  }, [destaque]);

  const fechar = useCallback(() => setAberto(null), []);

  function concluir(ind: Indicacao) {
    const i = aberto?.i ?? null;
    if (i === null || i >= total) {
      aoMudar([...indicacoes, ind]);
      setDestaque(total);
    } else {
      aoMudar(indicacoes.map((x, j) => (j === i ? ind : x)));
      setDestaque(i);
    }
  }

  return (
    <>
      <ul className="-mx-4 -mt-1">
        {indicacoes.map((ind, i) => (
          <li key={i} className="[&+&]:border-t">
            <LinhaDaIndicacao
              i={i}
              ind={ind}
              total={total}
              emBranco={soAEmBranco}
              destaque={destaque === i}
              missaPorId={missaPorId}
              fontes={fontes}
              daParoquia={daParoquia}
              aoAbrir={() => setAberto({ i, falta: null })}
            />
          </li>
        ))}
      </ul>
      {!soAEmBranco && (
        // Com borda, como o "Adicionar fonte": só o texto com o "+" não parecia botão.
        <div className="space-y-1.5">
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="w-full px-4"
            aria-haspopup="dialog"
            onClick={() => setAberto({ i: null, falta: null })}
          >
            <Plus />
            Também em outro momento
          </Button>
          {/* Continua o botão: outro momento, em outras missas (nas mesmas, é só marcar o momento na linha). */}
          {total === 1 && (
            <p className="text-xs text-muted-foreground">Em outras missas. Ex.: Ofertório em São João Batista.</p>
          )}
        </div>
      )}
      {aberto && (
        <JanelaDaIndicacao
          inicial={aberto.i === null ? indicacaoVazia() : indicacoes[aberto.i]}
          subtitulo={
            aberto.i === null
              ? `${ordinal(total)} indicação · nova`
              : total > 1
                ? `${ordinal(aberto.i)} indicação`
                : "Os momentos e as missas em que valem"
          }
          podeRemover={aberto.i !== null && total > 1}
          faltaInicial={aberto.falta}
          missas={missas}
          missaPorId={missaPorId}
          fontes={fontes}
          daParoquia={daParoquia}
          aoCriarMomento={aoCriarMomento}
          aoConcluir={concluir}
          aoRemover={() => aoMudar(indicacoes.filter((_, j) => j !== aberto.i))}
          aoFechar={fechar}
        />
      )}
    </>
  );
}

/**
 * A indicação no formulário, em resumo: o número (com mais de uma), os momentos, onde valem e, com o livro, o
 * que a fonte amplia ("e, pelo Gradual Simples, no Comum dos Pastores..."); com a ficha do Comum dos Santos e
 * Santas, as memórias a que ela chega ("e, nas memórias, nos Comuns dos Mártires..."). O que falta aparece em
 * azul, como um convite.
 */
function LinhaDaIndicacao({
  i,
  ind,
  total,
  emBranco,
  destaque,
  missaPorId,
  fontes,
  daParoquia,
  aoAbrir,
}: {
  i: number;
  ind: Indicacao;
  total: number;
  emBranco: boolean;
  destaque: boolean;
  missaPorId: Map<string, MissaDoCadastro>;
  fontes: Fonte[];
  daParoquia: MomentoDaParoquia[];
  aoAbrir: () => void;
}) {
  const destinos = destinosDaIndicacao(ind, (id) => missaPorId.get(id), fontes);
  const momentos = ordenarMomentos(ind.momentos, daParoquia)
    .map((v) => rotuloDoMomento(v, daParoquia))
    .join(", ");
  // Na linha, as missas só pelo nome; o tempo com as semanas, como na página da música.
  const onde =
    ind.abrangencia === "data_especifica"
      ? ind.missas.map((id) => missaPorId.get(id)?.nome ?? "Missa que não existe mais").join(", ")
      : ind.abrangencia === "tempo_liturgico" && !ind.tempo_liturgico
        ? ""
        : destinos[0]?.texto ?? "";
  const amplia = destinos.flatMap((d) => (d.amplia ? [d.amplia] : []));
  const nasMemorias = destinos.flatMap((d) => [d.nasMemorias, d.nasMissas].filter((t): t is string => Boolean(t)));
  const anos = anosRestritos(ind.anos);
  const convite = (texto: string) => <span className="font-semibold text-primary">{texto}</span>;

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={aoAbrir}
      className={cn(
        "flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-accent/70",
        destaque && "animate-[destaque_1.8s_ease-out]",
      )}
    >
      {emBranco ? (
        <span className="min-w-0 flex-1">
          <span className="block text-sm">{convite("Escolha os momentos e as missas")}</span>
          <span className="block text-sm text-muted-foreground">
            Em que momento a música é cantada, e em quais missas
          </span>
        </span>
      ) : (
        <span className="min-w-0 flex-1">
          {total > 1 && (
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {ordinal(i)} indicação
            </span>
          )}
          <span className="block text-sm font-semibold">{momentos || convite("Escolha o momento")}</span>
          <span className="block text-sm text-muted-foreground">
            {onde ||
              convite(ind.abrangencia === "tempo_liturgico" ? "Escolha o tempo" : "Escolha as missas")}
          </span>
          {amplia.map((texto) => (
            <span key={texto} className="mt-0.5 flex items-start gap-1.5 text-xs text-muted-foreground">
              <BookMarked aria-hidden className="mt-px h-3.5 w-3.5 shrink-0 text-dourado-texto" />
              {texto}
            </span>
          ))}
          {/* Sem o ícone do livro: não é a fonte, é a ficha (do Comum dos Santos e Santas, da celebração com
              mais de uma missa). */}
          {nasMemorias.map((texto) => (
            <span key={texto} className="mt-0.5 block text-xs text-muted-foreground">
              {texto}
            </span>
          ))}
          {anos && anos.length > 0 && (
            <span className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-foreground">
              <BookOpen aria-hidden className="h-3.5 w-3.5 shrink-0 text-primary" />
              {soNosAnos(anos)}
            </span>
          )}
        </span>
      )}
      <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

/** Marca, no `history.state`, a entrada que o modal aberto pôs na história. */
const NA_HISTORIA = "indicacaoAberta";

/**
 * Uma indicação num modal: no celular, uma folha que sobe de baixo; no computador, uma janela no meio. Mexe
 * numa cópia: "Cancelar", o X, o Esc, o toque fora e o "voltar" do celular descartam; "Concluir" aplica, e
 * não fecha sem momento ou sem onde valer (diz o que falta embaixo do campo). As janelas dos momentos e das
 * missas abrem por cima, e o "voltar" fecha só a de cima.
 */
function JanelaDaIndicacao({
  inicial,
  subtitulo,
  podeRemover,
  faltaInicial,
  missas,
  missaPorId,
  fontes,
  daParoquia,
  aoCriarMomento,
  aoConcluir,
  aoRemover,
  aoFechar,
}: {
  inicial: Indicacao;
  subtitulo: string;
  podeRemover: boolean;
  faltaInicial: FaltaNaIndicacao | null;
  missas: MissaDoCadastro[];
  missaPorId: Map<string, MissaDoCadastro>;
  fontes: Fonte[];
  daParoquia: MomentoDaParoquia[];
  aoCriarMomento: (nome: string) => Promise<string>;
  aoConcluir: (ind: Indicacao) => void;
  aoRemover: () => void;
  /** Deve ser estável. */
  aoFechar: () => void;
}) {
  const base = useId();
  const [ind, setInd] = useState(inicial);
  const [falta, setFalta] = useState(faltaInicial);
  const janela = useRef<HTMLDivElement>(null);

  // Ao abrir: trava a rolagem da página e põe o modal na história. O "voltar" fecha só a janela de cima: com a
  // dos momentos ou a das missas aberta por cima, a entrada deste modal continua na história, e ele fica.
  useEffect(() => {
    const antes = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    janela.current?.focus({ preventScroll: true });
    if (!history.state?.[NA_HISTORIA]) history.pushState({ ...history.state, [NA_HISTORIA]: true }, "");
    const aoVoltar = () => {
      if (!history.state?.[NA_HISTORIA]) aoFechar();
    };
    window.addEventListener("popstate", aoVoltar);
    return () => {
      window.removeEventListener("popstate", aoVoltar);
      document.body.style.overflow = overflow;
      // O foco volta para a linha (ou o "+ Também em outro momento") que abriu o modal.
      if (antes?.isConnected) antes.focus({ preventScroll: true });
    };
  }, [aoFechar]);

  // Com algo faltando, mostra a frase (que pode estar fora da vista, embaixo das missas).
  useEffect(() => {
    if (falta) janela.current?.querySelector("[data-falta]")?.scrollIntoView({ block: "nearest" });
  }, [falta]);

  /** Fecha por qualquer caminho: tira da história a entrada que o modal pôs. */
  function sair() {
    if (history.state?.[NA_HISTORIA]) history.back();
    aoFechar();
  }

  function concluir() {
    const f = oQueFalta(ind);
    if (f) {
      setFalta(f);
      return;
    }
    aoConcluir(ind);
    sair();
  }

  function mudar(parte: Partial<Indicacao>) {
    setInd((atual) => ({ ...atual, ...parte }));
    setFalta(null);
  }

  const trocarAbrangencia = (abrangencia: Abrangencia) =>
    mudar({ abrangencia, missas: [], tempo_liturgico: null, semana_de: null, semana_ate: null });

  function teclas(e: KeyboardEvent<HTMLDivElement>) {
    // Só o Esc dado aqui dentro: o do seletor do tempo (que abre fora do modal) fecha só o seletor.
    if (e.key === "Escape" && janela.current?.contains(e.target as Node)) {
      e.preventDefault();
      sair();
    }
  }

  const frase = (campo: FaltaNaIndicacao["campo"]) =>
    falta?.campo === campo && (
      <p data-falta role="alert" className="text-xs font-medium text-destructive">
        {falta.texto}
      </p>
    );

  // O portal leva o modal para o <body>, mas os eventos do React sobem para quem o abriu (o formulário da
  // música): param aqui.
  return createPortal(
    <div
      className="fixed inset-0 z-[48] flex items-end justify-center sm:items-center sm:p-4"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div aria-hidden className="absolute inset-0 bg-black/50 animate-in fade-in-0" onClick={sair} />
      <div
        ref={janela}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${base}-titulo`}
        aria-describedby={`${base}-subtitulo`}
        tabIndex={-1}
        onKeyDown={teclas}
        className="relative flex max-h-[calc(100dvh-2.5rem)] w-full flex-col rounded-t-2xl border-t bg-card shadow-lg outline-none animate-in slide-in-from-bottom duration-200 sm:max-h-[85vh] sm:max-w-lg sm:rounded-2xl sm:border sm:fade-in-0 sm:zoom-in-95 sm:slide-in-from-bottom-0"
      >
        {/* A alça da folha (só no celular). */}
        <div aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-muted-foreground/30 sm:hidden" />
        <div className="flex items-center gap-2 border-b px-4 pb-3 pt-2 sm:pt-4">
          <div className="min-w-0 flex-1">
            <h2 id={`${base}-titulo`} className="font-serif text-lg font-semibold leading-snug">
              Quando cantar
            </h2>
            <p id={`${base}-subtitulo`} className="truncate text-xs text-muted-foreground">
              {subtitulo}
            </p>
          </div>
          <button
            type="button"
            onClick={sair}
            aria-label="Cancelar"
            className="-mr-2 rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4">
          <div className="space-y-2">
            <SeletorDeMomentos
              id={`${base}-momentos`}
              rotulo="Momentos"
              valor={ind.momentos}
              aoMudar={(momentos) => mudar({ momentos })}
              daParoquia={daParoquia}
              aoCriar={aoCriarMomento}
            />
            {frase("momentos")}
          </div>

          <div className="space-y-2">
            <Label id={`${base}-abrangencia`}>Em quais missas</Label>
            <div role="radiogroup" aria-labelledby={`${base}-abrangencia`} className="flex gap-0.5 rounded-lg bg-muted p-0.5">
              {ABRANGENCIAS.map((a) => {
                const ativa = ind.abrangencia === a.valor;
                return (
                  <button
                    key={a.valor}
                    type="button"
                    role="radio"
                    aria-checked={ativa}
                    onClick={() => !ativa && trocarAbrangencia(a.valor)}
                    className={cn(
                      "h-9 flex-1 rounded-md text-sm transition-colors",
                      ativa
                        ? "bg-card font-semibold text-foreground shadow-sm dark:bg-white/10"
                        : "font-medium text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {a.rotulo}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            {ind.abrangencia === "tempo_liturgico" && (
              <div className="space-y-2">
                <Label htmlFor={`${base}-tempo`}>Tempo litúrgico</Label>
                <Select
                  value={ind.tempo_liturgico ?? ""}
                  onValueChange={(v) => mudar({ tempo_liturgico: v, semana_de: null, semana_ate: null })}
                >
                  <SelectTrigger id={`${base}-tempo`}>
                    <SelectValue placeholder="Escolha o tempo..." />
                  </SelectTrigger>
                  <SelectContent>
                    {TEMPOS_LITURGICOS.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {ind.abrangencia === "tempo_liturgico" && ind.tempo_liturgico && (
              <SemanasIndicadas
                id={`${base}-semanas`}
                tempoLiturgico={ind.tempo_liturgico}
                de={ind.semana_de}
                ate={ind.semana_ate}
                aoMudar={(semana_de, semana_ate) => mudar({ semana_de, semana_ate })}
              />
            )}
            {ind.abrangencia === "data_especifica" && (
              <MissasDaIndicacao
                ind={ind}
                missas={missas}
                missaPorId={missaPorId}
                fontes={fontes}
                aoMudar={(lista) => mudar({ missas: lista })}
              />
            )}
            {ind.abrangencia === "todas" && (
              <p className="text-xs text-muted-foreground">Aparece em todas as missas, nos momentos marcados.</p>
            )}
            {frase("onde")}
          </div>

          <div className="space-y-2">
            <AnosDaIndicacao id={`${base}-anos`} anos={ind.anos} aoMudar={(anos) => mudar({ anos })} />
            {frase("anos")}
          </div>

          {podeRemover && (
            <button
              type="button"
              onClick={() => {
                aoRemover();
                sair();
              }}
              className="mx-auto block rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-destructive"
            >
              Remover esta indicação
            </button>
          )}
        </div>

        <div className="flex gap-2 border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button type="button" variant="ghost" size="lg" onClick={sair}>
            Cancelar
          </Button>
          <Button type="button" size="lg" className="flex-1" onClick={concluir}>
            Concluir
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Os anos litúrgicos da indicação (lib/ano-liturgico.ts). Quase toda música vale nos três: o campo fica numa
 * linha, "Anos · Todos: A, B e C", com "Mudar", que abre as três caixas (a opção B de
 * docs/proposta-ano-liturgico.html: as caixas sempre à mostra chamavam um toque sem querer, que tiraria a música
 * de um ano inteiro). Com algum ano desmarcado, as caixas já abrem à mostra.
 */
function AnosDaIndicacao({
  id,
  anos,
  aoMudar,
}: {
  id: string;
  /** Sem o campo, os três. */
  anos: AnoLiturgico[] | undefined;
  /** Com os três marcados, sem o campo (undefined). */
  aoMudar: (anos: AnoLiturgico[] | undefined) => void;
}) {
  const marcados = anos ?? ANOS_LITURGICOS;
  const restritos = anosRestritos(anos);
  const [aberto, setAberto] = useState(restritos !== null);

  if (!aberto)
    return (
      <div className="flex min-h-14 items-center gap-3 rounded-xl border bg-card py-1.5 pl-3 pr-1.5">
        <div className="min-w-0 flex-1">
          <p id={id} className="text-sm font-medium">
            Anos
          </p>
          <p className="text-xs text-muted-foreground">Todos: A, B e C</p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="h-11 px-4"
          aria-describedby={id}
          onClick={() => setAberto(true)}
        >
          Mudar
        </Button>
      </div>
    );

  function alternar(ano: AnoLiturgico) {
    const lista = marcados.includes(ano) ? marcados.filter((a) => a !== ano) : anosEmOrdem([...marcados, ano]);
    aoMudar(lista.length === ANOS_LITURGICOS.length ? undefined : lista);
  }

  return (
    <div className="space-y-2">
      <Label id={id}>Anos</Label>
      <div role="group" aria-labelledby={id} className="grid grid-cols-3 gap-2">
        {ANOS_LITURGICOS.map((ano) => {
          const marcado = marcados.includes(ano);
          return (
            <button
              key={ano}
              type="button"
              role="checkbox"
              aria-checked={marcado}
              onClick={() => alternar(ano)}
              className={cn(
                "flex h-11 items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors",
                marcado ? "border-primary bg-secondary text-foreground" : "bg-card text-muted-foreground hover:bg-accent/50",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "flex h-4 w-4 items-center justify-center rounded-[4px] border",
                  marcado ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/50",
                )}
              >
                {marcado && <Check className="h-3 w-3" strokeWidth={3} />}
              </span>
              Ano {ano}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        {restritos && restritos.length > 0
          ? `No Montar, esta indicação só vale ${restritos.length === 1 ? "no" : "nos"} ${rotuloDosAnos(restritos)}.`
          : "Desmarque os anos em que a música não serve."}
      </p>
    </div>
  );
}

/**
 * As missas da indicação, uma por linha (como na página da música), com o ponto da cor litúrgica e o X para
 * tirar; embaixo da que a fonte amplia, até onde (e, no Comum dos Santos e Santas, as memórias dos outros
 * Comuns). "+ Missa" abre a janela das missas, que marca várias de uma vez.
 */
function MissasDaIndicacao({
  ind,
  missas,
  missaPorId,
  fontes,
  aoMudar,
}: {
  ind: Indicacao;
  missas: MissaDoCadastro[];
  missaPorId: Map<string, MissaDoCadastro>;
  fontes: Fonte[];
  aoMudar: (missas: string[]) => void;
}) {
  const [aberta, setAberta] = useState(false);
  const gatilho = useRef<HTMLButtonElement>(null);
  const fechar = useCallback(() => {
    setAberta(false);
    gatilho.current?.focus();
  }, []);
  const destinos = new Map(destinosDaIndicacao(ind, (id) => missaPorId.get(id), fontes).map((d) => [d.chave, d]));

  return (
    <div>
      {ind.missas.length > 0 && (
        <ul className="divide-y">
          {ind.missas.map((id) => {
            const missa = missaPorId.get(id);
            const nome = missa ? rotuloNoSeletor(missa) : "Missa que não existe mais";
            const d = destinos.get(id);
            return (
              <li key={id} className="flex items-start gap-2.5 py-2">
                <span
                  aria-hidden
                  data-cor={d?.cor ?? undefined}
                  className={cn("mt-[0.45em] h-2.5 w-2.5 shrink-0 rounded-full", d?.cor ? "bg-liturgica" : "bg-border")}
                />
                <span className="min-w-0 flex-1 text-sm">
                  {nome}
                  {d?.amplia && (
                    <span className="mt-0.5 flex items-start gap-1.5 text-xs text-muted-foreground">
                      <BookMarked aria-hidden className="mt-px h-3.5 w-3.5 shrink-0 text-dourado-texto" />
                      {d.amplia}
                    </span>
                  )}
                  {d?.nasMemorias && (
                    <span className="mt-0.5 block text-xs text-muted-foreground">{d.nasMemorias}</span>
                  )}
                  {d?.nasMissas && (
                    <span className="mt-0.5 block text-xs text-muted-foreground">{d.nasMissas}</span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => aoMudar(ind.missas.filter((x) => x !== id))}
                  aria-label={`Tirar ${nome}`}
                  title={`Tirar ${nome}`}
                  className="-my-1 -mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <button
        ref={gatilho}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={aberta}
        onClick={() => setAberta(true)}
        className="-ml-2 inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-primary transition-colors hover:bg-accent"
      >
        <Plus className="h-4 w-4" />
        {ind.missas.length > 0 ? "Missa" : "Escolher as missas"}
      </button>
      {aberta && (
        <JanelaDeVariasMissas missas={missas} escolhidas={ind.missas} aoMudar={aoMudar} aoFechar={fechar} />
      )}
    </div>
  );
}
