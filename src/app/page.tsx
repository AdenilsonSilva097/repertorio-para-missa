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
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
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
  Plus,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { SeletorDeTom } from "@/components/seletor-tom";
import { ItensDasMissas } from "@/components/itens-missas";
import { InstalarApp } from "@/components/instalar-app";
import { Logo } from "@/components/logo";
import { useMomentosDaParoquia } from "@/components/use-momentos-paroquia";
import { TEMPOS_DAS_MISSAS } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { gerarPdfMesclado, type ItemPdf, type MergeProgresso } from "@/lib/merge-pdfs-client";
import {
  COLUNAS_MISSA,
  contextoDaMissa,
  encaixe,
  tempoForaDasSugestoes,
  type Encaixe,
  type MissaDoCadastro,
} from "@/lib/missas";
import { ehDaMissa, MOMENTOS_DA_MISSA, valorDaParoquia } from "@/lib/momentos";
import {
  aplicarTipo,
  avisosDoRepertorio,
  lugarNaMissa,
  mover,
  novoItem,
  tipoSugerido,
  TIPOS_DE_MISSA,
  type ItemDoRepertorio,
  type TipoDeMissa,
} from "@/lib/tipos-de-missa";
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
  momentos: string[];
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

/* Música que serve na missa escolhida, com o porquê (própria, do Comum, da semana...). */
type Sugerida = Musica & { encaixe: Encaixe };

const COLUNAS_MUSICA =
  "id, titulo, autor_letra, autor_melodia, momentos, youtube_url, cifra_pdf_url, partitura_pdf_url, abrangencia, tempo_liturgico, missa_id, semana_de, semana_ate, fontes, tem_cifra, tom_original";

/* Valor do "Outro nome…" no seletor do momento a incluir. */
const OUTRO = "__outro";

