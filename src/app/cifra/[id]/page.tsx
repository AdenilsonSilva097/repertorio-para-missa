"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, ExternalLink, Loader2, Printer, Share2, Sun } from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { AnotacaoDoCanto } from "@/components/anotacao-do-canto";
import { Aviso } from "@/components/aviso";
import { Cabecalho } from "@/components/cabecalho";
import { Cifra } from "@/components/cifra";
import { useCompartilharPdf } from "@/components/compartilhar-pdf";
import { SeletorDeTom } from "@/components/seletor-tom";
import { Button, buttonVariants } from "@/components/ui/button";
import { cifraNoTom, tomBaseDa } from "@/lib/cifra-linhas";
import { distanciaEntreTons, sugerirCapo, transporTom } from "@/lib/cifras";
import { nomeDoPdf } from "@/lib/folha-pdf";
import { lerFontes, rotuloDaFonte } from "@/lib/fontes";
import { textoDosAutores } from "@/lib/itens-pdf";
import { enderecoDoCanto, lerRoteiro, type CantoDoRoteiro, type RoteiroDaCifra } from "@/lib/roteiro-da-cifra";
import { cn } from "@/lib/utils";
import { blocoDoVersiculo, comVersiculo } from "@/lib/versiculos";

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
  /** A letra é só o refrão: o versículo vem da missa (020), pelo `?versiculo=` do Montar ou do salvo. */
  versiculo_da_missa?: boolean;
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

/* Ligada num canto, a tela continua acesa nos outros ("Anterior", "Próximo"): a escolha vale até recarregar. */
let telaAcesaPedida = false;

/**
 * Manter a tela acesa (Screen Wake Lock), para a tela não apagar no meio do canto. Só nos navegadores
 * que têm; ao voltar para a aba, o navegador solta a trava e ela é pedida de novo.
 */
function useTelaAcesa() {
  const suportado = useSyncExternalStore(semAssinatura, () => "wakeLock" in navigator, () => false);
  const [ligada, setLigadaAqui] = useState(() => telaAcesaPedida);
  const setLigada = useCallback((valor: boolean | ((atual: boolean) => boolean)) => {
    setLigadaAqui((atual) => {
      const nova = typeof valor === "function" ? valor(atual) : valor;
      telaAcesaPedida = nova;
      return nova;
    });
  }, []);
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
  }, [ligada, setLigada]);

  return { suportado, ligada, alternar: () => setLigada((v) => !v) };
}

/**
 * A cifra em texto de uma música, no tom escolhido. `?tom=G` abre já nesse tom; `?modo=letra` abre só a
 * letra (o "Ver a letra completa" da página da música), e dá para passar para a cifra.
 *
 * No cabeçalho, "Compartilhar" manda o PDF do que está na tela (a cifra no tom, ou só a letra), feito no aparelho
 * só no toque (lib/pdf-da-cifra.ts, components/compartilhar-pdf.tsx; pedido do usuário, 2026-12-05), e "Imprimir".
 *
 * Aberta de um repertório salvo (`?canto=3`, lib/roteiro-da-cifra.ts), diz o momento e a posição ("Entrada · 3 de
 * 12") e, depois da cifra, "Anterior" e "Próximo", para passar de um canto ao outro na missa (pedido do usuário,
 * 2026-12-05). Trocam o endereço sem empilhar: o "voltar" volta ao salvo. O canto que sai em PDF é um passo com
 * "Abrir a partitura" (abre fora); o que não tem nada diz que sai só com o título.
 *
 * `?versiculo=<id>` (o Montar e o salvo, na Aclamação; migração 020): a música cujo versículo vem da missa mostra,
 * depois do refrão, o versículo com os acordes dela (no tom da tela) ou, sem eles, só o texto; no PDF também.
 * Aberta sem ele (da página da música), diz que o versículo muda com a missa.
 */
export default function CifraPage() {
  return (
    <Suspense fallback={<Carregando />}>
      <ConteudoDoEndereco />
    </Suspense>
  );
}

/** Cada endereço começa do zero (outra música, ou a mesma noutro tom, no "Próximo"): o tom, o modo, o aviso do PDF. */
function ConteudoDoEndereco() {
  const { id } = useParams<{ id: string }>();
  const busca = useSearchParams();
  return <Conteudo key={`${id}?${busca.toString()}`} />;
}

