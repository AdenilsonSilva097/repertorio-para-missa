"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { celebracaoDoCatalogo } from "@/lib/catalogo";
import { noTempo, rotuloCurtoDoTempo, TEMPOS_DAS_MISSAS } from "@/lib/constants";
import { nomeDoTempoInteiro, TEMPOS_DO_REPERTORIO } from "@/lib/repertorio-do-tempo";
import {
  corDaMissa,
  corDoTempo,
  gruposDasMissas,
  rotuloNoSeletor,
  type MissaDoCadastro,
} from "@/lib/missas";

/**
 * Seletor de missa com busca. No celular abre em tela cheia; no computador, numa janela. As missas vêm
 * agrupadas como no `gruposDasMissas` (Domingos e solenidades, Nossa Senhora, Santos · Março...).
 *
 * A busca ignora acentos e maiúsculas e procura no começo das palavras do nome, da data, do grupo e dos
 * apelidos do catálogo: "andre" acha Santo André, "15 comum" o 15º Domingo do Tempo Comum, "8/12" ou "08/12"
 * a Imaculada Conceição, "novembro" os santos de novembro, "nossa senhora" também o Comum da Bem-aventurada
 * Virgem Maria, "corpus christi" o Santíssimo Corpo e Sangue de Cristo, "reis" a Epifania.
 *
 * Com `tempo`, só as missas desse tempo (com `verTodas`, um botão embaixo mostra todas); sem `tempo`,
 * todas. Com `campo="chave"`, o valor é a chave da celebração (só as missas com chave aparecem).
 * `aoEscolher` recebe também o tempo da janela (aqui, o `tempo` recebido, ou nenhum depois do "Ver todas
 * as missas"; em `JanelaDeMissas`, o da ficha escolhida).
 */
