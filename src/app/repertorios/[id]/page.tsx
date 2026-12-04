"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowUpRight, ChevronRight, FileDown, Loader2, Pencil, Repeat, Share2, Trash2 } from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { Aviso, deixarRecado, type Mensagem } from "@/components/aviso";
import { Cabecalho } from "@/components/cabecalho";
import { useConfirmar } from "@/components/confirmacao";
import { MenuDeAcoes } from "@/components/menu-acoes";
import { JanelaDeMissas } from "@/components/seletor-de-missa";
import { avisoDoCompartilhar, compartilharTexto, textoParaCompartilhar } from "@/lib/compartilhar";
import type { MergeProgresso } from "@/lib/merge-pdfs-client";
import { COLUNAS_MISSA, corDaMissa, type MissaDoCadastro } from "@/lib/missas";
import { usaCifraDigitada, type MusicaDoPdf } from "@/lib/itens-pdf";
import {
  baixarPdf,
  COLUNAS_DA_MUSICA_DO_PDF,
  COLUNAS_DO_SALVO,
  emOrdem,
  formatoDe,
  pdfDoSalvo,
  pedirAbertura,
  type MusicaDoSalvo,
  type RepertorioSalvo,
} from "@/lib/repertorio-salvo";
import { rotuloDoTipo } from "@/lib/tipos-de-missa";
import { cn } from "@/lib/utils";

/** A música do salvo: o que vai no PDF e o vídeo (para compartilhar). */
type MusicaDaPagina = MusicaDoPdf & { youtube_url: string | null };

/** O grupo do salvo, como na lista: o tempo principal da missa; os sacramentos à parte. */
function grupoDa(missa: MissaDoCadastro | null): string {
  if (missa?.chave?.startsWith("sacramento:")) return "Sacramento";
  return missa?.tempo ?? "Celebração";
}

/** "Cifras", "Partituras" ou "Cifras e partituras", pelo que cada canto tem no salvo. */
function rotuloDoFormato(rep: RepertorioSalvo): string {
  const tipos = new Set(rep.repertorio_musicas.map((l) => formatoDe(l.tipo_exportacao)));
  if (tipos.size > 1) return "Cifras e partituras";
  return (tipos.values().next().value ?? formatoDe(rep.tipo_exportacao)) === "partitura" ? "Partituras" : "Cifras";
}

/**
 * O repertório salvo (todos): os cantos na ordem da missa, com o que de cada um vai no PDF (a cifra digitada no
 * tom salvo, abre no app; o PDF da cifra ou da partitura, fora dele). "Editar" leva a montagem como foi
 * salva à tela inicial; "PDF" gera de novo; "Compartilhar" manda para quem canta o texto com os cantos e os links
 * do YouTube (lib/compartilhar.ts). No ⋮, "Usar em outra missa" (os cantos, na missa escolhida na janela) e
 * "Excluir…".
 */
