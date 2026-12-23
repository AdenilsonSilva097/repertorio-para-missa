"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { createPortal } from "react-dom";
import { Check, Loader2, Music2, Pencil, X } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Aviso, type Mensagem } from "@/components/aviso";
import type { Molde } from "@/components/editor-cifra";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { AnoLiturgico } from "@/lib/ano-liturgico";
import type { MissaDoCadastro } from "@/lib/missas";
import { tempoDoId } from "@/lib/repertorio-do-tempo";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { cn } from "@/lib/utils";
import {
  acordesValem,
  anoDoVersiculo,
  blocoDoVersiculo,
  COLUNAS_DO_VERSICULO,
  ehAclamacao,
  rotuloDoVersiculo,
  tipoDoVersiculo,
  versiculoDaMissa,
  versiculosDaMissa,
  type CifraDoVersiculo,
  type TipoDoVersiculo,
  type Versiculo,
} from "@/lib/versiculos";
import type { Musica } from "./tipos";

// O editor dos acordes traz a chordsheetjs: só carrega ao abrir (a tela inicial fica leve).
const TelaDosAcordes = dynamic(() => import("@/components/editor-cifra").then((m) => m.TelaDosAcordes), {
  ssr: false,
});

const LIMITE_DO_TEXTO = 600;
const LIMITE_DA_REFERENCIA = 60;

/** O que a montagem sabe do versículo da Aclamação (migração 020; lib/versiculos.ts). */
export type VersiculoDaMontagem = {
  /** Fixo (da missa), muda (de cada celebração) ou null: o repertório do tempo, sem versículo, ou sem missa. */
  tipo: TipoDoVersiculo | null;
  /** O versículo em uso: o da missa no ano (fixo) ou o escolhido para esta celebração (muda). */
  atual: Versiculo | null;
  /** O ano em que o versículo escrito fica guardado na missa ("no Ano A"); null = em todos. */
  anoGuardado: AnoLiturgico | null;
  /** A missa tem o versículo de um ano só (o ano aparece no cartão, para trocar o versículo). */
  temAnos: boolean;
  carregando: boolean;
  /** Quem escreveu o versículo, editor ou admin: corrige o texto. */
  podeCorrigir: boolean;
  /** Os acordes da música no versículo em uso (ChordPro); null, sem eles ou com os de antes da correção. */
  cifraDe: (musicaId: string) => string | null;
  /**
   * Os acordes da música foram postos antes de o texto do versículo ser corrigido (trazem as palavras de antes):
   * não saem, e o aviso pede para mudá-los (`acordesValem`).
   */
  acordesAntigos: (musicaId: string) => boolean;
  /** Pôr os acordes que faltam, qualquer um; mudar os de outra pessoa, só editor e admin. */
  podeMudarAcordes: (musicaId: string) => boolean;
  /** O versículo que vai depois do refrão do canto (no PDF), ou null. */
  blocoDo: (musica: Pick<Musica, "id" | "versiculo_da_missa">, momento: string | null) => string | null;
  /** O versículo da celebração para salvar no repertório (`p_versiculo_id`): o id, ou "" (sem). */
  paraSalvar: string;
  escrever: () => void;
  escolher: () => void;
  corrigir: () => void;
  porAcordes: (musica: Pick<Musica, "id" | "titulo">) => void;
  /** As folhas, o editor dos acordes e o aviso: uma vez na tela. */
  janelas: ReactNode;
};

type Dados = { missaId: string; versiculos: Versiculo[]; cifras: CifraDoVersiculo[] };

/** O editor dos acordes aberto: a música (o refrão), o versículo e os acordes já postos. */
type Edicao = {
  musica: { id: string; titulo: string };
  versiculo: Versiculo;
  refrao: string;
  cifra: string | null;
  molde: Molde | null;
};

