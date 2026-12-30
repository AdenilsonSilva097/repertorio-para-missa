"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronRight,
  FileDown,
  FolderOpen,
  Globe,
  Loader2,
  LockKeyhole,
  UserRound,
  UsersRound,
} from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { Aviso, pegarRecado, type Mensagem } from "@/components/aviso";
import { Cabecalho } from "@/components/cabecalho";
import { FolhaDoPdf, PdfPronto, type PdfGerado } from "@/components/gerar-pdf";
import { ConviteDasNotificacoes } from "@/components/notificacoes";
import { useNovidades } from "@/components/novidades";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TEMPOS_DAS_MISSAS } from "@/lib/constants";
import { corDoPdf, type CantoDaFolha } from "@/lib/folha-pdf";
import { corDaMissa, corDoTempo, rotuloDaMissa, type MissaDoCadastro } from "@/lib/missas";
import { deQuem, etiquetaDoRecebido, quemVe } from "@/lib/pessoas";
import { nomeDoTempoInteiro } from "@/lib/repertorio-do-tempo";
import {
  cantosDoSalvo,
  COLUNAS_DO_DONO,
  recebidoDe,
  rotuloDosFormatos,
  type DonoDoSalvo,
  type MusicaDoSalvo,
} from "@/lib/repertorio-salvo";
import { rotuloDoTipo } from "@/lib/tipos-de-missa";
import { cn } from "@/lib/utils";

