"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  BellRing,
  Check,
  ChevronRight,
  CircleCheck,
  ExternalLink,
  FileDown,
  FolderOpen,
  Send,
  Share2,
  UsersRound,
} from "lucide-react";
import { Aviso, type Mensagem } from "@/components/aviso";
import { Cabecalho } from "@/components/cabecalho";
import { FolhaDaMudanca, FolhaDoCompartilhar } from "@/components/compartilhar-repertorio";
import type { PdfGerado } from "@/components/gerar-pdf";
import { Button } from "@/components/ui/button";
import { abrirPdf, PDF_NAO_ABRIU } from "@/lib/folha-pdf";
import { nomeDaPessoa, pessoasDoRepertorio, quantasPessoas, quemVe, type Pessoa } from "@/lib/pessoas";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { cn } from "@/lib/utils";

/** O repertório que foi salvo junto com o PDF; `paraTodos`: qualquer pessoa que entrar no app o vê (023). */
export type SalvoNaConclusao = { id: string; nome: string; paraTodos: boolean };

/** O arquivo do PDF, para o compartilhar do aparelho. */
const arquivoDe = (gerado: PdfGerado) => new File([gerado.pdf], gerado.arquivo, { type: "application/pdf" });

/**
 * No celular (toque) que manda arquivos pelo compartilhar do aparelho (o WhatsApp, o e-mail...), "Mandar o PDF"
 * é o botão principal, com "Abrir o PDF" ao lado. No computador, ou sem isso, só "Abrir o PDF" (o compartilhar
 * do computador não chega ao WhatsApp; como o "Compartilhar" do texto, lib/compartilhar.ts).
 */
function podeMandar(gerado: PdfGerado): boolean {
  if (typeof window === "undefined" || !window.matchMedia?.("(pointer: coarse)").matches) return false;
  try {
    return typeof navigator.canShare === "function" && navigator.canShare({ files: [arquivoDe(gerado)] });
  } catch {
    return false;
  }
}

/**
 * A tela depois do "Gerar PDF" no "Revisar e gerar" (a C da conversa de 2026-12-04): o PDF gerado, a missa, se
 * foi salvo e o aviso dos formatos; o arquivo também baixou. O principal, no celular, é mandar o PDF (o
 * compartilhar do aparelho, com o arquivo), e ao lado, abri-lo; no computador, abri-lo. Abrir é abrir o PDF da
 * memória no leitor de PDF do navegador (uma aba nova): a página não alcança o arquivo que foi para os downloads
 * (pedido do usuário, 2026-12-05: um botão que abra o arquivo, sem ir até ele). Depois: gerar outro PDF (outro
 * papel ou outro jeito: a folha abre por cima desta tela), compartilhar a lista (o texto para o WhatsApp), ver o
 * repertório salvo e compartilhá-lo com alguém do app. O "voltar" (e a seta) volta ao Revisar.
 *
 * O repertório atualizado que já está com outras pessoas (023) oferece avisá-las da mudança ("Avisar as 3 pessoas"):
 * elas veem sempre a versão nova, mas nada avisa sozinho.
 *
 * Embaixo, fixo, "Concluir": quem não quer fazer mais nada sai por ele (pedido do usuário, 2026-12-05: a tela
 * parecia obrigar a fazer mais alguma coisa). A montagem sai e a tela volta a "Qual é a missa?", o começo do app,
 * de onde também se monta outro (por isso o "Montar outro repertório", que levava ao mesmo lugar, saiu).
 */