/**
 * O versículo da Aclamação na montagem: carrega os versículos da missa e os acordes postos neles; diz qual está em
 * uso (o da missa no ano, ou o escolhido para esta celebração) e abre as folhas de escrever, escolher e corrigir e o
 * editor dos acordes. Escrever o versículo e pôr os acordes vão direto para o banco (servem a todos os repertórios),
 * sem esperar o PDF.
 */
export function useVersiculoDaMontagem({
  missa,
  ano,
  escolhido,
  aoEscolher,
  doSalvo,
}: {
  missa: MissaDoCadastro | null;
  ano: AnoLiturgico | null;
  /** O versículo escolhido para esta celebração (nas missas em que ele muda). */
  escolhido: string | null;
  aoEscolher: (id: string | null) => void;
  /** O versículo do salvo de onde a montagem veio: aparece marcado em "Já usados", sem entrar sozinho. */
  doSalvo: string | null;
}): VersiculoDaMontagem {
  const [supabase] = useState(() => createSupabaseBrowser());
  const { user, isEditor } = useAuth();
  const [dados, setDados] = useState<Dados | null>(null);
  const [folha, setFolha] = useState<"escrever" | "escolher" | "corrigir" | null>(null);
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const [mensagem, setMensagem] = useState<Mensagem | null>(null);
  const missaId = missa && !tempoDoId(missa.id) ? missa.id : null;

  const recarregar = useCallback(
    async (id: string) => {
      try {
        const r = await versiculosDaMissa(supabase, id);
        setDados({ missaId: id, ...r });
      } catch {
        // Sem a migração 020 ou sem rede: sem versículo (o canto sai só com o refrão, como antes).
        setDados({ missaId: id, versiculos: [], cifras: [] });
      }
    },
    [supabase]
  );

  useEffect(() => {
    if (!missaId) return;
    let valendo = true;
    versiculosDaMissa(supabase, missaId)
      .then((r) => valendo && setDados({ missaId, ...r }))
      .catch(() => valendo && setDados({ missaId, versiculos: [], cifras: [] }));
    return () => {
      valendo = false;
    };
  }, [supabase, missaId]);

  const carregando = missaId !== null && dados?.missaId !== missaId;
  const versiculos = dados && dados.missaId === missaId ? dados.versiculos : [];
  const cifras = dados && dados.missaId === missaId ? dados.cifras : [];
  const tipo = missa && missaId && !carregando ? tipoDoVersiculo(missa, versiculos) : null;
  const atual =
    !missaId || !tipo
      ? null
      : tipo === "fixo"
        ? versiculoDaMissa(versiculos, missaId, ano)
        : (versiculos.find((v) => v.id === escolhido && !v.da_missa) ?? null);
  const anoGuardado = anoDoVersiculo(missa?.chave ?? null, ano, versiculos);
  const podeCorrigir = Boolean(atual && (isEditor || (user && atual.criado_por === user.id)));
  const linhaDe = (musicaId: string) =>
    atual ? cifras.find((c) => c.musica_id === musicaId && c.versiculo_id === atual.id) : undefined;
  const cifraDe = (musicaId: string) => {
    const linha = linhaDe(musicaId);
    return linha && atual && acordesValem(linha.cifra, atual.texto) ? linha.cifra : null;
  };
  const acordesAntigos = (musicaId: string) => Boolean(linhaDe(musicaId)) && !cifraDe(musicaId);
  const podeMudarAcordes = (musicaId: string) => {
    const linha = linhaDe(musicaId);
    return !linha || isEditor || Boolean(user && linha.criado_por === user.id);
  };

  /* O versículo escrito (ou corrigido): da missa (fixo) ou desta celebração (muda, e passa a ser o escolhido). */
  async function guardar(texto: string, referencia: string | null): Promise<string | null> {
    if (!missaId || !tipo) return "Sem a missa.";
    if (folha === "corrigir" && atual) {
      const { error } = await supabase.from("versiculos").update({ texto, referencia }).eq("id", atual.id);
      if (error) return `Erro ao corrigir o versículo: ${error.message}`;
    } else {
      const { data, error } = await supabase
        .from("versiculos")
        .insert({
          missa_id: missaId,
          ano_liturgico: tipo === "fixo" ? anoGuardado : null,
          texto,
          referencia,
          da_missa: tipo === "fixo",
        })
        .select(COLUNAS_DO_VERSICULO)
        .single();
      if (error) {
        if (error.code === "23505") {
          await recarregar(missaId);
          return "Outra pessoa acabou de escrever o versículo desta missa: ele já está aqui.";
        }
        return `Erro ao guardar o versículo: ${error.message}`;
      }
      if (tipo === "muda" && data) aoEscolher((data as Versiculo).id);
    }
    await recarregar(missaId);
    return null;
  }

  /* "Pôr os acordes": a cifra da música (o refrão) e o molde: os acordes dela neste versículo antes da correção do
     texto (que não servem mais, mas mostram onde caíam) ou, sem eles, em outro versículo. */
  async function porAcordes(musica: Pick<Musica, "id" | "titulo">) {
    if (!atual) return;
    setMensagem(null);
    const [rMusica, rMolde] = await Promise.all([
      supabase.from("musicas").select("cifra_chordpro").eq("id", musica.id).maybeSingle(),
      supabase
        .from("cifras_do_versiculo")
        .select("cifra, versiculos(referencia, missas(nome))")
        .eq("musica_id", musica.id)
        .neq("versiculo_id", atual.id)
        .order("criado_em", { ascending: false })
        .limit(1),
    ]);
    const refrao = (rMusica.data as { cifra_chordpro: string | null } | null)?.cifra_chordpro;
    if (rMusica.error || !refrao) {
      setMensagem({ tipo: "erro", texto: "Não deu para abrir a cifra desta música." });
      return;
    }
    type LinhaDoMolde = { cifra: string; versiculos: unknown };
    const molde = ((rMolde.data ?? []) as LinhaDoMolde[])[0];
    const v = molde?.versiculos as { referencia: string | null; missas: unknown } | null | undefined;
    const nome = (v?.missas as { nome: string } | null | undefined)?.nome;
    const antigos = acordesAntigos(musica.id) ? (linhaDe(musica.id)?.cifra ?? null) : null;
    setEdicao({
      musica,
      versiculo: atual,
      refrao,
      cifra: cifraDe(musica.id),
      molde: antigos
        ? { titulo: "Como estava antes da correção", cifra: antigos }
        : molde && nome
          ? { titulo: `Como ficou em ${nome}`, cifra: molde.cifra }
          : null,
    });
  }

  async function concluirAcordes(e: Edicao, cifra: string | null) {
    // Sem acordes antes e sem acordes agora: nada muda (os de antes da correção, se havia, ficam como molde).
    if (cifra === null && e.cifra === null) return;
    const chave = { musica_id: e.musica.id, versiculo_id: e.versiculo.id };
    // Tirar os acordes de outra pessoa não dá erro: a RLS só não apaga nada (por isso o `select`).
    const { data, error } =
      cifra === null
        ? await supabase.from("cifras_do_versiculo").delete().match(chave).select("musica_id")
        : await supabase.from("cifras_do_versiculo").upsert({ ...chave, cifra }, { onConflict: "musica_id,versiculo_id" });
    const naoApagou = cifra === null && !error && (data ?? []).length === 0 && Boolean(linhaDe(e.musica.id));
    if (error || naoApagou) {
      setMensagem({
        tipo: "erro",
        texto: naoApagou || error?.message.includes("row-level security")
          ? "Os acordes foram postos por outra pessoa: só editor e admin mudam."
          : `Erro ao guardar os acordes: ${error?.message}`,
      });
      return;
    }
    setMensagem({
      tipo: "sucesso",
      texto:
        cifra === null
          ? `Os acordes de "${e.musica.titulo}" saíram deste versículo.`
          : `Acordes de "${e.musica.titulo}" guardados neste versículo. Nas próximas vezes, eles já vêm.`,
    });
    if (missaId) await recarregar(missaId);
  }

  const fecharFolha = useCallback(() => setFolha(null), []);
  const fecharEdicao = useCallback(() => setEdicao(null), []);

  // O aviso some sozinho depois de um tempo (o de erro fica até fechar).
  useEffect(() => {
    if (mensagem?.tipo !== "sucesso") return;
    const t = setTimeout(() => setMensagem(null), 5000);
    return () => clearTimeout(t);
  }, [mensagem]);

  const janelas = (
    <>
      {folha && missa && tipo && (
        <FolhaDoVersiculo
          modo={folha}
          tipo={tipo}
          missa={missa.nome}
          anoGuardado={anoGuardado}
          atual={atual}
          jaUsados={versiculos.filter((v) => !v.da_missa)}
          comAcordes={(u) => cifras.filter((c) => c.versiculo_id === u.id && acordesValem(c.cifra, u.texto)).length}
          doSalvo={doSalvo}
          aoEscolher={(id) => aoEscolher(id)}
          aoGuardar={guardar}
          aoEscrever={() => setFolha("escrever")}
          aoFechar={fecharFolha}
        />
      )}
      {edicao && (
        <TelaDosAcordes
          musica={edicao.musica.titulo}
          referencia={edicao.versiculo.referencia}
          rotulo={rotuloDoVersiculo(edicao.versiculo.referencia)}
          texto={edicao.versiculo.texto}
          refrao={edicao.refrao}
          cifra={edicao.cifra}
          molde={edicao.molde}
          aoConcluir={(cifra) => void concluirAcordes(edicao, cifra)}
          aoFechar={fecharEdicao}
        />
      )}
      {mensagem && (
        <div className="fixed inset-x-0 top-3 z-[60] mx-auto w-[min(100%-2rem,28rem)] print:hidden">
          <Aviso mensagem={mensagem} aoFechar={() => setMensagem(null)} className="shadow-lg" />
        </div>
      )}
    </>
  );

  return {
    tipo,
    atual,
    anoGuardado,
    temAnos: versiculos.some((v) => v.da_missa && v.ano_liturgico !== null),
    carregando,
    podeCorrigir,
    cifraDe,
    acordesAntigos,
    podeMudarAcordes,
    blocoDo: (m, momento) =>
      atual && m.versiculo_da_missa && ehAclamacao(momento) ? blocoDoVersiculo(atual, cifraDe(m.id)) : null,
    paraSalvar: tipo === "muda" && atual ? atual.id : "",
    escrever: () => setFolha("escrever"),
    escolher: () => setFolha(versiculos.some((v) => !v.da_missa) ? "escolher" : "escrever"),
    corrigir: () => setFolha("corrigir"),
    porAcordes: (m) => void porAcordes(m),
    janelas,
  };
}