type Repertorio = DonoDoSalvo & {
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
/** O filtro "De quem": os que a pessoa montou ou os que alguém compartilhou com ela (`curto`: o texto na ficha). */
type SoOs = "meus" | "recebidos";
const SO_OS: { valor: SoOs; texto: string; curto?: string }[] = [
  { valor: "meus", texto: "Só os meus" },
  { valor: "recebidos", texto: "Compartilhados comigo", curto: "Compartilhados" },
];
/** O escolhido também fica na sessão. */
const CHAVE_DO_SO_OS = "repertorio-salvos-so-os";

/** O que dizer da lista sem nenhum. `noAlto`: há um desta lista em "Para você ver", que não conta aqui. */
function semNenhum(lista: Lista, so: SoOs | null, noAlto: boolean): string {
  const qual = lista === "tempos" ? "repertório do tempo" : "repertório de missa";
  if (so === "recebidos")
    return noAlto
      ? "Os que faltam ver estão no alto, em “Para você ver”."
      : `Nenhum ${qual} compartilhado com você.`;
  const nenhum = so === "meus" ? `Nenhum ${qual} seu.` : `Nenhum ${noAlto ? "outro " : ""}${qual} salvo.`;
  return lista === "tempos"
    ? `${nenhum} No Montar, escolha “Ou um tempo inteiro” e salve em “Revisar e gerar”.`
    : nenhum;
}

/** A cor da faixa: a da missa ou a do tempo. */
const corDe = (rep: Repertorio) =>
  rep.tempo ? corDoTempo(rep.tempo) : rep.missas ? corDaMissa(rep.missas, null) : null;

/**
 * Os repertórios salvos que a pessoa vê (os dela, os que compartilharam com ela e os de todos; 023), em duas listas (os
 * de missa e os de tempo), agrupados pelo tempo e com a faixa da cor litúrgica. Tocar no repertório abre a página dele
 * (os cantos, "Editar", "Compartilhar", "Usar em outra missa" e "Excluir…"); o "PDF" abre a folha das escolhas do PDF
 * (components/gerar-pdf.tsx), sem abrir o repertório.
 *
 * Os que chegaram e ainda não foram abertos ("Novo"), ou que mudaram e o dono avisou ("Alterado"), ficam no alto, em
 * "Para você ver", com o recado e em qualquer filtro; depois de abertos, vão para o lugar deles na lista. Os filtros são
 * dois, lado a lado: de quem ("Só os meus", "Compartilhados comigo") e o tempo.
 */
export default function RepertoriosSalvosPage() {
  const supabase = createSupabaseBrowser();
  const [repertorios, setRepertorios] = useState<Repertorio[]>([]);
  const [loading, setLoading] = useState(true);
  const [lista, setLista] = useState<Lista>("missas");
  const [filtro, setFiltro] = useState<string | null>(null);
  const [soOs, setSoOs] = useState<SoOs | null>(null);
  const { chegou } = useNovidades();
  // O repertório da folha do PDF aberta e os cantos dele (null enquanto carregam).
  const [folha, setFolha] = useState<Repertorio | null>(null);
  const [cantos, setCantos] = useState<CantoDaFolha[] | null>(null);
  const [erroDosCantos, setErroDosCantos] = useState<string | null>(null);
  const [mensagem, setMensagem] = useState<Mensagem | null>(null);
  // O PDF que a folha acabou de gerar: o aviso fixo embaixo, com "Abrir o PDF".
  const [pdfPronto, setPdfPronto] = useState<PdfGerado | null>(null);

  async function fetchRepertorios() {
    const { data, error } = await supabase
      .from("repertorios")
      .select(
        `id, nome, missa_id, tipo_exportacao, tipo_missa, tempo, ano_liturgico, versiculo_id, created_at, updated_at, ${COLUNAS_DO_DONO}, missas(id, nome, tempo, tempos, chave), repertorio_musicas(musica_id, momento, tipo_exportacao, tom, posicao, anotacao)`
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
      const guardado = SO_OS.find((o) => o.valor === sessionStorage.getItem(CHAVE_DO_SO_OS));
      if (guardado) setSoOs(guardado.valor);
    } catch {
      // Sem armazenamento: a lista das missas, com todos.
    }
    fetchRepertorios();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* chegou um repertório (ou o aviso de uma mudança) com a lista aberta */
  const chegouAntes = useRef(chegou);
  useEffect(() => {
    if (chegouAntes.current === chegou) return;
    chegouAntes.current = chegou;
    fetchRepertorios();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chegou]);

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

  function trocarSoOs(nova: SoOs | null) {
    setSoOs(nova);
    try {
      if (nova) sessionStorage.setItem(CHAVE_DO_SO_OS, nova);
      else sessionStorage.removeItem(CHAVE_DO_SO_OS);
    } catch {
      // Sem armazenamento: só não volta filtrada.
    }
  }

  // Os que faltam ver ficam no alto, do aviso mais recente ao mais antigo; os outros, nas listas.
  const paraVer = repertorios
    .filter((r) => recebidoDe(r)?.por_ver)
    .sort((a, b) => recebidoDe(b)!.avisado_em.localeCompare(recebidoDe(a)!.avisado_em));
  const vistos = repertorios.filter((r) => !paraVer.includes(r));
  // Cada opção só aparece quando há o que ela mostre e o que ela tire. A dos recebidos conta também os do alto: quem
  // ainda não abriu nenhum já a encontra.
  const cabe: Record<SoOs, boolean> = {
    meus: vistos.some((r) => r.meu) && vistos.some((r) => !r.meu),
    recebidos: repertorios.some((r) => recebidoDe(r)) && vistos.some((r) => !recebidoDe(r)),
  };
  const deQuemHa = SO_OS.filter((o) => cabe[o.valor]);
  const so = soOs && cabe[soOs] ? soOs : null;
  const listados = so ? vistos.filter((r) => (so === "meus" ? r.meu : recebidoDe(r))) : vistos;
  const doTempo = listados.filter((r) => r.tempo);
  const daMissa = listados.filter((r) => !r.tempo);
  const daLista = lista === "tempos" ? doTempo : daMissa;
  // Grupos na ordem do ano litúrgico; dentro de cada um, o mais recente primeiro.
  const grupos = ORDEM_DOS_GRUPOS.map((g) => ({
    grupo: g,
    repertorios: daLista.filter((r) => grupoDe(r) === g),
  })).filter((g) => g.repertorios.length > 0);
  // O tempo escolhido vale enquanto a lista o tem. O filtro dele fica no lugar mesmo com um tempo só na lista.
  const tempo = grupos.some((g) => g.grupo === filtro) ? filtro : null;
  const haTempos = new Set(vistos.map(grupoDe)).size > 1;
  const visiveis = tempo ? grupos.filter((g) => g.grupo === tempo) : grupos;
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
            Monte um repertório e, em &ldquo;Revisar e gerar&rdquo;, salve-o: ele aparece aqui. Os que compartilharem
            com você também.
          </p>
        </div>
      ) : (
        <>
          {paraVer.length > 0 && (
            <section aria-labelledby="para-ver" className="mb-6">
              <h2
                id="para-ver"
                className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-dourado-texto"
              >
                Para você ver
              </h2>
              <div className="space-y-2">
                {paraVer.map((rep) => (
                  <Cartao key={rep.id} rep={rep} aoPdf={() => abrirFolha(rep)} />
                ))}
              </div>
            </section>
          )}

          {repertorios.some((r) => recebidoDe(r)) && <ConviteDasNotificacoes className="mb-5" />}

          {vistos.length > 0 && (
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
          )}

          {(deQuemHa.length > 0 || haTempos) && (
            <div role="group" aria-label="Filtrar os salvos" className="mb-4 flex flex-wrap gap-2">
              {deQuemHa.length > 0 && (
                <Filtro rotulo="De quem" todos="Todos os salvos" opcoes={deQuemHa} valor={so} aoMudar={trocarSoOs} />
              )}
              {haTempos && (
                <Filtro
                  rotulo="Tempo"
                  todos="Todos os tempos"
                  opcoes={grupos.map(({ grupo }) => ({ valor: grupo, texto: grupo, cor: corDoTempo(grupo) }))}
                  valor={tempo}
                  parado={grupos.length < 2 && !tempo}
                  aoMudar={setFiltro}
                />
              )}
            </div>
          )}

          {vistos.length > 0 && daLista.length === 0 && (
            <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
              {semNenhum(lista, so, paraVer.some((r) => !!r.tempo === (lista === "tempos")))}
            </p>
          )}

          {visiveis.map((g) => (
            <section key={g.grupo} className="mt-4 first:mt-0">
              <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {g.grupo}
              </h2>
              <div className="space-y-2">
                {g.repertorios.map((rep) => (
                  <Cartao key={rep.id} rep={rep} aoPdf={() => abrirFolha(rep)} />
                ))}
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

/** O valor de "todos" nos filtros (o Select não aceita valor vazio). */
const TODOS = "todos";

/**
 * Um filtro da lista: a ficha mostra o escolhido e abre as opções. São dois, meio a meio no celular: numa fileira de
 * fichas que rolava para o lado, os tempos ficavam fora da tela. A largura mínima é a de "Todos os tempos" inteiro:
 * onde os dois não cabem (menos de 356 px), um vai embaixo do outro.
 */
function Filtro<T extends string>({
  rotulo,
  todos,
  opcoes,
  valor,
  parado,
  aoMudar,
}: {
  rotulo: string;
  /** O texto sem nada escolhido. */
  todos: string;
  opcoes: { valor: T; texto: string; curto?: string; cor?: string | null }[];
  valor: T | null;
  /** Não há o que escolher agora: a ficha fica no lugar, apagada. */
  parado?: boolean;
  aoMudar: (valor: T | null) => void;
}) {
  const escolhida = opcoes.find((o) => o.valor === valor);
  return (
    <Select
      value={valor ?? TODOS}
      onValueChange={(v) => aoMudar(opcoes.find((o) => o.valor === v)?.valor ?? null)}
      disabled={parado}
    >
      <SelectTrigger
        aria-label={rotulo}
        className={cn(
          "h-11 min-w-39.5 flex-1 gap-1 rounded-full bg-card px-3 font-medium sm:w-56 sm:flex-none [&>span]:truncate",
          escolhida && "border-primary/40 bg-secondary text-secondary-foreground"
        )}
      >
        {/* Na ficha, só o texto (sem o ponto da cor): cabe na metade da tela. */}
        <SelectValue>{escolhida && (escolhida.curto ?? escolhida.texto)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={TODOS} className="min-h-11">
          {todos}
        </SelectItem>
        {opcoes.map((o) => (
          <SelectItem key={o.valor} value={o.valor} className="min-h-11">
            {o.cor !== undefined && (
              <span
                aria-hidden
                data-cor={o.cor ?? undefined}
                className={cn("mr-2 inline-block h-2.5 w-2.5 rounded-full", o.cor ? "bg-liturgica" : "bg-border")}
              />
            )}
            {o.texto}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * Um repertório da lista: a faixa da cor, o nome, a missa (ou o tempo), o resumo e, no pé, de quem é ou, no que é da
 * pessoa, quem mais o vê. No que falta ver, a etiqueta ("Novo", "Alterado") e o recado do dono.
 */
function Cartao({ rep, aoPdf }: { rep: Repertorio; aoPdf: () => void }) {
  const cor = corDe(rep);
  const n = rep.repertorio_musicas.length;
  const recebido = recebidoDe(rep);
  const etiqueta = etiquetaDoRecebido(recebido);
  const pessoas = rep.repertorio_pessoas.length;
  const dono = deQuem(rep.nome_do_dono, rep.meu);
  const Icone = !rep.meu ? UserRound : rep.para_todos ? Globe : pessoas > 0 ? UsersRound : LockKeyhole;
  return (
    <article
      data-cor={cor ?? undefined}
      className={cn(
        "relative flex items-center gap-2 rounded-xl border bg-card py-3 pl-5 pr-2 transition-colors hover:bg-accent/40",
        etiqueta && "border-dourado/50"
      )}
    >
      <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1.5 rounded-l-xl", cor ? "bg-liturgica" : "bg-border")} />
      <div className="min-w-0 flex-1">
        {etiqueta && (
          <p className="mb-1 inline-flex rounded-full bg-dourado-suave px-2 py-0.5 text-[11px] font-semibold text-dourado-texto">
            {etiqueta}
          </p>
        )}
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
          {rep.tempo ? "Repertório do tempo" : rep.missas ? rotuloDaMissa(rep.missas) : "—"}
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
        {(rep.meu || dono) && (
          <p className="mt-1 flex items-center gap-1.5 text-xs font-medium">
            <Icone className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 truncate">{rep.meu ? quemVe(rep.para_todos, pessoas) : dono}</span>
          </p>
        )}
        {etiqueta && recebido?.recado && (
          <p className="mt-1.5 border-l-[3px] border-dourado pl-2 text-sm leading-snug [overflow-wrap:anywhere]">
            {recebido.recado}
          </p>
        )}
      </div>
      <Button variant="outline" className="relative z-10 h-11 shrink-0 px-3" onClick={aoPdf} disabled={n === 0}>
        <FileDown />
        PDF
      </Button>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
    </article>
  );
}
