"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ListChecks, Loader2 } from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { Aviso, type Mensagem } from "@/components/aviso";
import { Cabecalho } from "@/components/cabecalho";
import { InstalarApp } from "@/components/instalar-app";
import { useSemAbas } from "@/components/navegacao";
import { JanelaDeMissas } from "@/components/seletor-de-missa";
import { useMomentosDaParoquia } from "@/components/use-momentos-paroquia";
import { TELA, useMidia } from "@/components/use-midia";
import { BarraDaMontagem } from "@/components/montagem/barra";
import { CartaoDaCelebracao, EscolhaAMissa } from "@/components/montagem/celebracao";
import { useConfirmar } from "@/components/confirmacao";
import { IncluirMomento } from "@/components/montagem/incluir-momento";
import {
  AvisosDoMomento,
  CabecalhoDoMomento,
  CantosDoMomento,
  Momento,
  type AcoesDoMomento,
  type DadosDoMomento,
} from "@/components/montagem/momento";
import { Revisar } from "@/components/montagem/revisar";
import { COLUNAS_MUSICA, type Musica, type Sugerida } from "@/components/montagem/tipos";
import {
  COLUNAS_MISSA,
  contextoDaMissa,
  corDaMissa,
  encaixeNaMissa,
  tempoForaDasSugestoes,
  type MissaDoCadastro,
} from "@/lib/missas";
import {
  aplicarTipo,
  avisosDoRepertorio,
  continuarNumeracao,
  mover,
  tipoSugerido,
  type ItemDoRepertorio,
  type TipoDeMissa,
} from "@/lib/tipos-de-missa";
import { transporTom } from "@/lib/tons";
import type { Formato } from "@/lib/itens-pdf";
import { cn } from "@/lib/utils";

type Missa = MissaDoCadastro;

/** Marca, no `history.state`, a entrada que o passo "Revisar e gerar" pôs na história. */
const NA_REVISAO = "revisarRepertorio";

/**
 * A montagem fica guardada na sessão (a aba ou o app aberto): abrir a cifra, ver uma música ou ir a outra
 * aba e voltar não a perde, nem recarregar a página.
 */
const CHAVE_DA_MONTAGEM = "repertorio-montagem";
type MontagemGuardada = {
  missaId: string;
  tempo: string;
  tipo: TipoDeMissa;
  itens: ItemDoRepertorio[];
  /** O momento aberto; "auto" = o primeiro (undefined não vai para o JSON). */
  aberto: string | null;
  comTempo: string[];
  formato: Formato;
  tipoPorMusica: Record<string, Formato>;
  tomPorMusica: Record<string, string>;
  rolagem: number;
  /** As músicas cuja observação já foi lida (pelo ícone ou na confirmação): escolhê-las não pergunta mais. */
  lidas?: string[];
};

function lerMontagem(): MontagemGuardada | null {
  try {
    const valor = sessionStorage.getItem(CHAVE_DA_MONTAGEM);
    const m = valor ? (JSON.parse(valor) as MontagemGuardada) : null;
    return m && typeof m.missaId === "string" && Array.isArray(m.itens) ? m : null;
  } catch {
    return null;
  }
}

function guardarMontagem(m: MontagemGuardada) {
  try {
    sessionStorage.setItem(CHAVE_DA_MONTAGEM, JSON.stringify(m));
  } catch {
    // Sem armazenamento: a montagem só não volta depois de sair da tela.
  }
}

function esquecerMontagem() {
  try {
    sessionStorage.removeItem(CHAVE_DA_MONTAGEM);
  } catch {
    // Sem armazenamento: não havia nada guardado.
  }
}

/**
 * Montar o repertório (o fluxo central): a missa (no cartão da celebração), os cantos de cada momento e,
 * no passo seguinte, "Revisar e gerar". A barra de baixo mostra sempre quantos cantos já foram escolhidos.
 * A montagem fica guardada na sessão (`CHAVE_DA_MONTAGEM`): a cifra abre no próprio app e o "voltar" a
 * encontra como estava.
 */