/** O canto do roteiro que o endereço pede, se for desta música (o roteiro é de outro salvo, ou ficou velho: sem ele). */
function cantoDoEndereco(roteiro: RoteiroDaCifra | null, id: string, posicao: string | null) {
  const n = posicao === null ? NaN : Number(posicao);
  if (!roteiro || !Number.isInteger(n) || roteiro.cantos[n]?.id !== id) return null;
  return {
    n,
    canto: roteiro.cantos[n],
    total: roteiro.cantos.length,
    anterior: roteiro.cantos[n - 1] ?? null,
    proximo: roteiro.cantos[n + 1] ?? null,
  };
}

function Carregando() {
  return (
    <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" />
      Carregando a cifra...
    </div>
  );
}

/**
 * "Anterior" e "Próximo", depois da cifra (a barra de baixo já está cheia): o momento pequeno em cima e o título
 * embaixo (até duas linhas: cortado, não se sabia qual canto vinha), como no passo do Montar; sozinho (no primeiro
 * e no último canto), na largura toda. Trocam o endereço sem empilhar (`replace`).
 */
function AnteriorEProximo({
  n,
  anterior,
  proximo,
}: {
  n: number;
  anterior: CantoDoRoteiro | null;
  proximo: CantoDoRoteiro | null;
}) {
  if (!anterior && !proximo) return null;
  const os2 = Boolean(anterior && proximo);
  const botao = "h-auto min-h-[52px] min-w-0 gap-1.5 whitespace-normal px-3 py-2";
  return (
    <nav aria-label="Cantos do repertório" className={cn("mt-4 grid gap-2 print:hidden", os2 && "grid-cols-2")}>
      {anterior && (
        <Link replace href={enderecoDoCanto(anterior, n - 1)} className={cn(buttonVariants({ variant: "outline" }), botao)}>
          <ChevronLeft />
          <RotuloDoCanto
            de={`Anterior · ${anterior.momento}`}
            titulo={anterior.titulo}
            alinhar={os2 ? "text-left" : "text-center"}
          />
        </Link>
      )}
      {proximo && (
        <Link replace href={enderecoDoCanto(proximo, n + 1)} className={cn(buttonVariants(), botao)}>
          <RotuloDoCanto
            de={`Próximo · ${proximo.momento}`}
            titulo={proximo.titulo}
            alinhar={os2 ? "text-right" : "text-center"}
          />
          <ChevronRight />
        </Link>
      )}
    </nav>
  );
}

function RotuloDoCanto({ de, titulo, alinhar }: { de: string; titulo: string; alinhar: string }) {
  return (
    <span className={cn("flex min-w-0 flex-1 flex-col leading-tight", alinhar)}>
      <span className="truncate text-[11px] font-medium opacity-75">{de}</span>
      <span className="line-clamp-2 break-words">{titulo}</span>
    </span>
  );
}

/** O canto do salvo que não sai pela letra nem pela cifra digitada: o PDF (abre fora) ou só o título. */
function PassoSemTexto({ canto }: { canto: CantoDoRoteiro }) {
  const deQue = canto.pdfDe === "partitura" ? "a partitura" : "a cifra em PDF";
  return (
    <div className="rounded-2xl border bg-card p-5 text-center">
      {canto.pdf ? (
        <>
          <p className="text-sm text-muted-foreground">Neste repertório, o canto sai com {deQue}.</p>
          <a
            href={canto.pdf}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants({ variant: "outline" }), "mt-4 h-12 w-full gap-2")}
          >
            <ExternalLink />
            Abrir {deQue}
          </a>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          Esta música não tem letra, cifra nem partitura: no PDF do repertório, sai só o título.
        </p>
      )}
    </div>
  );
}

const botaoDaBarra =
  "flex h-10 min-w-9 items-center justify-center rounded-lg px-2 text-sm font-semibold transition-colors";

/**
 * Os autores numa linha e, embaixo, as fontes: com mais de uma, só a 1ª (cortada, se não couber) e "+2", que abre
 * as outras, uma por linha (juntas com "·", não se sabia onde uma fonte acabava: "Álbum da CNBB · Vinde,
 * adoremos!" é uma só). Só conteúdo de linha (span, button): no computador, vai dentro do <p> do cabeçalho.
 */