// ------------------------------------------------------------------------------------------------
// No passo da Aclamação
// ------------------------------------------------------------------------------------------------

/**
 * O versículo, em cima dos cantos da Aclamação: um só para o momento, porque é da missa, não da música. Já com ele,
 * o texto (e "Corrigir" para quem pode; nas missas em que ele muda, "Trocar"); sem ele, "Escrever o versículo" (na
 * missa de versículo fixo, fica para as próximas vezes) ou "Escolher o versículo" (desta celebração).
 */
export function QuadroDoVersiculo({ v }: { v: VersiculoDaMontagem }) {
  if (!v.tipo && !v.carregando) return null;
  const muda = v.tipo === "muda";
  const acao = v.atual ? (muda ? { rotulo: "Trocar", fazer: v.escolher } : v.podeCorrigir ? { rotulo: "Corrigir", fazer: v.corrigir } : null) : null;
  return (
    <section
      aria-label="Versículo da Aclamação"
      className="rounded-xl border border-liturgica/50 bg-liturgica/[0.05] py-2.5 pl-3.5 pr-2"
    >
      <div className="flex min-h-9 items-center gap-2">
        <p className="min-w-0 flex-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {muda ? "Versículo desta celebração" : "Versículo desta missa"}
          {v.atual?.referencia && <span className="normal-case tracking-normal"> · {v.atual.referencia}</span>}
        </p>
        {acao && (
          <Button type="button" variant="ghost" className="h-11 shrink-0 px-3 text-sm" onClick={acao.fazer}>
            <Pencil />
            {acao.rotulo}
          </Button>
        )}
      </div>
      {v.carregando ? (
        <p className="flex items-center gap-2 pb-1 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Carregando o versículo...
        </p>
      ) : v.atual ? (
        <p className="pb-1 pr-1.5 font-serif text-[15px] leading-snug">{v.atual.texto}</p>
      ) : (
        <div className="space-y-2.5 pb-1 pr-1.5">
          <p className="text-sm text-muted-foreground">
            {muda
              ? "Nesta missa o versículo muda a cada celebração, conforme o Evangelho escolhido. Escreva o desta, ou escolha um dos já usados."
              : `Esta missa ainda não tem o versículo${v.anoGuardado ? ` do Ano ${v.anoGuardado}` : ""}. Escrito uma vez, ele fica para as próximas vezes.`}
          </p>
          <Button type="button" variant="outline" className="h-11 w-full" onClick={muda ? v.escolher : v.escrever}>
            {muda ? "Escolher o versículo" : "Escrever o versículo"}
          </Button>
        </div>
      )}
    </section>
  );
}

