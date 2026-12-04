"use client";

import { Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Loader2, Printer, Sun } from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { Aviso } from "@/components/aviso";
import { Cabecalho } from "@/components/cabecalho";
import { Cifra } from "@/components/cifra";
import { SeletorDeTom } from "@/components/seletor-tom";
import { Button } from "@/components/ui/button";
import { cifraNoTom, tomBaseDa } from "@/lib/cifra-linhas";
import { distanciaEntreTons, sugerirCapo, transporTom } from "@/lib/cifras";
import { lerFontes, rotuloDaFonte } from "@/lib/fontes";
import { textoDosAutores } from "@/lib/itens-pdf";
import { cn } from "@/lib/utils";

type MusicaComCifra = {
  id: string;
  titulo: string;
  autor_letra: string | null;
  autor_melodia: string | null;
  cifra_chordpro: string | null;
  /** O texto tem acordes (016); sem eles, a música só tem a letra. */
  tem_cifra: boolean;
  tom_original: string | null;
  fontes: unknown;
};

/** Meio tons entre −5 e +6 (subir 12 vezes volta ao tom original). */
const normalizar = (delta: number) => {
  const n = ((delta % 12) + 12) % 12;
  return n > 6 ? n - 12 : n;
};

/* Tamanho da letra (A− / A+), guardado no aparelho. */
const TAMANHOS = [0.875, 1, 1.125, 1.25, 1.5, 1.75, 2];
const CHAVE_DO_TAMANHO = "repertorio-cifra-tamanho";
function tamanhoGuardado(): number {
  if (typeof window === "undefined") return 1;
  try {
    const guardado = localStorage.getItem(CHAVE_DO_TAMANHO);
    const i = guardado === null ? NaN : Number(guardado);
    return Number.isInteger(i) && i >= 0 && i < TAMANHOS.length ? i : 1;
  } catch {
    return 1;
  }
}

const semAssinatura = () => () => {};

/**
 * Manter a tela acesa (Screen Wake Lock), para a tela não apagar no meio do canto. Só nos navegadores
 * que têm; ao voltar para a aba, o navegador solta a trava e ela é pedida de novo.
 */
function useTelaAcesa() {
  const suportado = useSyncExternalStore(semAssinatura, () => "wakeLock" in navigator, () => false);
  const [ligada, setLigada] = useState(false);
  const trava = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (!ligada) return;
    let cancelado = false;
    async function pedir() {
      try {
        const nova = await navigator.wakeLock.request("screen");
        if (cancelado) await nova.release();
        else trava.current = nova;
      } catch {
        setLigada(false);
      }
    }
    void pedir();
    const aoVoltar = () => {
      if (document.visibilityState === "visible") void pedir();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      cancelado = true;
      document.removeEventListener("visibilitychange", aoVoltar);
      void trava.current?.release();
      trava.current = null;
    };
  }, [ligada]);

  return { suportado, ligada, alternar: () => setLigada((v) => !v) };
}

/**
 * A cifra em texto de uma música, no tom escolhido. `?tom=G` abre já nesse tom; `?modo=letra` abre só a
 * letra (o "Ver a letra completa" da página da música), e dá para passar para a cifra.
 */
export default function CifraPage() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

function Carregando() {
  return (
    <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" />
      Carregando a cifra...
    </div>
  );
}

const botaoDaBarra =
  "flex h-10 min-w-9 items-center justify-center rounded-lg px-2 text-sm font-semibold transition-colors";

