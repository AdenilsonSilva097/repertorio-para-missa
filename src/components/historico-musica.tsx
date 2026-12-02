"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronRight, History, Loader2, X } from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { cifraParaEditar } from "@/components/editor-cifra";
import { useMomentosDaParoquia } from "@/components/use-momentos-paroquia";
import { Button } from "@/components/ui/button";
import {
  COLUNAS_DO_HISTORICO,
  compararLinhas,
  dataDoRegistro,
  mudancasDoRegistro,
  quandoFoi,
  quemFez,
  type ContextoDoHistorico,
  type Mudanca,
  type RegistroDoHistorico,
} from "@/lib/historico";
import { COLUNAS_MISSA, type MissaDoCadastro } from "@/lib/missas";
import { cn } from "@/lib/utils";

/**
 * O quadro "Cadastro" da página da música (só para editor e admin): quem cadastrou e quem editou por
 * último, lado a lado (o rótulo em cima, como em "Quando cantar"), "Histórico ›", que abre a janela
 * com cada mudança, e `children` no fim (o botão "Editar música"). Só editor e admin leem o histórico (RLS
 * da 012); quem grava é o trigger do banco.
 */
export function CadastroDaMusica({
  musicaId,
  titulo,
  className,
  children,
}: {
  musicaId: string;
  titulo: string;
  className?: string;
  children?: ReactNode;
}) {
  const [registros, setRegistros] = useState<RegistroDoHistorico[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [aberta, setAberta] = useState(false);
  const gatilho = useRef<HTMLButtonElement>(null);
  const base = useId();

  useEffect(() => {
    createSupabaseBrowser()
      .from("musicas_historico")
      .select(COLUNAS_DO_HISTORICO)
      .eq("musica_id", musicaId)
      .order("em", { ascending: false })
      .order("id", { ascending: false })
      .then(({ data, error }) => {
        if (error) setFalhou(true);
        else setRegistros((data ?? []) as RegistroDoHistorico[]);
      });
  }, [musicaId]);

  const fechar = useCallback(() => {
    setAberta(false);
    gatilho.current?.focus();
  }, []);

  const cadastro = registros?.find((r) => r.operacao === "criou");
  const edicao = registros?.find((r) => r.operacao === "editou");
  // Quem numa linha e quando embaixo, menor: lado a lado, as duas cabem na largura do celular.
  const quemEQuando = (r: RegistroDoHistorico) => (
    <>
      <dd className="mt-0.5 truncate">{quemFez(r)}</dd>
      <dd className="text-xs text-muted-foreground">{dataDoRegistro(r.em)}</dd>
    </>
  );

  return (
    <section aria-labelledby={`${base}-titulo`} className={cn("rounded-2xl border bg-card p-4", className)}>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <h2 id={`${base}-titulo`} className="font-serif text-base font-semibold">
          Cadastro
        </h2>
        {registros && registros.length > 0 && (
          <button
            ref={gatilho}
            type="button"
            aria-haspopup="dialog"
            aria-expanded={aberta}
            onClick={() => setAberta(true)}
            className="-my-1 inline-flex items-center gap-1 rounded-md py-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            <History className="h-4 w-4" />
            Histórico
            <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </div>

      {falhou ? (
        <p className="text-sm text-muted-foreground">Não foi possível carregar o histórico.</p>
      ) : !registros ? (
        // Guarda o lugar enquanto carrega: a página não pula.
        <div className="h-[3.375rem]" aria-hidden />
      ) : (
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">Cadastrada</dt>
            {cadastro ? (
              quemEQuando(cadastro)
            ) : (
              <dd className="mt-0.5">
                <em className="text-muted-foreground">antes do histórico</em>
              </dd>
            )}
          </div>
          {edicao && (
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground">Editada</dt>
              {quemEQuando(edicao)}
            </div>
          )}
        </dl>
      )}

      {children}

      {aberta &&
        registros &&
        createPortal(
          <JanelaDoHistorico titulo={titulo} registros={registros} aoFechar={fechar} />,
          document.body
        )}
    </section>
  );
}

/** Marca, no `history.state`, a entrada que a janela aberta pôs na história. */
const NA_HISTORIA = "historicoDaMusicaAberto";

/**
 * Tela cheia no celular, janela no computador; o "voltar" do celular fecha (como a dos momentos). Carrega as
 * missas ao abrir: a mudança de missa aparece pelo nome.
 */
function JanelaDoHistorico({
  titulo,
  registros,
  aoFechar,
}: {
  titulo: string;
  registros: RegistroDoHistorico[];
  aoFechar: () => void;
}) {
  const base = useId();
  const janela = useRef<HTMLDivElement>(null);
  const { daParoquia } = useMomentosDaParoquia();
  const [missas, setMissas] = useState<MissaDoCadastro[] | null>(null);
  const contexto = useMemo(() => ({ missas: missas ?? [], daParoquia }), [missas, daParoquia]);

  useEffect(() => {
    createSupabaseBrowser()
      .from("missas")
      .select(COLUNAS_MISSA)
      .then(({ data }) => setMissas((data ?? []) as MissaDoCadastro[]));
  }, []);
  const semCadastro = !registros.some((r) => r.operacao === "criou");

  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    janela.current?.focus();
    if (!history.state?.[NA_HISTORIA]) history.pushState({ ...history.state, [NA_HISTORIA]: true }, "");
    window.addEventListener("popstate", aoFechar);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("popstate", aoFechar);
    };
  }, [aoFechar]);

  /** Fecha pelo X, Esc, "Fechar" ou fora da janela: tira da história a entrada que a janela pôs. */
  function sair() {
    if (history.state?.[NA_HISTORIA]) history.back();
    aoFechar();
  }

  return (
    <div className="fixed inset-0 z-50 sm:flex sm:items-start sm:justify-center sm:bg-black/50 sm:p-4 sm:pt-[8vh]">
      <div className="absolute inset-0 hidden sm:block" aria-hidden onClick={sair} />
      <div
        ref={janela}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${base}-titulo`}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            sair();
          }
        }}
        className="relative flex h-dvh w-full flex-col bg-background outline-none animate-in fade-in-0 sm:h-auto sm:max-h-[84vh] sm:max-w-lg sm:rounded-lg sm:border sm:shadow-lg sm:zoom-in-95"
      >
        <div className="flex items-start justify-between gap-2 border-b px-4 py-3">
          <div className="min-w-0">
            <h2 id={`${base}-titulo`} className="font-serif text-lg font-semibold">
              Histórico
            </h2>
            <p className="truncate text-xs text-muted-foreground">{titulo}</p>
          </div>
          <button
            type="button"
            onClick={sair}
            aria-label="Fechar"
            className="-mr-2 rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <ol className="flex-1 divide-y overflow-y-auto overscroll-contain px-4">
          {missas === null && (
            <li className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Carregando...
            </li>
          )}
          {missas !== null &&
            registros.map((r) => <Registro key={r.id} registro={r} contexto={contexto} />)}
          {missas !== null && semCadastro && (
            <li className="py-3 text-xs text-muted-foreground">
              Cadastrada antes de o app guardar o histórico: não há registro de quem a cadastrou.
            </li>
          )}
        </ol>

        <div className="border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button type="button" size="lg" variant="outline" className="w-full" onClick={sair}>
            Fechar
          </Button>
        </div>
      </div>
    </div>
  );
}

const ACAO: Record<RegistroDoHistorico["operacao"], string> = {
  criou: "cadastrou a música",
  editou: "editou",
  excluiu: "excluiu a música",
};

function Registro({ registro: r, contexto }: { registro: RegistroDoHistorico; contexto: ContextoDoHistorico }) {
  const mudancas = mudancasDoRegistro(r, contexto);
  return (
    <li className="space-y-2 py-3">
      <div>
        <p className="text-sm">
          <span className="font-medium">{quemFez(r)}</span>{" "}
          <span className="text-muted-foreground">{ACAO[r.operacao]}</span>
        </p>
        <p className="text-xs text-muted-foreground">{quandoFoi(r.em)}</p>
        {r.origem && <p className="text-xs italic text-muted-foreground">{r.origem}</p>}
      </div>
      {mudancas.length > 0 && (
        <ul className="space-y-1.5">
          {mudancas.map((m) => (
            <ItemDaMudanca key={m.rotulo} mudanca={m} />
          ))}
        </ul>
      )}
    </li>
  );
}

const verde = "bg-green-50 text-green-800 dark:bg-green-950/40 dark:text-green-300";
const vermelho = "bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300";

function ItemDaMudanca({ mudanca: m }: { mudanca: Mudanca }) {
  return (
    <li className="rounded-lg bg-muted/50 px-3 py-2">
      <p className="text-xs font-medium text-muted-foreground">{m.rotulo}</p>
      {m.tipo === "valor" && (
        <p className="text-sm [overflow-wrap:anywhere]">
          <Valor texto={m.de} antigo /> <span className="text-muted-foreground">→</span> <Valor texto={m.para} />
        </p>
      )}
      {m.tipo === "lista" && (
        <div className="mt-1 flex flex-wrap gap-1.5">
          {m.entrou.map((x) => (
            <span key={`+${x}`} className={cn("rounded-full px-2 py-0.5 text-xs font-medium", verde)}>
              + {x}
            </span>
          ))}
          {m.saiu.map((x) => (
            <span key={`-${x}`} className={cn("rounded-full px-2 py-0.5 text-xs", vermelho)}>
              − <s>{x}</s>
            </span>
          ))}
        </div>
      )}
      {m.tipo === "nota" && <p className="text-sm">{m.texto}</p>}
      {m.tipo === "cifra" && <MudancaDaCifra de={m.de} para={m.para} />}
    </li>
  );
}

/** O valor de antes (riscado) ou o de depois; vazio em itálico. */
function Valor({ texto, antigo = false }: { texto: string | null; antigo?: boolean }) {
  if (!texto) return <em className="text-muted-foreground">vazio</em>;
  return antigo ? <s className="text-muted-foreground">{texto}</s> : <span className="font-medium">{texto}</span>;
}

/**
 * A cifra digitada: acrescentada, removida ou alterada e, ao abrir, as linhas que saíram e entraram, com os
 * acordes em cima da letra (como no formulário) e um pouco das linhas iguais em volta.
 */
function MudancaDaCifra({ de, para }: { de: string | null; para: string | null }) {
  const [aberta, setAberta] = useState(false);
  const linhas = useMemo(
    () => (aberta ? compararLinhas(cifraParaEditar(de), cifraParaEditar(para)) : []),
    [aberta, de, para]
  );

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm">{!de ? "Acrescentada" : !para ? "Removida" : "Alterada"}</p>
        <button
          type="button"
          aria-expanded={aberta}
          onClick={() => setAberta((a) => !a)}
          className="inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline"
        >
          {aberta ? "Esconder" : "Ver o que mudou"}
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", aberta && "rotate-180")} />
        </button>
      </div>
      {aberta && (
        <div className="mt-2 overflow-x-auto rounded-md border bg-background py-1 font-mono text-xs leading-5">
          <div className="w-max min-w-full">
            {linhas.map((l, k) =>
              l.tipo === "pulo" ? (
                <div key={k} className="px-2 italic text-muted-foreground">
                  ⋯ {l.linhas} {l.linhas === 1 ? "linha igual" : "linhas iguais"}
                </div>
              ) : (
                <div
                  key={k}
                  className={cn(
                    "whitespace-pre px-2",
                    l.tipo === "saiu" && vermelho,
                    l.tipo === "entrou" && verde
                  )}
                >
                  <span className="mr-2 select-none opacity-60">
                    {l.tipo === "saiu" ? "−" : l.tipo === "entrou" ? "+" : " "}
                  </span>
                  {l.texto || " "}
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