/**
 * Embaixo do canto escolhido da Aclamação: a música cujo versículo vem da missa ainda não tem os acordes nele, ou tem
 * os de antes da correção do texto. Só com a cifra digitada (sem ela, não há acordes a pôr) e com o versículo na
 * montagem. Mudar os acordes de outra pessoa é só de editor e admin (a RLS); os outros veem o aviso sem o botão.
 */
export function AvisoDosAcordes({ v, musica }: { v: VersiculoDaMontagem; musica: Musica }) {
  if (!v.atual || !musica.versiculo_da_missa || !musica.tem_cifra || v.cifraDe(musica.id)) return null;
  const antigos = v.acordesAntigos(musica.id);
  return (
    <div className="mx-3 mb-3 rounded-lg bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
      {antigos ? (
        <p>
          Os acordes do <strong>{musica.titulo}</strong> são do texto antigo deste versículo, que foi corrigido. Até
          mudá-los, o versículo sai só com o texto.
        </p>
      ) : (
        <p>
          Este versículo ainda não tem os acordes do <strong>{musica.titulo}</strong>. Sem eles, o versículo sai só com
          o texto.
        </p>
      )}
      {v.podeMudarAcordes(musica.id) ? (
        <Button
          type="button"
          variant="outline"
          className="mt-2 h-11 w-full border-amber-300 bg-background dark:border-amber-800"
          onClick={() => v.porAcordes(musica)}
        >
          <Music2 />
          {antigos ? "Mudar os acordes" : "Pôr os acordes"}
        </Button>
      ) : (
        <p className="mt-1.5">Quem pôs os acordes, ou um editor, pode mudá-los.</p>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// As folhas: escrever, corrigir e escolher o versículo
// ------------------------------------------------------------------------------------------------

/** Marca, no `history.state`, a entrada que a folha aberta pôs na história. */
const NA_HISTORIA = "folhaDoVersiculo";

/**
 * A folha do versículo (no celular, sobe de baixo; no computador, uma janela no meio; o "voltar", o Esc, o X e o
 * toque fora fecham):
 * - escrever, na missa de versículo fixo: fica para esta missa (no ano, quando as leituras mudam com ele);
 * - escrever, na missa em que ele muda: vale só nesta celebração (e entra nos "Já usados");
 * - escolher (muda): os já usados nesta missa, com os acordes que já têm e o do salvo marcado, ou "Escrever outro";
 * - corrigir: o texto e a referência de quem escreveu (ou editor e admin).
 */
function FolhaDoVersiculo({
  modo,
  tipo,
  missa,
  anoGuardado,
  atual,
  jaUsados,
  comAcordes,
  doSalvo,
  aoEscolher,
  aoGuardar,
  aoEscrever,
  aoFechar,
}: {
  modo: "escrever" | "escolher" | "corrigir";
  tipo: TipoDoVersiculo;
  missa: string;
  anoGuardado: AnoLiturgico | null;
  atual: Versiculo | null;
  jaUsados: Versiculo[];
  /** Em quantas músicas o versículo já tem os acordes (os que valem no texto de agora). */
  comAcordes: (versiculo: Versiculo) => number;
  doSalvo: string | null;
  aoEscolher: (id: string) => void;
  /** Guarda o texto; devolve o erro (ou null). */
  aoGuardar: (texto: string, referencia: string | null) => Promise<string | null>;
  aoEscrever: () => void;
  aoFechar: () => void;
}) {
  const base = useId();
  const janela = useRef<HTMLDivElement>(null);
  const fechar = useRef(aoFechar);
  useEffect(() => {
    fechar.current = aoFechar;
  }, [aoFechar]);
  const corrigindo = modo === "corrigir" && atual;
  const [texto, setTexto] = useState(corrigindo ? atual.texto : "");
  const [referencia, setReferencia] = useState(corrigindo ? (atual.referencia ?? "") : "");
  const [marcado, setMarcado] = useState<string | null>(atual?.id ?? doSalvo ?? null);
  const [guardando, setGuardando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  /* a história, a rolagem da página e o foco (como a folha do canto) */
  useEffect(() => {
    const antes = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (!history.state?.[NA_HISTORIA]) history.pushState({ ...history.state, [NA_HISTORIA]: true }, "");
    const aoVoltar = () => {
      if (!history.state?.[NA_HISTORIA]) fechar.current();
    };
    window.addEventListener("popstate", aoVoltar);
    return () => {
      window.removeEventListener("popstate", aoVoltar);
      document.body.style.overflow = overflow;
      if (antes?.isConnected) antes.focus({ preventScroll: true });
    };
  }, []);

  function sair() {
    if (history.state?.[NA_HISTORIA]) history.back();
    else fechar.current();
  }

  function teclas(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      sair();
    }
  }

  async function guardar() {
    const limpo = texto.replace(/\s+/g, " ").trim();
    if (!limpo) {
      setErro("Escreva o versículo.");
      return;
    }
    setGuardando(true);
    setErro(null);
    const problema = await aoGuardar(limpo, referencia.replace(/\s+/g, " ").trim() || null);
    setGuardando(false);
    if (problema) {
      setErro(problema);
      return;
    }
    sair();
  }

  function usarOMarcado() {
    if (marcado) aoEscolher(marcado);
    sair();
  }

  const escolhendo = modo === "escolher";
  const titulo = corrigindo
    ? "Corrigir o versículo"
    : tipo === "muda"
      ? "Versículo desta celebração"
      : "Versículo desta missa";
  const explicacao = corrigindo
    ? "Corrija o texto como está no folheto ou no Lecionário. Vale para todos os repertórios que o usam."
    : tipo === "muda"
      ? "Nesta missa o versículo muda a cada celebração. O escolhido vale só para este repertório."
      : `Fica guardado para esta missa${anoGuardado ? ` no Ano ${anoGuardado}` : ""}. Nas próximas vezes, ele já vem.`;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div aria-hidden className="absolute inset-0 bg-black/50 animate-in fade-in-0" onClick={sair} />
      <div
        ref={janela}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${base}-titulo`}
        onKeyDown={teclas}
        className="relative flex max-h-[calc(100dvh-2.5rem)] w-full flex-col rounded-t-2xl border-t bg-card shadow-lg animate-in slide-in-from-bottom duration-200 sm:max-h-[85vh] sm:max-w-md sm:rounded-2xl sm:border sm:fade-in-0 sm:zoom-in-95 sm:slide-in-from-bottom-0"
      >
        <div aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-muted-foreground/30 sm:hidden" />
        <div className="flex items-start gap-2 px-4 pt-2 sm:pt-4">
          <div className="min-w-0 flex-1 pt-1">
            <h2 id={`${base}-titulo`} className="font-serif text-lg font-semibold leading-snug">
              {titulo}
            </h2>
            <p className="text-xs text-muted-foreground">
              {missa}
              {anoGuardado && tipo === "fixo" ? ` · Ano ${anoGuardado}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={sair}
            aria-label="Fechar"
            className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pb-4 pt-3">
          <p className="text-sm text-muted-foreground">{explicacao}</p>

          {escolhendo ? (
            <section aria-labelledby={`${base}-usados`}>
              <h3
                id={`${base}-usados`}
                className="mb-2 px-0.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground"
              >
                Já usados nesta missa
              </h3>
              <div role="radiogroup" aria-labelledby={`${base}-usados`} className="divide-y overflow-hidden rounded-xl border">
                {jaUsados.map((u) => {
                  const ativo = marcado === u.id;
                  const n = comAcordes(u);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      role="radio"
                      aria-checked={ativo}
                      onClick={() => setMarcado(u.id)}
                      className={cn(
                        "flex min-h-14 w-full items-start gap-3 px-3.5 py-2.5 text-left transition-colors",
                        ativo ? "bg-secondary" : "hover:bg-accent/50"
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "mt-0.5 h-5 w-5 shrink-0 rounded-full border-2 transition-all",
                          ativo ? "border-[6px] border-primary" : "border-muted-foreground/50"
                        )}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold">
                          {u.referencia ?? "Sem referência"}
                          {u.id === doSalvo && (
                            <span className="ml-1.5 rounded-full bg-muted px-2 py-px align-[1px] text-[11px] font-semibold text-muted-foreground">
                              do salvo
                            </span>
                          )}
                        </span>
                        <span className="line-clamp-2 text-sm text-muted-foreground">{u.texto}</span>
                        {n > 0 && (
                          <span className="mt-0.5 flex items-center gap-1 text-xs text-dourado-texto">
                            <Check className="h-3.5 w-3.5" />
                            Com os acordes {n === 1 ? "de 1 música" : `de ${n} músicas`}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
              <Button type="button" variant="outline" className="mt-3 h-11 w-full" onClick={aoEscrever}>
                <Pencil />
                Escrever outro
              </Button>
            </section>
          ) : (
            <>
              <div className="space-y-2">
                <Label htmlFor={`${base}-texto`}>Versículo</Label>
                <Textarea
                  id={`${base}-texto`}
                  autoFocus
                  rows={4}
                  maxLength={LIMITE_DO_TEXTO}
                  placeholder="Copie do folheto ou do Lecionário."
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  className="min-h-24 resize-y text-base"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor={`${base}-referencia`}>Referência (se tiver)</Label>
                <Input
                  id={`${base}-referencia`}
                  maxLength={LIMITE_DA_REFERENCIA}
                  placeholder="Ex.: Mt 4,23"
                  value={referencia}
                  onChange={(e) => setReferencia(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void guardar();
                    }
                  }}
                />
              </div>
            </>
          )}

          {erro && <Aviso mensagem={{ tipo: "erro", texto: erro }} />}

          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="h-12" onClick={sair}>
              Cancelar
            </Button>
            {escolhendo ? (
              <Button type="button" className="h-12" disabled={!marcado} onClick={usarOMarcado}>
                Usar este
              </Button>
            ) : (
              <Button type="button" className="h-12" disabled={guardando} onClick={() => void guardar()}>
                {guardando && <Loader2 className="animate-spin" />}
                {corrigindo ? "Guardar" : tipo === "muda" ? "Usar este" : "Guardar o versículo"}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