function DadosDaMusica({ autores, fontes }: { autores: string; fontes: string[] }) {
  const [abertas, setAbertas] = useState(false);
  const linha = (texto: string) => (
    <span key={texto} className="block">
      {texto}
    </span>
  );
  return (
    <>
      {autores && linha(autores)}
      {fontes.length > 1 && !abertas ? (
        <button
          type="button"
          aria-expanded={false}
          aria-label={`Fontes: ${fontes.join("; ")}. Ver todas`}
          title="Ver todas as fontes"
          onClick={() => setAbertas(true)}
          // A linha é baixa: o toque vale numa faixa de 44 px em volta dela, sem empurrar nada.
          className="relative flex w-full min-w-0 items-center gap-1.5 text-left after:absolute after:inset-x-0 after:-inset-y-3.5 hover:text-foreground"
        >
          <span className="truncate">{fontes[0]}</span>
          <span className="shrink-0 rounded-full border border-current/30 px-1.5 font-semibold text-foreground">
            +{fontes.length - 1}
          </span>
        </button>
      ) : (
        fontes.map(linha)
      )}
    </>
  );
}

function Conteudo() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const busca = useSearchParams();
  const tomPedido = busca.get("tom");
  const versiculoPedido = busca.get("versiculo");
  const [musica, setMusica] = useState<MusicaComCifra | null>(null);
  // O versículo da Aclamação, como entra depois do refrão (`blocoDoVersiculo`); null sem ele.
  const [versiculo, setVersiculo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [delta, setDelta] = useState(0);
  const [modo, setModo] = useState<"cifra" | "letra">(busca.get("modo") === "letra" ? "letra" : "cifra");
  const [tamanho, setTamanho] = useState(tamanhoGuardado);
  const telaAcesa = useTelaAcesa();
  // O roteiro do salvo (o "Anterior" e o "Próximo"): lido uma vez, ao abrir o canto.
  const [roteiro] = useState(() => (typeof window === "undefined" ? null : lerRoteiro()));
  const noRoteiro = cantoDoEndereco(roteiro, id, busca.get("canto"));
  // O recado para quem toca este canto naquele repertório (021).
  const anotacao = noRoteiro?.canto.anotacao ?? null;

  useEffect(() => {
    const supabase = createSupabaseBrowser();
    // O versículo (e os acordes desta música nele) junto com a música: a cifra aparece já com ele, sem pular.
    const doVersiculo = versiculoPedido
      ? Promise.all([
          supabase.from("versiculos").select("texto, referencia").eq("id", versiculoPedido).maybeSingle(),
          supabase
            .from("cifras_do_versiculo")
            .select("cifra")
            .eq("versiculo_id", versiculoPedido)
            .eq("musica_id", id)
            .maybeSingle(),
        ])
      : Promise.resolve(null);
    Promise.all([
      supabase
        .from("musicas")
        .select("id, titulo, autor_letra, autor_melodia, cifra_chordpro, tem_cifra, tom_original, fontes, versiculo_da_missa")
        .eq("id", id)
        .maybeSingle(),
      doVersiculo,
    ]).then(([{ data, error }, rVersiculo]) => {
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
      // Sem o versículo (apagado, ou sem a migração 020), a cifra fica só com o refrão.
      const v = rVersiculo?.[0].data as { texto: string; referencia: string | null } | null | undefined;
      const acordes = (rVersiculo?.[1].data as { cifra: string } | null | undefined)?.cifra ?? null;
      setVersiculo(m.versiculo_da_missa && v ? blocoDoVersiculo(v, acordes) : null);
      setMusica(m);
    });
  }, [id, tomPedido, versiculoPedido]);

  // A cifra da música e, na Aclamação, o versículo depois do refrão (os acordes dele no tom original, como os dela).
  const daMusica = musica?.cifra_chordpro ?? "";
  const tomOriginal = musica?.tom_original ?? null;
  const chordpro = daMusica ? comVersiculo(daMusica, versiculo) : "";
  const base = useMemo(() => (daMusica ? tomBaseDa(daMusica, tomOriginal) : null), [daMusica, tomOriginal]);
  const tomAtual = base ? transporTom(base, delta) : null;
  const { musica: cifra } = useMemo(
    () => cifraNoTom(chordpro, musica?.tom_original, tomAtual),
    [chordpro, musica?.tom_original, tomAtual]
  );
  const capo = tomAtual ? sugerirCapo(tomAtual) : null;

  /* "Compartilhar": o PDF do que está na tela, feito só no toque (a pdf-lib carrega aí, não antes) */
  const pdf = useCompartilharPdf(`${id}|${modo}|${tomAtual ?? ""}|${versiculoPedido ?? ""}|${anotacao ?? ""}`, musica?.titulo ?? "", async () => {
    if (!musica) throw new Error("Sem a música.");
    const { pdfDaCifra } = await import("@/lib/pdf-da-cifra");
    const letra = modo === "letra";
    return {
      pdf: await pdfDaCifra({
        titulo: musica.titulo,
        autores: textoDosAutores(musica) || null,
        chordpro,
        tomOriginal: musica.tom_original,
        tom: letra ? null : tomAtual,
        modo,
        anotacao,
      }),
      arquivo: nomeDoPdf(`${musica.titulo} - ${letra ? "letra" : (tomAtual ?? "cifra")}`),
    };
  });

  /* A altura da barra de baixo (uma ou duas linhas, com ou sem o aviso do PDF): o espaço que a página reserva */
  const [alturaDaBarra, setAlturaDaBarra] = useState(0);
  const medirBarra = useCallback((barra: HTMLDivElement | null) => {
    if (!barra) return;
    const observador = new ResizeObserver(() => setAlturaDaBarra(barra.offsetHeight));
    observador.observe(barra);
    return () => observador.disconnect();
  }, []);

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
  // No roteiro, o canto que sai em PDF (ou sem nada) não mostra o texto, mesmo que a música o tenha.
  const semTexto =
    noRoteiro && (noRoteiro.canto.abre === "pdf" || noRoteiro.canto.abre === "nada") ? noRoteiro.canto : null;
  const temCifra = Boolean(chordpro.trim()) && !semTexto;

  return (
    // Com a cifra, embaixo fica o espaço da barra de ferramentas (a altura medida, que muda com as linhas e o aviso
    // do PDF), também no computador (sm:pt, não sm:py): o fim da cifra não fica por baixo dela.
    <div
      className={cn(
        "mx-auto max-w-3xl px-4 print:max-w-none print:p-0",
        temCifra ? "pb-[calc(var(--altura-da-barra,4.5rem)+1.5rem)] sm:pt-8" : "sm:py-8"
      )}
      style={
        temCifra && alturaDaBarra > 0
          ? ({ "--altura-da-barra": `${alturaDaBarra}px` } as React.CSSProperties)
          : undefined
      }
    >
      <Cabecalho
        titulo={musica.titulo}
        descricao={autores || fontes.length > 0 ? <DadosDaMusica autores={autores} fontes={fontes} /> : undefined}
        aoVoltar={voltar}
        acoes={
          // Só os ícones (a exceção dos botões sem texto): com o texto, o título da música no celular sumia.
          temCifra && (
            <div className="-mr-1.5 flex items-center">
              <Button
                variant="ghost"
                size="icon"
                className="h-11 w-11"
                onClick={() => void pdf.compartilhar()}
                disabled={pdf.fazendo}
                aria-label={modo === "letra" ? "Compartilhar a letra em PDF" : "Compartilhar a cifra em PDF"}
                title={modo === "letra" ? "Compartilhar a letra em PDF" : "Compartilhar a cifra em PDF"}
              >
                {pdf.fazendo ? <Loader2 className="h-5 w-5 animate-spin" /> : <Share2 className="h-5 w-5" />}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-11 w-11"
                onClick={() => window.print()}
                aria-label="Imprimir"
                title="Imprimir"
              >
                <Printer className="h-5 w-5" />
              </Button>
            </div>
          )
        }
      />

      {/* Na folha impressa: o título, os autores e o tom */}
      <div className="mb-2 hidden items-start gap-3 border-b pb-2 print:flex">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold">{musica.titulo}</h1>
          {autores && <p className="text-sm text-black">{autores}</p>}
          {/* O laranja do PDF (COR_DA_ANOTACAO, lib/cifra-pdf.ts) */}
          {anotacao && <p className="mt-1 text-sm font-bold text-[#b93c00]">{anotacao}</p>}
        </div>
        {modo === "cifra" && tomAtual && <p className="shrink-0 text-sm font-bold">Tom: {tomAtual}</p>}
      </div>

      {/* No roteiro do salvo: o momento e a posição */}
      {noRoteiro && (
        <p className="mb-1.5 text-xs font-semibold text-dourado-texto print:hidden">
          {noRoteiro.canto.momento} · {noRoteiro.n + 1} de {noRoteiro.total}
        </p>
      )}
      {anotacao && <AnotacaoDoCanto texto={anotacao} className="mb-3 text-sm print:hidden" />}

      {semTexto ? (
        <>
          {(autores || fontes.length > 0) && (
            <p className="mb-3 text-xs text-muted-foreground sm:hidden">
              <DadosDaMusica autores={autores} fontes={fontes} />
            </p>
          )}
          <PassoSemTexto canto={semTexto} />
        </>
      ) : !temCifra ? (
        <div className="rounded-2xl border-2 border-dashed p-8 text-center text-sm text-muted-foreground">
          Esta música ainda não tem a cifra em texto. Para incluir, edite a música em Músicas.
        </div>
      ) : (
        <>
          {/* No celular, os autores e as fontes (no computador, ficam no cabeçalho) */}
          {(autores || fontes.length > 0) && (
            <p className="mb-3 text-xs text-muted-foreground sm:hidden print:hidden">
              <DadosDaMusica autores={autores} fontes={fontes} />
            </p>
          )}
          {/* O capo e a volta ao tom original. Só quando há o que mostrar: antes a linha ficava reservada (para mudar
              o tom sem empurrar a cifra) e, no tom original sem capo, era um espaço em branco (pedido do usuário,
              2026-12-05, de tirá-lo). */}
          {modo === "cifra" && base && (capo || delta !== 0) && (
            <div className="mb-3 flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1 print:hidden">
              {capo && (
                <span
                  className="rounded-lg bg-dourado-suave px-2.5 py-1 text-xs font-semibold text-dourado-texto"
                  title={`Violão: capotraste na ${capo.casa}ª casa, com as formas de ${capo.forma}`}
                >
                  Capo na {capo.casa}ª casa, formas de {capo.forma}
                </span>
              )}
              {delta !== 0 && (
                <button
                  type="button"
                  // O texto é pequeno: o toque vale numa faixa de 44 px em volta dele, sem mudar o desenho.
                  className="relative text-xs text-muted-foreground underline underline-offset-2 after:absolute after:-inset-x-2 after:-inset-y-3.5 hover:text-foreground"
                  onClick={() => setDelta(0)}
                >
                  Tom original ({base})
                </button>
              )}
            </div>
          )}

          <div
            className="rounded-2xl border bg-card p-4 print:rounded-none print:border-0 print:p-0"
            style={{ fontSize: `${TAMANHOS[tamanho]}rem` }}
          >
            <Cifra musica={cifra} modo={modo} className="text-[1em] print:text-[12pt]" />
          </div>

          {/* Aberta da música (sem o versículo de uma missa): o porquê de sair só o refrão. */}
          {musica.versiculo_da_missa && !versiculo && (
            <p className="mt-2 px-1 text-xs text-muted-foreground print:hidden">
              O versículo muda com a missa. Ele aparece quando a cifra é aberta pelo Montar ou por um repertório salvo.
            </p>
          )}

          {noRoteiro && <AnteriorEProximo n={noRoteiro.n} anterior={noRoteiro.anterior} proximo={noRoteiro.proximo} />}

          {/* As ferramentas, no polegar */}
          <div
            ref={medirBarra}
            className="fixed inset-x-0 bottom-[var(--altura-abas)] z-30 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-background/85 print:hidden"
          >
            {/* Depois do "Compartilhar": o PDF pronto para mandar (o Safari), o baixado ou o erro */}
            {pdf.aviso && <div className="mx-auto max-w-3xl px-2.5 pt-2">{pdf.aviso}</div>}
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
                      // 44 px de altura (o alvo de toque); a largura é a de antes, e a barra cabe numa linha.
                      "h-11 px-2.5 text-sm font-medium transition-colors [&+&]:border-l",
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

      {/* Sem o texto, o "Anterior" e o "Próximo" ficam logo embaixo do passo */}
      {noRoteiro && !temCifra && (
        <AnteriorEProximo n={noRoteiro.n} anterior={noRoteiro.anterior} proximo={noRoteiro.proximo} />
      )}
    </div>
  );
}
