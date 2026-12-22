"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Check, ChevronRight, Loader2, Plus, Search, X } from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { useAuth } from "@/components/auth-provider";
import { AbasDeMusicas } from "@/components/abas-musicas";
import { Aviso, pegarRecado, type Mensagem } from "@/components/aviso";
import { Cabecalho } from "@/components/cabecalho";
import { SeletorDeMissa } from "@/components/seletor-de-missa";
import { useMomentosDaParoquia } from "@/components/use-momentos-paroquia";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { rotuloCurtoDoTempo, TEMPOS_DAS_MISSAS } from "@/lib/constants";
import {
  COLUNAS_MISSA,
  contextoDaMissa,
  corDoTempo,
  encaixeAMostrar,
  encaixeNaMissa,
  valeNoTempo,
  type MissaDoCadastro,
} from "@/lib/missas";
import {
  MOMENTOS_DA_MISSA,
  ordenarMomentos,
  rotuloDoMomento,
  semAcento,
  valorDaParoquia,
} from "@/lib/momentos";
import { LIVROS, lerFontes } from "@/lib/fontes";
import { lerIndicacoes, type Indicacao } from "@/lib/indicacoes";
import { anosDaMusica, autoresCurtos, O_QUE_FALTA, O_QUE_TEM, ondeValeCurto, opcaoDaFicha } from "@/lib/musicas";
import { cn } from "@/lib/utils";

type Musica = {
  id: string;
  titulo: string;
  autor_letra: string | null;
  autor_melodia: string | null;
  momentos: string[];
  youtube_url: string | null;
  cifra_pdf_url: string | null;
  partitura_pdf_url: string | null;
  /** Quando cantar (lib/indicacoes.ts). */
  indicacoes: unknown;
  fontes: unknown;
  tem_cifra: boolean;
  tem_letra: boolean;
};

type ComIndicacoes = Musica & { lidas: Indicacao[] };

/**
 * Uma linha da lista: a música e, com a Missa ou o Tempo, por que ela está ali; achada pela letra, a linha da
 * letra que tem as palavras buscadas.
 */
type Linha = { musica: ComIndicacoes; etiqueta?: string | null; deTodas?: boolean; trecho?: string };

/* A busca pela letra (017, `buscar_na_letra`): no banco, que tem o texto (a lista não o carrega). Só com 3
   letras ou mais (com menos, quase toda letra teria) e depois de uma pausa na digitação. */
const LETRAS_PARA_BUSCAR_NA_LETRA = 3;
const ESPERA_DA_BUSCA_NA_LETRA = 300;
const buscaNaLetra = (busca: string) =>
  semAcento(busca).replace(/[^a-z0-9]/g, "").length >= LETRAS_PARA_BUSCAR_NA_LETRA ? busca.trim() : null;

/** O trecho da letra com as palavras buscadas em destaque (sem acento: "esperanca" marca "esperança"). */
function TrechoDaLetra({ trecho, termos }: { trecho: string; termos: string[] }) {
  // Letra por letra, para a posição no texto sem acento ser a mesma do texto da tela.
  const normal = [...trecho].map((c) => semAcento(c) || " ").join("");
  const marcas = new Array<boolean>(normal.length).fill(false);
  if (normal.length === [...trecho].length)
    for (const t of termos.map((t) => t.replace(/[^a-z0-9]/g, "")).filter(Boolean))
      for (let i = normal.indexOf(t); i >= 0; i = normal.indexOf(t, i + 1)) marcas.fill(true, i, i + t.length);
  const letras = [...trecho];
  const pedacos: { texto: string; marcado: boolean }[] = [];
  letras.forEach((c, i) => {
    const ultimo = pedacos.at(-1);
    if (ultimo && ultimo.marcado === marcas[i]) ultimo.texto += c;
    else pedacos.push({ texto: c, marcado: marcas[i] });
  });
  return (
    <p className="truncate text-xs italic text-foreground/80">
      {/* A aspa em itálico avança sobre a letra seguinte: a folga a deixa fora do destaque */}
      <span className="pr-0.5">“</span>
      {pedacos.map((p, i) =>
        p.marcado ? (
          <mark key={i} className="rounded-sm bg-dourado-suave not-italic text-foreground">
            {p.texto}
          </mark>
        ) : (
          <span key={i}>{p.texto}</span>
        )
      )}
      ”
    </p>
  );
}