export function Conclusao({
  missa,
  gerado,
  salvo,
  aoVoltar,
  aoGerarOutro,
  aoCompartilhar,
  aoConcluir,
}: {
  /** A missa ou o tempo ("Tempo do Advento"). */
  missa: string;
  gerado: PdfGerado;
  /** O repertório salvo junto com o PDF; null em "Só gerar o PDF". */
  salvo: SalvoNaConclusao | null;
  aoVoltar: () => void;
  aoGerarOutro: () => void;
  /** O texto da lista para quem canta: a mensagem (copiado, erro) ou null. */
  aoCompartilhar: () => Promise<Mensagem | null>;
  /** Terminou: descarta a montagem e volta a "Qual é a missa?". */
  aoConcluir: () => void;
}) {
  const [mandar] = useState(() => podeMandar(gerado));
  const [mensagem, setMensagem] = useState<Mensagem | null>(null);
  const resumo = useRef<HTMLDivElement>(null);
  // Com quem o repertório já estava ao abrir esta tela (para avisar da mudança), e quem o vê agora.
  const [jaViam, setJaViam] = useState<Pessoa[]>([]);
  const [acesso, setAcesso] = useState<{ paraTodos: boolean; pessoas: number } | null>(null);
  const [avisou, setAvisou] = useState(false);
  const [aberta, setAberta] = useState<"mudanca" | "compartilhar" | null>(null);

  const salvoId = salvo?.id ?? null;
  const salvoParaTodos = salvo?.paraTodos ?? false;
  useEffect(() => {
    if (!salvoId) return;
    let vale = true;
    pessoasDoRepertorio(createSupabaseBrowser(), salvoId).then(
      (pessoas) => {
        if (!vale) return;
        setJaViam(pessoas);
        setAcesso({ paraTodos: salvoParaTodos, pessoas: pessoas.length });
      },
      // Sem internet agora: a tela só não oferece avisar (a página do repertório oferece).
      () => {}
    );
    return () => {
      vale = false;
    };
  }, [salvoId, salvoParaTodos]);

  /* O foco vem para o que aconteceu (o botão "Gerar PDF" que o tinha saiu da tela com a folha). */
  useEffect(() => resumo.current?.focus({ preventScroll: true }), []);

  async function mandarOPdf() {
    setMensagem(null);
    try {
      await navigator.share({ files: [arquivoDe(gerado)], title: missa });
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      setMensagem({ tipo: "erro", texto: "Não foi possível mandar o PDF. Ele está nos downloads do aparelho." });
    }
  }

  function abrirOPdf() {
    setMensagem(abrirPdf(gerado.pdf) ? null : { tipo: "erro", texto: PDF_NAO_ABRIU });
  }

  async function compartilhar() {
    setMensagem(null);
    setMensagem(await aoCompartilhar());
  }

  return (
    // Embaixo, o espaço da barra do "Concluir" (no computador também: sm:pt, não sm:py).
    <div className="mx-auto max-w-lg px-4 pb-28 sm:pt-8">
      <Cabecalho titulo="PDF gerado" descricao="Mande ou abra o arquivo, gere outro ou conclua" aoVoltar={aoVoltar} />

      <div className="relative overflow-hidden rounded-xl border bg-card py-4 pl-5 pr-4">
        <span aria-hidden className="absolute inset-y-0 left-0 w-1.5 bg-liturgica" />
        <div className="flex items-start gap-3">
          <span
            aria-hidden
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-400"
          >
            <CircleCheck className="h-6 w-6" />
          </span>
          <div ref={resumo} tabIndex={-1} className="min-w-0 flex-1 outline-none">
            <p className="font-serif text-lg font-semibold leading-snug">{missa}</p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {salvo ? (
                <>
                  Salvo como <span className="font-semibold text-foreground">{salvo.nome}</span>
                  {acesso && ` · ${quemVe(acesso.paraTodos, acesso.pessoas)}`}
                </>
              ) : (
                "Não foi salvo: só o PDF"
              )}
            </p>
          </div>
        </div>
        {gerado.aviso && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
            {gerado.aviso}
          </p>
        )}
        <p className="mt-3 break-words text-xs text-muted-foreground">
          O arquivo <span className="font-medium text-foreground">{gerado.arquivo}</span> também foi baixado neste
          aparelho.
        </p>
      </div>

      {/* No celular, mandar (o principal) e abrir lado a lado; no computador, só abrir. */}
      <div className={cn("mt-4 grid gap-2", mandar && "grid-cols-2")}>
        {mandar && (
          <Button size="lg" className="h-12 min-w-0 px-3 text-base" onClick={() => void mandarOPdf()}>
            <Send />
            Mandar o PDF
          </Button>
        )}
        <Button
          size="lg"
          variant={mandar ? "outline" : "default"}
          className="h-12 min-w-0 px-3 text-base"
          onClick={abrirOPdf}
        >
          <ExternalLink />
          Abrir o PDF
        </Button>
      </div>

      <Aviso mensagem={mensagem} aoFechar={() => setMensagem(null)} className="mt-4" />

      {salvo && jaViam.length > 0 && (
        <section aria-label="Quem já vê o repertório" className="mt-4 rounded-xl border border-dourado/40 bg-dourado-suave/60 p-3">
          <div className="flex items-start gap-3">
            <span
              aria-hidden
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-dourado/15 text-dourado-texto"
            >
              {avisou ? <Check className="h-4 w-4" /> : <BellRing className="h-4 w-4" />}
            </span>
            <p className="min-w-0 flex-1 pt-1.5 text-sm">
              {avisou
                ? "Aviso dado."
                : jaViam.length === 1
                  ? `${nomeDaPessoa(jaViam[0].nome)} já vê esta versão, mas ainda sem aviso.`
                  : `${quantasPessoas(jaViam.length)} já veem esta versão, mas ainda sem aviso.`}
            </p>
          </div>
          {!avisou && (
            <Button variant="outline" className="mt-3 h-11 w-full px-3" onClick={() => setAberta("mudanca")}>
              <BellRing />
              <span className="truncate">
                Avisar {jaViam.length === 1 ? nomeDaPessoa(jaViam[0].nome) : `as ${quantasPessoas(jaViam.length)}`}
              </span>
            </Button>
          )}
        </section>
      )}

      <ul className="mt-6 divide-y overflow-hidden rounded-xl border bg-card">
        <Linha icone={<FileDown />} titulo="Gerar outro PDF" detalhe="Outro papel ou outro jeito" aoTocar={aoGerarOutro} />
        <Linha
          icone={<Share2 />}
          titulo="Compartilhar a lista"
          detalhe="Os títulos e os vídeos, em texto"
          aoTocar={() => void compartilhar()}
        />
        {salvo && (
          <Linha
            icone={<UsersRound />}
            titulo={acesso && acesso.pessoas > 0 ? "Compartilhar com mais alguém" : "Compartilhar com alguém"}
            detalhe="O repertório, para quem usa o app"
            aoTocar={() => {
              setMensagem(null);
              setAberta("compartilhar");
            }}
          />
        )}
        {salvo && (
          <Linha
            icone={<FolderOpen />}
            titulo="Ver o repertório salvo"
            detalhe={salvo.nome}
            href={`/repertorios/${salvo.id}`}
          />
        )}
      </ul>

      {/* A saída de quem terminou: com borda (o principal da tela é mandar o PDF), perto do polegar. */}
      <div className="fixed inset-x-0 bottom-[var(--altura-abas)] z-30 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-background/85 print:hidden">
        <div className="mx-auto max-w-lg px-4 py-3">
          <Button size="lg" variant="outline" className="h-12 w-full text-base" onClick={aoConcluir}>
            <Check />
            Concluir
          </Button>
        </div>
      </div>

      {salvo && aberta === "mudanca" && (
        <FolhaDaMudanca
          repertorio={salvo}
          pessoas={jaViam}
          aoAvisar={() => setAvisou(true)}
          aoFechar={() => setAberta(null)}
        />
      )}
      {salvo && aberta === "compartilhar" && (
        <FolhaDoCompartilhar
          repertorio={salvo}
          paraTodos={acesso?.paraTodos ?? salvo.paraTodos}
          aoMudar={setAcesso}
          aoMandarLista={aoCompartilhar}
          aoFechar={() => setAberta(null)}
        />
      )}
    </div>
  );
}

/** Uma linha da lista: o ícone, o que faz, o detalhe e a seta (56 px). */
function Linha({
  icone,
  titulo,
  detalhe,
  aoTocar,
  href,
}: {
  icone: ReactNode;
  titulo: string;
  detalhe: string;
  aoTocar?: () => void;
  href?: string;
}) {
  const conteudo = (
    <>
      <span aria-hidden className="text-muted-foreground [&_svg]:h-5 [&_svg]:w-5">
        {icone}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium leading-snug">{titulo}</span>
        <span className="block truncate text-xs text-muted-foreground">{detalhe}</span>
      </span>
      <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
    </>
  );
  const classe =
    "flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-accent/50";
  return (
    <li>
      {href ? (
        <Link href={href} className={classe}>
          {conteudo}
        </Link>
      ) : (
        <button type="button" onClick={aoTocar} className={classe}>
          {conteudo}
        </button>
      )}
    </li>
  );
}
