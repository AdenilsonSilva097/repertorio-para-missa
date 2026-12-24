"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, FileDown, FolderOpen, Loader2 } from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { Aviso, pegarRecado, type Mensagem } from "@/components/aviso";
import { Cabecalho } from "@/components/cabecalho";
import { FolhaDoPdf, PdfPronto, type PdfGerado } from "@/components/gerar-pdf";
import { Button } from "@/components/ui/button";
import { TEMPOS_DAS_MISSAS } from "@/lib/constants";
import { corDoPdf, type CantoDaFolha } from "@/lib/folha-pdf";
import { corDaMissa, corDoTempo, rotuloDaMissa, type MissaDoCadastro } from "@/lib/missas";
import { nomeDoTempoInteiro } from "@/lib/repertorio-do-tempo";
import { cantosDoSalvo, rotuloDosFormatos, type MusicaDoSalvo } from "@/lib/repertorio-salvo";
import { rotuloDoTipo } from "@/lib/tipos-de-missa";
import { cn } from "@/lib/utils";

type Repertorio = {
  id: string;
  nome: string;
  tipo_exportacao: string;
  tipo_missa: string | null;
  /** O repertório de um tempo inteiro (016); nulo no de uma missa. */
  tempo: string | null;
  /** O ano litúrgico (019); nulo quando o ano não apareceu na montagem. */
  ano_liturgico: string | null;
  missa_id: string | null;
  /** O versículo da Aclamação desta celebração (020), nas missas em que ele muda. */
  versiculo_id: string | null;
  created_at: string;
  updated_at: string;
  missas: MissaDoCadastro | null;
  repertorio_musicas: MusicaDoSalvo[];
};

const SACRAMENTOS = "Sacramentos";
const OUTROS = "Outras celebrações";

/** O grupo do repertório: o tempo (o da missa, o principal); os sacramentos à parte. */
function grupoDe(rep: Repertorio): string {
  if (rep.tempo) return rep.tempo;
  if (rep.missas?.chave?.startsWith("sacramento:")) return SACRAMENTOS;
  return rep.missas?.tempo ?? OUTROS;
}

const ORDEM_DOS_GRUPOS = [...TEMPOS_DAS_MISSAS, SACRAMENTOS, OUTROS];

/** As duas listas: os repertórios de missa e os de um tempo inteiro, cada um na sua. */
type Lista = "missas" | "tempos";
const CHAVE_DA_LISTA = "repertorio-salvos-lista";

/** A cor da faixa: a da missa ou a do tempo. */
const corDe = (rep: Repertorio) =>
  rep.tempo ? corDoTempo(rep.tempo) : rep.missas ? corDaMissa(rep.missas, null) : null;

/**
 * Os repertórios salvos, em duas listas (os de missa e os de tempo), agrupados pelo tempo e com a faixa da cor
 * litúrgica. Tocar no repertório abre a página dele (os cantos, "Editar", "Usar em outra missa" e "Excluir…");
 * o "PDF" abre a folha das escolhas do PDF (components/gerar-pdf.tsx), sem abrir o repertório.
 */