/**
 * Tempo, Missa e "Todas as missas" dizem onde a música vale, e a lista mostra as que valem em algum dos
 * escolhidos (sem nenhum, todas). O momento vale junto, na mesma indicação.
 */
type Filtros = {
  busca: string;
  momento: string;
  /** Um de TEMPOS_DAS_MISSAS. */
  tempo: string;
  /** O id da missa. */
  missa: string;
  fonte: string;
  /** As de todas as missas: sozinha, só elas; com o Tempo ou a Missa, junto das deles. */
  todas: boolean;
  /** O que a música tem (O_QUE_TEM: letra, cifra, partitura, vídeo) ou, para editor+, o que falta (O_QUE_FALTA). */
  tem: string;
};
const SEM_FILTROS: Filtros = { busca: "", momento: "", tempo: "", missa: "", fonte: "", todas: false, tem: "" };

/** Valor do "qualquer um" nos seletores dos filtros (o Select não aceita valor vazio). */
const QUALQUER = "__qualquer";

/* Os filtros e a rolagem ficam guardados enquanto a aba estiver aberta: abrir uma música e voltar não os perde.
   Os filtros vêm da sessão por `useSyncExternalStore`: o servidor desenha sem eles e, no F5, o navegador os
   põe logo depois, sem erro de hidratação; voltar de uma música já os desenha de primeira. */
const CHAVE_DOS_FILTROS = "repertorio-filtros-musicas";
const CHAVE_DA_ROLAGEM = "repertorio-rolagem-musicas";

/** Os filtros guardados, só os que existem hoje (o "Em quais missas" de antes fica para trás). */
function lerFiltros(cru: string | null): Filtros {
  try {
    const g = JSON.parse(cru ?? "{}") as Record<string, unknown>;
    const texto = (v: unknown) => (typeof v === "string" ? v : "");
    return {
      busca: texto(g.busca),
      momento: texto(g.momento),
      tempo: TEMPOS_DAS_MISSAS.includes(texto(g.tempo)) ? texto(g.tempo) : "",
      missa: texto(g.missa),
      fonte: texto(g.fonte),
      todas: g.todas === true,
      tem: opcaoDaFicha(texto(g.tem)) ? texto(g.tem) : "",
    };
  } catch {
    return SEM_FILTROS;
  }
}

const ouvintesDosFiltros = new Set<() => void>();
/* O mesmo objeto enquanto o guardado não muda (o `useSyncExternalStore` pede); sem armazenamento, os
   filtros valem só enquanto a tela está aberta. */
let filtrosAtuais: { cru: string | null; filtros: Filtros } = { cru: null, filtros: SEM_FILTROS };
function filtrosGuardados(): Filtros {
  let cru: string | null = filtrosAtuais.cru;
  try {
    cru = sessionStorage.getItem(CHAVE_DOS_FILTROS);
  } catch {
    // Sem armazenamento: fica o da memória.
  }
  if (cru !== filtrosAtuais.cru) filtrosAtuais = { cru, filtros: lerFiltros(cru) };
  return filtrosAtuais.filtros;
}
function guardarFiltros(filtros: Filtros) {
  const cru = JSON.stringify(filtros);
  filtrosAtuais = { cru, filtros };
  try {
    sessionStorage.setItem(CHAVE_DOS_FILTROS, cru);
  } catch {
    // Sem armazenamento: os filtros valem só nesta tela.
  }
  ouvintesDosFiltros.forEach((avisar) => avisar());
}
function ouvirFiltros(avisar: () => void) {
  ouvintesDosFiltros.add(avisar);
  return () => {
    ouvintesDosFiltros.delete(avisar);
  };
}

const ficha = "h-9 w-auto shrink-0 gap-1.5 rounded-full px-3.5 text-sm [&>span]:max-w-44 [&>span]:truncate";
const TODAS_AS_MISSAS = "Todas as missas";

/**
 * As músicas (todos): a busca (no título, nos autores e, no banco, na letra), os filtros em fichas e a lista,
 * com os autores (distinguem as de título igual) e onde cada uma vale; o que ela tem (cifra, partitura...) é um
 * filtro, não um rótulo na linha. Cada música abre a sua página (ver, ouvir, a cifra); editar fica lá. "Nova"
 * e a aba dos momentos da paróquia, só para editor e admin.
 */
