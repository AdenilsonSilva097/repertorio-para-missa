"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, CirclePlay, FileMusic, Loader2, Music2, Plus, Search, X } from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { useAuth } from "@/components/auth-provider";
import { AbasDeMusicas } from "@/components/abas-musicas";
import { Aviso, pegarRecado, type Mensagem } from "@/components/aviso";
import { AvisoDePermissao } from "@/components/aviso-de-permissao";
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
import { COLUNAS_MISSA, rotuloDaMissa, type MissaDoCadastro } from "@/lib/missas";
import { MOMENTOS_DA_MISSA, rotuloDoMomento, semAcento, valorDaParoquia } from "@/lib/momentos";
import { LIVROS, lerFontes, textoIndicada } from "@/lib/fontes";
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
  missa_id: string | null;
  abrangencia: "todas" | "tempo_liturgico" | "data_especifica";
  tempo_liturgico: string | null;
  semana_de: number | null;
  semana_ate: number | null;
  fontes: unknown;
  tem_cifra: boolean;
  missas: { nome: string; tempos: string[] } | null;
};

type Filtros = { busca: string; momento: string; abrangencia: string; missa: string; fonte: string };
const SEM_FILTROS: Filtros = { busca: "", momento: "", abrangencia: "", missa: "", fonte: "" };

/** Valor do "qualquer um" nos seletores dos filtros (o Select não aceita valor vazio). */
const QUALQUER = "__qualquer";

/* Os filtros ficam guardados enquanto a aba estiver aberta: editar uma música e voltar não os perde. */
const CHAVE_DOS_FILTROS = "repertorio-filtros-musicas";
function filtrosGuardados(): Filtros {
  if (typeof window === "undefined") return SEM_FILTROS;
  try {
    return { ...SEM_FILTROS, ...JSON.parse(sessionStorage.getItem(CHAVE_DOS_FILTROS) ?? "{}") };
  } catch {
    return SEM_FILTROS;
  }
}

const ficha = "h-9 w-auto shrink-0 gap-1.5 rounded-full px-3.5 text-sm [&>span]:max-w-44 [&>span]:truncate";

/** Onde a música vale: "Todas as missas", "Advento, 2ª semana" ou a missa. */
function ondeVale(m: Musica): string {
  if (m.abrangencia === "todas") return "Todas as missas";
  if (m.abrangencia === "tempo_liturgico")
    return [m.tempo_liturgico, textoIndicada(m.tempo_liturgico, m.semana_de, m.semana_ate)]
      .filter(Boolean)
      .join(", ");
  return m.missas ? rotuloDaMissa(m.missas) : "—";
}

/**
 * As músicas (editor e admin): a busca, os filtros em fichas e a lista. Cada música abre a página de
 * editar; "Nova" abre a de cadastrar (o mesmo formulário).
 */
export default function MusicasPage() {
  const supabase = createSupabaseBrowser();
  const { isEditor, loading: carregandoPerfil } = useAuth();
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
          "id, titulo, autor_letra, autor_melodia, momentos, youtube_url, cifra_pdf_url, partitura_pdf_url, missa_id, abrangencia, tempo_liturgico, semana_de, semana_ate, fontes, tem_cifra, missas(nome, tempos)"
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

  const filtradas = useMemo(() => {
    if (!musicas) return [];
    const termos = semAcento(filtros.busca).split(" ").filter(Boolean);
    const missaSel = missas.find((ms) => ms.id === filtros.missa);
    return musicas.filter((m) => {
      if (termos.length) {
        const texto = semAcento(`${m.titulo} ${m.autor_letra ?? ""} ${m.autor_melodia ?? ""}`);
        if (!termos.every((t) => texto.includes(t))) return false;
      }
      if (filtros.abrangencia && m.abrangencia !== filtros.abrangencia) return false;
      if (filtros.momento && !m.momentos.includes(filtros.momento)) return false;
      if (filtros.fonte && !lerFontes(m.fontes).some((f) => f.livro === filtros.fonte)) return false;
      if (filtros.missa) {
        if (m.abrangencia === "data_especifica" && m.missa_id !== filtros.missa) return false;
        if (
          m.abrangencia === "tempo_liturgico" &&
          (!missaSel || !m.tempo_liturgico || !missaSel.tempos.includes(m.tempo_liturgico))
        )
          return false;
      }
      return true;
    });
  }, [musicas, missas, filtros]);

  const comFiltros = Object.values(filtros).some(Boolean);
  const marcada = (valor: string) => valor && "border-primary/40 bg-secondary text-secondary-foreground";

  if (!isEditor) return <AvisoDePermissao carregando={carregandoPerfil} />;

  return (
    <div className="mx-auto max-w-3xl px-4 pb-8 sm:py-8">
      <Cabecalho
        titulo="Músicas"
        descricao="As músicas da paróquia: toque numa para editar"
        acoes={
          <Button asChild size="sm" className="h-9">
            <Link href="/musicas/nova">
              <Plus />
              Nova
            </Link>
          </Button>
        }
      />
      <AbasDeMusicas atual="musicas" />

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
            <SelectItem value="data_especifica">Uma missa</SelectItem>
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
              m.momentos.map((v) => rotuloDoMomento(v, daParoquia)).join(", ") || "Sem momento";
            const temCifra = m.tem_cifra || Boolean(m.cifra_pdf_url);
            return (
              <li key={m.id}>
                <Link
                  href={`/musicas/${m.id}`}
                  className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-accent/60"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{m.titulo}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {momentos} · {ondeVale(m)}
                    </p>
                  </div>
                  <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground">
                    <Music2 className={cn("h-3.5 w-3.5", !temCifra && "opacity-20")} aria-hidden />
                    <FileMusic className={cn("h-3.5 w-3.5", !m.partitura_pdf_url && "opacity-20")} aria-hidden />
                    <CirclePlay className={cn("h-3.5 w-3.5", !m.youtube_url && "opacity-20")} aria-hidden />
                    <span className="sr-only">
                      {[temCifra && "tem cifra", m.partitura_pdf_url && "tem partitura", m.youtube_url && "tem vídeo"]
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                  </span>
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
