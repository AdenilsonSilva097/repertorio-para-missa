"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { Loader2, Music2, Printer } from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { Cifra } from "@/components/cifra";
import { SeletorDeTom } from "@/components/seletor-tom";
import { Button } from "@/components/ui/button";
import { cifraNoTom, tomBaseDa } from "@/lib/cifra-linhas";
import { distanciaEntreTons, sugerirCapo, transporTom } from "@/lib/cifras";
import { lerFontes, rotuloDaFonte } from "@/lib/fontes";
import { textoDosAutores } from "@/lib/itens-pdf";
import { cn } from "@/lib/utils";

type MusicaComCifra = {
  id: string;
  titulo: string;
  autor_letra: string | null;
  autor_melodia: string | null;
  cifra_chordpro: string | null;
  tom_original: string | null;
  fontes: unknown;
};

/** Meio tons entre −5 e +6 (subir 12 vezes volta ao tom original). */
const normalizar = (delta: number) => {
  const n = ((delta % 12) + 12) % 12;
  return n > 6 ? n - 12 : n;
};

/** A cifra em texto de uma música, no tom escolhido. `?tom=G` abre já nesse tom. */
export default function CifraPage() {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo />
    </Suspense>
  );
}

function Carregando() {
  return (
    <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" />
      Carregando a cifra...
    </div>
  );
}

function Conteudo() {
  const { id } = useParams<{ id: string }>();
  const busca = useSearchParams();
  const tomPedido = busca.get("tom");
  const [musica, setMusica] = useState<MusicaComCifra | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [delta, setDelta] = useState(0);
  const [modo, setModo] = useState<"cifra" | "letra">("cifra");

  useEffect(() => {
    const supabase = createSupabaseBrowser();
    supabase
      .from("musicas")
      .select("id, titulo, autor_letra, autor_melodia, cifra_chordpro, tom_original, fontes")
      .eq("id", id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) {
          setErro(`Erro ao carregar a música: ${error.message}`);
          return;
        }
        if (!data) {
          setErro("Música não encontrada.");
          return;
        }
        const m = data as MusicaComCifra;
        const base = m.cifra_chordpro ? tomBaseDa(m.cifra_chordpro, m.tom_original) : null;
        if (base && tomPedido) setDelta(normalizar(distanciaEntreTons(base, tomPedido)));
        setMusica(m);
      });
  }, [id, tomPedido]);

  const chordpro = musica?.cifra_chordpro ?? "";
  const base = useMemo(
    () => (chordpro ? tomBaseDa(chordpro, musica?.tom_original) : null),
    [chordpro, musica?.tom_original]
  );
  const tomAtual = base ? transporTom(base, delta) : null;
  const { musica: cifra } = useMemo(
    () => cifraNoTom(chordpro, musica?.tom_original, tomAtual),
    [chordpro, musica?.tom_original, tomAtual]
  );
  const capo = tomAtual ? sugerirCapo(tomAtual) : null;

  if (erro) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
          {erro}
        </div>
      </div>
    );
  }
  if (!musica) return <Carregando />;

  const autores = textoDosAutores(musica);
  const fontes = lerFontes(musica.fontes).map(rotuloDaFonte);

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-3xl px-4 py-6 print:max-w-none print:p-0">
        {/* Cabeçalho */}
        <div className="mb-4 flex items-start gap-3 print:mb-2 print:border-b print:pb-2">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 print:hidden">
            <Music2 className="h-5 w-5 text-primary" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold tracking-tight print:text-xl">{musica.titulo}</h1>
            {autores && (
              <p className="mt-0.5 text-sm text-muted-foreground print:text-black">{autores}</p>
            )}
            {fontes.length > 0 && (
              <p className="text-xs text-muted-foreground print:hidden">{fontes.join(" · ")}</p>
            )}
          </div>
          {modo === "cifra" && tomAtual && (
            <p className="hidden shrink-0 text-sm font-bold print:block">Tom: {tomAtual}</p>
          )}
        </div>

        {!chordpro.trim() ? (
          <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
            Esta música ainda não tem a cifra em texto. Cadastre em Músicas → Editar.
          </div>
        ) : (
          <>
            {/* Controles */}
            <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
              {modo === "cifra" && tomAtual && (
                <>
                  <span className="text-sm font-medium">Tom</span>
                  <SeletorDeTom tom={tomAtual} aoMudar={(d) => setDelta((x) => normalizar(x + d))} />
                  {delta !== 0 && (
                    <Button variant="ghost" size="sm" onClick={() => setDelta(0)}>
                      Voltar ao original ({base})
                    </Button>
                  )}
                </>
              )}
              <div className="flex overflow-hidden rounded-md border">
                {(["cifra", "letra"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={modo === m}
                    onClick={() => setModo(m)}
                    className={cn(
                      "px-3 py-1.5 text-sm transition-colors",
                      modo === m
                        ? "bg-primary text-primary-foreground"
                        : "bg-background text-muted-foreground hover:bg-accent"
                    )}
                  >
                    {m === "cifra" ? "Cifra" : "Letra"}
                  </button>
                ))}
              </div>
              <Button variant="outline" className="ml-auto" onClick={() => window.print()}>
                <Printer />
                Imprimir
              </Button>
              {modo === "cifra" && capo && (
                <p className="w-full text-sm text-muted-foreground">
                  Violão: capotraste na {capo.casa}ª casa, com as formas de {capo.forma}.
                </p>
              )}
            </div>

            <div className="rounded-lg border bg-card p-4 print:rounded-none print:border-0 print:p-0">
              <Cifra musica={cifra} modo={modo} className="print:text-[12pt]" />
            </div>
          </>
        )}
      </div>
    </main>
  );
}