export default function Home() {
  const supabase = createSupabaseBrowser();
  const { daParoquia } = useMomentosDaParoquia();
  const confirmar = useConfirmar();
  // Computador: a montagem em duas colunas (os momentos à esquerda, os cantos do momento à direita).
  const telaGrande = useMidia(TELA.lg);
  const [missas, setMissas] = useState<Missa[]>([]);
  // Todas as músicas, carregadas uma vez; as da missa são escolhidas aqui (`encaixeNaMissa`).
  const [todasMusicas, setTodasMusicas] = useState<Musica[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [mensagem, setMensagem] = useState<Mensagem | null>(null);
  const [tempoSelecionado, setTempoSelecionado] = useState("");
  const [missaId, setMissaId] = useState("");
  const [escolhendoMissa, setEscolhendoMissa] = useState(false);
  // Tipo de missa e os momentos do repertório (do tipo, mais os incluídos), cada um com as suas músicas.
  const [tipoMissa, setTipoMissa] = useState<TipoDeMissa>("dominical");
  const [itens, setItens] = useState<ItemDoRepertorio[]>([]);
  // undefined = automático (o primeiro momento); null = todos fechados.
  const [itemAberto, setItemAberto] = useState<string | null | undefined>(undefined);
  // Momentos em que quem monta pediu para ver também as músicas do tempo (solenidade, festa ou memória).
  const [comTempo, setComTempo] = useState<Set<string>>(new Set());
  // Formato do PDF, o de cada música (só quando difere) e o tom da cifra digitada (só quando muda).
  const [tipoExportacao, setTipoExportacao] = useState<Formato>("cifra");
  const [tipoPorMusica, setTipoPorMusica] = useState<Record<string, Formato>>({});
  const [tomPorMusica, setTomPorMusica] = useState<Record<string, string>>({});
  // As observações já lidas nesta montagem (a confirmação ao escolher aparece uma vez por música).
  const [lidas, setLidas] = useState<Set<string>>(new Set());
  const [etapa, setEtapa] = useState<"montar" | "revisar">("montar");
  const rolagemDaMontagem = useRef<number | null>(null);
  const rolarAteOAberto = useRef(false);
  // A montagem guardada só é regravada depois de trazida de volta (senão a vazia do início a apagava).
  const [restaurada, setRestaurada] = useState(false);
  const rolagem = useRef(0);
  const rolagemARestaurar = useRef<number | null>(null);

  useSemAbas(etapa === "revisar");

  /* carrega missas e músicas; depois, traz de volta a montagem guardada */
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
      const listaDeMissas = (rMissas.data ?? []) as Missa[];
      setMissas(listaDeMissas);
      setTodasMusicas((rMusicas.data ?? []) as Musica[]);
      const g = lerMontagem();
      if (g && listaDeMissas.some((m) => m.id === g.missaId)) {
        continuarNumeracao(g.itens);
        setMissaId(g.missaId);
        setTempoSelecionado(g.tempo ?? "");
        setTipoMissa(g.tipo);
        setItens(g.itens);
        setItemAberto(g.aberto === "auto" ? undefined : g.aberto);
        setComTempo(new Set(g.comTempo ?? []));
        setTipoExportacao(g.formato ?? "cifra");
        setTipoPorMusica(g.tipoPorMusica ?? {});
        setTomPorMusica(g.tomPorMusica ?? {});
        setLidas(new Set(g.lidas ?? []));
        rolagemARestaurar.current = g.rolagem ?? 0;
      }
      setRestaurada(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* guarda a montagem a cada mudança (e onde a lista estava) */
  const guardar = useCallback(() => {
    // Sem missa (antes de escolher ou depois de "Começar de novo"), não há montagem para trazer de volta.
    if (!missaId) {
      esquecerMontagem();
      return;
    }
    guardarMontagem({
      missaId,
      tempo: tempoSelecionado,
      tipo: tipoMissa,
      itens,
      aberto: itemAberto === undefined ? "auto" : itemAberto,
      comTempo: [...comTempo],
      formato: tipoExportacao,
      tipoPorMusica,
      tomPorMusica,
      rolagem: rolagem.current,
      lidas: [...lidas],
    });
  }, [
    missaId,
    tempoSelecionado,
    tipoMissa,
    itens,
    itemAberto,
    comTempo,
    tipoExportacao,
    tipoPorMusica,
    tomPorMusica,
    lidas,
  ]);

  useEffect(() => {
    if (restaurada) guardar();
  }, [restaurada, guardar]);

  /* a rolagem da lista (só na montagem; na revisão a página volta ao topo): guardada ao sair da tela */
  const guardarAoSair = useRef(guardar);
  useEffect(() => {
    guardarAoSair.current = guardar;
  }, [guardar]);
  useEffect(() => {
    if (etapa !== "montar" || !restaurada) return;
    const aoRolar = () => {
      rolagem.current = window.scrollY;
    };
    const aoSair = () => guardarAoSair.current();
    window.addEventListener("scroll", aoRolar, { passive: true });
    window.addEventListener("pagehide", aoSair);
    return () => {
      window.removeEventListener("scroll", aoRolar);
      window.removeEventListener("pagehide", aoSair);
      aoSair();
    };
  }, [etapa, restaurada]);

  /* de volta à tela: a lista onde estava (depois que os momentos aparecem) */
  useEffect(() => {
    if (!restaurada || rolagemARestaurar.current === null) return;
    const y = rolagemARestaurar.current;
    rolagemARestaurar.current = null;
    rolagem.current = y;
    requestAnimationFrame(() => window.scrollTo(0, y));
  }, [restaurada]);

  /* ---------- a missa e o tipo ---------- */
  /* Na janela das missas, o tempo (a ficha) vem junto: Santo André no Advento traz as do Advento. */
  function escolherMissa(id: string, tempo: string | null) {
    setTempoSelecionado(tempo ?? "");
    if (id === missaId) return;
    setTipoPorMusica({});
    setTomPorMusica({});
    setItemAberto(undefined);
    setComTempo(new Set());
    // Outra missa, outra leitura: a observação ("até o dia 16") pode valer aqui e não lá.
    setLidas(new Set());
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

  /* "Começar de novo" (no ⋮ do cartão da celebração): de volta a "Qual é a missa?", como ao abrir o app
     pela primeira vez. A montagem guardada sai junto (o `guardar`, sem missa, a esquece). */
  async function comecarDeNovo() {
    const ok = await confirmar({
      titulo: "Começar de novo?",
      texto: "A montagem atual será descartada.",
      acao: "Começar de novo",
      perigo: true,
    });
    if (!ok) return;
    setMissaId("");
    setTempoSelecionado("");
    setTipoMissa("dominical");
    setItens([]);
    setItemAberto(undefined);
    setComTempo(new Set());
    setTipoExportacao("cifra");
    setTipoPorMusica({});
    setTomPorMusica({});
    setLidas(new Set());
    rolagem.current = 0;
    window.scrollTo(0, 0);
  }

  const fecharEscolha = useCallback(() => setEscolhendoMissa(false), []);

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
  const cor = missaSelecionada ? corDaMissa(missaSelecionada, tempoSelecionado || null) : null;

  /* músicas que servem na missa, em cada momento, da mais própria à mais geral; `todas` (o momento de outro
     nome) com o melhor encaixe de cada uma */
  const sugeridas = useMemo(() => {
    const porMomento = new Map<string, Sugerida[]>();
    const todas: Sugerida[] = [];
    if (!contexto) return { porMomento, todas };
    for (const m of todasMusicas) {
      const e = encaixeNaMissa(m, contexto, chaveDaMissa);
      if (!e) continue;
      todas.push({ ...m, encaixe: e.melhor });
      for (const [momento, encaixe] of e.porMomento) {
        const lista = porMomento.get(momento);
        if (lista) lista.push({ ...m, encaixe });
        else porMomento.set(momento, [{ ...m, encaixe }]);
      }
    }
    const ordem = (a: Sugerida, b: Sugerida) =>
      a.encaixe.nivel - b.encaixe.nivel || a.titulo.localeCompare(b.titulo, "pt-BR");
    todas.sort(ordem);
    for (const lista of porMomento.values()) lista.sort(ordem);
    return { porMomento, todas };
  }, [todasMusicas, contexto, chaveDaMissa]);

  const musicaPorId = useMemo(() => new Map(todasMusicas.map((m) => [m.id, m])), [todasMusicas]);

  /* missas que aparecem aqui (os Comuns, sem tempo, ficam só no cadastro de músicas) */
  const missasDaTela = useMemo(() => missas.filter((m) => m.tempos.length > 0), [missas]);

  const aberto = itemAberto === undefined ? (itens[0]?.id ?? null) : itemAberto;

  /* ---------- momentos ---------- */
  const avisos = missaSelecionada
    ? avisosDoRepertorio(itens, missaSelecionada, contexto?.tempo ?? null, (id) => musicaPorId.get(id)?.titulo)
    : [];

  /* o que a tela mostra de cada momento: no momento de outro nome, todas as músicas que servem na missa;
     numa solenidade, festa ou memória, as do tempo ficam de fora dos momentos próprios (menos as já
     escolhidas), até quem monta pedir para vê-las */
  function dadosDe(item: ItemDoRepertorio, posicao: number): DadosDoMomento {
    const doMomento = item.momento ? (sugeridas.porMomento.get(item.momento) ?? []) : sugeridas.todas;
    let cantos = doMomento;
    let doTempo = 0;
    if (tempoForaDasSugestoes(item.momento, contexto)) {
      // As que vêm só pelo tempo neste momento (nível 4 ou 5); uma música própria na Entrada pode ser do
      // tempo no Ofertório.
      const ocultavel = (m: Sugerida) =>
        (m.encaixe.nivel === 4 || m.encaixe.nivel === 5) && !item.musicas.includes(m.id);
      doTempo = doMomento.filter(ocultavel).length;
      if (!comTempo.has(item.id)) cantos = doMomento.filter((m) => !ocultavel(m));
    }
    return {
      item,
      posicao,
      cantos,
      doTempo,
      mostrandoTempo: comTempo.has(item.id),
      escolhidas: item.musicas.map((id) => musicaPorId.get(id)).filter((m): m is Musica => Boolean(m)),
      avisos: avisos.filter((a) => a.itemId === item.id),
      outros: itens.filter((i) => i.id !== item.id),
    };
  }

  function abrirMomento(id: string | null) {
    rolarAteOAberto.current = true;
    setItemAberto(id);
  }

  const tomDe = (m: Musica) => tomPorMusica[m.id] ?? m.tom_original;

  /* marca ou desmarca a música no momento, sem perguntar */
  function alternar(itemId: string, musicaId: string) {
    const idx = itens.findIndex((i) => i.id === itemId);
    const item = itens[idx];
    if (!item) return;
    const tinha = item.musicas.includes(musicaId);
    // Decide pelo estado atual (não pelo da tela): dois toques seguidos não põem a música duas vezes.
    setItens((atuais) =>
      atuais.map((i) =>
        i.id !== itemId
          ? i
          : {
              ...i,
              musicas: i.musicas.includes(musicaId)
                ? i.musicas.filter((x) => x !== musicaId)
                : [...i.musicas, musicaId],
            }
      )
    );
    // Primeira música do momento: avança para o próximo.
    if (!tinha && item.musicas.length === 0) setTimeout(() => abrirMomento(itens[idx + 1]?.id ?? null), 400);
  }

  /* A observação (migração 015) na janela da confirmação: o nome da música no título, o texto como foi
     escrito (com as quebras de linha). Lida aqui, escolher a música não pergunta mais nesta montagem. */
  const pedidoDaObservacao = (musica: Musica, texto: string) => ({
    sobretitulo: "Observação",
    titulo: musica.titulo,
    texto: <span className="whitespace-pre-line text-foreground">{texto}</span>,
  });
  const marcarComoLida = (id: string) => setLidas((atual) => (atual.has(id) ? atual : new Set(atual).add(id)));

  const acoes: AcoesDoMomento = {
    async alternarCanto(itemId, musicaId) {
      const item = itens.find((i) => i.id === itemId);
      const musica = musicaPorId.get(musicaId);
      // Escolher a música com observação ainda não lida: o texto antes, e só o "Escolher" marca. O avanço para
      // o próximo momento vem depois. Desmarcar nunca pergunta.
      if (item && musica?.observacao && !item.musicas.includes(musicaId) && !lidas.has(musicaId)) {
        const ok = await confirmar({ ...pedidoDaObservacao(musica, musica.observacao), acao: "Escolher" });
        if (!ok) return;
        marcarComoLida(musicaId);
      }
      alternar(itemId, musicaId);
    },
    async verObservacao(itemId, musica) {
      if (!musica.observacao) return;
      marcarComoLida(musica.id);
      // Ainda não escolhida: dá para escolher dali. Já escolhida: só ler.
      const escolhida = itens.find((i) => i.id === itemId)?.musicas.includes(musica.id) ?? false;
      const ok = await confirmar({
        ...pedidoDaObservacao(musica, musica.observacao),
        acao: escolhida ? undefined : "Escolher",
        cancelar: "Fechar",
      });
      if (ok) alternar(itemId, musica.id);
    },
    alternarTempo(itemId) {
      setComTempo((atual) => {
        const novo = new Set(atual);
        if (novo.has(itemId)) novo.delete(itemId);
        else novo.add(itemId);
        return novo;
      });
    },
    mover(itemId, para) {
      setItens((atuais) => mover(atuais, atuais.findIndex((i) => i.id === itemId), para));
    },
    remover(itemId) {
      setItens((atuais) => atuais.filter((i) => i.id !== itemId));
    },
    tomDe,
  };

  function incluirMomento(item: ItemDoRepertorio, lugar: number) {
    setItens((atuais) => [...atuais.slice(0, lugar), item, ...atuais.slice(lugar)]);
    abrirMomento(item.id);
  }

  /* No celular, o momento aberto (pelo toque ou pelo avanço automático) fica à vista: o anterior, ao
     fechar, puxava a lista para cima. */
  useEffect(() => {
    if (!rolarAteOAberto.current || !aberto || telaGrande) return;
    rolarAteOAberto.current = false;
    const el = document.getElementById(`momento-${aberto}`);
    if (!el) return;
    const topo = el.getBoundingClientRect().top;
    if (topo < 64 || topo > window.innerHeight * 0.6) el.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [aberto, telaGrande]);

  /* músicas escolhidas, na ordem dos momentos (a mesma música pode estar em dois) */
  const escolhidas = itens.flatMap((item) =>
    item.musicas.flatMap((id) => {
      const musica = musicaPorId.get(id);
      return musica ? [{ item, musica }] : [];
    })
  );
  const preenchidos = itens.filter((i) => i.musicas.length > 0).length;

  /* ---------- tom ---------- */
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

  /* ---------- revisar e gerar (um passo com o "voltar" do celular) ---------- */
  function irParaRevisao() {
    rolagemDaMontagem.current = window.scrollY;
    history.pushState({ ...history.state, [NA_REVISAO]: true }, "");
    setEtapa("revisar");
    window.scrollTo(0, 0);
  }

  function voltarDaRevisao() {
    if (history.state?.[NA_REVISAO]) history.back();
    else setEtapa("montar");
  }

  useEffect(() => {
    if (etapa !== "revisar") return;
    // Só quando o "voltar" sai da revisão (não ao fechar uma janela aberta por cima dela).
    const aoVoltar = () => {
      if (!history.state?.[NA_REVISAO]) setEtapa("montar");
    };
    window.addEventListener("popstate", aoVoltar);
    return () => window.removeEventListener("popstate", aoVoltar);
  }, [etapa]);

  // De volta à montagem: a lista onde estava.
  useEffect(() => {
    if (etapa !== "montar" || rolagemDaMontagem.current === null) return;
    window.scrollTo(0, rolagemDaMontagem.current);
    rolagemDaMontagem.current = null;
  }, [etapa]);

  if (etapa === "revisar" && missaSelecionada)
    return (
      <div data-cor={cor ?? undefined}>
        <Revisar
          missa={missaSelecionada}
          tipoMissa={tipoMissa}
          escolhidas={escolhidas}
          formato={tipoExportacao}
          aoMudarFormato={(f) => {
            // O formato do PDF vale para todos: desfaz o que foi escolhido canto a canto.
            setTipoExportacao(f);
            setTipoPorMusica({});
          }}
          tipoPorMusica={tipoPorMusica}
          aoMudarTipoDaMusica={(id, f) => setTipoPorMusica((prev) => ({ ...prev, [id]: f }))}
          tomPorMusica={tomPorMusica}
          aoMudarTom={mudarTom}
          aoVoltarAoTomOriginal={(id) =>
            setTomPorMusica((prev) => {
              const proximo = { ...prev };
              delete proximo[id];
              return proximo;
            })
          }
          aoVoltar={voltarDaRevisao}
        />
      </div>
    );

  const tempoDasMusicas = contexto?.tempo ?? null;
  const cartao = missaSelecionada && (
    <CartaoDaCelebracao
      missa={missaSelecionada}
      tempo={tempoDasMusicas}
      tipo={tipoMissa}
      semTempo={Boolean(contexto && !contexto.tempo)}
      aoTrocarTipo={trocarTipo}
      aoTrocarMissa={() => setEscolhendoMissa(true)}
      aoComecarDeNovo={comecarDeNovo}
    />
  );
  const incluir = (
    <IncluirMomento key={missaId} itens={itens} daParoquia={daParoquia} aoIncluir={incluirMomento} />
  );
  const missaLivre = itens.length === 0 && (
    <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">
      Missa livre: inclua os momentos desta celebração.
    </p>
  );
  const itemAtual = itens.find((i) => i.id === aberto) ?? null;
  const dadosAtual = itemAtual ? dadosDe(itemAtual, itens.indexOf(itemAtual)) : null;

  return (
    <div
      data-cor={cor ?? undefined}
      // Com a missa, embaixo fica o espaço da barra fixa, também no computador (sm:pt, não sm:py).
      className={cn("mx-auto max-w-lg px-4 sm:pt-8 lg:max-w-5xl", missaSelecionada ? "pb-28" : "pb-8")}
    >
      <Cabecalho logo titulo="Montar repertório" descricao="Escolha a missa e os cantos de cada momento" />

      <InstalarApp />

      {carregando ? (
        <p className="mt-10 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Carregando as missas e os cantos...
        </p>
      ) : mensagem ? (
        <Aviso mensagem={mensagem} />
      ) : !missaSelecionada ? (
        <div className="lg:mx-auto lg:max-w-lg">
          <EscolhaAMissa aoEscolher={() => setEscolhendoMissa(true)} />
        </div>
      ) : telaGrande ? (
        <div className="grid grid-cols-[340px_minmax(0,1fr)] items-start gap-8">
          <aside className="space-y-3">
            {cartao}
            {missaLivre}
            <ol aria-label="Momentos do repertório" className="space-y-1.5">
              {itens.map((item, idx) => {
                const atual = item.id === aberto;
                return (
                  <li
                    key={item.id}
                    className={cn(
                      "overflow-hidden rounded-xl border bg-card transition-colors",
                      atual ? "border-primary/40 bg-secondary" : "hover:bg-accent/50"
                    )}
                  >
                    <CabecalhoDoMomento
                      dados={dadosDe(item, idx)}
                      aberto={atual}
                      lista
                      aoClicar={() => setItemAberto(item.id)}
                    />
                  </li>
                );
              })}
            </ol>
            {incluir}
          </aside>
          <section className="sticky top-20 max-h-[calc(100dvh-11rem)] overflow-y-auto rounded-2xl border bg-card p-5">
            {dadosAtual ? (
              <>
                <div className="mb-4 flex items-baseline justify-between gap-3">
                  <h2 className="font-serif text-2xl font-semibold">{dadosAtual.item.rotulo}</h2>
                  <span className="text-sm text-muted-foreground">
                    {dadosAtual.cantos.length} {dadosAtual.cantos.length === 1 ? "canto" : "cantos"}
                  </span>
                </div>
                <AvisosDoMomento dados={dadosAtual} acoes={acoes} className="mb-3" />
                <CantosDoMomento
                  key={dadosAtual.item.id}
                  dados={dadosAtual}
                  tempo={tempoDasMusicas}
                  acoes={acoes}
                />
              </>
            ) : (
              <div className="py-16 text-center text-muted-foreground">
                <ListChecks className="mx-auto h-8 w-8" aria-hidden />
                <p className="mt-3 text-sm">
                  {itens.length > 0
                    ? "Escolha um momento à esquerda. Com os cantos escolhidos, é só revisar e gerar o PDF."
                    : "Inclua os momentos da celebração à esquerda."}
                </p>
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="space-y-3">
          {cartao}
          {missaLivre}
          <ol aria-label="Momentos do repertório" className="space-y-2">
            {itens.map((item, idx) => (
              <Momento
                key={item.id}
                dados={dadosDe(item, idx)}
                aberto={aberto === item.id}
                tempo={tempoDasMusicas}
                aoClicar={() => abrirMomento(aberto === item.id ? null : item.id)}
                acoes={acoes}
              />
            ))}
          </ol>
          {incluir}
        </div>
      )}

      {missaSelecionada && !carregando && (
        <BarraDaMontagem
          total={escolhidas.length}
          preenchidos={preenchidos}
          momentos={itens.length}
          aoRevisar={irParaRevisao}
        />
      )}

      {escolhendoMissa && (
        <JanelaDeMissas
          missas={missasDaTela}
          valor={missaId}
          tempo={tempoSelecionado || null}
          aoEscolher={escolherMissa}
          aoFechar={fecharEscolha}
        />
      )}
    </div>
  );
}