export default function RepertorioPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const confirmar = useConfirmar();
  const [rep, setRep] = useState<RepertorioSalvo | null>(null);
  const [missas, setMissas] = useState<MissaDoCadastro[]>([]);
  const [musicas, setMusicas] = useState<Map<string, MusicaDaPagina>>(new Map());
  const [naoAchou, setNaoAchou] = useState(false);
  const [mensagem, setMensagem] = useState<Mensagem | null>(null);
  const [gerando, setGerando] = useState(false);
  const [progresso, setProgresso] = useState<MergeProgresso | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  const [escolhendoMissa, setEscolhendoMissa] = useState(false);

  useEffect(() => {
    const supabase = createSupabaseBrowser();
    Promise.all([
      supabase.from("repertorios").select(COLUNAS_DO_SALVO).eq("id", id).maybeSingle(),
      supabase.from("missas").select(COLUNAS_MISSA).order("ordem", { ascending: true }),
    ]).then(async ([{ data, error }, rMissas]) => {
      if (error) {
        setMensagem({ tipo: "erro", texto: `Erro ao carregar o repertório: ${error.message}` });
        return;
      }
      if (!data) {
        setNaoAchou(true);
        return;
      }
      const salvo = data as unknown as RepertorioSalvo;
      const ids = [...new Set(salvo.repertorio_musicas.map((l) => l.musica_id))];
      const rMusicas = ids.length
        ? await supabase.from("musicas").select(`${COLUNAS_DA_MUSICA_DO_PDF}, youtube_url`).in("id", ids)
        : { data: [], error: null };
      if (rMusicas.error) setMensagem({ tipo: "erro", texto: `Erro ao carregar as músicas: ${rMusicas.error.message}` });
      setMusicas(new Map(((rMusicas.data ?? []) as MusicaDaPagina[]).map((m) => [m.id, m])));
      setMissas((rMissas.data ?? []) as MissaDoCadastro[]);
      setRep(salvo);
    });
  }, [id]);

  // Volta para os Salvos (ou de onde veio); aberta direto, vai para a lista.
  const voltar = () => (window.history.length > 1 ? router.back() : router.push("/repertorios"));

  const missa = rep ? (missas.find((m) => m.id === rep.missa_id) ?? null) : null;
  const cor = missa ? corDaMissa(missa, null) : null;
  const linhas = rep ? emOrdem(rep.repertorio_musicas).filter((l) => musicas.has(l.musica_id)) : [];

  function editarNoMontar() {
    if (!rep) return;
    pedirAbertura({ id: rep.id });
    router.push("/");
  }

  function usarEmOutraMissa(missaId: string, tempo: string | null) {
    if (!rep) return;
    pedirAbertura({ id: rep.id, missaId, tempo });
    // A janela, ao fechar, tira da história a entrada que pôs (history.back): ir ao Montar antes disso fazia o
    // "voltar" dela desfazer a ida. Vai depois do popstate (ou, se ela não tinha entrada, logo em seguida).
    let foi = false;
    const ir = () => {
      if (foi) return;
      foi = true;
      window.removeEventListener("popstate", ir);
      router.push("/");
    };
    window.addEventListener("popstate", ir);
    setTimeout(ir, 600);
  }

  async function gerarPdf() {
    if (!rep) return;
    setGerando(true);
    setMensagem(null);
    try {
      baixarPdf(await pdfDoSalvo(createSupabaseBrowser(), rep.repertorio_musicas, setProgresso), rep.nome);
      setMensagem({ tipo: "sucesso", texto: `PDF de "${rep.nome}" gerado.` });
    } catch (err) {
      setMensagem({ tipo: "erro", texto: err instanceof Error ? err.message : "Erro ao gerar PDF." });
    } finally {
      setGerando(false);
      setProgresso(null);
    }
  }

  async function compartilhar() {
    if (!rep) return;
    setMensagem(null);
    const cantos = linhas.map((l) => {
      const m = musicas.get(l.musica_id)!;
      return { momento: l.momento ?? "Outros cantos", titulo: m.titulo, youtube: m.youtube_url };
    });
    const titulo = missa?.nome ?? rep.nome;
    setMensagem(avisoDoCompartilhar(await compartilharTexto(titulo, textoParaCompartilhar(titulo, rep.nome, cantos))));
  }

  async function excluir() {
    if (!rep) return;
    const ok = await confirmar({
      titulo: "Excluir repertório?",
      texto: (
        <>
          <strong className="font-semibold text-foreground">{rep.nome}</strong> será excluído. Esta ação não pode ser
          desfeita.
        </>
      ),
      acao: "Excluir",
      perigo: true,
    });
    if (!ok) return;
    setExcluindo(true);
    const { error } = await createSupabaseBrowser().from("repertorios").delete().eq("id", rep.id);
    if (error) {
      setExcluindo(false);
      setMensagem({ tipo: "erro", texto: `Erro ao excluir: ${error.message}` });
      return;
    }
    deixarRecado({ tipo: "sucesso", texto: `"${rep.nome}" excluído.` });
    router.replace("/repertorios");
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pb-8 sm:py-8">
      <Cabecalho
        className="mb-3"
        titulo={
          rep ? (
            <>
              <span className="sm:hidden">Repertório</span>
              <span className="hidden sm:inline">{rep.nome}</span>
            </>
          ) : (
            "Repertório"
          )
        }
        descricao={missa?.nome}
        aoVoltar={voltar}
        acoes={
          rep && (
            <MenuDeAcoes
              rotulo={`Mais ações de ${rep.nome}`}
              acoes={[
                {
                  rotulo: "Usar em outra missa",
                  icone: <Repeat />,
                  aoEscolher: () => setEscolhendoMissa(true),
                },
                {
                  rotulo: "Excluir…",
                  icone: <Trash2 />,
                  perigo: true,
                  desabilitada: excluindo,
                  aoEscolher: () => void excluir(),
                },
              ]}
            />
          )
        }
      />
      <Aviso mensagem={mensagem} aoFechar={() => setMensagem(null)} className="mb-3" />

      {naoAchou && (
        <div className="py-16 text-center text-sm text-muted-foreground">
          <p>Repertório não encontrado: pode ter sido excluído.</p>
          <Link href="/repertorios" className="mt-4 inline-block font-semibold text-primary underline-offset-2 hover:underline">
            Ver os repertórios salvos
          </Link>
        </div>
      )}

      {!rep && !naoAchou && !mensagem && (
        <p className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Carregando o repertório...
        </p>
      )}

      {rep && (
        <div data-cor={cor ?? undefined} className="space-y-3">
          <div>
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <span aria-hidden className={cn("h-2 w-2 rounded-full", cor ? "bg-liturgica" : "bg-border")} />
              {grupoDa(missa)}
            </p>
            {/* No computador o nome já é o título da página. */}
            <h2 className="mt-1 font-serif text-xl font-semibold leading-snug sm:hidden">{rep.nome}</h2>
            <p className="mt-0.5 text-sm sm:hidden">{missa?.nome ?? "—"}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {rotuloDoTipo(rep.tipo_missa)} · {rotuloDoFormato(rep)} · salvo em{" "}
              {new Date(rep.updated_at).toLocaleDateString("pt-BR")}
            </p>
          </div>

          {/* No celular, Editar e PDF lado a lado e o Compartilhar embaixo; no computador, os três numa linha. */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
            <Acao
              principal
              icone={<Pencil />}
              rotulo="Editar"
              detalhe="Trocar cantos e tons"
              aoTocar={editarNoMontar}
            />
            <Acao
              icone={gerando ? <Loader2 className="animate-spin" /> : <FileDown />}
              rotulo="PDF"
              detalhe={
                gerando
                  ? progresso?.fase === "download"
                    ? `Baixando ${progresso.baixados}/${progresso.total}...`
                    : "Gerando..."
                  : "No formato e no tom salvos"
              }
              desabilitada={gerando || linhas.length === 0}
              aoTocar={() => void gerarPdf()}
            />
            <Acao
              className="col-span-2 sm:col-span-1"
              icone={<Share2 />}
              rotulo="Compartilhar"
              detalhe="Os cantos e os links para ouvir"
              desabilitada={linhas.length === 0}
              aoTocar={() => void compartilhar()}
            />
          </div>

          <section className="rounded-2xl border bg-card px-3.5 pb-1 pt-3">
            <h2 className="font-serif text-base font-semibold">Na ordem da missa</h2>
            {linhas.length === 0 ? (
              <p className="py-3 text-sm text-muted-foreground">Este repertório não tem músicas.</p>
            ) : (
              <ol className="mt-1 divide-y">
                {linhas.map((l, i) => (
                  <li key={`${i}-${l.musica_id}`}>
                    <LinhaDoSalvo linha={l} musica={musicas.get(l.musica_id)!} />
                  </li>
                ))}
              </ol>
            )}
          </section>
          {linhas.length > 0 && (
            <p className="px-1 text-xs text-muted-foreground">
              Tocar num canto abre a cifra no tom salvo (ou o PDF).
            </p>
          )}
        </div>
      )}

      {escolhendoMissa && rep && (
        <JanelaDeMissas
          missas={missas.filter((m) => m.tempos.length > 0)}
          valor={rep.missa_id}
          tempo={null}
          aoEscolher={usarEmOutraMissa}
          aoFechar={() => setEscolhendoMissa(false)}
        />
      )}
    </div>
  );
}

