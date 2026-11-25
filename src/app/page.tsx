"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Music,
  FileDown,
  Loader2,
  CirclePlay,
  BookOpen,
  FileMusic,
  Check,
  ChevronDown,
  Circle,
  SlidersHorizontal,
  Music2,
} from "lucide-react";
import { SeletorDeTom } from "@/components/seletor-tom";
import { ItensDasMissas } from "@/components/itens-missas";
import { ORDEM_MOMENTOS } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { gerarPdfMesclado, type ItemPdf, type MergeProgresso } from "@/lib/merge-pdfs-client";
import { CLASSE_COR, type DiaLiturgico } from "@/lib/liturgia";
import {
  celebracoesDaData,
  contextoDaMissa,
  dataPorExtenso,
  encaixe,
  proximoDomingo,
  tempoDoDia,
  type Encaixe,
  type MissaDoCadastro,
} from "@/lib/calendario-missas";
import { lerFontes, rotuloDaFonte } from "@/lib/fontes";
import { transporTom } from "@/lib/tons";
import {
  buscarCifras,
  itemDoPdf,
  temFormato,
  usaCifraDigitada,
  type Formato,
} from "@/lib/itens-pdf";

/* ---------- tipos ---------- */
type Missa = MissaDoCadastro;

type Musica = {
  id: string;
  titulo: string;
  autor_letra: string | null;
  autor_melodia: string | null;
  momento: string;
  youtube_url: string | null;
  cifra_pdf_url: string | null;
  partitura_pdf_url: string | null;
  abrangencia: "todas" | "tempo_liturgico" | "data_especifica";
  tempo_liturgico: string | null;
  missa_id: string | null;
  semana_de: number | null;
  semana_ate: number | null;
  fontes: unknown;
  tem_cifra: boolean;
  tom_original: string | null;
};

/* Música que serve na celebração escolhida, com o porquê (própria, do Comum, da semana...). */
type Sugerida = Musica & { encaixe: Encaixe };

const COLUNAS_MUSICA =
  "id, titulo, autor_letra, autor_melodia, momento, youtube_url, cifra_pdf_url, partitura_pdf_url, abrangencia, tempo_liturgico, missa_id, semana_de, semana_ate, fontes, tem_cifra, tom_original";

/* "2026-11-30" → "30/11/2026" */
const dataCurta = (data: string) => data.split("-").reverse().join("/");

