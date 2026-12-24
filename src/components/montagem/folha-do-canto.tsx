"use client";

import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, Eye, FileMusic, FileText, Minus, Music2, Plus, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { LIMITE_DA_ANOTACAO } from "@/lib/anotacao";
import { FORMATOS, rotuloDoFormato, temFormato, usaCifraDigitada, type Formato } from "@/lib/itens-pdf";
import { cn } from "@/lib/utils";
import type { Musica } from "./tipos";
import type { VersiculoDaMontagem } from "./versiculo";

/** Marca, no `history.state`, a entrada que a folha aberta pôs na história. */
const NA_HISTORIA = "folhaDoCanto";

/** Depois de fechar: uma página do app (o endereço) ou algo que abre por cima da tela (o editor dos acordes). */
type Destino = string | (() => void) | null;

function seguir(destino: Destino, ir: (href: string) => void) {
  if (typeof destino === "function") destino();
  else if (destino) ir(destino);
}

const ICONE: Record<Formato, typeof Music2> = { letra: FileText, cifra: Music2, partitura: FileMusic };

const eLista = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} nem ${xs[xs.length - 1]}` : xs[0]);

/**
 * A folha de um canto, no "Revisar e gerar": como ele sai no PDF (só os formatos que a música tem; "padrão" é o
 * que sai sem escolher nada), o tom da cifra digitada e "Ver a letra", "Ver a cifra em G" ou "Abrir o PDF", para
 * conferir. A música sem letra, cifra nem partitura explica por que sai só o título e leva à música. A escolha
 * vale na hora, como o resto do Revisar.
 *
 * No celular, uma folha que sobe de baixo; no computador, uma janela no meio (como a do "Gerar PDF"). O
 * "voltar", o Esc, o X, o toque fora e o "Pronto" fecham. A letra, a cifra e a música abrem no app: a folha
 * fecha antes (tira a entrada dela da história) e só então vai (`aoIr`), para o "voltar" de lá cair no Revisar.
 *
 * Na Aclamação, a música cujo versículo vem da missa (migração 020) mostra o versículo, com "Pôr os acordes" (ou
 * "Mudar os acordes") ou, sem ele, "Escrever o versículo" / "Escolher o versículo". A folha fecha antes de abrir o
 * editor dos acordes ou a folha do versículo, que vêm por cima da tela (`versiculo`).
 *
 * "Anotação" (021): o recado para quem toca ("Capotraste na 3ª casa"), só neste repertório; também na música que sai
 * só com o título. Não muda os acordes.
 */
export function FolhaDoCanto({
  momento,
  musica: m,
  formato,
  padrao,
  tom,
  tomMudado,
  versiculo,
  aoMudarFormato,
  aoMudarTom,
  aoVoltarAoTomOriginal,
  anotacao,
  aoAnotar,
  aoIr,
  aoFechar,
}: {
  momento: string;
  musica: Musica;
  /** O formato que sai (o escolhido no canto ou o padrão). */
  formato: Formato | null;
  /** O que sai sem escolher nada: o formato de todos, se a música tiver, ou o próximo que ela tem. */
  padrao: Formato | null;
  /** O tom da cifra digitada (o escolhido ou o original). */
  tom: string | null;
  /** O tom não é o original. */
  tomMudado: boolean;
  /** O versículo da Aclamação, nas músicas em que ele vem da missa; null nas outras. */
  versiculo?: VersiculoDaMontagem | null;
  aoMudarFormato: (f: Formato) => void;
  aoMudarTom: (delta: number) => void;
  aoVoltarAoTomOriginal: () => void;
  /** O recado para quem toca este canto, neste repertório (021); "" sem ele. */
  anotacao: string;
  aoAnotar: (texto: string) => void;
  /** Abrir uma página do app (a letra, a cifra, a música). */
  aoIr: (href: string) => void;
  aoFechar: () => void;
}) {
  const base = useId();
  const janela = useRef<HTMLDivElement>(null);
  const fecharBotao = useRef<HTMLButtonElement>(null);
  const fechar = useRef(aoFechar);
  const ir = useRef(aoIr);
  // Para onde ir (ou o que abrir) depois de a folha sair da história.
  const irDepois = useRef<Destino>(null);
  useEffect(() => {
    fechar.current = aoFechar;
    ir.current = aoIr;
  }, [aoFechar, aoIr]);

  /* a história, a rolagem da página e o foco (como a folha do PDF) */
  useEffect(() => {
    const antes = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    fecharBotao.current?.focus({ preventScroll: true });
    if (!history.state?.[NA_HISTORIA]) history.pushState({ ...history.state, [NA_HISTORIA]: true }, "");
    const aoVoltar = () => {
      if (history.state?.[NA_HISTORIA]) return;
      const destino = irDepois.current;
      irDepois.current = null;
      fechar.current();
      seguir(destino, ir.current);
    };
    window.addEventListener("popstate", aoVoltar);
    return () => {
      window.removeEventListener("popstate", aoVoltar);
      document.body.style.overflow = overflow;
      if (antes?.isConnected) antes.focus({ preventScroll: true });
    };
  }, []);

  function sair(destino: Destino = null) {
    irDepois.current = destino;
    if (history.state?.[NA_HISTORIA]) {
      history.back();
      return;
    }
    fechar.current();
    seguir(destino, ir.current);
  }

  function teclas(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      sair();
      return;
    }
    if (e.key !== "Tab") return;
    // O Tab não sai da folha.
    const focaveis = [...(janela.current?.querySelectorAll<HTMLElement>("button:not([disabled]), a[href], textarea") ?? [])];
    if (focaveis.length === 0) return;
    const atual = focaveis.indexOf(document.activeElement as HTMLElement);
    if (e.shiftKey ? atual <= 0 : atual === focaveis.length - 1) {
      e.preventDefault();
      focaveis[e.shiftKey ? focaveis.length - 1 : 0].focus();
    }
  }

  const tem = FORMATOS.filter((f) => temFormato(m, f));
  const falta = FORMATOS.filter((f) => !temFormato(m, f)).map((f) => rotuloDoFormato(f).toLowerCase());
  const digitada = usaCifraDigitada(m, formato);
  const detalhe = (f: Formato) =>
    f === "letra"
      ? "A letra digitada, sem os acordes"
      : f === "cifra"
        ? m.tem_cifra
          ? "A cifra digitada, que muda de tom"
          : "O PDF da cifra (não muda de tom)"
        : "O PDF da partitura";
  // Conferir o que sai: a letra e a cifra digitada no app; o PDF, fora (como em todo o app).
  const pdf = formato === "partitura" ? m.partitura_pdf_url : formato === "cifra" && !digitada ? m.cifra_pdf_url : null;
  // O versículo, só na música em que ele vem da missa (e fora do repertório do tempo).
  const v = versiculo && m.versiculo_da_missa && versiculo.tipo ? versiculo : null;
  const cifraDoVersiculo = v ? v.cifraDe(m.id) : null;
  // Os acordes postos antes de o texto do versículo ser corrigido: não saem, até alguém mudá-los.
  const acordesAntigos = v ? v.acordesAntigos(m.id) : false;

  const campoDaAnotacao = (
    <div className="mt-5">
      <label
        htmlFor={`${base}-anotacao`}
        className="mb-2 block px-0.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground"
      >
        Anotação para quem toca
      </label>
      <Textarea
        id={`${base}-anotacao`}
        rows={2}
        value={anotacao}
        maxLength={LIMITE_DA_ANOTACAO}
        placeholder="Ex.: Capotraste na 3ª casa"
        aria-describedby={`${base}-anotacao-dica`}
        className="min-h-[4.25rem] resize-none text-base"
        // Uma linha só, que quebra onde couber: o Enter não entra.
        onChange={(e) => aoAnotar(e.target.value.replace(/\s*\n\s*/g, " "))}
      />
      <p id={`${base}-anotacao-dica`} className="mt-1 flex justify-between gap-3 px-0.5 text-xs text-muted-foreground">
        <span>Só neste repertório. Sai no PDF.</span>
        <span className="tabular-nums">
          {anotacao.length}/{LIMITE_DA_ANOTACAO}
        </span>
      </p>
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div aria-hidden className="absolute inset-0 bg-black/50 animate-in fade-in-0" onClick={() => sair()} />
      <div
        ref={janela}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${base}-titulo`}
        onKeyDown={teclas}
        className="relative flex max-h-[calc(100dvh-2.5rem)] w-full flex-col rounded-t-2xl border-t bg-card shadow-lg animate-in slide-in-from-bottom duration-200 sm:max-h-[85vh] sm:max-w-md sm:rounded-2xl sm:border sm:fade-in-0 sm:zoom-in-95 sm:slide-in-from-bottom-0"
      >
        {/* A alça da folha (só no celular). */}
        <div aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-muted-foreground/30 sm:hidden" />
        <div className="flex items-start gap-2 px-4 pt-2 sm:pt-4">
          <div className="min-w-0 flex-1 pt-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{momento}</p>
            <h2 id={`${base}-titulo`} className="font-serif text-lg font-semibold leading-snug">
              {m.titulo}
            </h2>
          </div>
          <button
            ref={fecharBotao}
            type="button"
            onClick={() => sair()}
            aria-label="Fechar"
            className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-4 pt-3">
          {tem.length === 0 ? (
            <>
              <div className="rounded-xl bg-amber-50 px-3.5 py-3 dark:bg-amber-950/40">
                <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">No PDF, sai só o título</p>
                <p className="mt-0.5 text-sm">
                  Esta música não tem letra, cifra nem partitura. Para sair com a letra, cadastre a letra na música.
                </p>
              </div>
              {campoDaAnotacao}
              <Button
                type="button"
                variant="outline"
                className="mt-4 h-12 w-full"
                onClick={() => sair(`/musicas/${m.id}`)}
              >
                <Music2 />
                Abrir a música
              </Button>
            </>
          ) : (
            <>
              <p className="mb-2 px-0.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Como sai
              </p>
              <div role="radiogroup" aria-label="Como sai" className="divide-y overflow-hidden rounded-xl border">
                {tem.map((f) => {
                  const Icone = ICONE[f];
                  const marcado = formato === f;
                  return (
                    <button
                      key={f}
                      type="button"
                      role="radio"
                      aria-checked={marcado}
                      onClick={() => aoMudarFormato(f)}
                      className={cn(
                        "flex min-h-14 w-full items-center gap-3 px-3.5 py-2 text-left transition-colors",
                        marcado ? "bg-secondary" : "hover:bg-accent/50"
                      )}
                    >
                      <Icone className={cn("h-5 w-5 shrink-0", marcado ? "text-primary" : "text-muted-foreground")} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold">
                          {rotuloDoFormato(f)}
                          {f === padrao && (
                            <span className="ml-1.5 rounded-full bg-muted px-2 py-px align-[1px] text-[11px] font-semibold text-muted-foreground">
                              padrão
                            </span>
                          )}
                        </span>
                        <span className="block text-xs text-muted-foreground">{detalhe(f)}</span>
                      </span>
                      <span
                        aria-hidden
                        className={cn(
                          "h-5 w-5 shrink-0 rounded-full border-2 transition-all",
                          marcado ? "border-[6px] border-primary" : "border-muted-foreground/50"
                        )}
                      />
                    </button>
                  );
                })}
              </div>
              {falta.length > 0 && (
                <p className="mt-2 px-0.5 text-xs text-muted-foreground">Esta música não tem {eLista(falta)}.</p>
              )}

              {digitada && tom && (
                <>
                  <p className="mb-2 mt-5 px-0.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Tom
                  </p>
                  <div className="flex items-center justify-center gap-4">
                    <Button
                      type="button"
                      variant="outline"
                      className="h-12 w-12 p-0"
                      aria-label="Baixar meio tom"
                      onClick={() => aoMudarTom(-1)}
                    >
                      <Minus />
                    </Button>
                    <span role="status" aria-label="Tom" className="min-w-16 text-center font-mono text-2xl font-bold text-primary">
                      {tom}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-12 w-12 p-0"
                      aria-label="Subir meio tom"
                      onClick={() => aoMudarTom(1)}
                    >
                      <Plus />
                    </Button>
                  </div>
                  {/* Sempre com a mesma altura: mudar o tom não empurra os botões de baixo. */}
                  {tomMudado ? (
                    <Button type="button" variant="ghost" className="mt-1 h-11 w-full text-primary" onClick={aoVoltarAoTomOriginal}>
                      <RotateCcw />
                      Voltar ao tom original ({m.tom_original})
                    </Button>
                  ) : (
                    <p className="mt-1 flex h-11 items-center justify-center text-xs text-muted-foreground">
                      No tom original
                    </p>
                  )}
                </>
              )}

              {/* O versículo sai com a letra e a cifra digitadas (no PDF da cifra ou da partitura, não). */}
              {v && (formato === "letra" || digitada) && (
                <section aria-label="Versículo" className="mt-5">
                  <p className="mb-2 px-0.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {v.atual ? (
                      <>
                        Versículo
                        {v.atual.referencia && (
                          <span className="normal-case tracking-normal"> · {v.atual.referencia}</span>
                        )}
                      </>
                    ) : (
                      "Versículo"
                    )}
                  </p>
                  {v.atual ? (
                    <>
                      <p className="px-0.5 font-serif text-[15px] italic leading-snug">{v.atual.texto}</p>
                      {digitada && (
                        <p
                          className={cn(
                            "mt-1.5 px-0.5 text-xs",
                            cifraDoVersiculo ? "text-muted-foreground" : "text-amber-700 dark:text-amber-400"
                          )}
                        >
                          {cifraDoVersiculo
                            ? "Os acordes acompanham o tom da cifra."
                            : acordesAntigos
                              ? "Os acordes desta música são do texto antigo, de antes da correção: sai só o texto."
                              : "Ainda sem os acordes desta música: sai só o texto."}
                        </p>
                      )}
                      {m.tem_cifra && v.podeMudarAcordes(m.id) && (
                        <Button
                          type="button"
                          variant="outline"
                          className="mt-3 h-12 w-full"
                          onClick={() => sair(() => v.porAcordes(m))}
                        >
                          <Music2 />
                          {cifraDoVersiculo || acordesAntigos ? "Mudar os acordes" : "Pôr os acordes"}
                        </Button>
                      )}
                    </>
                  ) : (
                    <>
                      <p className="px-0.5 text-sm text-amber-700 dark:text-amber-400">
                        {v.tipo === "muda"
                          ? "O versículo desta celebração ainda não foi escolhido: sai só o refrão."
                          : "Esta missa ainda não tem o versículo: sai só o refrão."}
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        className="mt-3 h-12 w-full"
                        onClick={() => sair(v.tipo === "muda" ? v.escolher : v.escrever)}
                      >
                        {v.tipo === "muda" ? "Escolher o versículo" : "Escrever o versículo"}
                      </Button>
                    </>
                  )}
                </section>
              )}

              {campoDaAnotacao}

              {pdf ? (
                <Button asChild variant="outline" className="mt-4 h-12 w-full">
                  <a href={pdf} target="_blank" rel="noopener noreferrer">
                    <ArrowUpRight />
                    Abrir o PDF da {formato === "partitura" ? "partitura" : "cifra"}
                  </a>
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className="mt-4 h-12 w-full"
                  onClick={() => {
                    const busca = new URLSearchParams();
                    if (formato === "letra") busca.set("modo", "letra");
                    else if (tom) busca.set("tom", tom);
                    if (v?.atual) busca.set("versiculo", v.atual.id);
                    const texto = busca.toString();
                    sair(`/cifra/${m.id}${texto ? `?${texto}` : ""}`);
                  }}
                >
                  <Eye />
                  {formato === "letra" ? "Ver a letra" : `Ver a cifra${tom ? ` em ${tom}` : ""}`}
                </Button>
              )}
            </>
          )}
          <Button type="button" className="mt-2.5 h-12 w-full" onClick={() => sair()}>
            Pronto
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