/** Um dos botões grandes (como os da página da música): o ícone num círculo, o nome e o detalhe. */
function Acao({
  principal = false,
  icone,
  rotulo,
  detalhe,
  desabilitada = false,
  className,
  aoTocar,
}: {
  principal?: boolean;
  icone: ReactNode;
  rotulo: string;
  detalhe: string;
  desabilitada?: boolean;
  className?: string;
  aoTocar: () => void;
}) {
  return (
    <button
      type="button"
      onClick={aoTocar}
      disabled={desabilitada}
      className={cn(
        "flex min-h-14 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors disabled:opacity-70",
        principal ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90" : "bg-card hover:bg-accent",
        className
      )}
    >
      <span
        aria-hidden
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-full [&_svg]:h-[17px] [&_svg]:w-[17px]",
          principal ? "bg-primary-foreground/15" : "bg-secondary text-primary"
        )}
      >
        {icone}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold leading-tight">{rotulo}</span>
        <span className={cn("block text-xs", principal ? "opacity-80" : "text-muted-foreground")}>{detalhe}</span>
      </span>
    </button>
  );
}

/**
 * Um canto do salvo: o momento, o título e o que vai no PDF. A cifra digitada abre no app, no tom salvo (o
 * "voltar" volta para cá); o PDF da cifra ou da partitura abre fora. Sem nada no formato salvo, não abre.
 */