/* "domingo, 30/11/2026 · Tempo Comum · 33ª semana · Ano B" */
function descricaoDoDia(dia: DiaLiturgico, data: string, tarde: boolean): string {
  return [
    `${dataPorExtenso(data)}${tarde ? " (à tarde)" : ""}`,
    tempoDoDia(dia),
    dia.semana ? `${dia.semana}ª semana` : null,
    `Ano ${dia.ano}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/* ---------- componente ---------- */
export default function Home() {
  const supabase = createSupabaseBrowser();
  const [missas, setMissas] = useState<Missa[]>([]);
  // Todas as músicas, carregadas uma vez; as da celebração são escolhidas aqui (`encaixe`).
  const [todasMusicas, setTodasMusicas] = useState<Musica[]>([]);
  const [carregando, setCarregando] = useState(true);
  // Data da missa ("AAAA-MM-DD"): o motor litúrgico diz a celebração. Vazia = escolher a missa à mão.
  const [data, setData] = useState("");
  const [tempoSelecionado, setTempoSelecionado] = useState("");
  const [missaId, setMissaId] = useState("");
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set());
  const [tipoExportacao, setTipoExportacao] = useState<Formato>("cifra");
  // Override de formato por música (apenas quando difere do padrão global acima).
  const [tipoPorMusica, setTipoPorMusica] = useState<Record<string, Formato>>({});
  // Tom escolhido para a cifra digitada (apenas quando difere do tom original).
  const [tomPorMusica, setTomPorMusica] = useState<Record<string, string>>({});
  const [personalizarAberto, setPersonalizarAberto] = useState(false);
  const [gerando, setGerando] = useState(false);
  const [progresso, setProgresso] = useState<MergeProgresso | null>(null);
  const [mensagem, setMensagem] = useState<{ tipo: "erro" | "sucesso"; texto: string } | null>(null);
  // undefined = automático (o primeiro momento com músicas); null = todos fechados.
  const [momentoAberto, setMomentoAberto] = useState<string | null | undefined>(undefined);

  /* estado do modal de duplicidade */
  const [showDupModal, setShowDupModal] = useState(false);
  const [dupRepertorioId, setDupRepertorioId] = useState<string | null>(null);
  const [dupRepertorioNome, setDupRepertorioNome] = useState("");
  const [novoNome, setNovoNome] = useState("");

  /* carrega missas e músicas; começa pelo próximo domingo */
  useEffect(() => {
    Promise.all([
      supabase.from("missas").select("id, nome, tempo, chave").order("ordem", { ascending: true }),
      supabase.from("musicas").select(COLUNAS_MUSICA).order("titulo", { ascending: true }),
    ]).then(([rMissas, rMusicas]) => {
      setCarregando(false);
      if (rMissas.error) {
        setMensagem({ tipo: "erro", texto: `Erro ao carregar missas: ${rMissas.error.message}` });
        return;
      }
      if (rMusicas.error) {
        setMensagem({ tipo: "erro", texto: `Erro ao carregar músicas: ${rMusicas.error.message}` });
        return;
      }
      const lista = (rMissas.data ?? []) as Missa[];
      setMissas(lista);
      setTodasMusicas((rMusicas.data ?? []) as Musica[]);
      escolherData(proximoDomingo(), lista);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- escolha da celebração ---------- */
  function limparSelecao() {
    setSelecionadas(new Set());
    setTipoPorMusica({});
    setTomPorMusica({});
    setPersonalizarAberto(false);
    setMomentoAberto(undefined);
  }

  function escolherMissa(id: string) {
    if (id !== missaId) limparSelecao();
    setMissaId(id);
  }

  function escolherMissaPorChave(chave: string, lista = missas) {
    const missa = lista.find((m) => m.chave === chave);
    setTempoSelecionado(missa?.tempo ?? "");
    escolherMissa(missa?.id ?? "");
  }

  /* data nova: a celebração do dia (ou a da tarde, no sábado); sem data, fica a missa escolhida */
  function escolherData(nova: string, lista = missas) {
    setData(nova);
    const info = nova ? celebracoesDaData(nova) : null;
    if (info) escolherMissaPorChave(info.opcoes[info.padrao].chave, lista);
  }

  const missaSelecionada = useMemo(
    () => missas.find((m) => m.id === missaId) ?? null,
    [missas, missaId]
  );
  const infoDaData = useMemo(() => (data ? celebracoesDaData(data) : null), [data]);
  const opcaoAtual =
    infoDaData && missaSelecionada
      ? (infoDaData.opcoes.find((o) => o.chave === missaSelecionada.chave) ?? null)
      : null;
  // A celebração da data que vale para o tempo e a semana (mesmo com a missa trocada à mão).
  const opcaoDoDia = infoDaData ? (opcaoAtual ?? infoDaData.opcoes[infoDaData.padrao]) : null;
  const escolhidaAMao = Boolean(infoDaData && missaSelecionada && !opcaoAtual);

  const contexto = useMemo(
    () => (missaSelecionada ? contextoDaMissa(missaSelecionada, opcaoDoDia?.dia ?? null) : null),
    [missaSelecionada, opcaoDoDia]
  );
  const chaveDaMissa = useMemo(() => {
    const porId = new Map(missas.map((m) => [m.id, m.chave]));
    return (id: string) => porId.get(id) ?? null;
  }, [missas]);

  /* músicas que servem na celebração, por momento e da mais própria à mais geral */
  const musicas = useMemo<Sugerida[]>(() => {
    if (!contexto) return [];
    const sugeridas: Sugerida[] = [];
    for (const m of todasMusicas) {
      const e = encaixe(m, contexto, chaveDaMissa);
      if (e) sugeridas.push({ ...m, encaixe: e });
    }
    return sugeridas.sort(
      (a, b) =>
        ORDEM_MOMENTOS.indexOf(a.momento) - ORDEM_MOMENTOS.indexOf(b.momento) ||
        a.encaixe.nivel - b.encaixe.nivel ||
        a.titulo.localeCompare(b.titulo, "pt-BR")
    );
  }, [todasMusicas, contexto, chaveDaMissa]);

  /* tempos litúrgicos (e grupos) únicos, na ordem do ano litúrgico */
  const tempos = Array.from(new Set(missas.map((m) => m.tempo)));

  /* missas filtradas pelo tempo selecionado */
  const missasFiltradas = tempoSelecionado
    ? missas.filter((m) => m.tempo === tempoSelecionado)
    : missas;

  /* agrupa músicas por momento */
  const musicasPorMomento = ORDEM_MOMENTOS.reduce<Record<string, Sugerida[]>>(
    (acc, momento) => {
      const items = musicas.filter((m) => m.momento === momento);
      if (items.length > 0) acc[momento] = items;
      return acc;
    },
    {}
  );
  const momentosComMusicas = ORDEM_MOMENTOS.filter((mom) => musicasPorMomento[mom]);
  const aberto = momentoAberto === undefined ? (momentosComMusicas[0] ?? null) : momentoAberto;

  /* toggle checkbox — com avanço automático */
  function toggleMusica(id: string, momento: string) {
    setSelecionadas((prev) => {
      const next = new Set(prev);
      const wasEmpty = !musicasPorMomento[momento]?.some((m) => prev.has(m.id));

      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
        // Avança para o próximo momento se é a primeira seleção neste momento
        if (wasEmpty) {
          setTimeout(() => avancarMomento(momento), 400);
        }
      }
      return next;
    });
  }

  /* avança para o próximo momento com músicas */
  function avancarMomento(momentoAtual: string) {
    const idx = momentosComMusicas.indexOf(momentoAtual);
    if (idx >= 0 && idx < momentosComMusicas.length - 1) {
      setMomentoAberto(momentosComMusicas[idx + 1]);
    } else {
      setMomentoAberto(null); // Todos preenchidos
    }
  }

  /* músicas selecionadas num momento */
  function musicasSelecionadasNoMomento(momento: string): Sugerida[] {
    const items = musicasPorMomento[momento] ?? [];
    return items.filter((m) => selecionadas.has(m.id));
  }

  /* formato padrão de uma música (sem override): padrão global →
     fallback ao formato disponível (evita exclusão silenciosa) */
  function tipoPadrao(m: Musica): Formato {
    if (tipoExportacao === "cifra") {
      return temFormato(m, "cifra") ? "cifra" : temFormato(m, "partitura") ? "partitura" : "cifra";
    }
    return temFormato(m, "partitura") ? "partitura" : temFormato(m, "cifra") ? "cifra" : "partitura";
  }

  /* formato efetivo: override explícito quando houver, senão o padrão */
  function tipoEfetivo(m: Musica): Formato {
    return tipoPorMusica[m.id] ?? tipoPadrao(m);
  }

  /* tom da cifra digitada no repertório: o escolhido ou o original */
  const tomDe = (m: Musica) => tomPorMusica[m.id] ?? m.tom_original;

  function mudarTom(m: Musica, delta: number) {
    const atual = tomDe(m);
    if (!atual) return;
    const novo = transporTom(atual, delta);
    setTomPorMusica((prev) => {
      const proximo = { ...prev };
      if (novo === m.tom_original) delete proximo[m.id];
      else proximo[m.id] = novo;
      return proximo;
    });
  }

  /* monta os itens do PDF na ordem dos momentos; separa títulos sem PDF disponível */
  async function montarItens(): Promise<{ itens: ItemPdf[]; ignoradas: string[] }> {
    const escolhidas = musicas.filter((m) => selecionadas.has(m.id));
    const cifras = await buscarCifras(
      supabase,
      escolhidas.filter((m) => usaCifraDigitada(m, tipoEfetivo(m))).map((m) => m.id)
    );
    const itens: ItemPdf[] = [];
    const ignoradas: string[] = [];
    for (const m of escolhidas) {
      const item = itemDoPdf(m, tipoEfetivo(m), tomPorMusica[m.id] ?? null, cifras);
      if (item) itens.push(item);
      else ignoradas.push(m.titulo);
    }
    return { itens, ignoradas };
  }

  /* progresso */
  const momentosPreenchidos = momentosComMusicas.filter(
    (mom) => musicasSelecionadasNoMomento(mom).length > 0
  );

  /* gerar PDF unificado */
  async function handleGerarPdf() {
    setMensagem(null);

    const algumComPdf = musicas.some((m) => selecionadas.has(m.id) && temFormato(m, tipoEfetivo(m)));
    if (!algumComPdf) {
      setMensagem({
        tipo: "erro",
        texto: "Nenhuma música selecionada possui PDF no formato escolhido.",
      });
      return;
    }

    // Verifica se já existe repertório para esta missa (na mesma data, ou sem data)
    let consulta = supabase.from("repertorios").select("id, nome").eq("missa_id", missaId);
    if (data) consulta = consulta.or(`data.eq.${data},data.is.null`);
    const { data: existentes, error: errExistentes } = await consulta;

    if (errExistentes) {
      setMensagem({ tipo: "erro", texto: `Erro ao verificar repertórios: ${errExistentes.message}` });
      return;
    }

    if (existentes && existentes.length > 0) {
      // Já existe — abre modal perguntando
      setDupRepertorioId(existentes[0].id);
      setDupRepertorioNome(existentes[0].nome);
      setNovoNome("");
      setShowDupModal(true);
      return;
    }

    // Não existe — salva automaticamente e gera PDF
    const missaNome = missaSelecionada?.nome ?? "Repertório";
    const nomeAuto = `${missaNome} — ${data ? dataCurta(data) : new Date().toLocaleDateString("pt-BR")}`;
    await salvarRepertorioEGerarPdf(nomeAuto, null);
  }

  async function handleDupAtualizar() {
    setShowDupModal(false);
    await salvarRepertorioEGerarPdf(dupRepertorioNome, dupRepertorioId);
  }

  async function handleDupCriarNovo() {
    if (!novoNome.trim()) return;
    setShowDupModal(false);
    await salvarRepertorioEGerarPdf(novoNome.trim(), null);
  }

  async function handleDupApenasGerar() {
    setShowDupModal(false);
    const r = await gerarEBaixarPdf();
    if (r.ok && r.ignoradas.length) {
      setMensagem({ tipo: "sucesso", texto: `PDF gerado. Sem PDF, ignoradas: ${r.ignoradas.join(", ")}.` });
    }
  }

  async function salvarRepertorioEGerarPdf(nome: string, repertorioIdExistente: string | null) {
    setGerando(true);
    setMensagem(null);

    try {
      // Músicas com o formato (cifra/partitura) efetivo e o tom escolhido de
      // cada uma, em ordem de momento. supabase-js serializa como jsonb.
      const p_musicas = musicas
        .filter((m) => selecionadas.has(m.id))
        .map((m) => ({
          id: m.id,
          tipo: tipoEfetivo(m),
          tom: usaCifraDigitada(m, tipoEfetivo(m)) ? (tomPorMusica[m.id] ?? null) : null,
        }));

      // Salva de forma atômica via RPC (transação no Postgres): criação ou
      // atualização + substituição das músicas em um único passo. Evita
      // estados inconsistentes em caso de falha parcial.
      const { error } = await supabase.rpc("salvar_repertorio", {
        p_repertorio_id: repertorioIdExistente,
        p_nome: nome,
        p_missa_id: missaId,
        p_tipo_exportacao: tipoExportacao,
        p_musicas,
        p_data: data || null,
      });

      if (error) {
        setMensagem({ tipo: "erro", texto: `Erro ao salvar repertório: ${error.message}` });
        setGerando(false);
        return;
      }

      const r = await gerarEBaixarPdf();
      if (r.ok) {
        setMensagem({
          tipo: "sucesso",
          texto: r.ignoradas.length
            ? `PDF gerado e repertório salvo. Sem PDF, ignoradas: ${r.ignoradas.join(", ")}.`
            : "PDF gerado e repertório salvo com sucesso!",
        });
      }
    } catch {
      setMensagem({ tipo: "erro", texto: "Erro ao salvar repertório. Tente novamente." });
    } finally {
      setGerando(false);
    }
  }

  async function gerarEBaixarPdf(): Promise<{ ok: boolean; ignoradas: string[] }> {
    setGerando(true);
    setProgresso(null);
    let ignoradas: string[] = [];
    try {
      const montados = await montarItens();
      ignoradas = montados.ignoradas;
      if (montados.itens.length === 0) {
        setMensagem({ tipo: "erro", texto: "Nenhuma música selecionada possui PDF no formato escolhido." });
        return { ok: false, ignoradas };
      }

      const { blob } = await gerarPdfMesclado(montados.itens, setProgresso);

      const downloadUrl = URL.createObjectURL(blob);
      const missaNome = missaSelecionada?.nome ?? "repertorio";
      // Sufixo do arquivo: formato único quando todas as músicas incluídas têm o
      // mesmo formato efetivo; "repertorio" quando há mistura.
      const tiposIncluidos = new Set(
        musicas
          .filter((m) => selecionadas.has(m.id) && temFormato(m, tipoEfetivo(m)))
          .map((m) => tipoEfetivo(m))
      );
      const sufixo = tiposIncluidos.size === 1
        ? (tiposIncluidos.has("partitura") ? "partituras" : "cifras")
        : "repertorio";
      const nomeArquivo = `${missaNome.replace(/[^a-zA-Z0-9À-ú\s_-]/g, "").replace(/\s+/g, "_")}_${sufixo}.pdf`;
      const a = document.createElement("a");
      a.href = downloadUrl;
      a.download = nomeArquivo;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(downloadUrl);
      return { ok: true, ignoradas };
    } catch (err) {
      setMensagem({
        tipo: "erro",
        texto: err instanceof Error ? err.message : "Erro de conexão. Tente novamente.",
      });
      return { ok: false, ignoradas };
    } finally {
      setGerando(false);
      setProgresso(null);
    }
  }

  const musicasSelecionadasOrdenadas = musicas.filter((m) => selecionadas.has(m.id));
  const totalSelecionadas = musicasSelecionadasOrdenadas.length;
  // Personalização ativa: algum formato difere do padrão ou algum tom foi mudado.
  const temPersonalizacao = musicasSelecionadasOrdenadas.some(
    (m) =>
      (tipoPorMusica[m.id] && tipoPorMusica[m.id] !== tipoPadrao(m)) ||
      (tomPorMusica[m.id] && usaCifraDigitada(m, tipoEfetivo(m)))
  );
  const semTempo = Boolean(!data && contexto && !contexto.tempo);

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-lg px-4 py-6">
        {/* Header */}
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
            <Music className="h-6 w-6 text-primary" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Repertório para Missa</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Escolha a data (ou a missa) e monte seu repertório
          </p>
        </div>

        {/* Data da missa: o motor litúrgico diz a celebração */}
        <div className="space-y-2">
          <Label htmlFor="data-missa">Data da missa</Label>
          <Input
            id="data-missa"
            type="date"
            value={data}
            onChange={(e) => escolherData(e.target.value)}
          />
          <div className="flex gap-3">
            {data !== proximoDomingo() && (
              <button
                type="button"
                className="text-xs text-muted-foreground hover:text-foreground underline"
                onClick={() => escolherData(proximoDomingo())}
              >
                Próximo domingo
              </button>
            )}
            {data && (
              <button
                type="button"
                className="text-xs text-muted-foreground hover:text-foreground underline"
                onClick={() => escolherData("")}
              >
                Sem data (escolher a missa)
              </button>
            )}
          </div>

          {infoDaData && opcaoDoDia && (
            <div className="rounded-lg border p-3">
              <div className="flex items-start gap-2.5">
                <span
                  className={cn("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-border", CLASSE_COR[opcaoDoDia.cor])}
                  aria-hidden
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium">{opcaoDoDia.nome}</p>
                  <p className="text-xs text-muted-foreground">
                    {descricaoDoDia(opcaoDoDia.dia, data, opcaoDoDia.quando === "tarde")}
                  </p>
                </div>
              </div>

              {infoDaData.opcoes.length > 1 && (
                <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Celebração nesta data">
                  {infoDaData.opcoes.map((o) => {
                    const ativa = o.chave === missaSelecionada?.chave;
                    return (
                      <button
                        key={o.chave}
                        type="button"
                        aria-pressed={ativa}
                        onClick={() => escolherMissaPorChave(o.chave)}
                        className={cn(
                          "rounded-full border px-3 py-1 text-xs transition-colors",
                          ativa
                            ? "border-primary bg-primary text-primary-foreground"
                            : "bg-background text-muted-foreground hover:bg-accent hover:text-foreground"
                        )}
                      >
                        {o.rotulo}
                      </button>
                    );
                  })}
                </div>
              )}

              {escolhidaAMao && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Missa escolhida à mão: as músicas do tempo continuam as desta data.
                </p>
              )}
              {!carregando && !missaSelecionada && (
                <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
                  Esta celebração não está no cadastro de missas. Escolha a missa abaixo.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Seletor de Tempo Litúrgico (ou grupo) */}
        <div className="mt-3 space-y-2">
          <Label>Tempo Litúrgico</Label>
          <Select
            value={tempoSelecionado}
            onValueChange={(v) => {
              setTempoSelecionado(v);
              escolherMissa("");
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="Todos os tempos..." />
            </SelectTrigger>
            <SelectContent>
              {tempos.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {tempoSelecionado && (
            <button
              type="button"
              className="text-xs text-muted-foreground hover:text-foreground underline"
              onClick={() => { setTempoSelecionado(""); escolherMissa(""); }}
            >
              Limpar filtro
            </button>
          )}
        </div>

        {/* Seletor de Missa */}
        <div className="mt-3 space-y-2">
          <Label>Missa</Label>
          <Select value={missaId} onValueChange={escolherMissa}>
            <SelectTrigger>
              <SelectValue placeholder="Selecione a missa..." />
            </SelectTrigger>
            <SelectContent>
              <ItensDasMissas missas={missasFiltradas} comGrupo={!tempoSelecionado} />
            </SelectContent>
          </Select>
          {semTempo && (
            <p className="text-xs text-muted-foreground">
              Sem data, aparecem as músicas desta celebração e as de todas as missas. Escolha a data
              para ver também as do tempo litúrgico.
            </p>
          )}
        </div>

        {/* Loading */}
        {carregando && (
          <div className="mt-8 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Carregando músicas...
          </div>
        )}

        {/* Mensagem de erro do carregamento */}
        {!carregando && mensagem && musicas.length === 0 && (
          <div className="mt-6 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
            {mensagem.texto}
          </div>
        )}

        {/* Lista de músicas — Accordion guiado */}
        {!carregando && musicas.length > 0 && (
          <div className="mt-6 space-y-4">
            {/* Barra de progresso */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{momentosPreenchidos.length} de {momentosComMusicas.length} momentos selecionados</span>
                <span>{totalSelecionadas} música{totalSelecionadas !== 1 ? "s" : ""}</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-accent">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-500"
                  style={{ width: `${momentosComMusicas.length > 0 ? (momentosPreenchidos.length / momentosComMusicas.length) * 100 : 0}%` }}
                />
              </div>
            </div>

            {/* Momentos accordion */}
            <div className="space-y-2">
              {momentosComMusicas.map((momento) => {
                const items = musicasPorMomento[momento];
                const selecionadasMomento = musicasSelecionadasNoMomento(momento);
                const isOpen = aberto === momento;
                const temSelecionadas = selecionadasMomento.length > 0;

                return (
                  <div
                    key={momento}
                    className={`rounded-lg border transition-colors ${
                      isOpen
                        ? "border-primary/40 bg-primary/5"
                        : temSelecionadas
                        ? "border-green-200 bg-green-50/50 dark:border-green-800 dark:bg-green-950/30"
                        : "border-border"
                    }`}
                  >
                    {/* Header do momento */}
                    <button
                      type="button"
                      onClick={() => setMomentoAberto(isOpen ? null : momento)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left"
                    >
                      {temSelecionadas ? (
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-green-500 text-white">
                          <Check className="h-3 w-3" />
                        </span>
                      ) : (
                        <Circle className="h-5 w-5 shrink-0 text-muted-foreground/40" />
                      )}
                      <div className="min-w-0 flex-1">
                        <span className="text-sm font-medium">{momento}</span>
                        {!isOpen && temSelecionadas && (
                          <p className="truncate text-xs text-muted-foreground">
                            {selecionadasMomento.map((m) => m.titulo).join(", ")}
                          </p>
                        )}
                      </div>
                      <span className="mr-1 text-xs text-muted-foreground">{items.length}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>

                    {/* Lista de músicas (expandida) */}
                    {isOpen && (
                      <div className="space-y-1 px-3 pb-3">
                        {items.map((musica) => {
                          const fontes = lerFontes(musica.fontes).map(rotuloDaFonte);
                          const tom = tomDe(musica);
                          return (
                            <label
                              key={musica.id}
                              className="flex cursor-pointer items-center gap-3 rounded-lg border bg-background p-3 transition-colors hover:bg-accent/50 has-[button[data-state=checked]]:border-primary/30 has-[button[data-state=checked]]:bg-primary/5"
                            >
                              <Checkbox
                                checked={selecionadas.has(musica.id)}
                                onCheckedChange={() => toggleMusica(musica.id, momento)}
                              />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium">{musica.titulo}</p>
                                {(musica.autor_letra || musica.autor_melodia) && (
                                  <p className="truncate text-xs text-muted-foreground">
                                    {musica.autor_letra && <>L: {musica.autor_letra}</>}
                                    {musica.autor_letra && musica.autor_melodia && " · "}
                                    {musica.autor_melodia && <>M: {musica.autor_melodia}</>}
                                  </p>
                                )}
                                {fontes.length > 0 && (
                                  <p className="truncate text-xs text-muted-foreground">{fontes.join(" · ")}</p>
                                )}
                                {musica.encaixe.motivo && (
                                  <span className="mt-1 inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                                    {musica.encaixe.motivo}
                                  </span>
                                )}
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                {musica.tem_cifra && (
                                  <Link
                                    href={`/cifra/${musica.id}${tom ? `?tom=${encodeURIComponent(tom)}` : ""}`}
                                    target="_blank"
                                    className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-blue-600"
                                    onClick={(e) => e.stopPropagation()}
                                    aria-label="Abrir cifra em texto"
                                    title={tom ? `Cifra em texto (tom ${tom})` : "Cifra em texto"}
                                  >
                                    <Music2 className="h-4 w-4" />
                                  </Link>
                                )}
                                {musica.cifra_pdf_url && (
                                  <a
                                    href={musica.cifra_pdf_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-blue-600"
                                    onClick={(e) => e.stopPropagation()}
                                    aria-label="Abrir cifra"
                                    title="Abrir cifra"
                                  >
                                    <BookOpen className="h-4 w-4" />
                                  </a>
                                )}
                                {musica.partitura_pdf_url && (
                                  <a
                                    href={musica.partitura_pdf_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-purple-600"
                                    onClick={(e) => e.stopPropagation()}
                                    aria-label="Abrir partitura"
                                    title="Abrir partitura"
                                  >
                                    <FileMusic className="h-4 w-4" />
                                  </a>
                                )}
                                {musica.youtube_url && (
                                  <a
                                    href={musica.youtube_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-red-600"
                                    onClick={(e) => e.stopPropagation()}
                                    aria-label="Abrir no YouTube"
                                    title="Abrir no YouTube"
                                  >
                                    <CirclePlay className="h-4 w-4" />
                                  </a>
                                )}
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Rodapé: tipo de exportação + botão */}
            <div className="space-y-4 border-t pt-4">
              <div className="space-y-2">
                <Label>Tipo de repertório</Label>
                <div className="flex items-center gap-2">
                  <Select
                    value={tipoExportacao}
                    onValueChange={(v) => setTipoExportacao(v as Formato)}
                  >
                    <SelectTrigger className="flex-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cifra">
                        Cifras
                      </SelectItem>
                      <SelectItem value="partitura">
                        Partituras
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  {totalSelecionadas > 0 && (
                    <button
                      type="button"
                      onClick={() => setPersonalizarAberto((v) => !v)}
                      aria-expanded={personalizarAberto}
                      aria-pressed={personalizarAberto}
                      aria-label="Formato e tom por música"
                      title="Formato e tom por música"
                      className={cn(
                        "relative flex h-10 w-10 shrink-0 items-center justify-center rounded-md border transition-colors",
                        personalizarAberto
                          ? "border-primary bg-accent text-foreground"
                          : "border-input text-muted-foreground hover:bg-accent hover:text-foreground"
                      )}
                    >
                      <SlidersHorizontal className="h-4 w-4" />
                      {temPersonalizacao && (
                        <span
                          className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-background"
                          aria-label="Há formatos ou tons personalizados"
                        />
                      )}
                    </button>
                  )}
                </div>

                {/* Cifra ou partitura (e o tom da cifra digitada) por música (opcional) */}
                {personalizarAberto && totalSelecionadas > 0 && (
                    <div className="space-y-2 rounded-md border bg-muted/30 p-3">
                      {musicasSelecionadasOrdenadas.map((m) => {
                        const efetivo = tipoEfetivo(m);
                        const temCifra = temFormato(m, "cifra");
                        const temPartitura = temFormato(m, "partitura");
                        const semPdf = !temCifra && !temPartitura;
                        const tom = tomDe(m);
                        const mostraTom = usaCifraDigitada(m, efetivo) && Boolean(tom);
                        return (
                          <div key={m.id} className="space-y-1.5">
                            <div className="flex items-center gap-2">
                              <div className="min-w-0 flex-1">
                                <p className="text-[11px] text-muted-foreground">
                                  {m.momento}
                                </p>
                                <p className="truncate text-sm">{m.titulo}</p>
                              </div>
                              {semPdf ? (
                                <span className="shrink-0 text-xs text-muted-foreground">Sem PDF</span>
                              ) : (
                                <div className="flex shrink-0 overflow-hidden rounded-md border">
                                  {(["cifra", "partitura"] as const).map((tipo) => {
                                    const disponivel = tipo === "cifra" ? temCifra : temPartitura;
                                    const ativo = efetivo === tipo;
                                    const Icone = tipo === "cifra" ? BookOpen : FileMusic;
                                    return (
                                      <button
                                        key={tipo}
                                        type="button"
                                        disabled={!disponivel}
                                        aria-pressed={ativo}
                                        onClick={() =>
                                          setTipoPorMusica((prev) => ({ ...prev, [m.id]: tipo }))
                                        }
                                        className={cn(
                                          "flex items-center gap-1 px-2.5 py-1.5 text-xs transition-colors",
                                          ativo
                                            ? "bg-primary text-primary-foreground"
                                            : "bg-background text-muted-foreground hover:bg-accent",
                                          !disponivel && "cursor-not-allowed opacity-40 hover:bg-background"
                                        )}
                                        title={
                                          disponivel
                                            ? tipo === "cifra"
                                              ? m.tem_cifra
                                                ? "Cifra (digitada: muda de tom)"
                                                : "Cifra"
                                              : "Partitura"
                                            : "Sem PDF deste formato"
                                        }
                                      >
                                        <Icone className="h-3.5 w-3.5" />
                                        {tipo === "cifra" ? "Cifra" : "Partitura"}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                            {mostraTom && tom && (
                              <div className="flex items-center justify-end gap-2">
                                {tomPorMusica[m.id] && (
                                  <button
                                    type="button"
                                    className="text-xs text-muted-foreground hover:text-foreground underline"
                                    onClick={() =>
                                      setTomPorMusica((prev) => {
                                        const proximo = { ...prev };
                                        delete proximo[m.id];
                                        return proximo;
                                      })
                                    }
                                  >
                                    original ({m.tom_original})
                                  </button>
                                )}
                                <span className="text-xs text-muted-foreground">Tom</span>
                                <SeletorDeTom compacto tom={tom} aoMudar={(d) => mudarTom(m, d)} />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
              </div>

              {/* Mensagem de feedback */}
              {mensagem && (
                <div
                  className={`rounded-md p-3 text-sm ${
                    mensagem.tipo === "sucesso"
                      ? "border border-green-200 bg-green-50 text-green-800 dark:border-green-800 dark:bg-green-950/40 dark:text-green-300"
                      : "border border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
                  }`}
                >
                  {mensagem.texto}
                </div>
              )}

              <Button
                className="w-full"
                size="lg"
                disabled={gerando || totalSelecionadas === 0}
                onClick={handleGerarPdf}
              >
                {gerando ? (
                  <>
                    <Loader2 className="animate-spin" />
                    {progresso
                      ? progresso.fase === "download"
                        ? `Baixando PDFs ${progresso.baixados}/${progresso.total}...`
                        : "Mesclando PDFs..."
                      : "Gerando PDF..."}
                  </>
                ) : (
                  <>
                    <FileDown />
                    Gerar PDF Unificado
                  </>
                )}
              </Button>
            </div>
          </div>
        )}

        {/* Estado vazio */}
        {!carregando && missaId && musicas.length === 0 && (
          <div className="mt-12 text-center text-sm text-muted-foreground">
            Nenhuma música cadastrada para esta celebração.
          </div>
        )}
      </div>

      {/* Modal de duplicidade */}
      {showDupModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-lg border bg-background p-6 shadow-lg">
            <h2 className="text-lg font-semibold">Repertório já existe</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Já existe um repertório salvo para esta missa: <strong>{dupRepertorioNome}</strong>
            </p>

            <div className="mt-4 space-y-3">
              <Button className="w-full" onClick={handleDupAtualizar}>
                Atualizar repertório existente
              </Button>

              <div className="space-y-2">
                <Label>Ou crie um novo com outro nome:</Label>
                <div className="flex gap-2">
                  <Input
                    placeholder="Nome do novo repertório"
                    value={novoNome}
                    onChange={(e) => setNovoNome(e.target.value)}
                  />
                  <Button onClick={handleDupCriarNovo} disabled={!novoNome.trim()}>
                    Criar
                  </Button>
                </div>
              </div>

              <div className="flex gap-2 border-t pt-3">
                <Button variant="outline" className="flex-1" onClick={handleDupApenasGerar}>
                  Apenas gerar PDF
                </Button>
                <Button variant="ghost" className="flex-1" onClick={() => setShowDupModal(false)}>
                  Cancelar
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
