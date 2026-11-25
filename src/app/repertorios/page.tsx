"use client";

import { useEffect, useState } from "react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { Button } from "@/components/ui/button";
import {
  FolderOpen,
  Loader2,
  Trash2,
  FileDown,
  Calendar,
  CalendarDays,
} from "lucide-react";
import { ORDEM_MOMENTOS } from "@/lib/constants";
import { gerarPdfMesclado, type ItemPdf, type MergeProgresso } from "@/lib/merge-pdfs-client";
import { dataPorExtenso } from "@/lib/calendario-missas";
import {
  buscarCifras,
  itemDoPdf,
  usaCifraDigitada,
  type Formato,
  type MusicaDoPdf,
} from "@/lib/itens-pdf";

type Repertorio = {
  id: string;
  nome: string;
  tipo_exportacao: string;
  data: string | null;
  created_at: string;
  updated_at: string;
  missas: { id: string; nome: string; tempo: string } | null;
  repertorio_musicas: { musica_id: string; tipo_exportacao: string; tom: string | null }[];
};

export default function RepertoriosSalvosPage() {
  const supabase = createSupabaseBrowser();
  const [repertorios, setRepertorios] = useState<Repertorio[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [gerandoId, setGerandoId] = useState<string | null>(null);
  const [progresso, setProgresso] = useState<MergeProgresso | null>(null);
  const [mensagem, setMensagem] = useState<{ tipo: "sucesso" | "erro"; texto: string } | null>(null);

  async function fetchRepertorios() {
    setLoading(true);
    const { data, error } = await supabase
      .from("repertorios")
      .select("id, nome, tipo_exportacao, data, created_at, updated_at, missas(id, nome, tempo), repertorio_musicas(musica_id, tipo_exportacao, tom)")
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
    if (!confirm(`Excluir o repertório "${rep.nome}"?`)) return;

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
      const musicaIds = rep.repertorio_musicas.map((rm) => rm.musica_id);

      if (musicaIds.length === 0) {
        setMensagem({ tipo: "erro", texto: "Este repertório não tem músicas." });
        setGerandoId(null);
        return;
      }

      // Formato (cifra/partitura) e tom salvos por música.
      const salvoPorMusica = new Map(rep.repertorio_musicas.map((rm) => [rm.musica_id, rm]));
      const formatoDe = (id: string): Formato =>
        salvoPorMusica.get(id)?.tipo_exportacao === "partitura" ? "partitura" : "cifra";

      const { data: musicas, error: errMusicas } = await supabase
        .from("musicas")
        .select("id, titulo, autor_letra, autor_melodia, momento, cifra_pdf_url, partitura_pdf_url, tem_cifra, tom_original")
        .in("id", musicaIds);
      if (errMusicas) throw new Error(`Erro ao carregar as músicas: ${errMusicas.message}`);

      // Ordena por momento (a ordem do `.in` é indeterminada) e monta cada item
      // conforme o formato salvo (a cifra digitada sai no tom salvo).
      const ordenadas = ((musicas ?? []) as (MusicaDoPdf & { momento: string })[])
        .slice()
        .sort((a, b) => ORDEM_MOMENTOS.indexOf(a.momento) - ORDEM_MOMENTOS.indexOf(b.momento));
      const cifras = await buscarCifras(
        supabase,
        ordenadas.filter((m) => usaCifraDigitada(m, formatoDe(m.id))).map((m) => m.id)
      );
      const itens = ordenadas
        .map((m) => itemDoPdf(m, formatoDe(m.id), salvoPorMusica.get(m.id)?.tom ?? null, cifras))
        .filter((i): i is ItemPdf => i !== null);

      if (itens.length === 0) {
        setMensagem({
          tipo: "erro",
          texto: "Nenhuma música possui PDF no formato salvo.",
        });
        setGerandoId(null);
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

      setMensagem({ tipo: "sucesso", texto: "PDF gerado com sucesso!" });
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

  // Rótulo do formato: "Misto" quando as músicas têm formatos diferentes;
  // senão o formato único (com fallback ao padrão do repertório).
  function rotuloFormato(rep: Repertorio): string {
    const tipos = new Set(rep.repertorio_musicas.map((rm) => rm.tipo_exportacao));
    if (tipos.size > 1) return "Misto";
    const unico = tipos.values().next().value ?? rep.tipo_exportacao;
    return unico === "partitura" ? "Partituras" : "Cifras";
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      {/* Header */}
      <div className="mb-8 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
          <FolderOpen className="h-6 w-6 text-primary" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight">Repertórios Salvos</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Visualize e gere PDFs dos repertórios anteriores
        </p>
      </div>

      {/* Mensagem */}
      {mensagem && (
        <div
          className={`mb-6 rounded-md p-3 text-sm ${
            mensagem.tipo === "sucesso"
              ? "bg-green-50 text-green-800 border border-green-200 dark:bg-green-950/40 dark:text-green-300 dark:border-green-800"
              : "bg-red-50 text-red-800 border border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800"
          }`}
        >
          {mensagem.texto}
        </div>
      )}

      {/* Loading */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : repertorios.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          Nenhum repertório salvo ainda. Gere um PDF na página de Repertório para salvar automaticamente.
        </div>
      ) : (
        <div className="space-y-3">
          {repertorios.map((rep) => (
            <div key={rep.id} className="rounded-lg border bg-card p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <h3 className="font-medium">{rep.nome}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {rep.missas ? `${rep.missas.nome} — ${rep.missas.tempo}` : "—"}
                  </p>
                  {rep.data && (
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                      <CalendarDays className="h-3 w-3" />
                      {dataPorExtenso(rep.data)}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
                      {rep.repertorio_musicas.length} música{rep.repertorio_musicas.length !== 1 ? "s" : ""}
                    </span>
                    <span className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                      {rotuloFormato(rep)}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-xs text-muted-foreground">
                      <Calendar className="h-3 w-3" />
                      {new Date(rep.updated_at).toLocaleDateString("pt-BR")}
                    </span>
                  </div>
                </div>
                <div className="flex gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleGerarPdf(rep)}
                    disabled={gerandoId === rep.id}
                    title="Gerar PDF"
                  >
                    {gerandoId === rep.id ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        {progresso && (
                          <span className="text-xs tabular-nums">
                            {progresso.fase === "download"
                              ? `${progresso.baixados}/${progresso.total}`
                              : "..."}
                          </span>
                        )}
                      </>
                    ) : (
                      <FileDown className="h-4 w-4" />
                    )}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDelete(rep)}
                    disabled={deletingId === rep.id}
                    title="Excluir"
                    className="text-destructive hover:text-destructive"
                  >
                    {deletingId === rep.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
