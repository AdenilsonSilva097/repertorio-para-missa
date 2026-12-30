"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, ListChecks, Loader2 } from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { Aviso, type Mensagem } from "@/components/aviso";
import { Cabecalho } from "@/components/cabecalho";
import { Button } from "@/components/ui/button";
import { InstalarApp } from "@/components/instalar-app";
import { useSemAbas } from "@/components/navegacao";
import { JanelaDeMissas } from "@/components/seletor-de-missa";
import { useMomentosDaParoquia } from "@/components/use-momentos-paroquia";
import { TELA, useMidia } from "@/components/use-midia";
import { FaixaDoAno, SeletorDoAno } from "@/components/montagem/ano";
import { BarraDaMontagem } from "@/components/montagem/barra";
import {
  CartaoDaCelebracao,
  ComecarPeloSalvo,
  EscolhaAMissa,
  type ResumoDoSalvo,
} from "@/components/montagem/celebracao";
import { useConfirmar } from "@/components/confirmacao";
import { IncluirMomento } from "@/components/montagem/incluir-momento";
import {
  AvisosDoMomento,
  CabecalhoDoMomento,
  CantosDoMomento,
  type AcoesDoMomento,
  type DadosDoMomento,
} from "@/components/montagem/momento";
import { PassoDoMomento } from "@/components/montagem/passo";
import { esquecerAVoltaDoRevisar, NA_CONCLUSAO, Revisar } from "@/components/montagem/revisar";
import { COLUNAS_MUSICA, type Musica, type Sugerida } from "@/components/montagem/tipos";
import { useVersiculoDaMontagem } from "@/components/montagem/versiculo";
import {
  anosEmOrdem,
  dosAnos,
  ehAnoLiturgico,
  leiturasMudamComOAno,
  type AnoLiturgico,
} from "@/lib/ano-liturgico";
import {
  anosEmQueServe,
  COLUNAS_MISSA,
  contextoDaMissa,
  corDaMissa,
  encaixeNaMissa,
  tempoForaDasSugestoes,
  temIndicacaoDeAlgunsAnos,
  type MissaDoCadastro,
} from "@/lib/missas";
import type { MomentoDaParoquia } from "@/lib/momentos";
import { anoSugerido, proximasMissas } from "@/lib/proximas-missas";
import { idDoTempo, missaDoTempo, tempoDoId } from "@/lib/repertorio-do-tempo";
import {
  COLUNAS_DO_SALVO,
  idNaMontagem,
  montagemDoSalvo,
  pegarAbertura,
  type PedidoDeAbertura,
  type RepertorioSalvo,
} from "@/lib/repertorio-salvo";
import {
  aplicarTipo,
  avisosDoRepertorio,
  chaveDoCanto,
  continuarNumeracao,
  mover,
  tipoSugerido,
  type ItemDoRepertorio,
  type TipoDeMissa,
} from "@/lib/tipos-de-missa";
import { transporTom } from "@/lib/tons";
import type { Formato } from "@/lib/itens-pdf";
import { cn } from "@/lib/utils";
import { ehAclamacao } from "@/lib/versiculos";

type Missa = MissaDoCadastro;

/**
 * O repertório salvo de onde a montagem veio ("Editar", "Usar como base", "Usar em outra missa", "Começar por ele").
 * `de`: quem o montou, quando foi outra pessoa (023): serve de base, e o Revisar não oferece atualizá-lo.
 */
type SalvoAberto = { id: string; nome: string; de?: string | null };

/** Marca, no `history.state`, a entrada que o passo "Revisar e gerar" pôs na história. */
const NA_REVISAO = "revisarRepertorio";
/** Marca a entrada do passo de um momento (celular): o "voltar" volta dele à lista dos momentos. */
const NO_PASSO = "momentoDoRepertorio";

/**
 * A montagem fica guardada na sessão (a aba ou o app aberto): abrir a cifra, ver uma música ou ir a outra
 * aba e voltar não a perde, nem recarregar a página.
 */