function LinhaDoSalvo({ linha, musica }: { linha: MusicaDoSalvo; musica: MusicaDoPdf }) {
  const formato = formatoDe(linha.tipo_exportacao);
  const tom = linha.tom ?? musica.tom_original;
  const pdf = formato === "cifra" ? musica.cifra_pdf_url : musica.partitura_pdf_url;
  const digitada = usaCifraDigitada(musica, formato);

  const etiqueta = digitada ? (tom ?? "Cifra") : pdf ? (formato === "cifra" ? "Cifra" : "Partitura") : "Sem PDF";
  const classe = "grid grid-cols-[5.5rem_minmax(0,1fr)_auto_1rem] items-center gap-2 py-2.5 sm:grid-cols-[8rem_minmax(0,1fr)_auto_1rem]";
  const conteudo = (
    <>
      <span className="text-xs text-muted-foreground">{linha.momento ?? ""}</span>
      <span className="text-sm leading-snug">{musica.titulo}</span>
      <span
        className={cn(
          "rounded-md px-1.5 py-0.5 text-[11px] font-semibold",
          digitada ? "bg-muted font-mono text-muted-foreground" : pdf ? "bg-muted text-muted-foreground" : "text-amber-700 dark:text-amber-400"
        )}
      >
        {etiqueta}
      </span>
      {digitada ? (
        <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
      ) : pdf ? (
        <ArrowUpRight className="h-4 w-4 text-muted-foreground" aria-hidden />
      ) : (
        <span />
      )}
    </>
  );

  if (digitada)
    return (
      <Link
        href={`/cifra/${musica.id}${tom ? `?tom=${encodeURIComponent(tom)}` : ""}`}
        className={cn(classe, "-mx-1.5 rounded-lg px-1.5 transition-colors hover:bg-accent/50")}
      >
        {conteudo}
      </Link>
    );
  if (pdf)
    return (
      <a
        href={pdf}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(classe, "-mx-1.5 rounded-lg px-1.5 transition-colors hover:bg-accent/50")}
      >
        {conteudo}
      </a>
    );
  return <div className={classe}>{conteudo}</div>;
}
