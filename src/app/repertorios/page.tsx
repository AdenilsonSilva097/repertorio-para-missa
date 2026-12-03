"use client";

import { useEffect, useState } from "react";
import { FileDown, FolderOpen, Loader2, Trash2 } from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { Aviso, type Mensagem } from "@/components/aviso";
import { Cabecalho } from "@/components/cabecalho";
import { useConfirmar } from "@/components/confirmacao";
import { MenuDeAcoes } from "@/components/menu-acoes";
import { Button } from "@/components/ui/button";
import { gerarPdfMesclado, type ItemPdf, type MergeProgresso } from "@/lib/merge-pdfs-client";
import { TEMPOS_DAS_MISSAS } from "@/lib/constants";
import { corDaMissa, rotuloDaMissa, type MissaDoCadastro } from "@/lib/missas";
import { rotuloDoTipo } from "@/lib/tipos-de-missa";
import {
  buscarCifras,
  itemDoPdf,
  usaCifraDigitada,
  type Formato,
  type MusicaDoPdf,
} from "@/lib/itens-pdf";
import { cn } from "@/lib/utils";

type Repertorio = {
  id: string;
  nome: string;
  tipo_exportacao: string;
  tipo_missa: string | null;
  created_at: string;
  updated_at: string;
  missas: MissaDoCadastro | null;
  repertorio_musicas: {
    musica_id: string;
    tipo_exportacao: string;
    tom: string | null;
    posicao: number | null;
  }[];
};

const SACRAMENTOS = "Sacramentos";
const OUTROS = "Outras celebrações";

/** O grupo do repertório: o tempo principal da missa; os sacramentos à parte. */
function grupoDe(rep: Repertorio): string {
  if (rep.missas?.chave?.startsWith("sacramento:")) return SACRAMENTOS;
  return rep.missas?.tempo ?? OUTROS;
}

const ORDEM_DOS_GRUPOS = [...TEMPOS_DAS_MISSAS, SACRAMENTOS, OUTROS];

/** Rótulo do formato: "Misto" quando as músicas têm formatos diferentes; senão o formato único. */
function rotuloFormato(rep: Repertorio): string {
  const tipos = new Set(rep.repertorio_musicas.map((rm) => rm.tipo_exportacao));
  if (tipos.size > 1) return "Misto";
  const unico = tipos.values().next().value ?? rep.tipo_exportacao;
  return unico === "partitura" ? "Partituras" : "Cifras";
}

/**
 * Os repertórios salvos, agrupados pelo tempo da missa e com a faixa da cor litúrgica. O PDF sai de novo
 * com um toque; excluir fica no menu ⋮, longe dele, e pede confirmação.
 */