const CHAVE_DA_MONTAGEM = "repertorio-montagem";
type MontagemGuardada = {
  /** O id da missa ou, no repertório do tempo, "tempo:Advento" (lib/repertorio-do-tempo.ts). */
  missaId: string;
  tempo: string;
  tipo: TipoDeMissa;
  itens: ItemDoRepertorio[];
  /** O momento aberto; "auto" = o primeiro (undefined não vai para o JSON). */
  aberto: string | null;
  comTempo: string[];
  formato: Formato;
  /** O formato, o tom e a anotação (021) de cada canto, por `chaveDoCanto`. */
  formatoPorCanto?: Record<string, Formato>;
  tomPorCanto?: Record<string, string>;
  anotacoes?: Record<string, string>;
  /** Até a 0.8.0, o formato e o tom eram da música (`porCanto`). */
  tipoPorMusica?: Record<string, Formato>;
  tomPorMusica?: Record<string, string>;
  /** Onde a lista dos momentos estava. */
  rolagem: number;
  /** Onde o passo do momento (o `aberto`) estava, no celular; o passo mesmo vem da história (`NO_PASSO`). */
  rolagemDoPasso?: number;
  /** As músicas cuja observação já foi lida (pelo ícone ou na confirmação): escolhê-las não pergunta mais. */
  lidas?: string[];
  salvo?: SalvoAberto | null;
  /** Os cantos desmarcados de cada momento que não são sugeridos nele: continuam à mostra, com a etiqueta. */
  desmarcadas?: Record<string, string[]>;
  /** A faixa "Já há um repertório salvo" fechada (o X), nesta missa. */
  faixaFechada?: boolean;
  /** O ano litúrgico confirmado ou escolhido; null = ainda não (vale o sugerido). */
  ano?: AnoLiturgico | null;
  /** O ano do repertório salvo aberto (nesta missa). */
  anoDoSalvo?: AnoLiturgico | null;
  /** O versículo da Aclamação escolhido para esta celebração (nas missas em que ele muda, migração 020). */
  versiculo?: string | null;
  /** O versículo do salvo aberto (nesta missa): marcado em "Já usados nesta missa". */
  versiculoDoSalvo?: string | null;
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

/** A montagem guardada antes de atualizar o app (até a 0.8.0): o que era da música vale em cada momento dela. */
const porCanto = <T,>(daMusica: Record<string, T> | undefined, itens: ItemDoRepertorio[]): Record<string, T> =>
  Object.fromEntries(
    itens.flatMap((i) =>
      i.musicas.flatMap((id) => (daMusica?.[id] ? [[chaveDoCanto(i.id, id), daMusica[id]] as const] : []))
    )
  );

function guardarMontagem(m: MontagemGuardada) {
  try {
    sessionStorage.setItem(CHAVE_DA_MONTAGEM, JSON.stringify(m));
  } catch {
    // Sem armazenamento: a montagem só não volta depois de sair da tela.
  }
}

/** Os repertórios salvos, em resumo: para a faixa "Começar por ele" e as etiquetas "Salvo". */
const COLUNAS_DO_RESUMO =
  "id, nome, missa_id, tempo, ano_liturgico, updated_at, meu, nome_do_dono, repertorio_musicas(count)";

/** A missa do id da montagem: a do banco ou, no repertório do tempo, o tempo (`missaDoTempo`). */
function missaDoId(id: string, missas: Missa[]): Missa | null {
  const tempo = tempoDoId(id);
  return tempo ? missaDoTempo(tempo) : (missas.find((m) => m.id === id) ?? null);
}

/** Os de quem monta primeiro (a ordem do banco, por data, fica em cada grupo). Os vazios não contam: não há por onde começar. */
function resumosDosSalvos(data: unknown): ResumoDoSalvo[] {
  type Linha = Omit<ResumoDoSalvo, "cantos"> & { repertorio_musicas: { count: number }[] };
  return ((data ?? []) as Linha[])
    .map(({ repertorio_musicas, ...s }) => ({ ...s, cantos: repertorio_musicas[0]?.count ?? 0 }))
    .filter((s) => s.cantos > 0)
    .sort((a, b) => Number(b.meu) - Number(a.meu));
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
 * No celular, a lista dos momentos é a primeira tela e cada momento abre no passo (um por tela, com "Anterior" e
 * "Próximo"; `PassoDoMomento`); no computador, as duas colunas (a lista e o momento).
 * A montagem fica guardada na sessão (`CHAVE_DA_MONTAGEM`): a cifra abre no próprio app e o "voltar" a
 * encontra como estava.
 *
 * A missa sai da lista dos próximos dias (o motor litúrgico, `proximasMissas`) ou da janela; ou, no lugar dela, um
 * tempo inteiro (o repertório do tempo, lib/repertorio-do-tempo.ts: só as músicas do tempo e as de todas as missas,
 * com os momentos de um domingo). Um repertório salvo
 * volta à montagem pela página dele (o pedido na sessão, `pegarAbertura`) ou pela faixa "Começar por ele", na
 * montagem ainda vazia de uma missa que já tem salvo.
 */
export default function Home() {
  const supabase = createSupabaseBrowser();
  const { daParoquia, recarregar: recarregarMomentos } = useMomentosDaParoquia();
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
  // O momento da coluna da direita (computador) ou do passo (celular). undefined = o primeiro; null = nenhum.
  const [itemAberto, setItemAberto] = useState<string | null | undefined>(undefined);
  // Celular: no passo de um momento (`aberto`), não na lista. `emPasso` acompanha na hora (a rolagem de quem
  // estava antes de a tela trocar não pode ir para a do outro).
  const [passo, setPasso] = useState(false);
  const emPasso = useRef(false);
  // Momentos em que quem monta pediu para ver também as músicas do tempo (solenidade, festa ou memória).
  const [comTempo, setComTempo] = useState<Set<string>>(new Set());
  // Formato do PDF e, por canto (`chaveDoCanto`: a mesma música pode estar em dois momentos), o formato (só quando
  // difere), o tom da cifra digitada (só quando muda) e o recado para quem toca (021).
  const [tipoExportacao, setTipoExportacao] = useState<Formato>("cifra");
  const [formatoPorCanto, setFormatoPorCanto] = useState<Record<string, Formato>>({});
  const [tomPorCanto, setTomPorCanto] = useState<Record<string, string>>({});
  const [anotacoes, setAnotacoes] = useState<Record<string, string>>({});
  // As observações já lidas nesta montagem (a confirmação ao escolher aparece uma vez por música).
  const [lidas, setLidas] = useState<Set<string>>(new Set());
  // O salvo de onde a montagem veio e os desmarcados fora das sugestões (continuam à mostra).
  const [salvo, setSalvo] = useState<SalvoAberto | null>(null);
  const [desmarcadas, setDesmarcadas] = useState<Record<string, string[]>>({});
  // A faixa do salvo fechada (o X): some nesta missa enquanto se monta; volta em outra missa e no "Começar de novo".
  const [faixaFechada, setFaixaFechada] = useState(false);
  // O ano litúrgico (lib/ano-liturgico.ts): o confirmado ou escolhido; null = ainda não (a montagem fica no
  // sugerido, e a faixa pergunta). E o ano do salvo aberto, quando é desta missa (no "Usar em outra missa", não vai).
  const [anoEscolhido, setAnoEscolhido] = useState<AnoLiturgico | null>(null);
  const [anoDoSalvo, setAnoDoSalvo] = useState<AnoLiturgico | null>(null);
  // O versículo da Aclamação (migração 020) escolhido para esta celebração, nas missas em que ele muda (o Casamento),
  // e o do salvo aberto, que fica à mão em "Já usados" (no "Começar por ele", não entra sozinho).
  const [versiculoEscolhido, setVersiculoEscolhido] = useState<string | null>(null);
  const [versiculoDoSalvo, setVersiculoDoSalvo] = useState<string | null>(null);
  // Os repertórios salvos (com algum canto), para a faixa "Começar por ele" e as etiquetas "Salvo".
  const [salvos, setSalvos] = useState<ResumoDoSalvo[]>([]);
  const [abrindoSalvo, setAbrindoSalvo] = useState<string | null>(null);
  // Um aviso que não tira a montagem da tela (o salvo que não abriu).
  const [recado, setRecado] = useState<Mensagem | null>(null);
  const [etapa, setEtapa] = useState<"montar" | "revisar">("montar");
  const rolagemDaMontagem = useRef<number | null>(null);
  // A montagem guardada só é regravada depois de trazida de volta (senão a vazia do início a apagava).
  const [restaurada, setRestaurada] = useState(false);
  // Onde a lista estava e onde o passo está (no celular, uma tela ou a outra ocupa a janela).
  const rolagem = useRef(0);
  const rolagemDoPasso = useRef(0);
  const rolagemARestaurar = useRef<number | null>(null);
  // Para onde a janela vai depois de entrar no passo, trocar de momento nele ou voltar à lista.
  const rolagemAoTrocar = useRef<number | null>(null);
  // O salvo pedido pela página dele, entre as duas vezes que o efeito do começo roda no modo estrito (dev).
  const aberturaPedida = useRef<PedidoDeAbertura | null>(null);

  /* ---------- o repertório salvo de volta à montagem ---------- */
  const buscarSalvo = (id: string) =>
    Promise.all([
      supabase.from("repertorios").select(COLUNAS_DO_SALVO).eq("id", id).maybeSingle(),
      recarregarMomentos(),
    ]);

  /* A montagem passa a ser a do salvo, na `missa` (a dele ou outra): os momentos fechados (a lista mostra o que
     cada um tem), o formato e os tons salvos. O versículo da celebração (nas missas em que ele muda) vem junto só no
     "Editar" (`comVersiculo`): no "Começar por ele", é outra celebração (outro casamento, outro Evangelho), e ele só
     fica à mão, marcado em "Já usados". */
  function carregarSalvo(
    rep: RepertorioSalvo,
    missa: Missa,
    tempo: string | null,
    porId: Map<string, Musica>,
    momentosDaParoquia: MomentoDaParoquia[],
    comVersiculo: boolean
  ) {
    const m = montagemDoSalvo(rep, missa, (id) => porId.get(id), momentosDaParoquia);
    const mesmaMissa = idNaMontagem(rep) === missa.id;
    // O ano do salvo vale só na missa dele; se é o sugerido, já vem confirmado (foi confirmado ao salvar).
    const doSalvo = mesmaMissa && ehAnoLiturgico(rep.ano_liturgico) ? rep.ano_liturgico : null;
    setAnoDoSalvo(doSalvo);
    setAnoEscolhido(doSalvo && doSalvo === anoSugerido(missa, new Date()).ano ? doSalvo : null);
    const versiculoDele = mesmaMissa ? (rep.versiculo_id ?? null) : null;
    setVersiculoDoSalvo(versiculoDele);
    setVersiculoEscolhido(comVersiculo ? versiculoDele : null);
    setMissaId(missa.id);
    setTempoSelecionado(tempo ?? "");
    setTipoMissa(m.tipo);
    setItens(m.itens);
    setItemAberto(null);
    setComTempo(new Set());
    setTipoExportacao(m.formato);
    setFormatoPorCanto(m.formatoPorCanto);
    setTomPorCanto(m.tomPorCanto);
    setAnotacoes(m.anotacoes);
    setLidas(new Set());
    setDesmarcadas({});
    setFaixaFechada(false);
    setSalvo({ id: rep.id, nome: rep.nome, de: rep.meu ? null : rep.nome_do_dono });
    rolagem.current = 0;
    rolagemARestaurar.current = 0;
    window.scrollTo(0, 0);
  }

  /* "Editar", "Usar como base" e "Usar em outra missa" (a página do repertório). O mesmo salvo já aberto fica como está,
     com o que já mudou; a montagem com cantos de outro pede confirmação antes de sair. */
  async function abrirSalvo(
    pedido: PedidoDeAbertura,
    atual: MontagemGuardada | null,
    listaDeMissas: Missa[],
    porId: Map<string, Musica>
  ) {
    const [{ data, error }, momentosDaParoquia] = await buscarSalvo(pedido.id);
    if (error || !data) {
      setRecado({
        tipo: "erro",
        texto: error
          ? `Erro ao abrir o repertório: ${error.message}`
          : "Este repertório não está mais disponível.",
      });
      return;
    }
    const rep = data as unknown as RepertorioSalvo;
    const missa = missaDoId(pedido.missaId ?? idNaMontagem(rep), listaDeMissas);
    if (!missa) {
      setRecado({ tipo: "erro", texto: "A missa deste repertório não foi encontrada." });
      return;
    }
    const outraMissa = missa.id !== idNaMontagem(rep);
    if (!outraMissa && atual?.salvo?.id === rep.id && atual.missaId === missa.id) return;
    const cantos = atual?.itens.reduce((n, i) => n + i.musicas.length, 0) ?? 0;
    if (atual && cantos > 0) {
      const daAtual = missaDoId(atual.missaId, listaDeMissas)?.nome ?? "outra missa";
      const forte = "font-semibold text-foreground";
      // Sem artigo antes dos nomes ("do"/"da" muda com a missa): entre parênteses e "na missa".
      const ok = await confirmar({
        titulo: "Descartar a montagem atual?",
        texto: (
          <>
            A montagem atual (<strong className={forte}>{daAtual}</strong>, {cantos}{" "}
            {cantos === 1 ? "canto" : "cantos"}) será substituída pelo repertório{" "}
            <strong className={forte}>{rep.nome}</strong>
            {outraMissa && (
              <>
                , na missa <strong className={forte}>{missa.nome}</strong>
              </>
            )}
            .
          </>
        ),
        acao: "Descartar",
        perigo: true,
      });
      if (!ok) return;
    }
    carregarSalvo(rep, missa, pedido.tempo ?? rep.tempo ?? null, porId, momentosDaParoquia, true);
  }

  /* os repertórios salvos de novo (depois de salvar em "Revisar e gerar") */
  async function atualizarSalvos() {
    const { data, error } = await supabase.from("repertorios").select(COLUNAS_DO_RESUMO).order("updated_at", {
      ascending: false,
    });
    if (!error) setSalvos(resumosDosSalvos(data));
  }

  /* carrega missas e músicas; depois, traz de volta a montagem guardada e abre o salvo pedido */
  useEffect(() => {
    // No modo estrito o efeito roda duas vezes, e só a última conta: a primeira, chegando depois do salvo aberto,
    // punha a montagem guardada por cima dele. O pedido fica na ref (pegarAbertura o apaga da sessão).
    const abertura = aberturaPedida.current ?? pegarAbertura();
    aberturaPedida.current = abertura;
    let valendo = true;
    Promise.all([
      supabase.from("missas").select(COLUNAS_MISSA).order("ordem", { ascending: true }),
      supabase.from("musicas").select(COLUNAS_MUSICA).order("titulo", { ascending: true }),
      supabase.from("repertorios").select(COLUNAS_DO_RESUMO).order("updated_at", { ascending: false }),
    ]).then(async ([rMissas, rMusicas, rSalvos]) => {
      if (!valendo) return;
      setCarregando(false);
      // Sem os salvos, só não aparecem a faixa e as etiquetas.
      if (!rSalvos.error) setSalvos(resumosDosSalvos(rSalvos.data));
      if (rMissas.error) {
        setMensagem({ tipo: "erro", texto: `Erro ao carregar missas: ${rMissas.error.message}` });
        return;
      }
      if (rMusicas.error) {
        setMensagem({ tipo: "erro", texto: `Erro ao carregar músicas: ${rMusicas.error.message}` });
        return;
      }
      const listaDeMissas = (rMissas.data ?? []) as Missa[];
      const musicas = (rMusicas.data ?? []) as Musica[];
      setMissas(listaDeMissas);
      setTodasMusicas(musicas);
      const g = lerMontagem();
      const guardada = g && missaDoId(g.missaId, listaDeMissas) ? g : null;
      if (guardada) {
        continuarNumeracao(guardada.itens);
        setMissaId(guardada.missaId);
        setTempoSelecionado(guardada.tempo ?? "");
        setTipoMissa(guardada.tipo);
        setItens(guardada.itens);
        setItemAberto(guardada.aberto === "auto" ? undefined : guardada.aberto);
        setComTempo(new Set(guardada.comTempo ?? []));
        setTipoExportacao(guardada.formato ?? "cifra");
        setFormatoPorCanto(guardada.formatoPorCanto ?? porCanto(guardada.tipoPorMusica, guardada.itens));
        setTomPorCanto(guardada.tomPorCanto ?? porCanto(guardada.tomPorMusica, guardada.itens));
        setAnotacoes(guardada.anotacoes ?? {});
        setLidas(new Set(guardada.lidas ?? []));
        // Só estes campos: a guardada antes pode ter mais (o aviso do Salmo, que saiu).
        setSalvo(
          guardada.salvo ? { id: guardada.salvo.id, nome: guardada.salvo.nome, de: guardada.salvo.de } : null
        );
        setDesmarcadas(guardada.desmarcadas ?? {});
        setFaixaFechada(guardada.faixaFechada ?? false);
        setAnoEscolhido(ehAnoLiturgico(guardada.ano) ? guardada.ano : null);
        setAnoDoSalvo(ehAnoLiturgico(guardada.anoDoSalvo) ? guardada.anoDoSalvo : null);
        setVersiculoEscolhido(guardada.versiculo ?? null);
        setVersiculoDoSalvo(guardada.versiculoDoSalvo ?? null);
        rolagem.current = guardada.rolagem ?? 0;
        rolagemARestaurar.current = rolagem.current;
        // De volta ao passo de um momento (a cifra aberta dali, ou recarregou nele): a entrada da história é a dele.
        if (!abertura && history.state?.[NO_PASSO]) {
          emPasso.current = true;
          setPasso(true);
          rolagemDoPasso.current = guardada.rolagemDoPasso ?? 0;
          rolagemARestaurar.current = rolagemDoPasso.current;
        }
        // De volta ao Revisar (a cifra ou a música aberta pela folha de um canto, ou recarregou nele): a entrada
        // da história é a dele. A montagem fica onde estava para quando voltar a ela.
        if (!abertura && history.state?.[NA_REVISAO]) {
          rolagemDaMontagem.current = rolagemARestaurar.current;
          rolagemARestaurar.current = null;
          setEtapa("revisar");
        }
      }
      if (abertura) await abrirSalvo(abertura, guardada, listaDeMissas, new Map(musicas.map((m) => [m.id, m])));
      setRestaurada(true);
    });
    return () => {
      valendo = false;
    };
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
      formatoPorCanto,
      tomPorCanto,
      anotacoes,
      rolagem: rolagem.current,
      rolagemDoPasso: rolagemDoPasso.current,
      lidas: [...lidas],
      salvo,
      desmarcadas,
      faixaFechada,
      ano: anoEscolhido,
      anoDoSalvo,
      versiculo: versiculoEscolhido,
      versiculoDoSalvo,
    });
  }, [
    missaId,
    tempoSelecionado,
    tipoMissa,
    itens,
    itemAberto,
    comTempo,
    tipoExportacao,
    formatoPorCanto,
    tomPorCanto,
    anotacoes,
    lidas,
    salvo,
    desmarcadas,
    faixaFechada,
    anoEscolhido,
    anoDoSalvo,
    versiculoEscolhido,
    versiculoDoSalvo,
  ]);

  useEffect(() => {
    if (restaurada) guardar();
  }, [restaurada, guardar]);

  /* a rolagem da lista ou do passo (só na montagem; na revisão a página volta ao topo): guardada ao sair da tela */
  const guardarAoSair = useRef(guardar);
  useEffect(() => {
    guardarAoSair.current = guardar;
  }, [guardar]);
  useEffect(() => {
    if (etapa !== "montar" || !restaurada) return;
    const aoRolar = () => {
      if (emPasso.current) rolagemDoPasso.current = window.scrollY;
      else rolagem.current = window.scrollY;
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

  /* de volta à tela: a lista (ou o passo) onde estava, depois que os momentos aparecem */
  useEffect(() => {
    if (!restaurada || rolagemARestaurar.current === null) return;
    const y = rolagemARestaurar.current;
    rolagemARestaurar.current = null;
    requestAnimationFrame(() => window.scrollTo(0, y));
  }, [restaurada]);

  /* ---------- a missa e o tipo ---------- */
  /* Na janela das missas, o tempo (a ficha) vem junto: Santo André no Advento traz as do Advento. Na lista dos
     próximos dias, o tempo em que a missa cai; a data, não: o repertório é da missa, não de um dia. */
  function escolherMissa(id: string, tempo: string | null) {
    // O repertório do tempo: o tempo é o dele.
    setTempoSelecionado(tempoDoId(id) ?? tempo ?? "");
    if (id === missaId) return;
    // Do tempo para uma missa (ou o contrário), o formato padrão de cada um: as letras no repertório do tempo (o
    // folheto), a cifra no da missa.
    if (Boolean(tempoDoId(id)) !== Boolean(tempoDoId(missaId))) setTipoExportacao(tempoDoId(id) ? "letra" : "cifra");
    setFormatoPorCanto({});
    setTomPorCanto({});
    setAnotacoes({});
    setItemAberto(undefined);
    setComTempo(new Set());
    // Outra missa, outra leitura: a observação ("até o dia 16") pode valer aqui e não lá.
    setLidas(new Set());
    setSalvo(null);
    setDesmarcadas({});
    setFaixaFechada(false);
    setAnoEscolhido(null);
    setAnoDoSalvo(null);
    setVersiculoEscolhido(null);
    setVersiculoDoSalvo(null);
    setMissaId(id);
    const missa = missaDoId(id, missas);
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
    descartarMontagem();
  }

  function descartarMontagem() {
    setMissaId("");
    setTempoSelecionado("");
    setTipoMissa("dominical");
    setItens([]);
    setItemAberto(undefined);
    setComTempo(new Set());
    setTipoExportacao("cifra");
    setFormatoPorCanto({});
    setTomPorCanto({});
    setAnotacoes({});
    setLidas(new Set());
    setSalvo(null);
    setDesmarcadas({});
    setFaixaFechada(false);
    setAnoEscolhido(null);
    setAnoDoSalvo(null);
    setVersiculoEscolhido(null);
    setVersiculoDoSalvo(null);
    rolagem.current = 0;
    window.scrollTo(0, 0);
  }

  const fecharEscolha = useCallback(() => setEscolhendoMissa(false), []);

  const missaSelecionada = useMemo(() => missaDoId(missaId, missas), [missas, missaId]);
  // O repertório de um tempo inteiro: o tempo; null no de uma missa.
  const tempoInteiro = tempoDoId(missaId);

  function trocarTipo(tipo: TipoDeMissa) {
    if (!missaSelecionada || tipo === tipoMissa) return;
    setTipoMissa(tipo);
    setItens((atuais) => aplicarTipo(tipo, missaSelecionada, atuais));
    setItemAberto(undefined);
  }

  const chaveDaMissa = useMemo(() => {
    const porId = new Map(missas.map((m) => [m.id, m.chave]));
    return (id: string) => porId.get(id) ?? null;
  }, [missas]);
  // O tempo escolhido vale para as músicas do tempo (Santo André no Advento traz as do Advento).
  const contextoSemAno = useMemo(
    () => (missaSelecionada ? contextoDaMissa(missaSelecionada, tempoSelecionado || null) : null),
    [missaSelecionada, tempoSelecionado]
  );
  /* O ano litúrgico aparece só quando muda alguma coisa: na missa cujas leituras mudam com o ano e na que tem
     alguma música de alguns anos só. Vem sugerido (o da próxima vez em que a missa acontece) e vale já, enquanto a
     faixa pede a confirmação. */
  const sugestaoDoAno = useMemo(
    () => (missaSelecionada ? anoSugerido(missaSelecionada, new Date()) : null),
    [missaSelecionada]
  );
  /* O versículo da Aclamação (migração 020): o da missa no ano (o confirmado ou o sugerido) ou, nas missas em que
     ele muda, o escolhido para esta celebração. A missa que tem o versículo de um ano só também mostra o ano. */
  const versiculo = useVersiculoDaMontagem({
    missa: missaSelecionada,
    ano: anoEscolhido ?? sugestaoDoAno?.ano ?? null,
    escolhido: versiculoEscolhido,
    aoEscolher: setVersiculoEscolhido,
    doSalvo: versiculoDoSalvo,
  });
  const anoAparece = useMemo(
    () =>
      Boolean(
        missaSelecionada &&
          contextoSemAno &&
          (leiturasMudamComOAno(missaSelecionada.chave) ||
            versiculo.temAnos ||
            todasMusicas.some((m) => temIndicacaoDeAlgunsAnos(m, contextoSemAno, chaveDaMissa)))
      ),
    [missaSelecionada, contextoSemAno, todasMusicas, chaveDaMissa, versiculo.temAnos]
  );
  const ano = anoAparece ? (anoEscolhido ?? sugestaoDoAno?.ano ?? null) : null;
  const contexto = useMemo(() => (contextoSemAno ? { ...contextoSemAno, ano } : null), [contextoSemAno, ano]);
  const cor = missaSelecionada ? corDaMissa(missaSelecionada, tempoSelecionado || null) : null;

  /* músicas que servem na missa, em cada momento, da mais própria à mais geral; `todas` (o momento de outro
     nome) com o melhor encaixe de cada uma */
  const sugeridas = useMemo(() => {
    const porMomento = new Map<string, Sugerida[]>();
    const todas: Sugerida[] = [];
    // As que ficaram de fora só pelo ano, por momento ("" = o momento de outro nome), com o encaixe de outro ano.
    const deOutrosAnos = new Map<string, Sugerida[]>();
    if (!contexto) return { porMomento, todas, deOutrosAnos };
    const semAno = contexto.ano ? { ...contexto, ano: null } : null;
    for (const m of todasMusicas) {
      const e = encaixeNaMissa(m, contexto, chaveDaMissa);
      const emOutroAno = semAno && encaixeNaMissa(m, semAno, chaveDaMissa);
      if (emOutroAno) {
        const peloAno = (momento: string, encaixe: Sugerida["encaixe"]) => {
          const lista = deOutrosAnos.get(momento);
          if (lista) lista.push({ ...m, encaixe });
          else deOutrosAnos.set(momento, [{ ...m, encaixe }]);
        };
        if (!e) peloAno("", emOutroAno.melhor);
        for (const [momento, encaixe] of emOutroAno.porMomento) if (!e?.porMomento.has(momento)) peloAno(momento, encaixe);
      }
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
    return { porMomento, todas, deOutrosAnos };
  }, [todasMusicas, contexto, chaveDaMissa]);

  const musicaPorId = useMemo(() => new Map(todasMusicas.map((m) => [m.id, m])), [todasMusicas]);

  /* A faixa "Começar por ele": a montagem ainda vazia passa a ser a do salvo, na mesma missa e tempo. */
  async function comecarPeloSalvo(id: string) {
    if (!missaSelecionada) return;
    setAbrindoSalvo(id);
    const [{ data, error }, momentosDaParoquia] = await buscarSalvo(id);
    setAbrindoSalvo(null);
    if (error || !data) {
      setRecado({
        tipo: "erro",
        texto: error ? `Erro ao abrir o repertório: ${error.message}` : "Este repertório não está mais disponível.",
      });
      return;
    }
    carregarSalvo(
      data as unknown as RepertorioSalvo,
      missaSelecionada,
      tempoSelecionado || null,
      musicaPorId,
      momentosDaParoquia,
      false
    );
  }

  /* missas que aparecem aqui (os Comuns, sem tempo, ficam só no cadastro de músicas) */
  const missasDaTela = useMemo(() => missas.filter((m) => m.tempos.length > 0), [missas]);

  const aberto = itemAberto === undefined ? (itens[0]?.id ?? null) : itemAberto;

  /* missas dos próximos dias (a lista de "Qual é a missa?") e as que já têm repertório salvo */
  const proximas = useMemo(() => proximasMissas(new Date(), missas), [missas]);
  const comSalvo = (id: string) => salvos.some((s) => idNaMontagem(s) === id);
  const salvosDaMissa = salvos.filter((s) => idNaMontagem(s) === missaId);

  /* ---------- momentos ---------- */
  const avisos = missaSelecionada
    ? avisosDoRepertorio(itens, missaSelecionada, contexto?.tempo ?? null, (id) => musicaPorId.get(id)?.titulo)
    : [];

  /* as músicas que servem no momento (no de outro nome, todas as que servem na missa) */
  const sugeridasNo = (item: ItemDoRepertorio) =>
    item.momento ? (sugeridas.porMomento.get(item.momento) ?? []) : sugeridas.todas;

  /* o que a tela mostra de cada momento: no momento de outro nome, todas as músicas que servem na missa;
     numa solenidade, festa ou memória, as do tempo ficam de fora dos momentos próprios (menos as já
     escolhidas), até quem monta pedir para vê-las. As escolhidas que não servem (do salvo, ou depois de trocar o
     tempo) e as desmarcadas delas ficam no alto, com a etiqueta. */
  function dadosDe(item: ItemDoRepertorio, posicao: number): DadosDoMomento {
    const doMomento = sugeridasNo(item);
    const servem = new Set(doMomento.map((m) => m.id));
    const fora = [...new Set([...item.musicas, ...(desmarcadas[item.id] ?? [])])]
      .filter((id) => !servem.has(id))
      .map((id) => musicaPorId.get(id))
      .filter((m): m is Musica => Boolean(m));
    let cantos = doMomento;
    let doTempo = 0;
    // O ano: as escolhidas de outro ano (o salvo de outro ano) dizem de qual, com o aviso; as que ficaram de fora só
    // pelo ano são contadas no fim ("Mais 2 cantos, dos Anos A e B"), menos as que o tempo esconderia aqui.
    const foraPeloAno: Record<string, AnoLiturgico[]> = {};
    const avisosDoAno: typeof avisos = [];
    let deOutrosAnos: DadosDoMomento["deOutrosAnos"] = null;
    if (contexto?.ano) {
      for (const m of fora) {
        const anos = anosEmQueServe(m, contexto, chaveDaMissa, item.momento);
        if (anos.length === 0) continue;
        foraPeloAno[m.id] = anos;
        if (item.musicas.includes(m.id))
          avisosDoAno.push({
            itemId: item.id,
            texto: `“${m.titulo}” é ${dosAnos(anos)}, e a montagem está no Ano ${contexto.ano}.`,
          });
      }
      const escondidaPeloTempo = (m: Sugerida) =>
        tempoForaDasSugestoes(item.momento, contexto) && (m.encaixe.nivel === 4 || m.encaixe.nivel === 5);
      const excluidas = (sugeridas.deOutrosAnos.get(item.momento ?? "") ?? []).filter(
        (m) => !foraPeloAno[m.id] && !item.musicas.includes(m.id) && !escondidaPeloTempo(m)
      );
      if (excluidas.length > 0)
        deOutrosAnos = {
          total: excluidas.length,
          anos: anosEmOrdem(excluidas.flatMap((m) => anosEmQueServe(m, contexto, chaveDaMissa, item.momento))),
        };
    }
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
      fora,
      etiquetaDeFora: tempoInteiro ? "Fora das sugestões deste tempo" : "Fora das sugestões desta missa",
      foraPeloAno,
      ano: contexto?.ano ?? null,
      deOutrosAnos,
      doTempo,
      mostrandoTempo: comTempo.has(item.id),
      escolhidas: item.musicas.map((id) => musicaPorId.get(id)).filter((m): m is Musica => Boolean(m)),
      avisos: [...avisos.filter((a) => a.itemId === item.id), ...avisosDoAno],
      outros: itens.filter((i) => i.id !== item.id),
      proximo: itens[posicao + 1] ?? null,
      // No repertório do tempo: as do tempo (nível 5) e, depois, as de todas as missas (nível 6), já nessa ordem.
      grupos: tempoInteiro
        ? {
            doTempo: cantos.filter((m) => m.encaixe.nivel < 6),
            deTodas: cantos.filter((m) => m.encaixe.nivel === 6),
          }
        : null,
      // O versículo, só na Aclamação com alguma música cujo versículo vem da missa (sem ela, nada muda).
      versiculo:
        ehAclamacao(item.momento) &&
        (versiculo.tipo || versiculo.carregando) &&
        [...doMomento, ...fora].some((m) => m.versiculo_da_missa)
          ? versiculo
          : null,
    };
  }

  const tomDe = (itemId: string, m: Musica) => tomPorCanto[chaveDoCanto(itemId, m.id)] ?? m.tom_original;

  /* marca ou desmarca a música no momento, sem perguntar. O momento fica aberto (sem avanço automático): dá para
     escolher mais de um canto, e um toque errado não leva a outro momento. Para seguir, o "Próximo" no pé. */
  function alternar(itemId: string, musicaId: string) {
    const item = itens.find((i) => i.id === itemId);
    if (!item) return;
    const tinha = item.musicas.includes(musicaId);
    // A que não serve no momento continua à mostra depois de desmarcada (dá para voltar atrás).
    if (tinha && !sugeridasNo(item).some((m) => m.id === musicaId))
      setDesmarcadas((atual) =>
        atual[itemId]?.includes(musicaId) ? atual : { ...atual, [itemId]: [...(atual[itemId] ?? []), musicaId] }
      );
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
      // Escolher a música com observação ainda não lida: o texto antes, e só o "Escolher" marca (o "i" passa
      // despercebido, e a observação diz quando a música serve). Desmarcar nunca pergunta.
      if (item && musica?.observacao && !item.musicas.includes(musicaId) && !lidas.has(musicaId)) {
        const ok = await confirmar({ ...pedidoDaObservacao(musica, musica.observacao), acao: "Escolher" });
        if (!ok) return;
        marcarComoLida(musicaId);
      }
      alternar(itemId, musicaId);
    },
    async alternarVarios(itemId, musicaIds) {
      const item = itens.find((i) => i.id === itemId);
      if (!item || musicaIds.length === 0) return;
      // Todas marcadas: desmarca só elas (as de todas as missas escolhidas à mão ficam).
      if (musicaIds.every((id) => item.musicas.includes(id))) {
        setItens((atuais) =>
          atuais.map((i) => (i.id !== itemId ? i : { ...i, musicas: i.musicas.filter((x) => !musicaIds.includes(x)) }))
        );
        return;
      }
      // As observações ainda não lidas das que vão ser marcadas: numa confirmação só, antes.
      const pendentes = musicaIds
        .filter((id) => !item.musicas.includes(id) && !lidas.has(id))
        .map((id) => musicaPorId.get(id))
        .filter((m): m is Musica => Boolean(m?.observacao));
      if (pendentes.length > 0) {
        const ok = await confirmar({
          sobretitulo: pendentes.length === 1 ? "Observação" : "Observações",
          titulo: pendentes.length === 1 ? "Uma delas tem observação" : `${pendentes.length} delas têm observação`,
          texto: (
            <span className="block max-h-[50dvh] space-y-3 overflow-y-auto">
              {pendentes.map((m) => (
                <span key={m.id} className="block">
                  <span className="block font-semibold text-foreground">{m.titulo}</span>
                  <span className="block whitespace-pre-line text-foreground">{m.observacao}</span>
                </span>
              ))}
            </span>
          ),
          acao: `Marcar as ${musicaIds.length}`,
        });
        if (!ok) return;
        setLidas((atual) => new Set([...atual, ...pendentes.map((m) => m.id)]));
      }
      setItens((atuais) =>
        atuais.map((i) =>
          i.id !== itemId ? i : { ...i, musicas: [...i.musicas, ...musicaIds.filter((x) => !i.musicas.includes(x))] }
        )
      );
    },
    abrir: (itemId) => setItemAberto(itemId),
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
      const idx = itens.findIndex((i) => i.id === itemId);
      setItens((atuais) => atuais.filter((i) => i.id !== itemId));
      // O momento à vista saiu: o seguinte (ou o anterior) toma o lugar; sem nenhum, o passo volta à lista.
      if (itemId !== aberto) return;
      const vizinho = itens[idx + 1] ?? itens[idx - 1] ?? null;
      if (vizinho) {
        setItemAberto(vizinho.id);
        if (emPasso.current) {
          rolagemDoPasso.current = 0;
          rolagemAoTrocar.current = 0;
        }
      } else if (emPasso.current) sairDoPasso();
    },
    tomDe,
  };

  /* O momento incluído abre: no computador, na coluna da direita; no celular, no passo. */
  function incluirMomento(item: ItemDoRepertorio, lugar: number) {
    setItens((atuais) => [...atuais.slice(0, lugar), item, ...atuais.slice(lugar)]);
    if (telaGrande) setItemAberto(item.id);
    else abrirPasso(item.id);
  }

  /* ---------- o passo de um momento (celular) ---------- */
  /* Da lista ao passo: uma entrada na história (o "voltar" volta à lista, que fica onde estava). */
  function abrirPasso(id: string) {
    setItemAberto(id);
    rolagemDoPasso.current = 0;
    rolagemAoTrocar.current = 0;
    if (emPasso.current) return;
    rolagem.current = window.scrollY;
    emPasso.current = true;
    history.pushState({ ...history.state, [NO_PASSO]: true }, "");
    setPasso(true);
  }

  /* "Anterior" e "Próximo": outro momento no mesmo passo, do alto, sem entrada nova na história (senão seriam onze
     "voltar" para sair do passo). */
  function irParaOMomento(id: string) {
    setItemAberto(id);
    rolagemDoPasso.current = 0;
    rolagemAoTrocar.current = 0;
  }

  /* De volta à lista, onde ela estava. */
  const fecharPasso = useCallback(() => {
    emPasso.current = false;
    rolagemAoTrocar.current = rolagem.current;
    setPasso(false);
  }, []);

  function sairDoPasso() {
    if (history.state?.[NO_PASSO]) history.back();
    else fecharPasso();
  }

  useEffect(() => {
    if (!passo || etapa !== "montar") return;
    // Só quando o "voltar" sai do passo (não ao fechar uma janela aberta por cima dele).
    const aoVoltar = () => {
      if (!history.state?.[NO_PASSO]) fecharPasso();
    };
    window.addEventListener("popstate", aoVoltar);
    return () => window.removeEventListener("popstate", aoVoltar);
  }, [passo, etapa, fecharPasso]);

  /* Depois de entrar no passo, trocar de momento nele ou voltar à lista: a janela onde deve estar. De volta à
     lista, o último momento visto fica à vista (o "Próximo" pode ter descido vários). */
  useEffect(() => {
    if (rolagemAoTrocar.current === null) return;
    const y = rolagemAoTrocar.current;
    rolagemAoTrocar.current = null;
    window.scrollTo(0, y);
    if (passo || !aberto) return;
    const el = document.getElementById(`momento-${aberto}`);
    const r = el?.getBoundingClientRect();
    // Embaixo do cabeçalho (e da faixa da versão nova, quando ela está à mostra).
    const topo = 72 + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--altura-aviso")) || 0);
    if (el && r && (r.top < topo || r.bottom > window.innerHeight - 160)) el.scrollIntoView({ block: "center" });
  }, [passo, aberto]);

  /* No computador, a coluna da direita começa no alto do momento novo. */
  const colunaDoMomento = useRef<HTMLElement>(null);
  useEffect(() => {
    colunaDoMomento.current?.scrollTo(0, 0);
  }, [aberto]);

  /* músicas escolhidas, na ordem dos momentos (a mesma música pode estar em dois) */
  const escolhidas = itens.flatMap((item) =>
    item.musicas.flatMap((id) => {
      const musica = musicaPorId.get(id);
      return musica ? [{ item, musica }] : [];
    })
  );
  const preenchidos = itens.filter((i) => i.musicas.length > 0).length;

  const itemAtual = itens.find((i) => i.id === aberto) ?? null;
  const dadosAtual = itemAtual ? dadosDe(itemAtual, itens.indexOf(itemAtual)) : null;
  // Celular: o passo de um momento, no lugar da lista (sem as abas, como o "Revisar e gerar").
  const mostrandoPasso = passo && !telaGrande && etapa === "montar" && dadosAtual !== null;
  useSemAbas(etapa === "revisar" || mostrandoPasso);

  /* ---------- tom ---------- */
  function mudarTom(canto: string, m: Musica, delta: number) {
    const atual = tomPorCanto[canto] ?? m.tom_original;
    if (!atual) return;
    const novo = transporTom(atual, delta);
    if (novo === m.tom_original) voltarAoTomOriginal(canto);
    else setTomPorCanto((prev) => ({ ...prev, [canto]: novo }));
  }

  function voltarAoTomOriginal(canto: string) {
    setTomPorCanto((prev) => {
      const proximo = { ...prev };
      delete proximo[canto];
      return proximo;
    });
  }

  /* ---------- revisar e gerar (um passo com o "voltar" do celular) ---------- */
  function irParaRevisao() {
    esquecerAVoltaDoRevisar();
    rolagemDaMontagem.current = window.scrollY;
    history.pushState({ ...history.state, [NA_REVISAO]: true }, "");
    setEtapa("revisar");
    window.scrollTo(0, 0);
  }

  function voltarDaRevisao() {
    if (history.state?.[NA_REVISAO]) history.back();
    else setEtapa("montar");
  }

  /* "Concluir" (a conclusão, depois do PDF): a montagem sai e a tela volta a "Qual é a missa?", o começo do app.
     A história volta à entrada da lista: cada passo dado (o passo do momento, o Revisar, a conclusão) pôs uma
     entrada com a sua marca, e o "voltar" depois disso não deve passar por eles de novo. */
  function concluir() {
    const entradas = [NO_PASSO, NA_REVISAO, NA_CONCLUSAO].filter((marca) => history.state?.[marca]).length;
    descartarMontagem();
    emPasso.current = false;
    setPasso(false);
    rolagemDaMontagem.current = null;
    setEtapa("montar");
    if (entradas > 0) history.go(-entradas);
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
          cor={cor}
          tipoMissa={tipoMissa}
          ano={ano}
          lembreteDoAno={
            ano && anoEscolhido === null && sugestaoDoAno ? (
              <FaixaDoAno
                sugestao={sugestaoDoAno}
                anoDoSalvo={anoDoSalvo}
                lembrete
                aoEscolher={setAnoEscolhido}
                className="mt-3"
              />
            ) : null
          }
          salvoId={salvo?.id ?? null}
          aoSalvar={(id, nome) => {
            // O salvo (o novo também) passa a ser o que se está editando: vem marcado para atualizar na próxima vez,
            // e o cartão diz "Do salvo <nome>". Sem isso, quem salvou um novo e voltou ao Revisar criaria outro.
            setSalvo({ id, nome });
            void atualizarSalvos();
          }}
          escolhidas={escolhidas}
          formato={tipoExportacao}
          aoMudarFormato={(f) => {
            // O formato do PDF vale para todos: desfaz o que foi escolhido canto a canto.
            setTipoExportacao(f);
            setFormatoPorCanto({});
          }}
          formatoPorCanto={formatoPorCanto}
          aoMudarFormatoDoCanto={(canto, f) => setFormatoPorCanto((prev) => ({ ...prev, [canto]: f }))}
          tomPorCanto={tomPorCanto}
          aoMudarTom={mudarTom}
          aoVoltarAoTomOriginal={voltarAoTomOriginal}
          anotacoes={anotacoes}
          aoAnotar={(canto, texto) => setAnotacoes((prev) => ({ ...prev, [canto]: texto }))}
          aoVoltar={voltarDaRevisao}
          aoConcluir={concluir}
          versiculo={versiculo}
        />
        {versiculo.janelas}
      </div>
    );

  const tempoDasMusicas = contexto?.tempo ?? null;
  const faixaDoSalvo = !salvo && !faixaFechada && escolhidas.length === 0 && salvosDaMissa.length > 0;
  const cartao = missaSelecionada && (
    <>
      <CartaoDaCelebracao
        missa={missaSelecionada}
        tempo={tempoDasMusicas}
        salvo={salvo}
        tipo={tipoMissa}
        tempoInteiro={tempoInteiro}
        semTempo={Boolean(contexto && !contexto.tempo)}
        ano={anoAparece && anoEscolhido ? <SeletorDoAno ano={anoEscolhido} aoTrocar={setAnoEscolhido} /> : null}
        aoTrocarTipo={trocarTipo}
        aoTrocarMissa={() => setEscolhendoMissa(true)}
        aoComecarDeNovo={comecarDeNovo}
      />
      {/* O ano litúrgico, sugerido, até ser confirmado (ou escolhido outro): depois, no cartão. */}
      {ano && anoEscolhido === null && sugestaoDoAno && (
        <FaixaDoAno
          key={`ano-${missaId}`}
          sugestao={sugestaoDoAno}
          anoDoSalvo={anoDoSalvo}
          aoEscolher={setAnoEscolhido}
        />
      )}
      {/* A montagem ainda vazia de uma missa com repertório salvo: começar por ele (ou fechar a faixa). */}
      {faixaDoSalvo && (
        <ComecarPeloSalvo
          key={missaId}
          salvos={salvosDaMissa}
          doTempo={Boolean(tempoInteiro)}
          abrindo={abrindoSalvo}
          aoComecar={(id) => void comecarPeloSalvo(id)}
          aoFechar={() => setFaixaFechada(true)}
        />
      )}
    </>
  );
  const incluir = (
    <IncluirMomento key={missaId} itens={itens} daParoquia={daParoquia} aoIncluir={incluirMomento} />
  );
  /* Celular: "Começar" (a montagem vazia) ou "Continuar" (o primeiro momento ainda sem canto) abre o passo. É o
     botão principal da lista enquanto não há canto, a não ser que a faixa do salvo esteja à mostra. */
  const primeiroVazio = itens.find((i) => i.musicas.length === 0) ?? null;
  const comecar = primeiroVazio && (
    <Button
      type="button"
      variant={escolhidas.length === 0 && !faixaDoSalvo ? "default" : "outline"}
      className="h-12 w-full"
      onClick={() => abrirPasso(primeiroVazio.id)}
    >
      <span className="truncate">
        {escolhidas.length === 0 ? "Começar" : "Continuar"}:{" "}
        <span className="font-semibold">{primeiroVazio.rotulo}</span>
      </span>
      <ChevronRight />
    </Button>
  );
  const missaLivre = itens.length === 0 && (
    <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">
      Missa livre: inclua os momentos desta celebração.
    </p>
  );

  if (mostrandoPasso && dadosAtual && missaSelecionada)
    return (
      <div data-cor={cor ?? undefined} className="mx-auto max-w-lg px-4 pb-28 sm:pt-8">
        <PassoDoMomento
          dados={dadosAtual}
          itens={itens}
          contexto={ano ? `${missaSelecionada.nome} · Ano ${ano}` : missaSelecionada.nome}
          tempo={tempoDasMusicas}
          acoes={acoes}
          totalDeCantos={escolhidas.length}
          aoVoltar={sairDoPasso}
          aoAnterior={() => {
            const anterior = itens[dadosAtual.posicao - 1];
            if (anterior) irParaOMomento(anterior.id);
          }}
          aoProximo={() => {
            if (dadosAtual.proximo) irParaOMomento(dadosAtual.proximo.id);
          }}
          aoRevisar={irParaRevisao}
        />
        {versiculo.janelas}
      </div>
    );

  return (
    <div
      data-cor={cor ?? undefined}
      // Com a missa, embaixo fica o espaço da barra fixa, também no computador (sm:pt, não sm:py).
      className={cn("mx-auto max-w-lg px-4 sm:pt-8 lg:max-w-5xl", missaSelecionada ? "pb-28" : "pb-8")}
    >
      <Cabecalho logo titulo="Montar repertório" descricao="Escolha a missa e os cantos de cada momento" />

      <InstalarApp />

      <Aviso mensagem={recado} aoFechar={() => setRecado(null)} className="mb-3" />

      {carregando ? (
        <p className="mt-10 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Carregando as missas e os cantos...
        </p>
      ) : mensagem ? (
        <Aviso mensagem={mensagem} />
      ) : !missaSelecionada ? (
        <div className="lg:mx-auto lg:max-w-lg">
          <EscolhaAMissa
            proximas={proximas}
            comSalvo={comSalvo}
            aoEscolherProxima={(p) => escolherMissa(p.missa.id, p.tempo)}
            aoEscolherTempo={(t) => escolherMissa(idDoTempo(t), t)}
            aoEscolher={() => setEscolhendoMissa(true)}
          />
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
                      atual={atual}
                      coluna
                      aoClicar={() => setItemAberto(item.id)}
                    />
                  </li>
                );
              })}
            </ol>
            {incluir}
          </aside>
          <section
            ref={colunaDoMomento}
            className="sticky top-[calc(5rem+var(--altura-aviso))] max-h-[calc(100dvh-11rem-var(--altura-aviso))] overflow-y-auto rounded-2xl border bg-card p-5"
          >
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
                  comProximo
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
          {comecar}
          {/* A lista dos momentos: cada um abre o passo dele. Os avisos (Glória, Aleluia) ficam embaixo da linha. */}
          {itens.length > 0 && (
            <ol aria-label="Momentos do repertório" className="divide-y overflow-hidden rounded-xl border bg-card">
              {itens.map((item, idx) => {
                const dados = dadosDe(item, idx);
                return (
                  <li key={item.id} id={`momento-${item.id}`} className="scroll-mt-[calc(5rem+var(--altura-aviso))]">
                    <CabecalhoDoMomento dados={dados} aoClicar={() => abrirPasso(item.id)} />
                    <AvisosDoMomento dados={dados} acoes={acoes} className="mx-3 mb-3" />
                  </li>
                );
              })}
            </ol>
          )}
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
          aoEscolherTempo={(t) => escolherMissa(idDoTempo(t), t)}
          aoFechar={fecharEscolha}
        />
      )}
      {versiculo.janelas}
    </div>
  );
}
