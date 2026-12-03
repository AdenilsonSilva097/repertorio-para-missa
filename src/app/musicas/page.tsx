"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronRight, Loader2, Plus, Search, X } from "lucide-react";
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
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { COLUNAS_MISSA, type MissaDoCadastro } from "@/lib/missas";
import {
  MOMENTOS_DA_MISSA,
  ordenarMomentos,
  rotuloDoMomento,
  semAcento,
  valorDaParoquia,
} from "@/lib/momentos";
import { LIVROS, lerFontes } from "@/lib/fontes";
import { lerIndicacoes, type Indicacao } from "@/lib/indicacoes";
import { autoresCurtos, ondeValeCurto, oQueTem } from "@/lib/musicas";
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
};

type Filtros = { busca: string; momento: string; abrangencia: string; missa: string; fonte: string };
const SEM_FILTROS: Filtros = { busca: "", momento: "", abrangencia: "", missa: "", fonte: "" };

/** Valor do "qualquer um" nos seletores dos filtros (o Select não aceita valor vazio). */
const QUALQUER = "__qualquer";

/* Os filtros e a rolagem ficam guardados enquanto a aba estiver aberta: abrir uma música e voltar não os perde. */
const CHAVE_DOS_FILTROS = "repertorio-filtros-musicas";
const CHAVE_DA_ROLAGEM = "repertorio-rolagem-musicas";
function filtrosGuardados(): Filtros {
  if (typeof window === "undefined") return SEM_FILTROS;
  try {
    return { ...SEM_FILTROS, ...JSON.parse(sessionStorage.getItem(CHAVE_DOS_FILTROS) ?? "{}") };
  } catch {
    return SEM_FILTROS;
  }
}

const ficha = "h-9 w-auto shrink-0 gap-1.5 rounded-full px-3.5 text-sm [&>span]:max-w-44 [&>span]:truncate";

/**
 * As músicas (todos): a busca, os filtros em fichas e a lista, com os autores (distinguem as de título
 * igual) e o que cada uma tem. Cada música abre a sua página (ver, ouvir, a cifra); editar fica lá. "Nova"
 * e a aba dos momentos da paróquia, só para editor e admin.
 */
