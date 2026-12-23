"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, FileDown, Loader2, X } from "lucide-react";
import { Aviso } from "@/components/aviso";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import {
  abrirPdf,
  avisoDosFormatos,
  baixarPdf,
  cantosQueEntram,
  gerarPdfDaFolha,
  guardarEscolhas,
  lerEscolhas,
  nomeDoPdf,
  PDF_NAO_ABRIU,
  TAMANHO_DA_LETRA,
  type CantoDaFolha,
  type CapaDoPdf,
  type EscolhasDoPdf,
  type TipoDoRepertorio,
} from "@/lib/folha-pdf";
import { FORMATOS, resumoDosFormatos, rotuloDoFormato, type Formato } from "@/lib/itens-pdf";
import type { MergeProgresso } from "@/lib/merge-pdfs-client";
import { cn } from "@/lib/utils";

/** Marca, no `history.state`, a entrada que a folha aberta pôs na história. */
const NA_HISTORIA = "folhaDoPdf";

/** O PDF feito: o texto para a tela de quem abriu a folha e, para quem quiser mandá-lo, o arquivo. */
export type PdfGerado = {
  tipo: "sucesso" | "alerta";
  /** "PDF gerado e repertório X salvo. 2 sem letra: ..." (o que fez e o aviso dos formatos). */
  texto: string;
  /** O aviso dos formatos ("2 sem letra: saem 1 com a cifra e 1 só com o título."), ou vazio. */
  aviso: string;
  pdf: Blob;
  /** O nome com que baixou ("Quaresma - coral.pdf"). */
  arquivo: string;
};

/**
 * A folha "Gerar PDF": o formato de cada canto (só nos Salvos; no "Revisar e gerar" ele fica na lista dos
 * cantos), o papel (A4 ou celular), o jeito (em colunas ou uma por folha), o que incluir (o Ordinário, a
 * Aclamação), a numeração, o "Ouvir" (no celular), o título e o subtítulo. As escolhas ficam no aparelho
 * (lib/folha-pdf.ts): da próxima vez, é só tocar em "Gerar PDF".
 *
 * No celular, uma folha que sobe de baixo; no computador, uma janela no meio. O "voltar", o Esc, o X e o toque
 * fora fecham. `antesDeGerar` (o "Revisar e gerar" salva o repertório) roda antes do PDF: o erro dele para tudo
 * e aparece na folha.
 *
 * Feito o PDF, ele baixa e a folha fecha. Com `entradaDepois` (o "Revisar e gerar": a tela de conclusão), a
 * entrada da folha na história vira a dessa tela, em vez de sair: o "voltar" dela volta para onde a folha abriu.
 * Aberta já de cima dessa tela ("Gerar outro PDF"), a folha só sai, e a tela fica, com o PDF novo.
 */