/* ---------- componente ---------- */
export default function Home() {
  const supabase = createSupabaseBrowser();
  const { daParoquia } = useMomentosDaParoquia();
  const [missas, setMissas] = useState<Missa[]>([]);
  // Todas as músicas, carregadas uma vez; as da missa são escolhidas aqui (`encaixe`).
  const [todasMusicas, setTodasMusicas] = useState<Musica[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [tempoSelecionado, setTempoSelecionado] = useState("");
  const [missaId, setMissaId] = useState("");
  // Tipo de missa e os momentos do repertório (do tipo, mais os incluídos), cada um com as suas músicas.
  const [tipoMissa, setTipoMissa] = useState<TipoDeMissa>("dominical");
  const [itens, setItens] = useState<ItemDoRepertorio[]>([]);
  // undefined = automático (o primeiro momento); null = todos fechados.
  const [itemAberto, setItemAberto] = useState<string | null | undefined>(undefined);
  // Momentos em que quem monta pediu para ver também as músicas do tempo (solenidade, festa ou memória).
  const [comTempo, setComTempo] = useState<Set<string>>(new Set());
  const [incluindo, setIncluindo] = useState(false);
  const [novoMomento, setNovoMomento] = useState("");
  const [nomeOutro, setNomeOutro] = useState("");
  const [depoisDe, setDepoisDe] = useState("");
  const [tipoExportacao, setTipoExportacao] = useState<Formato>("cifra");
  // Override de formato por música (apenas quando difere do padrão global acima).
  const [tipoPorMusica, setTipoPorMusica] = useState<Record<string, Formato>>({});
  // Tom escolhido para a cifra digitada (apenas quando difere do tom original).
  const [tomPorMusica, setTomPorMusica] = useState<Record<string, string>>({});
  const [personalizarAberto, setPersonalizarAberto] = useState(false);
  const [gerando, setGerando] = useState(false);
  const [progresso, setProgresso] = useState<MergeProgresso | null>(null);
  const [mensagem, setMensagem] = useState<{ tipo: "erro" | "sucesso"; texto: string } | null>(null);

  /* estado do modal de duplicidade */
  const [showDupModal, setShowDupModal] = useState(false);
  const [dupRepertorioId, setDupRepertorioId] = useState<string | null>(null);
  const [dupRepertorioNome, setDupRepertorioNome] = useState("");
  const [novoNome, setNovoNome] = useState("");

  /* carrega missas e músicas */
  useEffect(() => {
    Promise.all([
      supabase.from("missas").select(COLUNAS_MISSA).order("ordem", { ascending: true }),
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
      setMissas((rMissas.data ?? []) as Missa[]);
      setTodasMusicas((rMusicas.data ?? []) as Musica[]);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- escolha da missa e do tipo ---------- */
  function fecharEdicoes() {
    setTipoPorMusica({});
    setTomPorMusica({});
    setPersonalizarAberto(false);
    setItemAberto(undefined);
    setIncluindo(false);
  }

  function escolherMissa(id: string) {
    if (id === missaId) return;
    fecharEdicoes();
    setMissaId(id);
    const missa = missas.find((m) => m.id === id);
    if (!missa) {
      setItens([]);
      return;
    }
    const tipo = tipoSugerido(missa);
    setTipoMissa(tipo);
    setItens(aplicarTipo(tipo, missa));
  }

  function escolherTempo(tempo: string) {
    setTempoSelecionado(tempo);
    escolherMissa("");
  }

  const missaSelecionada = useMemo(
    () => missas.find((m) => m.id === missaId) ?? null,
    [missas, missaId]
  );

  function trocarTipo(tipo: TipoDeMissa) {
    if (!missaSelecionada || tipo === tipoMissa) return;
    setTipoMissa(tipo);
    setItens((atuais) => aplicarTipo(tipo, missaSelecionada, atuais));
    setItemAberto(undefined);
  }

  // O tempo escolhido vale para as músicas do tempo (Santo André no Advento traz as do Advento).
  const contexto = useMemo(
    () => (missaSelecionada ? contextoDaMissa(missaSelecionada, tempoSelecionado || null) : null),
    [missaSelecionada, tempoSelecionado]
  );
  const chaveDaMissa = useMemo(() => {
    const porId = new Map(missas.map((m) => [m.id, m.chave]));
    return (id: string) => porId.get(id) ?? null;
  }, [missas]);

  /* músicas que servem na missa, da mais própria à mais geral */
  const sugeridas = useMemo<Sugerida[]>(() => {
    if (!contexto) return [];
    const lista: Sugerida[] = [];
    for (const m of todasMusicas) {
      const e = encaixe(m, contexto, chaveDaMissa);
      if (e) lista.push({ ...m, encaixe: e });
    }
    return lista.sort(
      (a, b) => a.encaixe.nivel - b.encaixe.nivel || a.titulo.localeCompare(b.titulo, "pt-BR")
    );
  }, [todasMusicas, contexto, chaveDaMissa]);

  const musicaPorId = useMemo(() => new Map(todasMusicas.map((m) => [m.id, m])), [todasMusicas]);

  /* as músicas de um momento (no momento de outro nome, todas as que servem na missa); numa solenidade,
     festa ou memória, as do tempo ficam de fora dos momentos próprios (menos as já escolhidas), até
     quem monta pedir para vê-las. `doTempo`: quantas ficaram de fora (ou estão à mostra, se pediu). */
  const musicasDoItem = (item: ItemDoRepertorio) => {
    const doMomento = item.momento ? sugeridas.filter((m) => m.momentos.includes(item.momento!)) : sugeridas;
    if (!tempoForaDasSugestoes(item.momento, contexto)) return { musicas: doMomento, doTempo: 0 };
    const ocultavel = (m: Sugerida) => m.abrangencia === "tempo_liturgico" && !item.musicas.includes(m.id);
    const doTempo = doMomento.filter(ocultavel).length;
    return {
      musicas: comTempo.has(item.id) ? doMomento : doMomento.filter((m) => !ocultavel(m)),
      doTempo,
    };
  };

  function alternarTempo(itemId: string) {
    setComTempo((atual) => {
      const novo = new Set(atual);
      if (novo.has(itemId)) novo.delete(itemId);
      else novo.add(itemId);
      return novo;
    });
  }

  /* missas que aparecem aqui (os Comuns, sem tempo, ficam só no cadastro de músicas);
     com um tempo escolhido, `ItensDasMissas` mostra só as dele */
  const missasDaTela = useMemo(() => missas.filter((m) => m.tempos.length > 0), [missas]);

  const aberto = itemAberto === undefined ? (itens[0]?.id ?? null) : itemAberto;

  /* ---------- momentos ---------- */
  function toggleMusica(itemId: string, musicaId: string) {
    const idx = itens.findIndex((i) => i.id === itemId);
    const item = itens[idx];
    if (!item) return;
    const tinha = item.musicas.includes(musicaId);
    setItens((atuais) =>
      atuais.map((i) =>
        i.id !== itemId
          ? i
          : { ...i, musicas: tinha ? i.musicas.filter((x) => x !== musicaId) : [...i.musicas, musicaId] }
      )
    );
    // Primeira música do momento: avança para o próximo.
    if (!tinha && item.musicas.length === 0)
      setTimeout(() => setItemAberto(itens[idx + 1]?.id ?? null), 400);
  }

  function removerItem(itemId: string) {
    setItens((atuais) => atuais.filter((i) => i.id !== itemId));
  }

  function moverItem(itemId: string, para: number) {
    setItens((atuais) => mover(atuais, atuais.findIndex((i) => i.id === itemId), para));
  }

  function abrirInclusao() {
    setIncluindo(true);
    setNovoMomento("");
    setNomeOutro("");
    setDepoisDe(String(itens.length - 1));
  }

  function incluirMomento() {
    const outro = novoMomento === OUTRO;
    const rotulo = outro
      ? nomeOutro.trim()
      : novoMomento.startsWith("p:")
        ? (daParoquia.find((m) => valorDaParoquia(m.id) === novoMomento)?.nome ?? "")
        : novoMomento;
    if (!rotulo) return;
    const item = novoItem(outro ? null : novoMomento, rotulo);
    // O momento da missa entra no lugar dele; os outros, onde quem monta escolheu.
    const lugar = lugarNaMissa(itens, item.momento) ?? Number(depoisDe) + 1;
    setItens((atuais) => [...atuais.slice(0, lugar), item, ...atuais.slice(lugar)]);
    setItemAberto(item.id);
    setIncluindo(false);
  }

  /* músicas escolhidas, na ordem dos momentos (a mesma música pode estar em dois) */
  const escolhidas = itens.flatMap((item) =>
    item.musicas.flatMap((id) => {
      const musica = musicaPorId.get(id);
      return musica ? [{ item, musica }] : [];
    })
  );
  const musicasSelecionadasOrdenadas = [
    ...new Map(escolhidas.map(({ musica }) => [musica.id, musica])).values(),
  ];
  const momentoDe = (musicaId: string) => escolhidas.find((e) => e.musica.id === musicaId)?.item.rotulo;
  const totalSelecionadas = escolhidas.length;
  const preenchidos = itens.filter((i) => i.musicas.length > 0).length;

  const avisos = missaSelecionada
    ? avisosDoRepertorio(itens, missaSelecionada, contexto?.tempo ?? null, (id) => musicaPorId.get(id)?.titulo)
    : [];

  /* ---------- formato e tom ---------- */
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
    const cifras = await buscarCifras(
      supabase,
      musicasSelecionadasOrdenadas.filter((m) => usaCifraDigitada(m, tipoEfetivo(m))).map((m) => m.id)
    );
    const itensPdf: ItemPdf[] = [];
    const ignoradas: string[] = [];
    for (const { musica: m } of escolhidas) {
      const item = itemDoPdf(m, tipoEfetivo(m), tomPorMusica[m.id] ?? null, cifras);
      if (item) itensPdf.push(item);
      else if (!ignoradas.includes(m.titulo)) ignoradas.push(m.titulo);
    }
    return { itens: itensPdf, ignoradas };
  }

  /* gerar PDF unificado */
  async function handleGerarPdf() {
    setMensagem(null);

    const algumComPdf = musicasSelecionadasOrdenadas.some((m) => temFormato(m, tipoEfetivo(m)));
    if (!algumComPdf) {
      setMensagem({
        tipo: "erro",
        texto: "Nenhuma música selecionada possui PDF no formato escolhido.",
      });
      return;
    }

    // Verifica se já existe repertório para esta missa
    const { data: existentes, error: errExistentes } = await supabase
      .from("repertorios")
      .select("id, nome")
      .eq("missa_id", missaId);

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
    const nomeAuto = `${missaNome} — ${new Date().toLocaleDateString("pt-BR")}`;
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
      // Na ordem dos momentos: cada música com o momento, o formato (cifra/partitura) efetivo e o tom
      // escolhido. supabase-js serializa como jsonb.
      const p_musicas = escolhidas.map(({ item, musica: m }) => ({
        id: m.id,
        tipo: tipoEfetivo(m),
        tom: usaCifraDigitada(m, tipoEfetivo(m)) ? (tomPorMusica[m.id] ?? null) : null,
        momento: item.rotulo,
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
        p_tipo_missa: tipoMissa,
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
        musicasSelecionadasOrdenadas
          .filter((m) => temFormato(m, tipoEfetivo(m)))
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

  // Personalização ativa: algum formato difere do padrão ou algum tom foi mudado.
  const temPersonalizacao = musicasSelecionadasOrdenadas.some(
    (m) =>
      (tipoPorMusica[m.id] && tipoPorMusica[m.id] !== tipoPadrao(m)) ||
      (tomPorMusica[m.id] && usaCifraDigitada(m, tipoEfetivo(m)))
  );
  // Sacramento escolhido sem tempo: não há músicas do tempo para sugerir.
  const semTempo = Boolean(contexto && !contexto.tempo);
  const incluirDesabilitado = !novoMomento || (novoMomento === OUTRO && !nomeOutro.trim());

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-lg px-4 py-6">
        {/* Header */}
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
            <Logo centralizado className="h-11 w-11" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Repertório para Missa</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Selecione a missa e monte seu repertório
          </p>
        </div>

        {/* Instalar o app (some quando instalado ou com "Agora não") */}
        <InstalarApp />

        {/* Seletor de Tempo Litúrgico */}
        <div className="space-y-2">
          <Label>Tempo Litúrgico</Label>
          <Select value={tempoSelecionado} onValueChange={escolherTempo}>
            <SelectTrigger>
              <SelectValue placeholder="Todos os tempos..." />
            </SelectTrigger>
            <SelectContent>
              {TEMPOS_DAS_MISSAS.map((t) => (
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
              onClick={() => escolherTempo("")}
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
              <ItensDasMissas missas={missasDaTela} tempo={tempoSelecionado || null} />
            </SelectContent>
          </Select>
          {semTempo && (
            <p className="text-xs text-muted-foreground">
              Aparecem as músicas desta missa e as de todas as missas. Escolha o tempo litúrgico para
              ver também as dele.
            </p>
          )}
        </div>

        {/* Tipo de missa: os momentos na ordem da celebração */}
        {missaSelecionada && (
          <div className="mt-3 space-y-2">
            <Label>Tipo de missa</Label>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tipo de missa">
              {TIPOS_DE_MISSA.map((t) => {
                const ativo = t.valor === tipoMissa;
                return (
                  <button
                    key={t.valor}
                    type="button"
                    aria-pressed={ativo}
                    onClick={() => trocarTipo(t.valor)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs transition-colors",
                      ativo
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-background text-muted-foreground hover:bg-accent hover:text-foreground"
                    )}
                  >
                    {t.rotulo}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Loading */}
        {carregando && (
          <div className="mt-8 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Carregando músicas...
          </div>
        )}

        {/* Mensagem de erro do carregamento */}
        {!carregando && mensagem && !missaSelecionada && (
          <div className="mt-6 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
            {mensagem.texto}
          </div>
        )}

        {/* Momentos — Accordion guiado */}
        {!carregando && missaSelecionada && (
          <div className="mt-6 space-y-4">
            {itens.length > 0 && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{preenchidos} de {itens.length} momentos com música</span>
                  <span>{totalSelecionadas} música{totalSelecionadas !== 1 ? "s" : ""}</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-accent">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-500"
                    style={{ width: `${(preenchidos / itens.length) * 100}%` }}
                  />
                </div>
              </div>
            )}

            {itens.length === 0 && (
              <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                Missa livre: inclua os momentos desta celebração.
              </p>
            )}

            <ol aria-label="Momentos do repertório" className="space-y-2">
              {itens.map((item, idx) => {
                const { musicas: items, doTempo } = musicasDoItem(item);
                const mostrandoTempo = comTempo.has(item.id);
                const selecionadasNoItem = item.musicas
                  .map((id) => musicaPorId.get(id))
                  .filter((m): m is Musica => Boolean(m));
                const isOpen = aberto === item.id;
                const temSelecionadas = selecionadasNoItem.length > 0;
                const avisosDoItem = avisos.filter((a) => a.itemId === item.id);
                const outros = itens.filter((i) => i.id !== item.id);

                return (
                  <li
                    key={item.id}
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
                      onClick={() => setItemAberto(isOpen ? null : item.id)}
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
                        <span className="text-sm font-medium">{item.rotulo}</span>
                        {!isOpen && temSelecionadas && (
                          <p className="truncate text-xs text-muted-foreground">
                            {selecionadasNoItem.map((m) => m.titulo).join(", ")}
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

                    {/* Avisos do tempo litúrgico (Glória, Aleluia) */}
                    {avisosDoItem.map((a) => (
                      <div
                        key={a.texto}
                        className="mx-3 mb-3 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                      >
                        <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span className="flex-1">
                          {a.texto}
                          {a.remover && (
                            <>
                              {" "}
                              <button
                                type="button"
                                className="font-semibold underline"
                                onClick={() => removerItem(item.id)}
                              >
                                Remover o {item.rotulo}
                              </button>
                            </>
                          )}
                        </span>
                      </div>
                    ))}

                    {/* Lista de músicas (expandida) */}
                    {isOpen && (
                      <div className="space-y-1 px-3 pb-3">
                        {/* Solenidade, festa ou memória: as do tempo, só se pedir */}
                        {doTempo > 0 && (
                          <p className="px-1 pb-1 text-xs text-muted-foreground">
                            {mostrandoTempo ? "Mostrando também" : "Nesta celebração, fora das sugestões:"}{" "}
                            {doTempo === 1 ? "1 música" : `${doTempo} músicas`} do tempo ({contexto?.tempo}).{" "}
                            <button
                              type="button"
                              className="font-semibold underline"
                              onClick={() => alternarTempo(item.id)}
                            >
                              {mostrandoTempo ? "Esconder" : "Mostrar"}
                            </button>
                          </p>
                        )}
                        {items.length === 0 && (
                          <p className="px-1 py-2 text-xs text-muted-foreground">
                            Nenhuma música cadastrada para este momento.
                          </p>
                        )}
                        {items.map((musica) => {
                          const fontes = lerFontes(musica.fontes).map(rotuloDaFonte);
                          const tom = tomDe(musica);
                          return (
                            <label
                              key={musica.id}
                              className="flex cursor-pointer items-center gap-3 rounded-lg border bg-background p-3 transition-colors hover:bg-accent/50 has-[button[data-state=checked]]:border-primary/30 has-[button[data-state=checked]]:bg-primary/5"
                            >
                              <Checkbox
                                checked={item.musicas.includes(musica.id)}
                                onCheckedChange={() => toggleMusica(item.id, musica.id)}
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

                        {/* Mover e remover o momento */}
                        <div className="flex items-center gap-2 pt-2">
                          {outros.length > 0 && (
                            <Select
                              value={String(idx)}
                              onValueChange={(v) => moverItem(item.id, Number(v))}
                            >
                              <SelectTrigger
                                className="h-8 flex-1 text-xs"
                                aria-label={`Posição de ${item.rotulo}`}
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="0">No começo</SelectItem>
                                {outros.map((o, k) => (
                                  <SelectItem key={o.id} value={String(k + 1)}>
                                    Depois de {o.rotulo}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 text-xs text-muted-foreground"
                            onClick={() => removerItem(item.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remover momento
                          </Button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>

            {/* Incluir momento */}
            {incluindo ? (
              <div role="group" aria-label="Incluir momento" className="space-y-3 rounded-md border bg-muted/30 p-3">
                <div className="space-y-2">
                  <Label htmlFor="novo-momento">Momento</Label>
                  <Select value={novoMomento} onValueChange={setNovoMomento}>
                    <SelectTrigger id="novo-momento">
                      <SelectValue placeholder="Escolha o momento..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectLabel>Da missa</SelectLabel>
                        {MOMENTOS_DA_MISSA.map((m) => (
                          <SelectItem key={m} value={m}>
                            {m}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                      {daParoquia.length > 0 && (
                        <SelectGroup>
                          <SelectLabel>Da paróquia</SelectLabel>
                          {daParoquia.map((m) => (
                            <SelectItem key={m.id} value={valorDaParoquia(m.id)}>
                              {m.nome}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      )}
                      <SelectGroup>
                        <SelectLabel>Outro</SelectLabel>
                        <SelectItem value={OUTRO}>Outro nome…</SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
                {novoMomento === OUTRO && (
                  <div className="space-y-2">
                    <Label htmlFor="nome-outro">Nome do momento</Label>
                    <Input
                      id="nome-outro"
                      value={nomeOutro}
                      maxLength={60}
                      placeholder="Ex.: Homenagem às mães"
                      onChange={(e) => setNomeOutro(e.target.value)}
                    />
                    <p className="text-xs text-muted-foreground">
                      Mostra todas as músicas que servem nesta missa.
                    </p>
                  </div>
                )}
                {novoMomento && !ehDaMissa(novoMomento) && itens.length > 0 && (
                  <div className="space-y-2">
                    <Label htmlFor="depois-de">Onde entra</Label>
                    <Select value={depoisDe} onValueChange={setDepoisDe}>
                      <SelectTrigger id="depois-de">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="-1">No começo</SelectItem>
                        {itens.map((i, k) => (
                          <SelectItem key={i.id} value={String(k)}>
                            Depois de {i.rotulo}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <div className="flex gap-2">
                  <Button type="button" size="sm" disabled={incluirDesabilitado} onClick={incluirMomento}>
                    Incluir
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setIncluindo(false)}>
                    Cancelar
                  </Button>
                </div>
              </div>
            ) : (
              <Button type="button" variant="outline" className="w-full" onClick={abrirInclusao}>
                <Plus />
                Incluir momento
              </Button>
            )}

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
                                  {momentoDe(m.id)}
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