export default function RepertoriosSalvosPage() {
  const supabase = createSupabaseBrowser();
  const [repertorios, setRepertorios] = useState<Repertorio[]>([]);
  const [loading, setLoading] = useState(true);
  const [lista, setLista] = useState<Lista>("missas");
  const [filtro, setFiltro] = useState<string | null>(null);
  // O repertório da folha do PDF aberta e os cantos dele (null enquanto carregam).
  const [folha, setFolha] = useState<Repertorio | null>(null);
  const [cantos, setCantos] = useState<CantoDaFolha[] | null>(null);
  const [erroDosCantos, setErroDosCantos] = useState<string | null>(null);
  const [mensagem, setMensagem] = useState<Mensagem | null>(null);
  // O PDF que a folha acabou de gerar: o aviso fixo embaixo, com "Abrir o PDF".
  const [pdfPronto, setPdfPronto] = useState<PdfGerado | null>(null);

  async function fetchRepertorios() {
    setLoading(true);
    const { data, error } = await supabase
      .from("repertorios")
      .select(
        "id, nome, missa_id, tipo_exportacao, tipo_missa, tempo, ano_liturgico, versiculo_id, created_at, updated_at, missas(id, nome, tempo, tempos, chave), repertorio_musicas(musica_id, momento, tipo_exportacao, tom, posicao, anotacao)"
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
    // O recado da página do repertório ("... excluído"). Só quando há: o efeito pode rodar duas vezes.
    const recado = pegarRecado();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (recado) setMensagem(recado);
    // A lista de antes (voltar da página de um repertório do tempo acha os tempos).
    try {
      if (sessionStorage.getItem(CHAVE_DA_LISTA) === "tempos") setLista("tempos");
    } catch {
      // Sem armazenamento: a lista das missas.
    }
    fetchRepertorios();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* o "PDF": a folha abre já, e os cantos (com as músicas) chegam depois */
  function abrirFolha(rep: Repertorio) {
    setMensagem(null);
    setPdfPronto(null);
    setFolha(rep);
    setCantos(null);
    setErroDosCantos(null);
    cantosDoSalvo(supabase, rep)
      .then(setCantos)
      .catch((err: unknown) =>
        setErroDosCantos(err instanceof Error ? err.message : "Erro ao abrir o repertório.")
      );
  }

  function trocarLista(nova: Lista) {
    setLista(nova);
    setFiltro(null);
    try {
      sessionStorage.setItem(CHAVE_DA_LISTA, nova);
    } catch {
      // Sem armazenamento: só não volta nesta lista.
    }
  }

  const doTempo = repertorios.filter((r) => r.tempo);
  const daMissa = repertorios.filter((r) => !r.tempo);
  const daLista = lista === "tempos" ? doTempo : daMissa;
  // Grupos na ordem do ano litúrgico; dentro de cada um, o mais recente primeiro.
  const grupos = ORDEM_DOS_GRUPOS.map((g) => ({
    grupo: g,
    repertorios: daLista.filter((r) => grupoDe(r) === g),
  })).filter((g) => g.repertorios.length > 0);
  const visiveis = filtro ? grupos.filter((g) => g.grupo === filtro) : grupos;
  const corDaFolha = folha ? corDe(folha) : null;

  return (
    <div className={cn("mx-auto max-w-3xl px-4 sm:pt-8", pdfPronto ? "pb-44" : "pb-8")}>
      <Cabecalho
        titulo="Repertórios salvos"
        descricao="Abra um repertório para ver os cantos, editar ou gerar o PDF"
      />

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
          <div role="group" aria-label="Quais salvos" className="mb-3 flex overflow-hidden rounded-xl border bg-card">
            {(
              [
                ["missas", `Missas · ${daMissa.length}`],
                ["tempos", `Tempos · ${doTempo.length}`],
              ] as const
            ).map(([valor, texto]) => (
              <button
                key={valor}
                type="button"
                aria-pressed={lista === valor}
                onClick={() => trocarLista(valor)}
                className={cn(
                  "h-11 flex-1 text-sm font-medium transition-colors [&+&]:border-l",
                  lista === valor ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
                )}
              >
                {texto}
              </button>
            ))}
          </div>

          {daLista.length === 0 && (
            <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
              {lista === "tempos"
                ? "Nenhum repertório do tempo. No Montar, escolha “Ou um tempo inteiro” e salve em “Revisar e gerar”."
                : "Nenhum repertório de missa salvo."}
            </p>
          )}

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
                  const cor = corDe(rep);
                  const n = rep.repertorio_musicas.length;
                  return (
                    <article
                      key={rep.id}
                      data-cor={cor ?? undefined}
                      className="relative flex items-center gap-2 rounded-xl border bg-card py-3 pl-5 pr-2 transition-colors hover:bg-accent/40"
                    >
                      <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1.5 rounded-l-xl", cor ? "bg-liturgica" : "bg-border")} />
                      <div className="min-w-0 flex-1">
                        {/* O cartão todo abre a página do repertório; o "PDF" fica por cima (z-10). */}
                        <h3 className="font-serif font-semibold leading-snug">
                          <Link
                            href={`/repertorios/${rep.id}`}
                            className="after:absolute after:inset-0 after:rounded-xl after:content-['']"
                          >
                            {rep.nome}
                          </Link>
                        </h3>
                        <p className="mt-0.5 truncate text-sm text-muted-foreground">
                          {rep.tempo
                            ? "Repertório do tempo"
                            : rep.missas
                              ? rotuloDaMissa(rep.missas)
                              : "—"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {[
                            !rep.tempo && rotuloDoTipo(rep.tipo_missa),
                            rep.ano_liturgico && `Ano ${rep.ano_liturgico}`,
                            `${n} ${n === 1 ? "canto" : "cantos"}`,
                            rotuloDosFormatos(rep),
                            new Date(rep.updated_at).toLocaleDateString("pt-BR"),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="relative z-10 shrink-0"
                        onClick={() => abrirFolha(rep)}
                        disabled={n === 0}
                      >
                        <FileDown />
                        PDF
                      </Button>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </>
      )}

      {folha && (
        <FolhaDoPdf
          key={folha.id}
          tipo={folha.tempo ? "tempo" : "missa"}
          resumo={`${folha.nome} · ${folha.repertorio_musicas.length} ${folha.repertorio_musicas.length === 1 ? "canto" : "cantos"}`}
          capa={{
            titulo: folha.tempo ? nomeDoTempoInteiro(folha.tempo) : (folha.missas?.nome ?? folha.nome),
            chamada: folha.tempo ? "Repertório do tempo" : "Repertório da missa",
            cor: corDoPdf(corDaFolha),
            ano: folha.ano_liturgico,
          }}
          cantos={cantos}
          erroAoCarregar={erroDosCantos}
          escolherFormato
          nomeDoArquivo={folha.nome}
          aoGerado={setPdfPronto}
          aoFechar={() => setFolha(null)}
        />
      )}

      {pdfPronto && <PdfPronto gerado={pdfPronto} aoFechar={() => setPdfPronto(null)} />}
    </div>
  );
}
