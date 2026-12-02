"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, Loader2, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  MOMENTOS_DA_MISSA,
  momentoComONome,
  ordenarMomentos,
  rotuloDoMomento,
  semAcento,
  valorDaParoquia,
  type MomentoDaParoquia,
} from "@/lib/momentos";

/**
 * Os momentos da música: um ou mais (os da missa e os da paróquia). No formulário ficam só os marcados,
 * com o X para tirar; "+ Momento" abre a janela com todos, a busca e a criação de um momento da paróquia
 * (que fica para todas as músicas e para o repertório; se já existe um com o mesmo nome, usa esse).
 */
export function SeletorDeMomentos({
  id,
  rotulo,
  valor,
  aoMudar,
  daParoquia,
  aoCriar,
}: {
  id: string;
  rotulo: ReactNode;
  valor: string[];
  aoMudar: (momentos: string[]) => void;
  daParoquia: MomentoDaParoquia[];
  /** Cria o momento da paróquia (ou acha o que já existe) e devolve o valor para gravar. */
  aoCriar: (nome: string) => Promise<string>;
}) {
  const [aberta, setAberta] = useState(false);
  const gatilho = useRef<HTMLButtonElement>(null);

  const fechar = useCallback(() => {
    setAberta(false);
    gatilho.current?.focus();
  }, []);

  return (
    <div className="space-y-2">
      <p id={`${id}-rotulo`} className="text-sm font-medium leading-none">
        {rotulo}
      </p>
      <div role="group" aria-labelledby={`${id}-rotulo`} className="flex flex-wrap gap-1.5">
        {valor.map((v) => {
          const nome = rotuloDoMomento(v, daParoquia);
          return (
            <span
              key={v}
              className="inline-flex h-9 items-center gap-0.5 rounded-full bg-primary pl-3.5 pr-1 text-sm font-medium text-primary-foreground"
            >
              {nome}
              <button
                type="button"
                onClick={() => aoMudar(valor.filter((x) => x !== v))}
                aria-label={`Tirar ${nome}`}
                title={`Tirar ${nome}`}
                className="flex h-7 w-7 items-center justify-center rounded-full opacity-80 transition-opacity hover:bg-primary-foreground/15 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          );
        })}
        <button
          ref={gatilho}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={aberta}
          onClick={() => setAberta(true)}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-dashed px-3.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <Plus className="h-4 w-4" />
          {valor.length > 0 ? "Momento" : "Escolher momentos"}
        </button>
      </div>
      {aberta &&
        createPortal(
          <JanelaDeMomentos
            valor={valor}
            aoMudar={aoMudar}
            daParoquia={daParoquia}
            aoCriar={aoCriar}
            aoFechar={fechar}
          />,
          document.body
        )}
    </div>
  );
}

/** Marca, no `history.state`, a entrada que a janela aberta pôs na história. */
const NA_HISTORIA = "seletorDeMomentosAberto";

/**
 * A janela dos momentos: tela cheia no celular, janela no computador; o "voltar" do celular fecha. Marcar
 * e desmarcar valem na hora; "Pronto" só fecha. A busca ignora acentos; sem nada achado, ela vira o nome
 * do momento novo da paróquia.
 */
function JanelaDeMomentos({
  valor,
  aoMudar,
  daParoquia,
  aoCriar,
  aoFechar,
}: {
  valor: string[];
  aoMudar: (momentos: string[]) => void;
  daParoquia: MomentoDaParoquia[];
  aoCriar: (nome: string) => Promise<string>;
  aoFechar: () => void;
}) {
  const base = useId();
  const [busca, setBusca] = useState("");
  const [criando, setCriando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const campoDeBusca = useRef<HTMLInputElement>(null);
  const janela = useRef<HTMLDivElement>(null);

  // Ao abrir: trava a rolagem da página; no computador já dá para digitar (no celular, o teclado só abre
  // se a pessoa tocar na busca, e a lista aparece inteira). O "voltar" do celular fecha a janela.
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (window.matchMedia("(pointer: fine)").matches) campoDeBusca.current?.focus();
    else janela.current?.focus();
    if (!history.state?.[NA_HISTORIA]) history.pushState({ ...history.state, [NA_HISTORIA]: true }, "");
    window.addEventListener("popstate", aoFechar);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("popstate", aoFechar);
    };
  }, [aoFechar]);

  /** Fecha pelo X, Esc, "Pronto" ou fora da janela: tira da história a entrada que a janela pôs. */
  function sair() {
    if (history.state?.[NA_HISTORIA]) history.back();
    aoFechar();
  }

  const termo = semAcento(busca);
  const acha = (nome: string) => !termo || semAcento(nome).includes(termo);
  const grupos = [
    { titulo: "Da missa", opcoes: MOMENTOS_DA_MISSA.filter(acha).map((m) => ({ valor: m, nome: m })) },
    {
      titulo: "Da paróquia",
      opcoes: daParoquia.filter((p) => acha(p.nome)).map((p) => ({ valor: valorDaParoquia(p.id), nome: p.nome })),
    },
  ].filter((g) => g.opcoes.length > 0);
  // Com a busca preenchida e nenhum momento com esse nome exato, dá para criar (com a primeira letra
  // maiúscula: quem digita para buscar costuma digitar em minúsculas).
  const limpo = busca.trim().replace(/\s+/g, " ");
  const nomeNovo = limpo.charAt(0).toLocaleUpperCase("pt-BR") + limpo.slice(1);
  const podeCriar = Boolean(nomeNovo) && !momentoComONome(nomeNovo, daParoquia);

  const alternar = (v: string) =>
    aoMudar(ordenarMomentos(valor.includes(v) ? valor.filter((x) => x !== v) : [...valor, v], daParoquia));

  async function criar() {
    if (!podeCriar || criando) return;
    setCriando(true);
    setErro(null);
    try {
      const novo = await aoCriar(nomeNovo);
      aoMudar(ordenarMomentos([...valor, novo], daParoquia));
      setBusca("");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao criar o momento.");
    } finally {
      setCriando(false);
    }
  }

  function teclas(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      sair();
    } else if (e.key === "Enter" && e.target === campoDeBusca.current) {
      // Enter na busca: cria o momento digitado; não envia o formulário da música.
      e.preventDefault();
      void criar();
    }
  }

  // O portal leva a janela para o <body>, mas os eventos do React sobem para quem a abriu (o formulário
  // da música): param aqui.
  return (
    <div
      className="fixed inset-0 z-50 sm:flex sm:items-start sm:justify-center sm:bg-black/50 sm:p-4 sm:pt-[10vh]"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="absolute inset-0 hidden sm:block" aria-hidden onClick={sair} />
      <div
        ref={janela}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${base}-titulo`}
        tabIndex={-1}
        onKeyDown={teclas}
        className="relative flex h-dvh w-full flex-col bg-background outline-none animate-in fade-in-0 sm:h-auto sm:max-h-[80vh] sm:max-w-md sm:rounded-lg sm:border sm:shadow-lg sm:zoom-in-95"
      >
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
          <h2 id={`${base}-titulo`} className="font-serif text-lg font-semibold">
            Momentos da música
          </h2>
          <button
            type="button"
            onClick={sair}
            aria-label="Fechar"
            className="-mr-2 rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              ref={campoDeBusca}
              type="search"
              aria-label="Buscar ou criar um momento"
              enterKeyHint="done"
              autoComplete="off"
              maxLength={60}
              placeholder="Buscar ou criar um momento"
              value={busca}
              onChange={(e) => {
                setBusca(e.target.value);
                setErro(null);
              }}
              className="flex h-10 w-full rounded-md border border-input bg-background py-2 pl-9 pr-3 text-base ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:text-sm"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-1 pb-2">
          {grupos.map((g, i) => (
            <div key={g.titulo} role="group" aria-labelledby={`${base}-grupo-${i}`}>
              <div
                id={`${base}-grupo-${i}`}
                className="sticky top-0 z-10 bg-background px-3 pb-1 pt-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground"
              >
                {g.titulo}
              </div>
              {g.opcoes.map((o) => {
                const marcado = valor.includes(o.valor);
                return (
                  <button
                    key={o.valor}
                    type="button"
                    role="checkbox"
                    aria-checked={marcado}
                    onClick={() => alternar(o.valor)}
                    className={cn(
                      "flex min-h-12 w-full items-center gap-3 rounded-md px-3 text-left text-sm transition-colors hover:bg-accent",
                      marcado && "font-medium"
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors",
                        marcado ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/50"
                      )}
                    >
                      {marcado && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                    </span>
                    {o.nome}
                  </button>
                );
              })}
            </div>
          ))}

          <div className="px-3 pt-3">
            {podeCriar ? (
              <button
                type="button"
                onClick={() => void criar()}
                disabled={criando}
                className="flex min-h-12 w-full items-center gap-3 rounded-lg border border-dashed px-3 text-left text-sm font-medium transition-colors hover:bg-accent disabled:opacity-60"
              >
                {criando ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <Plus className="h-4 w-4 shrink-0" />}
                <span>
                  Criar o momento &ldquo;{nomeNovo}&rdquo;
                  <span className="block text-xs font-normal text-muted-foreground">
                    Fica da paróquia: para todas as músicas e no repertório.
                  </span>
                </span>
              </button>
            ) : (
              !termo && (
                <p className="py-2 text-xs text-muted-foreground">
                  Não achou o momento? Digite o nome na busca para criar um da paróquia.
                </p>
              )
            )}
            {erro && <p className="pt-2 text-xs text-red-600 dark:text-red-400">{erro}</p>}
          </div>
        </div>

        <div className="border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button type="button" size="lg" className="w-full" onClick={sair}>
            Pronto{valor.length > 0 && ` · ${valor.length} ${valor.length === 1 ? "momento" : "momentos"}`}
          </Button>
        </div>
      </div>
    </div>
  );
}