export function SeletorDeMissa({
  missas,
  valor,
  aoEscolher,
  tempo = null,
  verTodas = false,
  campo = "id",
  placeholder = "Selecione a missa...",
  id,
  className,
}: {
  missas: MissaDoCadastro[];
  valor: string;
  aoEscolher: (valor: string, tempo: string | null) => void;
  tempo?: string | null;
  /** Com o `tempo`: "Ver todas as missas", embaixo da lista, mostra as dos outros tempos. */
  verTodas?: boolean;
  campo?: "id" | "chave";
  placeholder?: string;
  id?: string;
  className?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const gatilho = useRef<HTMLButtonElement>(null);

  const lista = useMemo(
    () => (campo === "chave" ? missas.filter((m) => m.chave) : missas),
    [missas, campo],
  );
  const valorDe = (m: MissaDoCadastro) => (campo === "chave" ? m.chave! : m.id);
  const escolhida = valor ? lista.find((m) => valorDe(m) === valor) : undefined;

  const fechar = useCallback(() => {
    setAberto(false);
    gatilho.current?.focus();
  }, []);

  return (
    <>
      <button
        ref={gatilho}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={aberto}
        onClick={() => setAberto(true)}
        className={cn(
          "flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-2 text-left text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
      >
        <span className={cn("line-clamp-1", !escolhida && "text-muted-foreground")}>
          {escolhida ? rotuloNoSeletor(escolhida) : placeholder}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
      </button>
      {aberto &&
        createPortal(
          <JanelaDeBusca
            missas={lista}
            tempo={tempo}
            verTodas={verTodas}
            valorDe={valorDe}
            valor={valor}
            titulo={placeholder.replace(/\.+$/, "")}
            aoEscolher={(v, t) => {
              if (v !== valor) aoEscolher(v, t);
            }}
            aoFechar={fechar}
          />,
          document.body,
        )}
    </>
  );
}

/**
 * Só a janela de escolher a missa, aberta por quem a usa (o cartão da celebração, na montagem): com as
 * fichas dos tempos no alto e o ponto da cor litúrgica em cada missa. O tempo da ficha escolhida vai
 * junto com a missa (`aoEscolher`); fechar sem escolher não muda nada. `aoFechar` deve ser estável.
 *
 * Com `aoEscolherTempo` (o "Trocar" do Montar), a ficha de um tempo das músicas mostra embaixo o atalho para o
 * repertório do tempo inteiro ("Tempo do Advento inteiro"), lib/repertorio-do-tempo.ts.
 */
export function JanelaDeMissas({
  missas,
  valor,
  tempo,
  aoEscolher,
  aoEscolherTempo,
  aoFechar,
}: {
  missas: MissaDoCadastro[];
  valor: string;
  tempo: string | null;
  aoEscolher: (id: string, tempo: string | null) => void;
  aoEscolherTempo?: (tempo: string) => void;
  aoFechar: () => void;
}) {
  return createPortal(
    <JanelaDeBusca
      missas={missas}
      tempo={tempo}
      valorDe={(m) => m.id}
      valor={valor}
      titulo="Escolher a missa"
      comFichas
      aoEscolher={aoEscolher}
      aoEscolherTempo={aoEscolherTempo}
      aoFechar={aoFechar}
    />,
    document.body,
  );
}

/**
 * A janela para escolher várias missas de uma vez (as de uma indicação, no cadastro da música): todas as
 * missas, com a caixa de marcar. Marcar e desmarcar valem na hora, na ordem em que foram marcadas; "Pronto"
 * só fecha. `aoFechar` deve ser estável.
 */
export function JanelaDeVariasMissas({
  missas,
  escolhidas,
  aoMudar,
  aoFechar,
}: {
  missas: MissaDoCadastro[];
  escolhidas: string[];
  aoMudar: (escolhidas: string[]) => void;
  aoFechar: () => void;
}) {
  return createPortal(
    <JanelaDeBusca
      missas={missas}
      tempo={null}
      valorDe={(m) => m.id}
      valor=""
      escolhidas={escolhidas}
      varias
      titulo="Escolher as missas"
      aoEscolher={(id) =>
        aoMudar(escolhidas.includes(id) ? escolhidas.filter((x) => x !== id) : [...escolhidas, id])
      }
      aoFechar={aoFechar}
    />,
    document.body,
  );
}

/** Marca, no `history.state`, a entrada que a janela aberta pôs na história. */
const NA_HISTORIA = "seletorDeMissaAberto";

/**
 * Os outros nomes da missa no catálogo, que a busca também acha ("Comum de Nossa Senhora", "Corpus Christi",
 * "Reis"; pedido do usuário, 2026-12-11). A missa de uma celebração (a Vigília de Pentecostes) tem também os
 * da celebração ("Espírito Santo").
 */
function apelidosDa(chave: string | null): string {
  const celebracao = chave ? celebracaoDoCatalogo(chave) : undefined;
  if (!celebracao) return "";
  const daMae = celebracao.mae ? (celebracaoDoCatalogo(celebracao.mae)?.apelidos ?? []) : [];
  return [...celebracao.apelidos, ...daMae].join(" ");
}

/** Sem acento, minúsculas, sem "º", e os números sem zero à esquerda ("08" = "8"). */
function palavras(texto: string): string[] {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[ºª°]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((p) => (/^\d+$/.test(p) ? String(Number(p)) : p));
}

function JanelaDeBusca({
  missas,
  tempo,
  verTodas = false,
  valorDe,
  valor,
  escolhidas = [],
  varias = false,
  titulo,
  comFichas = false,
  aoEscolher,
  aoEscolherTempo,
  aoFechar,
}: {
  missas: MissaDoCadastro[];
  tempo: string | null;
  /** Com o `tempo`: o botão "Ver todas as missas" embaixo da lista. */
  verTodas?: boolean;
  valorDe: (m: MissaDoCadastro) => string;
  valor: string;
  /** Outras já escolhidas (várias missas numa lista), marcadas como `valor`. */
  escolhidas?: string[];
  /** Marca várias: escolher marca ou desmarca e não fecha; "Pronto" fecha. */
  varias?: boolean;
  titulo: string;
  /** As fichas dos tempos no alto e o ponto da cor litúrgica em cada missa. */
  comFichas?: boolean;
  aoEscolher: (valor: string, tempo: string | null) => void;
  /** O atalho do repertório do tempo inteiro, com a ficha de um tempo das músicas. */
  aoEscolherTempo?: (tempo: string) => void;
  aoFechar: () => void;
}) {
  const base = useId();
  const [busca, setBusca] = useState("");
  // Com as fichas (ou o "Ver todas as missas"), o tempo muda aqui dentro e só vale ao escolher a missa.
  const [tempoAtual, setTempoAtual] = useState(tempo);
  const soDoTempo = verTodas && tempoAtual !== null;
  const [ativo, setAtivo] = useState(-1);
  const campoDeBusca = useRef<HTMLInputElement>(null);
  const janela = useRef<HTMLDivElement>(null);
  const listaRef = useRef<HTMLDivElement>(null);

  const grupos = useMemo(() => gruposDasMissas(missas, tempoAtual), [missas, tempoAtual]);
  const indice = useMemo(
    () =>
      grupos.flatMap((g) =>
        g.missas.map((m) => ({
          m,
          palavras: palavras(`${rotuloNoSeletor(m)} ${g.grupo} ${apelidosDa(m.chave)}`),
        })),
      ),
    [grupos],
  );

  const termos = palavras(busca);
  const achadas = new Set(
    indice
      .filter((i) => termos.every((t) => i.palavras.some((p) => p.startsWith(t))))
      .map((i) => i.m),
  );
  const visiveis = grupos
    .map((g) => ({ grupo: g.grupo, missas: g.missas.filter((m) => achadas.has(m)) }))
    .filter((g) => g.missas.length > 0);
  const opcoes = visiveis.flatMap((g) => g.missas);
  const idDaOpcao = (i: number) => `${base}-opcao-${i}`;

  // Ao abrir: trava a rolagem da página e mostra a missa escolhida. O teclado do celular só abre se a
  // pessoa tocar na busca (assim a lista aparece inteira); no computador, já dá para digitar. O
  // "voltar" do celular fecha a janela (sem isso, saía da tela, ou do app instalado).
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (window.matchMedia("(pointer: fine)").matches) campoDeBusca.current?.focus();
    else janela.current?.focus();
    listaRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "center" });
    if (!history.state?.[NA_HISTORIA]) history.pushState({ ...history.state, [NA_HISTORIA]: true }, "");
    window.addEventListener("popstate", aoFechar);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("popstate", aoFechar);
    };
  }, [aoFechar]);

  useEffect(() => {
    if (ativo >= 0)
      document.getElementById(`${base}-opcao-${ativo}`)?.scrollIntoView({ block: "nearest" });
  }, [ativo, base]);

  /** Fecha pelo X, Esc, fora da janela ou ao escolher: tira da história a entrada que a janela pôs. */
  function sair() {
    if (history.state?.[NA_HISTORIA]) history.back();
    aoFechar();
  }

  /**
   * No celular, arrastar a lista fecha o teclado (como no WhatsApp e nos Ajustes do iPhone): sem ele, a
   * lista aparece inteira. Só no toque: a rolagem que o próprio seletor faz (ao digitar, com as setas)
   * e a do mouse não tiram o foco da busca. O foco vai para a janela, para o Esc continuar valendo.
   */
  function fecharTeclado() {
    if (document.activeElement === campoDeBusca.current) janela.current?.focus({ preventScroll: true });
  }

  function escolher(m: MissaDoCadastro) {
    if (!varias) sair();
    aoEscolher(valorDe(m), tempoAtual);
  }

  function teclas(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      sair();
    } else if (e.key === "ArrowDown" && opcoes.length) {
      e.preventDefault();
      setAtivo((a) => Math.min(a + 1, opcoes.length - 1));
    } else if (e.key === "ArrowUp" && opcoes.length) {
      e.preventDefault();
      setAtivo((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && e.target === campoDeBusca.current) {
      e.preventDefault();
      // Enter escolhe a marcada pelas setas ou, com algo digitado, a primeira encontrada.
      const opcao = ativo >= 0 ? opcoes[ativo] : termos.length > 0 ? opcoes[0] : undefined;
      if (!opcao) return;
      escolher(opcao);
      // Marcando várias: a busca se limpa para a próxima ("digite, Enter, digite, Enter").
      if (varias) {
        setBusca("");
        setAtivo(-1);
      }
    }
  }

  let n = -1;
  // O portal leva a janela para o <body>, mas os eventos do React sobem para quem a abriu (um
  // formulário, um cartão clicável): param aqui.
  return (
    <div
      className="fixed inset-0 z-50 sm:flex sm:items-start sm:justify-center sm:bg-black/50 sm:p-4 sm:pt-[10vh]"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="absolute inset-0 hidden sm:block" aria-hidden onClick={sair} />
      <div
        ref={janela}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${base}-titulo`}
        tabIndex={-1}
        onKeyDown={teclas}
        className="relative flex h-dvh w-full flex-col bg-background outline-none animate-in fade-in-0 sm:h-auto sm:max-h-[80vh] sm:max-w-md sm:rounded-lg sm:border sm:shadow-lg sm:zoom-in-95"
      >
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
          <div className="min-w-0">
            <h2 id={`${base}-titulo`} className="font-serif text-lg font-semibold">
              {titulo}
            </h2>
            {soDoTempo && (
              <p className="text-xs text-muted-foreground">Só as que caem {noTempo(tempoAtual)}</p>
            )}
          </div>
          <button
            type="button"
            onClick={sair}
            aria-label="Fechar"
            className="-mr-2 rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              ref={campoDeBusca}
              type="search"
              role="combobox"
              aria-expanded="true"
              aria-controls={`${base}-lista`}
              aria-activedescendant={ativo >= 0 ? idDaOpcao(ativo) : undefined}
              aria-label="Buscar missa"
              enterKeyHint="search"
              autoComplete="off"
              placeholder="Buscar pelo nome ou pela data (08/12)"
              value={busca}
              onChange={(e) => {
                setBusca(e.target.value);
                setAtivo(-1);
                listaRef.current?.scrollTo({ top: 0 });
              }}
              className="flex h-10 w-full rounded-md border border-input bg-background py-2 pl-9 pr-3 text-base ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:text-sm"
            />
          </div>
          {comFichas && (
            <div
              role="group"
              aria-label="Tempo litúrgico"
              className="-mx-3 -mb-3 flex gap-1.5 overflow-x-auto px-3 py-3 [scrollbar-width:none]"
            >
              {[null, ...TEMPOS_DAS_MISSAS].map((t) => {
                const ativa = t === tempoAtual;
                const cor = corDoTempo(t);
                return (
                  <button
                    key={t ?? "todos"}
                    type="button"
                    aria-pressed={ativa}
                    onClick={() => {
                      setTempoAtual(t);
                      setAtivo(-1);
                      listaRef.current?.scrollTo({ top: 0 });
                    }}
                    className={cn(
                      "flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors",
                      ativa
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-card text-foreground hover:bg-accent",
                    )}
                  >
                    {cor && (
                      <span
                        aria-hidden
                        data-cor={cor}
                        className={cn(
                          "h-2.5 w-2.5 rounded-full bg-liturgica",
                          ativa && "ring-2 ring-primary-foreground/80",
                        )}
                      />
                    )}
                    {t ? rotuloCurtoDoTempo(t) : "Todos"}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div
          ref={listaRef}
          id={`${base}-lista`}
          role="listbox"
          aria-label={titulo}
          aria-multiselectable={varias || undefined}
          onTouchMove={fecharTeclado}
          // Sem padding em cima: o nome do grupo gruda na borda (com padding, a lista aparecia por cima dele).
          className="flex-1 overflow-y-auto overscroll-contain px-1 pb-[max(0.25rem,env(safe-area-inset-bottom))]"
        >
          {opcoes.length === 0 && (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">
              Nenhuma missa encontrada{tempoAtual ? ` ${noTempo(tempoAtual)}` : ""}.
            </p>
          )}
          {visiveis.map((g, gi) => (
            <div
              key={g.grupo}
              role="group"
              aria-labelledby={visiveis.length > 1 ? `${base}-grupo-${gi}` : undefined}
            >
              {visiveis.length > 1 && (
                <div
                  id={`${base}-grupo-${gi}`}
                  className="sticky top-0 z-10 bg-background px-3 pb-1 pt-3 text-xs font-semibold text-muted-foreground"
                >
                  {g.grupo}
                </div>
              )}
              {g.missas.map((m) => {
                const i = ++n;
                const escolhida = valorDe(m) === valor || escolhidas.includes(valorDe(m));
                const cor = comFichas ? corDaMissa(m, tempoAtual) : null;
                return (
                  <div
                    key={m.id}
                    id={idDaOpcao(i)}
                    role="option"
                    aria-selected={escolhida}
                    onClick={() => escolher(m)}
                    onMouseMove={() => ativo !== i && setAtivo(i)}
                    className={cn(
                      "flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-3 text-sm sm:py-2",
                      i === ativo && "bg-accent text-accent-foreground",
                      escolhida && (varias ? "font-medium" : "bg-secondary font-medium text-secondary-foreground"),
                    )}
                  >
                    {varias ? (
                      <>
                        <span
                          aria-hidden
                          className={cn(
                            "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors",
                            escolhida
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-muted-foreground/50",
                          )}
                        >
                          {escolhida && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                        </span>
                        <span>{rotuloNoSeletor(m)}</span>
                      </>
                    ) : comFichas ? (
                      <>
                        <span
                          aria-hidden
                          data-cor={cor ?? undefined}
                          className={cn("h-2.5 w-2.5 shrink-0 rounded-full", cor ? "bg-liturgica" : "bg-border")}
                        />
                        <span className="flex-1">{rotuloNoSeletor(m)}</span>
                        {escolhida && <Check className="h-4 w-4 shrink-0 text-primary" />}
                      </>
                    ) : (
                      <>
                        <Check className={cn("h-4 w-4 shrink-0", !escolhida && "invisible")} />
                        <span>{rotuloNoSeletor(m)}</span>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        {varias && (
          <div className="border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <Button type="button" size="lg" className="w-full" onClick={sair}>
              Pronto
              {escolhidas.length > 0 &&
                ` · ${escolhidas.length} ${escolhidas.length === 1 ? "missa" : "missas"}`}
            </Button>
          </div>
        )}

        {aoEscolherTempo && tempoAtual && TEMPOS_DO_REPERTORIO.includes(tempoAtual) && (
          <div className="border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => {
                sair();
                aoEscolherTempo(tempoAtual);
              }}
            >
              {nomeDoTempoInteiro(tempoAtual)} inteiro
            </Button>
            <p className="mt-1.5 text-center text-xs text-muted-foreground">
              O repertório do tempo: as músicas {tempoAtual === "Quaresma" ? "da" : "do"} {tempoAtual} e as de todas as
              missas.
            </p>
          </div>
        )}

        {soDoTempo && (
          <div className="border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => {
                setTempoAtual(null);
                setAtivo(-1);
                listaRef.current?.scrollTo({ top: 0 });
              }}
            >
              Ver todas as missas
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