function Conteudo() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const busca = useSearchParams();
  const tomPedido = busca.get("tom");
  const [musica, setMusica] = useState<MusicaComCifra | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [delta, setDelta] = useState(0);
  const [modo, setModo] = useState<"cifra" | "letra">(busca.get("modo") === "letra" ? "letra" : "cifra");
  const [tamanho, setTamanho] = useState(tamanhoGuardado);
  const telaAcesa = useTelaAcesa();

  useEffect(() => {
    const supabase = createSupabaseBrowser();
    supabase
      .from("musicas")
      .select("id, titulo, autor_letra, autor_melodia, cifra_chordpro, tem_cifra, tom_original, fontes")
      .eq("id", id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) {
          setErro(`Erro ao carregar a música: ${error.message}`);
          return;
        }
        if (!data) {
          setErro("Música não encontrada.");
          return;
        }
        const m = data as MusicaComCifra;
        // Só a letra (sem acordes): não há cifra para mostrar.
        if (!m.tem_cifra) setModo("letra");
        const base = m.cifra_chordpro ? tomBaseDa(m.cifra_chordpro, m.tom_original) : null;
        if (base && tomPedido) setDelta(normalizar(distanciaEntreTons(base, tomPedido)));
        setMusica(m);
      });
  }, [id, tomPedido]);

  const chordpro = musica?.cifra_chordpro ?? "";
  const base = useMemo(
    () => (chordpro ? tomBaseDa(chordpro, musica?.tom_original) : null),
    [chordpro, musica?.tom_original]
  );
  const tomAtual = base ? transporTom(base, delta) : null;
  const { musica: cifra } = useMemo(
    () => cifraNoTom(chordpro, musica?.tom_original, tomAtual),
    [chordpro, musica?.tom_original, tomAtual]
  );
  const capo = tomAtual ? sugerirCapo(tomAtual) : null;

  const mudarTamanho = (passo: number) =>
    setTamanho((atual) => Math.min(Math.max(atual + passo, 0), TAMANHOS.length - 1));

  useEffect(() => {
    try {
      localStorage.setItem(CHAVE_DO_TAMANHO, String(tamanho));
    } catch {
      // Sem armazenamento: vale só nesta tela.
    }
  }, [tamanho]);

  // Volta para de onde veio (a montagem, que fica guardada, ou a música); aberta direto (link colado, outra
  // aba), não há para onde voltar: vai para o início.
  const voltar = () => (window.history.length > 1 ? router.back() : router.push("/"));

  if (erro)
    return (
      <div className="mx-auto max-w-3xl px-4 sm:py-8">
        <Cabecalho titulo="Cifra" aoVoltar={voltar} />
        <Aviso mensagem={{ tipo: "erro", texto: erro }} />
      </div>
    );
  if (!musica) return <Carregando />;

  const autores = textoDosAutores(musica);
  const fontes = lerFontes(musica.fontes).map(rotuloDaFonte);
  const temCifra = Boolean(chordpro.trim());

  return (
    // Com a cifra, embaixo fica o espaço da barra de ferramentas, também no computador (sm:pt, não sm:py).
    <div
      className={cn(
        "mx-auto max-w-3xl px-4 print:max-w-none print:p-0",
        temCifra ? "pb-24 sm:pt-8" : "sm:py-8"
      )}
    >
      <Cabecalho
        titulo={musica.titulo}
        descricao={[autores, ...fontes].filter(Boolean).join(" · ") || undefined}
        aoVoltar={voltar}
        acoes={
          temCifra && (
            <Button variant="ghost" size="icon" onClick={() => window.print()} aria-label="Imprimir" title="Imprimir">
              <Printer className="h-5 w-5" />
            </Button>
          )
        }
      />

      {/* Na folha impressa: o título, os autores e o tom */}
      <div className="mb-2 hidden items-start gap-3 border-b pb-2 print:flex">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold">{musica.titulo}</h1>
          {autores && <p className="text-sm text-black">{autores}</p>}
        </div>
        {modo === "cifra" && tomAtual && <p className="shrink-0 text-sm font-bold">Tom: {tomAtual}</p>}
      </div>

      {!temCifra ? (
        <div className="rounded-2xl border-2 border-dashed p-8 text-center text-sm text-muted-foreground">
          Esta música ainda não tem a cifra em texto. Para incluir, edite a música em Músicas.
        </div>
      ) : (
        <>
          {/* No celular, os autores e as fontes (no computador, ficam no cabeçalho) */}
          {(autores || fontes.length > 0) && (
            <p className="mb-2 text-xs text-muted-foreground sm:hidden print:hidden">
              {[autores, ...fontes].filter(Boolean).join(" · ")}
            </p>
          )}
          {/* Uma linha sempre do mesmo tamanho: mudar o tom (o capo aparece e some) não empurra a cifra. */}
          {modo === "cifra" && base && (
            <div className="mb-3 flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1 print:hidden">
              {capo && (
                <span
                  className="rounded-lg bg-dourado-suave px-2.5 py-1 text-xs font-semibold text-dourado-texto"
                  title={`Violão: capotraste na ${capo.casa}ª casa, com as formas de ${capo.forma}`}
                >
                  Capo na {capo.casa}ª casa, formas de {capo.forma}
                </span>
              )}
              <button
                type="button"
                className={cn(
                  "text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground",
                  delta === 0 && "invisible"
                )}
                onClick={() => setDelta(0)}
              >
                Tom original ({base})
              </button>
            </div>
          )}

          <div
            className="rounded-2xl border bg-card p-4 print:rounded-none print:border-0 print:p-0"
            style={{ fontSize: `${TAMANHOS[tamanho]}rem` }}
          >
            <Cifra musica={cifra} modo={modo} className="text-[1em] print:text-[12pt]" />
          </div>

          {/* As ferramentas, no polegar */}
          <div className="fixed inset-x-0 bottom-[var(--altura-abas)] z-30 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-background/85 print:hidden">
            <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-1.5 px-2.5 py-2">
              {modo === "cifra" && tomAtual ? (
                <SeletorDeTom compacto tom={tomAtual} aoMudar={(d) => setDelta((x) => normalizar(x + d))} />
              ) : (
                <span />
              )}
              {musica.tem_cifra && (
              <div role="group" aria-label="Mostrar" className="flex overflow-hidden rounded-lg border">
                {(["cifra", "letra"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={modo === m}
                    onClick={() => setModo(m)}
                    className={cn(
                      "h-9 px-2.5 text-sm font-medium transition-colors [&+&]:border-l",
                      modo === m ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-accent"
                    )}
                  >
                    {m === "cifra" ? "Cifra" : "Letra"}
                  </button>
                ))}
              </div>
              )}
              <div className="flex items-center">
                <button
                  type="button"
                  className={cn(botaoDaBarra, "text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40")}
                  onClick={() => mudarTamanho(-1)}
                  disabled={tamanho === 0}
                  aria-label="Letra menor"
                  title="Letra menor"
                >
                  A<span className="text-[0.7em]">−</span>
                </button>
                <button
                  type="button"
                  className={cn(botaoDaBarra, "text-lg text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40")}
                  onClick={() => mudarTamanho(1)}
                  disabled={tamanho === TAMANHOS.length - 1}
                  aria-label="Letra maior"
                  title="Letra maior"
                >
                  A<span className="text-[0.6em]">+</span>
                </button>
                {telaAcesa.suportado && (
                  <button
                    type="button"
                    aria-pressed={telaAcesa.ligada}
                    onClick={telaAcesa.alternar}
                    aria-label="Manter a tela acesa"
                    title={telaAcesa.ligada ? "A tela fica acesa (toque para desligar)" : "Manter a tela acesa"}
                    className={cn(
                      botaoDaBarra,
                      "ml-0.5",
                      telaAcesa.ligada
                        ? "bg-dourado-suave text-dourado-texto"
                        : "text-muted-foreground hover:bg-accent hover:text-foreground"
                    )}
                  >
                    <Sun className="h-5 w-5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