export function FolhaDoPdf({
  tipo,
  resumo,
  capa,
  cantos,
  escolherFormato = false,
  erroAoCarregar = null,
  nomeDoArquivo,
  antesDeGerar,
  aoGerado,
  entradaDepois,
  aoFechar,
}: {
  tipo: TipoDoRepertorio;
  /** Embaixo do título da folha: "Tempo do Advento · 18 cantos". */
  resumo: string;
  /** O título (que se pode mudar aqui), a chamada da capa e a cor. */
  capa: CapaDoPdf;
  /** Os cantos, na ordem, cada um no formato dele; null enquanto carregam. */
  cantos: CantoDaFolha[] | null;
  /** Os cantos não vieram (as músicas do salvo): o texto do erro, no lugar do botão. */
  erroAoCarregar?: string | null;
  /**
   * Os Salvos: o "Formato". "Como salvo" (o padrão) deixa cada canto no formato e no tom com que foi salvo;
   * Letra, Cifra ou Partitura trocam todos. No "Revisar e gerar" não aparece: o formato fica na lista dos cantos.
   */
  escolherFormato?: boolean;
  nomeDoArquivo: string;
  /** Antes do PDF (salvar o repertório): o texto do que fez ("Repertório X salvo."), ou um erro. */
  antesDeGerar?: () => Promise<string | null>;
  /** O PDF baixou: o texto para a tela de quem abriu a folha, e o arquivo. */
  aoGerado: (gerado: PdfGerado) => void;
  /** A marca da entrada da história que fica no lugar da folha depois do PDF (a tela de conclusão). */
  entradaDepois?: string;
  aoFechar: () => void;
}) {
  const base = useId();
  const janela = useRef<HTMLDivElement>(null);
  const fecharBotao = useRef<HTMLButtonElement>(null);
  const [escolhas, setEscolhas] = useState<EscolhasDoPdf>(() => lerEscolhas(tipo));
  const [titulo, setTitulo] = useState(capa.titulo);
  // Os Salvos: "salvo" = cada canto como foi salvo; um formato = todos nele.
  const [formato, setFormato] = useState<Formato | "salvo">("salvo");
  const [fase, setFase] = useState<"salvando" | "gerando" | null>(null);
  const [progresso, setProgresso] = useState<MergeProgresso | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const fechar = useRef(aoFechar);
  useEffect(() => {
    fechar.current = aoFechar;
  }, [aoFechar]);

  /* a história, a rolagem da página e o foco (como a confirmação) */
  useEffect(() => {
    const antes = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    fecharBotao.current?.focus({ preventScroll: true });
    if (!history.state?.[NA_HISTORIA]) history.pushState({ ...history.state, [NA_HISTORIA]: true }, "");
    const aoVoltar = () => {
      if (!history.state?.[NA_HISTORIA]) fechar.current();
    };
    window.addEventListener("popstate", aoVoltar);
    return () => {
      window.removeEventListener("popstate", aoVoltar);
      document.body.style.overflow = overflow;
      if (antes?.isConnected) antes.focus({ preventScroll: true });
    };
  }, []);

  /* as escolhas ficam no aparelho a cada mudança */
  useEffect(() => guardarEscolhas(tipo, escolhas), [tipo, escolhas]);

  function sair() {
    if (history.state?.[NA_HISTORIA]) history.back();
    else fechar.current();
  }

  function teclas(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      sair();
      return;
    }
    if (e.key !== "Tab") return;
    // O Tab não sai da folha.
    const focaveis = [
      ...(janela.current?.querySelectorAll<HTMLElement>("button:not([disabled]), input") ?? []),
    ];
    if (focaveis.length === 0) return;
    const atual = focaveis.indexOf(document.activeElement as HTMLElement);
    if (e.shiftKey ? atual <= 0 : atual === focaveis.length - 1) {
      e.preventDefault();
      focaveis[e.shiftKey ? focaveis.length - 1 : 0].focus();
    }
  }

  const mudar = (parte: Partial<EscolhasDoPdf>) => setEscolhas((atual) => ({ ...atual, ...parte }));

  // "Como salvo" (e o "Revisar e gerar"): cada canto no dele; um formato tocado nos Salvos: todos nele.
  const comFormato = useMemo(
    () => (cantos && formato !== "salvo" ? cantos.map((c) => ({ ...c, formato })) : cantos),
    [cantos, formato]
  );
  const entram = comFormato ? cantosQueEntram(comFormato, escolhas) : [];
  const aviso = avisoDosFormatos(entram);
  const comoSaem = resumoDosFormatos(entram);

  async function gerar() {
    if (!comFormato || fase) return;
    setErro(null);
    try {
      setFase("salvando");
      const feito = antesDeGerar ? await antesDeGerar() : null;
      setFase("gerando");
      setProgresso(null);
      const blob = await gerarPdfDaFolha(
        createSupabaseBrowser(),
        comFormato,
        escolhas,
        { ...capa, titulo: titulo.trim() || capa.titulo },
        setProgresso
      );
      const arquivo = nomeDoPdf(nomeDoArquivo);
      baixarPdf(blob, arquivo);
      aoGerado({
        tipo: aviso ? "alerta" : "sucesso",
        texto: [feito ?? "PDF gerado.", aviso].filter(Boolean).join(" "),
        aviso,
        pdf: blob,
        arquivo,
      });
      if (entradaDepois && history.state?.[NA_HISTORIA] && !history.state[entradaDepois]) {
        // A entrada da folha passa a ser a da tela de depois: sem `back` e `pushState` seguidos (o Chrome pula,
        // no "voltar", a entrada posta sem um toque).
        const estado = { ...history.state, [entradaDepois]: true };
        delete estado[NA_HISTORIA];
        history.replaceState(estado, "");
        fechar.current();
      } else sair();
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Erro de conexão. Tente novamente.");
    } finally {
      setFase(null);
      setProgresso(null);
    }
  }

  const celular = escolhas.papel === "celular";
  const jeitos: [EscolhasDoPdf["jeito"], string][] = celular
    ? [
        ["folheto", "Folheto, seguidas"],
        ["uma", "Uma por página"],
      ]
    : [
        ["folheto", "Folheto, em colunas"],
        ["uma", "Uma por folha"],
      ];

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div aria-hidden className="absolute inset-0 bg-black/50 animate-in fade-in-0" onClick={sair} />
      <div
        ref={janela}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${base}-titulo`}
        aria-describedby={`${base}-resumo`}
        onKeyDown={teclas}
        className="relative flex max-h-[calc(100dvh-2.5rem)] w-full flex-col rounded-t-2xl border-t bg-card shadow-lg animate-in slide-in-from-bottom duration-200 sm:max-h-[85vh] sm:max-w-md sm:rounded-2xl sm:border sm:fade-in-0 sm:zoom-in-95 sm:slide-in-from-bottom-0"
      >
        {/* A alça da folha (só no celular). */}
        <div aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-muted-foreground/30 sm:hidden" />
        <div className="flex items-center gap-2 border-b px-4 pb-3 pt-2 sm:pt-4">
          <div className="min-w-0 flex-1">
            <h2 id={`${base}-titulo`} className="font-serif text-lg font-semibold leading-snug">
              Gerar PDF
            </h2>
            <p id={`${base}-resumo`} className="truncate text-xs text-muted-foreground">
              {resumo}
            </p>
          </div>
          <button
            ref={fecharBotao}
            type="button"
            onClick={sair}
            aria-label="Fechar"
            className="-mr-2 rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4">
          {escolherFormato && (
            <Campo rotulo="Formato">
              <Segmentos
                rotulo="Formato"
                opcoes={[
                  ["salvo", "Como salvo"],
                  ...FORMATOS.map((f): [Formato, string] => [f, rotuloDoFormato(f)]),
                ]}
                valor={formato}
                aoMudar={setFormato}
              />
              {comoSaem && <p className="mt-1.5 text-xs text-muted-foreground">{comoSaem}</p>}
            </Campo>
          )}
          {aviso && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
              {aviso}
            </p>
          )}

          <Campo rotulo="Papel">
            <Segmentos
              rotulo="Papel"
              opcoes={[
                ["a4", "A4, para imprimir"],
                ["celular", "Celular"],
              ]}
              valor={escolhas.papel}
              aoMudar={(papel) => mudar({ papel })}
            />
          </Campo>

          <Campo rotulo="Jeito">
            <Segmentos rotulo="Jeito" opcoes={jeitos} valor={escolhas.jeito} aoMudar={(jeito) => mudar({ jeito })} />
          </Campo>

          {/* Só no A4 em colunas: no "Uma por folha" a letra se ajusta para caber; no celular, amplia-se. */}
          {!celular && escolhas.jeito === "folheto" && (
            <Campo rotulo="Tamanho da letra">
              <TamanhoDaLetra
                valor={escolhas.tamanhoLetra}
                aoMudar={(tamanhoLetra) => mudar({ tamanhoLetra })}
              />
            </Campo>
          )}

          <Campo rotulo="Incluir">
            <div className="divide-y rounded-xl border">
              <Chave
                titulo="Cantos do Ordinário"
                detalhe="Ato penitencial, Kyrie, Glória, Santo e Cordeiro"
                ligada={escolhas.ordinario}
                aoMudar={(ordinario) => mudar({ ordinario })}
              />
              <Chave titulo="Aclamação" ligada={escolhas.aclamacao} aoMudar={(aclamacao) => mudar({ aclamacao })} />
              <Chave titulo="Numerar os cantos" ligada={escolhas.numerar} aoMudar={(numerar) => mudar({ numerar })} />
              {celular && (
                <Chave
                  titulo="Botão “Ouvir”"
                  detalhe="Abre o vídeo, quando a música tem"
                  ligada={escolhas.ouvir}
                  aoMudar={(ouvir) => mudar({ ouvir })}
                />
              )}
            </div>
          </Campo>

          <Campo rotulo="Título" id={`${base}-titulo-pdf`}>
            <Input
              id={`${base}-titulo-pdf`}
              value={titulo}
              maxLength={120}
              onChange={(e) => setTitulo(e.target.value)}
            />
          </Campo>
          <Campo rotulo="Subtítulo" id={`${base}-subtitulo-pdf`}>
            <Input
              id={`${base}-subtitulo-pdf`}
              value={escolhas.subtitulo}
              maxLength={160}
              placeholder="Ex.: o nome da paróquia ou da comunidade"
              onChange={(e) => mudar({ subtitulo: e.target.value })}
            />
            <p className="mt-1.5 text-xs text-muted-foreground">Guardado neste aparelho, com as outras escolhas.</p>
          </Campo>
        </div>

        <div className="space-y-2 border-t px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
          {(erro ?? erroAoCarregar) && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {erro ?? erroAoCarregar}
            </p>
          )}
          <div className="flex items-center gap-3">
            <p className="min-w-0 flex-1 text-xs text-muted-foreground">
              {celular ? "Celular" : "A4"} · {entram.length} {entram.length === 1 ? "canto" : "cantos"}
            </p>
            <Button size="lg" disabled={!comFormato || entram.length === 0 || fase !== null} onClick={() => void gerar()}>
              {fase ? (
                <>
                  <Loader2 className="animate-spin" />
                  {fase === "salvando"
                    ? "Salvando..."
                    : progresso?.fase === "download" && progresso.total > progresso.baixados
                      ? `Baixando ${progresso.baixados}/${progresso.total}...`
                      : "Montando o PDF..."}
                </>
              ) : !comFormato && !erroAoCarregar ? (
                <>
                  <Loader2 className="animate-spin" />
                  Carregando...
                </>
              ) : (
                <>
                  <FileDown />
                  Gerar PDF
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

/**
 * Depois do PDF nos Salvos e na página do repertório (lá não há a tela de conclusão do Montar): o aviso do que
 * saiu, fixo embaixo, com "Abrir o PDF" (pedido do usuário, 2026-12-05). Embaixo e não no alto da página: o "PDF"
 * de um cartão lá do fim da lista deixava o aviso fora da tela. A página reserva o espaço (`pb-44`).
 */
export function PdfPronto({ gerado, aoFechar }: { gerado: PdfGerado; aoFechar: () => void }) {
  const [naoAbriu, setNaoAbriu] = useState(false);
  return (
    <div className="fixed inset-x-0 bottom-[var(--altura-abas)] z-30 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-background/85 print:hidden">
      <div className="mx-auto max-w-lg px-4 py-3">
        <Aviso mensagem={{ tipo: gerado.tipo, texto: gerado.texto }} aoFechar={aoFechar}>
          <Button
            type="button"
            variant="outline"
            className="mt-2.5 flex h-11 w-full bg-background text-foreground"
            onClick={() => setNaoAbriu(!abrirPdf(gerado.pdf))}
          >
            <ExternalLink />
            Abrir o PDF
          </Button>
          {naoAbriu && <p className="mt-1.5 text-xs">{PDF_NAO_ABRIU}</p>}
        </Aviso>
      </div>
    </div>
  );
}

function Campo({ rotulo, id, children }: { rotulo: string; id?: string; children: ReactNode }) {
  const Rotulo = id ? "label" : "p";
  return (
    <div>
      <Rotulo htmlFor={id} className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {rotulo}
      </Rotulo>
      {children}
    </div>
  );
}

/** "A− 11 pt A+": o tamanho da letra do folheto, de 1 em 1 (como o A−/A+ da tela da cifra). */
function TamanhoDaLetra({ valor, aoMudar }: { valor: number; aoMudar: (valor: number) => void }) {
  const { menor, maior, padrao } = TAMANHO_DA_LETRA;
  const botao =
    "flex min-h-10 w-16 items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40";
  return (
    <div className="flex items-stretch overflow-hidden rounded-xl border bg-background">
      <button
        type="button"
        className={botao}
        onClick={() => aoMudar(valor - 1)}
        disabled={valor <= menor}
        aria-label="Letra menor"
        title="Letra menor"
      >
        A<span className="text-[0.7em]">−</span>
      </button>
      <output
        aria-live="polite"
        className="flex flex-1 items-center justify-center gap-1.5 border-x text-sm font-medium tabular-nums"
      >
        {valor} pt
        {valor === padrao && <span className="text-xs font-normal text-muted-foreground">(padrão)</span>}
      </output>
      <button
        type="button"
        className={cn(botao, "text-lg")}
        onClick={() => aoMudar(valor + 1)}
        disabled={valor >= maior}
        aria-label="Letra maior"
        title="Letra maior"
      >
        A<span className="text-[0.6em]">+</span>
      </button>
    </div>
  );
}

function Segmentos<T extends string>({
  rotulo,
  opcoes,
  valor,
  aoMudar,
}: {
  rotulo: string;
  opcoes: [T, string][];
  valor: T | null;
  aoMudar: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={rotulo} className="flex overflow-hidden rounded-xl border bg-background">
      {opcoes.map(([v, texto]) => {
        const ativo = valor === v;
        return (
          <button
            key={v}
            type="button"
            aria-pressed={ativo}
            onClick={() => aoMudar(v)}
            className={cn(
              "flex min-h-10 flex-1 items-center justify-center px-2 py-1.5 text-center text-sm font-medium leading-tight transition-colors [&+&]:border-l",
              ativo ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
            )}
          >
            {texto}
          </button>
        );
      })}
    </div>
  );
}

function Chave({
  titulo,
  detalhe,
  ligada,
  aoMudar,
}: {
  titulo: string;
  detalhe?: string;
  ligada: boolean;
  aoMudar: (ligada: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligada}
      onClick={() => aoMudar(!ligada)}
      className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-accent/50"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium leading-snug">{titulo}</span>
        {detalhe && <span className="block text-xs text-muted-foreground">{detalhe}</span>}
      </span>
      <span
        aria-hidden
        className={cn(
          "relative h-6 w-10 shrink-0 rounded-full transition-colors",
          ligada ? "bg-primary" : "bg-muted-foreground/30"
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-5 w-5 rounded-full bg-background shadow transition-all",
            ligada ? "left-[1.125rem]" : "left-0.5"
          )}
        />
      </span>
    </button>
  );
}