export default function MusicasPage() {
  const supabase = createSupabaseBrowser();
  const { isEditor } = useAuth();
  const { daParoquia } = useMomentosDaParoquia();
  const [missas, setMissas] = useState<MissaDoCadastro[]>([]);
  const [musicas, setMusicas] = useState<Musica[] | null>(null);
  const filtros = useSyncExternalStore(ouvirFiltros, filtrosGuardados, () => SEM_FILTROS);
  const [mensagem, setMensagem] = useState<Mensagem | null>(null);

  /* A busca pela letra: as músicas que têm na letra todas as palavras buscadas, com o trecho. Vale só para a
     busca de agora (a resposta de uma busca anterior que chegue depois não conta). */
  const [naLetra, setNaLetra] = useState<{ busca: string; achadas: Map<string, string> } | null>(null);
  const buscaDaLetra = buscaNaLetra(filtros.busca);
  useEffect(() => {
    if (!buscaDaLetra) return;
    let valendo = true;
    const espera = setTimeout(async () => {
      const { data, error } = await supabase.rpc("buscar_na_letra", { p_busca: buscaDaLetra });
      if (!valendo) return;
      // Sem a busca pela letra (a 017 ainda não aplicada, sem rede), a lista fica com o título e os autores.
      if (error) console.error("Busca pela letra:", error.message);
      const linhas = (data ?? []) as { id: string; trecho: string | null }[];
      setNaLetra({ busca: buscaDaLetra, achadas: new Map(linhas.map((l) => [l.id, l.trecho ?? ""])) });
    }, ESPERA_DA_BUSCA_NA_LETRA);
    return () => {
      valendo = false;
      clearTimeout(espera);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buscaDaLetra]);
  const achadasNaLetra = buscaDaLetra && naLetra?.busca === buscaDaLetra ? naLetra.achadas : null;
  const buscandoNaLetra = Boolean(buscaDaLetra) && !achadasNaLetra;

  useEffect(() => {
    // O recado da tela anterior ("Música salva"). Só quando há: o efeito pode rodar duas vezes.
    const recado = pegarRecado();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (recado) setMensagem(recado);
    Promise.all([
      supabase.from("missas").select(COLUNAS_MISSA).order("ordem", { ascending: true }),
      supabase
        .from("musicas")
        .select(
          "id, titulo, autor_letra, autor_melodia, momentos, youtube_url, cifra_pdf_url, partitura_pdf_url, indicacoes, fontes, tem_cifra, tem_letra"
        )
        .order("titulo", { ascending: true }),
    ]).then(([rMissas, rMusicas]) => {
      const erro = rMissas.error ?? rMusicas.error;
      if (erro) setMensagem({ tipo: "erro", texto: `Erro ao carregar as músicas: ${erro.message}` });
      setMissas((rMissas.data ?? []) as MissaDoCadastro[]);
      setMusicas((rMusicas.data ?? []) as unknown as Musica[]);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Depois que a lista aparece, volta para onde estava; guarda a rolagem ao sair da tela. */
  const carregou = musicas !== null;
  const rolagem = useRef(0);
  useEffect(() => {
    if (!carregou) return;
    let y = 0;
    try {
      y = Number(sessionStorage.getItem(CHAVE_DA_ROLAGEM)) || 0;
    } catch {
      // Sem armazenamento: a lista começa do alto.
    }
    rolagem.current = y;
    if (y) requestAnimationFrame(() => window.scrollTo(0, y));
    const aoRolar = () => {
      rolagem.current = window.scrollY;
    };
    const aoSair = () => {
      try {
        sessionStorage.setItem(CHAVE_DA_ROLAGEM, String(Math.round(rolagem.current)));
      } catch {
        // Sem armazenamento: a lista só não volta para onde estava.
      }
    };
    window.addEventListener("scroll", aoRolar, { passive: true });
    window.addEventListener("pagehide", aoSair);
    return () => {
      window.removeEventListener("scroll", aoRolar);
      window.removeEventListener("pagehide", aoSair);
      aoSair();
    };
  }, [carregou]);

  /* No celular as fichas não cabem na tela: ao abrir a lista com filtros guardados, a fileira rola até a
     última ficha marcada, para quem chega ver o que está ligado. Só ao abrir, depois de carregar (o nome da
     missa muda a largura da ficha dela): mexer nas fichas não faz a fileira pular. Sem a rolagem da página. */
  const fileiraDeFichas = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fileira = fileiraDeFichas.current;
    if (!carregou || !fileira) return;
    const f = filtrosGuardados();
    // Na ordem das fichas na tela: Momento, Tempo, Missa, Todas as missas, Fonte, O que tem.
    const ultima = [f.momento, f.tempo, f.missa, f.todas, f.fonte, f.tem].map(Boolean).lastIndexOf(true);
    const ficha = fileira.querySelectorAll<HTMLElement>(":scope > button")[ultima];
    if (!ficha) return;
    requestAnimationFrame(() => {
      // A ficha inteira à vista, a 16px da borda (o px-4 da fileira).
      const falta = ficha.getBoundingClientRect().right - (fileira.getBoundingClientRect().right - 16);
      if (falta > 0) fileira.scrollLeft += falta;
    });
  }, [carregou]);

  const missaPorId = useMemo(() => new Map(missas.map((m) => [m.id, m])), [missas]);

  function mudar(campo: "busca" | "momento" | "fonte" | "tem", valor: string) {
    guardarFiltros({ ...filtros, [campo]: valor === QUALQUER ? "" : valor });
  }

  /* Tempo e Missa andam juntos: trocar o tempo tira a missa que não cai nele, e escolher uma missa de
     outro tempo (pelo "Ver todas as missas") tira o tempo. */
  function mudarTempo(valor: string) {
    const tempo = valor === QUALQUER ? "" : valor;
    const missa = missaPorId.get(filtros.missa);
    const foraDoTempo = Boolean(tempo && missa && !missa.tempos.includes(tempo));
    guardarFiltros({ ...filtros, tempo, missa: foraDoTempo ? "" : filtros.missa });
  }

  function mudarMissa(id: string) {
    const missa = missaPorId.get(id);
    const foraDoTempo = Boolean(filtros.tempo && missa && !missa.tempos.includes(filtros.tempo));
    guardarFiltros({ ...filtros, missa: id, tempo: foraDoTempo ? "" : filtros.tempo });
  }

  const comIndicacoes = useMemo(
    () => (musicas ?? []).map((m): ComIndicacoes => ({ ...m, lidas: lerIndicacoes(m.indicacoes) })),
    [musicas]
  );

  /* Com a Missa, a regra do Montar, no tempo escolhido (Santo André no Tempo Comum traz o que o Montar
     sugere no Tempo Comum). */
  const missaEscolhida = missaPorId.get(filtros.missa);
  const contexto = useMemo(
    () => (missaEscolhida ? contextoDaMissa(missaEscolhida, filtros.tempo || null) : null),
    [missaEscolhida, filtros.tempo]
  );

  /* A lista, na ordem do título. O momento vale na mesma indicação que o Tempo, a Missa ou "Todas as
     missas": "Entrada" e "São João Batista" não acham a música que é Entrada em São José e Ofertório em
     São João Batista. As de todas as missas só entram com a ficha delas. */
  const filtrar = useMemo(() => {
    const chaveDaMissa = (id: string) => missaPorId.get(id)?.chave ?? null;
    const missaDe = (id: string) => missaPorId.get(id);
    return (f: Filtros): Linha[] => {
      const termos = semAcento(f.busca).split(" ").filter(Boolean);
      const doMomento = (ind: Indicacao) => !f.momento || ind.momentos.includes(f.momento);
      const deTodas = (m: ComIndicacoes) =>
        m.lidas.some((ind) => ind.abrangencia === "todas" && doMomento(ind));
      return comIndicacoes.flatMap((m): Linha[] => {
        let trecho: string | undefined;
        if (termos.length) {
          const texto = semAcento(`${m.titulo} ${m.autor_letra ?? ""} ${m.autor_melodia ?? ""}`);
          if (!termos.every((t) => texto.includes(t))) {
            // Fora do título e dos autores, pode estar na letra (a busca no banco); a linha mostra o trecho.
            trecho = achadasNaLetra?.get(m.id);
            if (trecho === undefined) return [];
          }
        }
        const linhas = ondeEComo(m);
        return trecho === undefined ? linhas : linhas.map((l) => ({ ...l, trecho }));
      });

      /* Os outros filtros: a fonte, o que tem e onde vale (a Missa, o Tempo, Todas as missas, o Momento). */
      function ondeEComo(m: ComIndicacoes): Linha[] {
        if (f.fonte && !lerFontes(m.fontes).some((fonte) => fonte.livro === f.fonte)) return [];
        if (f.tem && !opcaoDaFicha(f.tem)?.vale(m)) return [];
        if (contexto) {
          const naMissa = encaixeNaMissa(m, contexto, chaveDaMissa);
          const encaixe = naMissa && encaixeAMostrar(naMissa, contexto, f.momento || null);
          if (!encaixe) return [];
          if (encaixe.nivel === 6)
            return f.todas ? [{ musica: m, etiqueta: TODAS_AS_MISSAS, deTodas: true }] : [];
          return [{ musica: m, etiqueta: encaixe.motivo }];
        }
        if (f.tempo) {
          if (m.lidas.some((ind) => doMomento(ind) && valeNoTempo(ind, f.tempo, missaDe))) return [{ musica: m }];
          return f.todas && deTodas(m) ? [{ musica: m, etiqueta: TODAS_AS_MISSAS, deTodas: true }] : [];
        }
        // Só a ficha: só as de todas as missas, sem a etiqueta (todas as linhas a teriam).
        if (f.todas) return deTodas(m) ? [{ musica: m }] : [];
        return !f.momento || m.lidas.some(doMomento) ? [{ musica: m }] : [];
      }
    };
  }, [comIndicacoes, missaPorId, contexto, achadasNaLetra]);

  const filtradas = useMemo(() => filtrar(filtros), [filtrar, filtros]);
  /* A lista vazia, com o Tempo ou a Missa, oferece as de todas as missas (e diz quantas). */
  const comAsDeTodas = useMemo(
    () =>
      filtradas.length === 0 && (filtros.tempo || filtros.missa) && !filtros.todas
        ? filtrar({ ...filtros, todas: true }).length
        : 0,
    [filtrar, filtradas, filtros]
  );

  const comFiltros = Object.values(filtros).some(Boolean);
  const termosDaBusca = semAcento(filtros.busca).split(" ").filter(Boolean);
  const marcada = (valor: string | boolean) => valor && "border-primary/40 bg-secondary text-secondary-foreground";

  return (
    <div className="mx-auto max-w-3xl px-4 pb-8 sm:py-8">
      <Cabecalho
        titulo="Músicas"
        descricao="As músicas da paróquia: toque numa para ver a cifra e ouvir"
        acoes={
          isEditor && (
            <Button asChild size="sm" className="h-9">
              <Link href="/musicas/nova">
                <Plus />
                Nova
              </Link>
            </Button>
          )
        }
      />
      {isEditor && <AbasDeMusicas atual="musicas" />}

      <Aviso mensagem={mensagem} aoFechar={() => setMensagem(null)} className="mb-3" />

      <div className="relative">
        {/* Procurando na letra (no banco), a lupa vira o "carregando"; à direita fica o X do navegador */}
        {buscandoNaLetra ? (
          <Loader2
            aria-label="Procurando na letra"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground"
          />
        ) : (
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        )}
        <Input
          type="search"
          aria-label="Buscar música"
          placeholder="Buscar por título, autor ou letra"
          value={filtros.busca}
          onChange={(e) => mudar("busca", e.target.value)}
          className="h-11 pl-9"
        />
      </div>

      <div
        ref={fileiraDeFichas}
        role="group"
        aria-label="Filtros"
        // No celular, a fileira rola para o lado; no computador, quebra a linha (com o mouse não dá para arrastar).
        className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible"
      >
        <Select value={filtros.momento || QUALQUER} onValueChange={(v) => mudar("momento", v)}>
          <SelectTrigger aria-label="Momento" className={cn(ficha, marcada(filtros.momento))}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={QUALQUER}>Qualquer momento</SelectItem>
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
          </SelectContent>
        </Select>

        <Select value={filtros.tempo || QUALQUER} onValueChange={mudarTempo}>
          <SelectTrigger aria-label="Tempo" className={cn(ficha, marcada(filtros.tempo))}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={QUALQUER}>Qualquer tempo</SelectItem>
            {TEMPOS_DAS_MISSAS.map((t) => (
              <SelectItem key={t} value={t}>
                <span
                  aria-hidden
                  data-cor={corDoTempo(t) ?? undefined}
                  className="mr-2 inline-block h-2.5 w-2.5 rounded-full bg-liturgica"
                />
                {rotuloCurtoDoTempo(t)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <SeletorDeMissa
          missas={missas}
          valor={filtros.missa}
          tempo={filtros.tempo || null}
          verTodas
          aoEscolher={mudarMissa}
          placeholder="Missa"
          className={cn(ficha, "max-w-60", marcada(filtros.missa))}
        />

        <button
          type="button"
          aria-pressed={filtros.todas}
          onClick={() => guardarFiltros({ ...filtros, todas: !filtros.todas })}
          className={cn(
            "flex items-center border border-input bg-background ring-offset-background focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            ficha,
            marcada(filtros.todas)
          )}
        >
          {filtros.todas && <Check className="h-4 w-4 shrink-0" />}
          <span>{TODAS_AS_MISSAS}</span>
        </button>

        <Select value={filtros.fonte || QUALQUER} onValueChange={(v) => mudar("fonte", v)}>
          <SelectTrigger aria-label="Fonte" className={cn(ficha, marcada(filtros.fonte))}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={QUALQUER}>Qualquer fonte</SelectItem>
            {LIVROS.map((l) => (
              <SelectItem key={l.valor} value={l.valor}>
                {l.rotulo}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={filtros.tem || QUALQUER} onValueChange={(v) => mudar("tem", v)}>
          <SelectTrigger aria-label="O que tem" className={cn(ficha, marcada(filtros.tem))}>
            {/* Sem escolha, a ficha diz do que se trata ("Qualquer um" sozinho não diria) */}
            <SelectValue>{opcaoDaFicha(filtros.tem)?.rotulo ?? "O que tem"}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={QUALQUER}>Qualquer um</SelectItem>
            {O_QUE_TEM.map((o) => (
              <SelectItem key={o.valor} value={o.valor}>
                {o.rotulo}
              </SelectItem>
            ))}
            {/* O que falta, para quem pode completar (o leitor não cadastra) */}
            {(isEditor || O_QUE_FALTA.some((o) => o.valor === filtros.tem)) && (
              <>
                <SelectSeparator />
                <SelectGroup>
                  <SelectLabel>Falta</SelectLabel>
                  {O_QUE_FALTA.map((o) => (
                    <SelectItem key={o.valor} value={o.valor}>
                      {o.rotulo}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </>
            )}
          </SelectContent>
        </Select>
      </div>

      <div className="mb-2 mt-1 flex min-h-8 items-center justify-between px-1">
        <span className="text-xs text-muted-foreground">
          {musicas === null
            ? ""
            : `${filtradas.length} ${filtradas.length === 1 ? "música" : "músicas"}${comFiltros ? " com os filtros" : ""}`}
        </span>
        {comFiltros && (
          <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => guardarFiltros(SEM_FILTROS)}>
            <X className="h-3 w-3" />
            Limpar
          </Button>
        )}
      </div>

      {musicas === null ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : filtradas.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed p-8 text-center text-sm text-muted-foreground">
          {comFiltros ? "Nenhuma música com esses filtros." : "Nenhuma música cadastrada ainda."}
          {comAsDeTodas > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="mx-auto mt-3 flex"
              onClick={() => guardarFiltros({ ...filtros, todas: true })}
            >
              <Plus />
              Ver as de todas as missas ({comAsDeTodas})
            </Button>
          )}
        </div>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {filtradas.map(({ musica: m, etiqueta, deTodas, trecho }) => {
            const momentos =
              ordenarMomentos(m.momentos, daParoquia)
                .map((v) => rotuloDoMomento(v, daParoquia))
                .join(", ") || "Sem momento";
            const autores = autoresCurtos(m);
            return (
              <li key={m.id}>
                <Link
                  href={`/musicas/${m.id}`}
                  className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-accent/60"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{m.titulo}</p>
                    <p className="truncate text-xs">{autores || "Sem autor"}</p>
                    {/* Achada pela letra: a linha da letra com as palavras buscadas */}
                    {trecho && <TrechoDaLetra trecho={trecho} termos={termosDaBusca} />}
                    {/* Os momentos e onde vale (o que a música tem saiu daqui: cortava o "onde"; é a ficha "O que tem") */}
                    <p className="truncate text-xs text-muted-foreground">
                      {momentos} · {ondeValeCurto(m.lidas, (id) => missaPorId.get(id))}
                      {anosDaMusica(m.lidas) && ` · ${anosDaMusica(m.lidas)}`}
                    </p>
                    {/* Com a Missa, por que a música serve nela, como no Montar; as de todas as missas, em cinza. */}
                    {etiqueta && (
                      <span
                        className={cn(
                          "mt-1 inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold",
                          deTodas ? "bg-muted text-muted-foreground" : "bg-dourado-suave text-dourado-texto"
                        )}
                      >
                        {etiqueta}
                      </span>
                    )}
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