export default function RepertoriosSalvosPage() {
  const supabase = createSupabaseBrowser();
  const confirmar = useConfirmar();
  const [repertorios, setRepertorios] = useState<Repertorio[]>([]);
  const [loading, setLoading] = useState(true);
  const [filtro, setFiltro] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [gerandoId, setGerandoId] = useState<string | null>(null);
  const [progresso, setProgresso] = useState<MergeProgresso | null>(null);
  const [mensagem, setMensagem] = useState<Mensagem | null>(null);

  async function fetchRepertorios() {
    setLoading(true);
    const { data, error } = await supabase
      .from("repertorios")
      .select(
        "id, nome, tipo_exportacao, tipo_missa, created_at, updated_at, missas(id, nome, tempo, tempos, chave), repertorio_musicas(musica_id, tipo_exportacao, tom, posicao)"
      )
      .order("updated_at", { ascending: false });

    if (error) {
      setMensagem({ tipo: "erro", texto: `Erro ao carregar repertórios: ${error.message}` });
    } else if (data) {
      setRepertorios(data as unknown as Repertorio[]);
    }
    setLoading(false);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchRepertorios();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleDelete(rep: Repertorio) {
    const ok = await confirmar({
      titulo: "Excluir repertório?",
      texto: (
        <>
          <strong className="font-semibold text-foreground">{rep.nome}</strong> será excluído. Esta ação não pode
          ser desfeita.
        </>
      ),
      acao: "Excluir",
      perigo: true,
    });
    if (!ok) return;

    setDeletingId(rep.id);
    setMensagem(null);

    const { error } = await supabase.from("repertorios").delete().eq("id", rep.id);

    if (error) {
      setMensagem({ tipo: "erro", texto: `Erro ao excluir: ${error.message}` });
    } else {
      setMensagem({ tipo: "sucesso", texto: `"${rep.nome}" excluído.` });
      fetchRepertorios();
    }
    setDeletingId(null);
  }

  async function handleGerarPdf(rep: Repertorio) {
    setGerandoId(rep.id);
    setMensagem(null);

    try {
      // Na ordem em que foram salvas (a posição de cada uma, na ordem dos momentos).
      const salvas = rep.repertorio_musicas.slice().sort((a, b) => (a.posicao ?? 0) - (b.posicao ?? 0));
      const musicaIds = [...new Set(salvas.map((rm) => rm.musica_id))];

      if (musicaIds.length === 0) {
        setMensagem({ tipo: "erro", texto: "Este repertório não tem músicas." });
        return;
      }

      const { data: musicas, error: errMusicas } = await supabase
        .from("musicas")
        .select("id, titulo, autor_letra, autor_melodia, cifra_pdf_url, partitura_pdf_url, tem_cifra, tom_original")
        .in("id", musicaIds);
      if (errMusicas) throw new Error(`Erro ao carregar as músicas: ${errMusicas.message}`);

      // Cada música no formato salvo (cifra/partitura); a cifra digitada sai no tom salvo.
      const porId = new Map(((musicas ?? []) as MusicaDoPdf[]).map((m) => [m.id, m]));
      const formatoDe = (tipo: string): Formato => (tipo === "partitura" ? "partitura" : "cifra");
      const cifras = await buscarCifras(
        supabase,
        salvas
          .filter((rm) => {
            const m = porId.get(rm.musica_id);
            return m && usaCifraDigitada(m, formatoDe(rm.tipo_exportacao));
          })
          .map((rm) => rm.musica_id)
      );
      const itens = salvas
        .map((rm) => {
          const m = porId.get(rm.musica_id);
          return m ? itemDoPdf(m, formatoDe(rm.tipo_exportacao), rm.tom, cifras) : null;
        })
        .filter((i): i is ItemPdf => i !== null);

      if (itens.length === 0) {
        setMensagem({ tipo: "erro", texto: "Nenhuma música possui PDF no formato salvo." });
        return;
      }

      setProgresso(null);
      const { blob } = await gerarPdfMesclado(itens, setProgresso);

      const downloadUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = downloadUrl;
      a.download = `${rep.nome.replace(/[^a-zA-Z0-9À-ú\s_-]/g, "")}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(downloadUrl);

      setMensagem({ tipo: "sucesso", texto: `PDF de "${rep.nome}" gerado.` });
    } catch (err) {
      setMensagem({
        tipo: "erro",
        texto: err instanceof Error ? err.message : "Erro ao gerar PDF.",
      });
    } finally {
      setGerandoId(null);
      setProgresso(null);
    }
  }

  // Grupos na ordem do ano litúrgico; dentro de cada um, o mais recente primeiro.
  const grupos = ORDEM_DOS_GRUPOS.map((g) => ({
    grupo: g,
    repertorios: repertorios.filter((r) => grupoDe(r) === g),
  })).filter((g) => g.repertorios.length > 0);
  const visiveis = filtro ? grupos.filter((g) => g.grupo === filtro) : grupos;

  return (
    <div className="mx-auto max-w-3xl px-4 pb-8 sm:py-8">
      <Cabecalho titulo="Repertórios salvos" descricao="Gere de novo o PDF de um repertório já montado" />

      <Aviso mensagem={mensagem} aoFechar={() => setMensagem(null)} className="mb-4" />

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : repertorios.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed px-5 py-10 text-center">
          <FolderOpen className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-serif text-lg font-semibold">Nenhum repertório salvo</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            Monte um repertório e, em &ldquo;Revisar e gerar&rdquo;, salve-o: ele aparece aqui.
          </p>
        </div>
      ) : (
        <>
          {grupos.length > 1 && (
            <div
              role="group"
              aria-label="Filtrar por tempo"
              className="-mx-4 mb-2 flex gap-1.5 overflow-x-auto px-4 pb-2 [scrollbar-width:none]"
            >
              {[null, ...grupos.map((g) => g.grupo)].map((g) => {
                const ativo = filtro === g;
                return (
                  <button
                    key={g ?? "todos"}
                    type="button"
                    aria-pressed={ativo}
                    onClick={() => setFiltro(g)}
                    className={cn(
                      "h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium transition-colors",
                      ativo ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-accent"
                    )}
                  >
                    {g ?? "Todos"}
                  </button>
                );
              })}
            </div>
          )}

          {visiveis.map((g) => (
            <section key={g.grupo} className="mt-4 first:mt-0">
              <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {g.grupo}
              </h2>
              <div className="space-y-2">
                {g.repertorios.map((rep) => {
                  const cor = rep.missas ? corDaMissa(rep.missas, null) : null;
                  const n = rep.repertorio_musicas.length;
                  const gerando = gerandoId === rep.id;
                  return (
                    <article
                      key={rep.id}
                      data-cor={cor ?? undefined}
                      className="relative flex items-center gap-2 rounded-xl border bg-card py-3 pl-5 pr-2"
                    >
                      <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1.5 rounded-l-xl", cor ? "bg-liturgica" : "bg-border")} />
                      <div className="min-w-0 flex-1">
                        <h3 className="font-serif font-semibold leading-snug">{rep.nome}</h3>
                        <p className="mt-0.5 truncate text-sm text-muted-foreground">
                          {rep.missas ? rotuloDaMissa(rep.missas) : "—"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {rotuloDoTipo(rep.tipo_missa)} · {n} {n === 1 ? "canto" : "cantos"} · {rotuloFormato(rep)}{" "}
                          · {new Date(rep.updated_at).toLocaleDateString("pt-BR")}
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="shrink-0"
                        onClick={() => handleGerarPdf(rep)}
                        disabled={gerando || deletingId === rep.id}
                      >
                        {gerando ? (
                          <>
                            <Loader2 className="animate-spin" />
                            {progresso?.fase === "download" ? `${progresso.baixados}/${progresso.total}` : "..."}
                          </>
                        ) : (
                          <>
                            <FileDown />
                            PDF
                          </>
                        )}
                      </Button>
                      <MenuDeAcoes
                        rotulo={`Mais ações de ${rep.nome}`}
                        acoes={[
                          {
                            rotulo: "Excluir…",
                            icone: <Trash2 />,
                            perigo: true,
                            desabilitada: deletingId === rep.id,
                            aoEscolher: () => void handleDelete(rep),
                          },
                        ]}
                      />
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