export default function MusicasPage() {
  const supabase = createSupabaseBrowser();
  const { isEditor } = useAuth();
  const { daParoquia } = useMomentosDaParoquia();
  const [missas, setMissas] = useState<MissaDoCadastro[]>([]);
  const [musicas, setMusicas] = useState<Musica[] | null>(null);
  const [filtros, setFiltros] = useState<Filtros>(filtrosGuardados);
  const [mensagem, setMensagem] = useState<Mensagem | null>(null);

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
          "id, titulo, autor_letra, autor_melodia, momentos, youtube_url, cifra_pdf_url, partitura_pdf_url, indicacoes, fontes, tem_cifra"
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

  function guardar(f: Filtros) {
    try {
      sessionStorage.setItem(CHAVE_DOS_FILTROS, JSON.stringify(f));
    } catch {
      // Sem armazenamento: os filtros valem só nesta tela.
    }
  }

  function mudar(campo: keyof Filtros, valor: string) {
    const novos = { ...filtros, [campo]: valor === QUALQUER ? "" : valor };
    setFiltros(novos);
    guardar(novos);
  }

  function limpar() {
    setFiltros(SEM_FILTROS);
    guardar(SEM_FILTROS);
  }

  const missaPorId = useMemo(() => new Map(missas.map((m) => [m.id, m])), [missas]);
  const comIndicacoes = useMemo(
    () => (musicas ?? []).map((m) => ({ ...m, lidas: lerIndicacoes(m.indicacoes) })),
    [musicas]
  );

  /* O momento, "Em quais missas" e a missa valem juntos na mesma indicação: "Entrada" e "São João Batista"
     não acham a música que é Entrada em São José e Ofertório em São João Batista. */
  const filtradas = useMemo(() => {
    const termos = semAcento(filtros.busca).split(" ").filter(Boolean);
    const missaSel = missaPorId.get(filtros.missa);
    const casa = (ind: Indicacao) =>
      (!filtros.momento || ind.momentos.includes(filtros.momento)) &&
      (!filtros.abrangencia || ind.abrangencia === filtros.abrangencia) &&
      (!filtros.missa ||
        ind.abrangencia === "todas" ||
        (ind.abrangencia === "tempo_liturgico"
          ? Boolean(missaSel && ind.tempo_liturgico && missaSel.tempos.includes(ind.tempo_liturgico))
          : ind.missas.includes(filtros.missa)));
    const porIndicacao = Boolean(filtros.momento || filtros.abrangencia || filtros.missa);
    return comIndicacoes.filter((m) => {
      if (termos.length) {
        const texto = semAcento(`${m.titulo} ${m.autor_letra ?? ""} ${m.autor_melodia ?? ""}`);
        if (!termos.every((t) => texto.includes(t))) return false;
      }
      if (filtros.fonte && !lerFontes(m.fontes).some((f) => f.livro === filtros.fonte)) return false;
      if (porIndicacao && !m.lidas.some(casa)) return false;
      return true;
    });
  }, [comIndicacoes, missaPorId, filtros]);

  const comFiltros = Object.values(filtros).some(Boolean);
  const marcada = (valor: string) => valor && "border-primary/40 bg-secondary text-secondary-foreground";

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
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          aria-label="Buscar música"
          placeholder="Buscar por título ou autor"
          value={filtros.busca}
          onChange={(e) => mudar("busca", e.target.value)}
          className="h-11 pl-9"
        />
      </div>

      <div
        role="group"
        aria-label="Filtros"
        className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]"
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

        <Select value={filtros.abrangencia || QUALQUER} onValueChange={(v) => mudar("abrangencia", v)}>
          <SelectTrigger aria-label="Em quais missas" className={cn(ficha, marcada(filtros.abrangencia))}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={QUALQUER}>Em quais missas</SelectItem>
            <SelectItem value="todas">Todas as missas</SelectItem>
            <SelectItem value="tempo_liturgico">Um tempo</SelectItem>
            <SelectItem value="data_especifica">Missas escolhidas</SelectItem>
          </SelectContent>
        </Select>

        <SeletorDeMissa
          missas={missas}
          valor={filtros.missa}
          aoEscolher={(v) => mudar("missa", v)}
          placeholder="Missa"
          className={cn(ficha, "max-w-60", marcada(filtros.missa))}
        />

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
      </div>

      <div className="mb-2 mt-1 flex min-h-8 items-center justify-between px-1">
        <span className="text-xs text-muted-foreground">
          {musicas === null
            ? ""
            : `${filtradas.length} ${filtradas.length === 1 ? "música" : "músicas"}${comFiltros ? " com os filtros" : ""}`}
        </span>
        {comFiltros && (
          <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={limpar}>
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
        </div>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {filtradas.map((m) => {
            const momentos =
              ordenarMomentos(m.momentos, daParoquia)
                .map((v) => rotuloDoMomento(v, daParoquia))
                .join(", ") || "Sem momento";
            const autores = autoresCurtos(m);
            const tem = oQueTem(m);
            return (
              <li key={m.id}>
                <Link
                  href={`/musicas/${m.id}`}
                  className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-accent/60"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{m.titulo}</p>
                    <p className="truncate text-xs">{autores || "Sem autor"}</p>
                    {/* O que a música tem fica sempre à vista; o "onde" comprido é que se corta. */}
                    <p className="flex gap-1 text-xs text-muted-foreground">
                      <span className="truncate">
                        {momentos} · {ondeValeCurto(m.lidas, (id) => missaPorId.get(id))}
                      </span>
                      {tem && (
                        <span className="shrink-0 whitespace-nowrap font-medium text-dourado-texto">· {tem}</span>
                      )}
                    </p>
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
