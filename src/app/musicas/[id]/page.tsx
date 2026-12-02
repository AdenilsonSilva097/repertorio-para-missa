"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ChevronRight, CirclePlay, FileMusic, Loader2, Music2, Pencil } from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { useAuth } from "@/components/auth-provider";
import { Aviso, pegarRecado, type Mensagem } from "@/components/aviso";
import { Cabecalho } from "@/components/cabecalho";
import { CadastroDaMusica } from "@/components/historico-musica";
import { useMomentosDaParoquia } from "@/components/use-momentos-paroquia";
import { Button } from "@/components/ui/button";
import { lerFontes, rotuloDaFonte } from "@/lib/fontes";
import { ordenarMomentos, rotuloDoMomento } from "@/lib/momentos";
import { autoresCurtos, corDaMusica, ondeVale } from "@/lib/musicas";
import { cn } from "@/lib/utils";

// O começo da letra usa a chordsheetjs: carregada à parte, só nas músicas com cifra digitada.
const PreviaDaLetra = dynamic(() => import("@/components/previa-letra"), {
  ssr: false,
  loading: () => <div className="h-[4.75rem]" aria-hidden />,
});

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
  semana_de: number | null;
  semana_ate: number | null;
  fontes: unknown;
  tem_cifra: boolean;
  cifra_chordpro: string | null;
  tom_original: string | null;
  missas: { nome: string; tempos: string[]; chave: string | null; tempo: string | null } | null;
};

const COLUNAS =
  "id, titulo, autor_letra, autor_melodia, momentos, youtube_url, cifra_pdf_url, partitura_pdf_url, abrangencia, tempo_liturgico, semana_de, semana_ate, fontes, tem_cifra, cifra_chordpro, tom_original, missas(nome, tempos, chave, tempo)";

/**
 * A música (todos): ver a cifra, ouvir e a partitura; o começo da letra; quando cantar e de onde vem. A
 * cifra digitada abre no próprio app (o "voltar" dela volta para cá); o YouTube e os PDFs, fora. Editor e
 * admin têm o "Editar" no cabeçalho e, no pé, o quadro do cadastro: quem cadastrou e editou, o histórico e
 * "Editar música" (a página só do formulário).
 *
 * No celular, a barra do alto diz só "Música" e o nome aparece uma vez, grande, no corpo; no computador o
 * título da página já é o nome.
 */
export default function MusicaPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { isEditor } = useAuth();
  const { daParoquia } = useMomentosDaParoquia();
  const [musica, setMusica] = useState<Musica | null>(null);
  const [mensagem, setMensagem] = useState<Mensagem | null>(null);
  const [naoAchou, setNaoAchou] = useState(false);
  const [falhou, setFalhou] = useState(false);
  // O fim da página: a prévia da letra cresce até ele encostar nas abas.
  const pagina = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // O recado da edição ("... salva"). Só quando há: o efeito pode rodar duas vezes.
    const recado = pegarRecado();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (recado) setMensagem(recado);
    createSupabaseBrowser()
      .from("musicas")
      .select(COLUNAS)
      .eq("id", id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) {
          setFalhou(true);
          setMensagem({ tipo: "erro", texto: `Erro ao carregar a música: ${error.message}` });
        } else if (!data) setNaoAchou(true);
        else setMusica(data as unknown as Musica);
      });
  }, [id]);

  // Volta para a lista (ou a montagem, a cifra...) de onde veio; aberta direto, vai para a lista.
  const voltar = () => (window.history.length > 1 ? router.back() : router.push("/musicas"));

  const autores = musica ? autoresCurtos(musica) : "";
  const cor = musica ? corDaMusica(musica) : null;
  const fontes = musica ? lerFontes(musica.fontes) : [];
  const rotulo = "text-xs text-muted-foreground";
  const cartao = "rounded-2xl border bg-card p-3.5";

  return (
    // Compacta para caber numa tela de celular sem rolar, quando dá (o quadro do cadastro é só de quem edita);
    // o que sobra da tela vai para a prévia da letra.
    <div ref={pagina} className="mx-auto max-w-2xl px-4 pb-2 sm:py-8">
      <Cabecalho
        className="mb-3"
        titulo={
          musica ? (
            <>
              <span className="sm:hidden">Música</span>
              <span className="hidden sm:inline">{musica.titulo}</span>
            </>
          ) : (
            "Música"
          )
        }
        descricao={musica && (autores || "Sem autor")}
        aoVoltar={voltar}
        acoes={
          isEditor &&
          musica && (
            <Button asChild size="sm" variant="outline" className="h-9">
              <Link href={`/musicas/${musica.id}/editar`}>
                <Pencil />
                Editar
              </Link>
            </Button>
          )
        }
      />
      <Aviso mensagem={mensagem} aoFechar={() => setMensagem(null)} className="mb-3" />

      {naoAchou && (
        <div className="py-16 text-center text-sm text-muted-foreground">
          <p>Música não encontrada: pode ter sido excluída.</p>
          <Button asChild variant="outline" className="mt-4">
            <Link href="/musicas">Ver as músicas</Link>
          </Button>
        </div>
      )}

      {!musica && !naoAchou && !falhou && (
        <p className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Carregando a música...
        </p>
      )}

      {musica && (
        <div className="space-y-2 sm:space-y-3">
          {/* No celular, o nome e os autores (a barra do alto diz só "Música"). */}
          <div className="pb-0.5 sm:hidden">
            <h2 className="font-serif text-xl font-semibold leading-snug">{musica.titulo}</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">{autores || "Sem autor"}</p>
          </div>

          <OQueAbrir musica={musica} />

          {/* O começo da letra: é por ela que se reconhece a música. O cartão todo leva à letra completa (a
              tela da cifra no modo letra; a cifra é o primeiro botão). O z-10 põe a área do link sobre a
              prévia, que vem depois e, com a máscara, ficava por cima. */}
          {musica.tem_cifra && musica.cifra_chordpro && (
            <section className={cn(cartao, "relative transition-colors hover:bg-accent/40")}>
              <div className="mb-1.5 flex items-baseline justify-between gap-3">
                <h2 className="font-serif text-base font-semibold">Letra</h2>
                <Link
                  href={`/cifra/${musica.id}?modo=letra`}
                  className="inline-flex items-center gap-0.5 text-sm font-semibold text-primary after:absolute after:inset-0 after:z-10 after:rounded-2xl after:content-['']"
                >
                  Ver a letra completa
                  <ChevronRight className="h-4 w-4" />
                </Link>
              </div>
              <PreviaDaLetra chordpro={musica.cifra_chordpro} pagina={pagina} />
            </section>
          )}

          {/* O rótulo pequeno em cima e o valor embaixo, com a largura toda. "De onde vem" é uma linha daqui:
              o livro (Gradual Simples, Advento, Missa I) também diz quando cantar. */}
          <section className={cartao}>
            <h2 className="mb-1.5 font-serif text-base font-semibold">Quando cantar</h2>
            <dl className="space-y-2 text-sm">
              <div>
                <dt className={rotulo}>Momentos</dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {musica.momentos.length > 0
                    ? ordenarMomentos(musica.momentos, daParoquia).map((v) => (
                        <span key={v} className="rounded-full border bg-muted/60 px-2.5 py-0.5 text-xs font-medium">
                          {rotuloDoMomento(v, daParoquia)}
                        </span>
                      ))
                    : "Sem momento"}
                </dd>
              </div>
              <div>
                <dt className={rotulo}>Em quais missas</dt>
                <dd className="mt-0.5 flex items-start gap-2">
                  {cor && (
                    <span
                      data-cor={cor}
                      aria-hidden
                      className="mt-[0.45em] h-2 w-2 shrink-0 rounded-full bg-liturgica"
                    />
                  )}
                  {ondeVale(musica)}
                </dd>
              </div>
              {fontes.length > 0 && (
                <div>
                  <dt className={rotulo}>De onde vem</dt>
                  <dd className="mt-0.5 space-y-0.5">
                    {fontes.map((f, i) => (
                      <p key={i}>{rotuloDaFonte(f)}</p>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          {/* O que é de quem edita, junto no pé: quem cadastrou e editou, o histórico e "Editar música" (perto
              do polegar; o "Editar" do alto fica para quem já sabe e para o computador). */}
          {isEditor && (
            <CadastroDaMusica musicaId={musica.id} titulo={musica.titulo} className="p-3.5">
              <Button asChild variant="outline" size="lg" className="mt-2.5 w-full">
                <Link href={`/musicas/${musica.id}/editar`}>
                  <Pencil />
                  Editar música
                </Link>
              </Button>
            </CadastroDaMusica>
          )}
        </div>
      )}
    </div>
  );
}

type Ladrilho = {
  chave: string;
  href: string;
  /** No app (a cifra digitada) ou fora, em outra aba (YouTube, PDFs). */
  interno?: boolean;
  icone: ReactNode;
  rotulo: string;
  detalhe: string;
};

/**
 * O que dá para abrir: a cifra (a digitada, no app, no tom original; sem ela, o PDF), ouvir, a partitura e,
 * quando há as duas, a cifra em PDF. A primeira é a principal. Duas colunas no celular, com o ícone ao lado
 * do texto (em quatro, em pé, ficavam espremidos); quatro no computador.
 */
function OQueAbrir({ musica: m }: { musica: Musica }) {
  const itens: Ladrilho[] = [];
  if (m.tem_cifra)
    itens.push({
      chave: "cifra",
      href: `/cifra/${m.id}`,
      interno: true,
      icone: <Music2 />,
      rotulo: "Cifra",
      detalhe: m.tom_original ? `Tom ${m.tom_original}` : "Digitada",
    });
  else if (m.cifra_pdf_url)
    itens.push({ chave: "cifra-pdf", href: m.cifra_pdf_url, icone: <Music2 />, rotulo: "Cifra", detalhe: "PDF" });
  if (m.youtube_url)
    itens.push({ chave: "ouvir", href: m.youtube_url, icone: <CirclePlay />, rotulo: "Ouvir", detalhe: "YouTube" });
  if (m.partitura_pdf_url)
    itens.push({
      chave: "partitura",
      href: m.partitura_pdf_url,
      icone: <FileMusic />,
      rotulo: "Partitura",
      detalhe: "PDF",
    });
  if (m.tem_cifra && m.cifra_pdf_url)
    itens.push({ chave: "cifra-pdf", href: m.cifra_pdf_url, icone: <Music2 />, rotulo: "Cifra", detalhe: "Em PDF" });

  if (itens.length === 0)
    return <p className="text-sm text-muted-foreground">Sem cifra, partitura nem vídeo.</p>;

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
      {itens.map((l, i) => {
        const destaque = i === 0;
        const classe = cn(
          "flex min-h-14 items-center gap-2.5 rounded-xl border px-3 py-2.5 transition-colors",
          destaque ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90" : "bg-card hover:bg-accent"
        );
        const conteudo = (
          <>
            <span
              aria-hidden
              className={cn(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-full [&_svg]:h-[17px] [&_svg]:w-[17px]",
                destaque ? "bg-primary-foreground/15" : "bg-secondary text-primary"
              )}
            >
              {l.icone}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold leading-tight">{l.rotulo}</span>
              <span className={cn("block text-xs", destaque ? "opacity-80" : "text-muted-foreground")}>
                {l.detalhe}
              </span>
            </span>
          </>
        );
        return l.interno ? (
          <Link key={l.chave} href={l.href} className={classe}>
            {conteudo}
          </Link>
        ) : (
          <a key={l.chave} href={l.href} target="_blank" rel="noopener noreferrer" className={classe}>
            {conteudo}
          </a>
        );
      })}
    </div>
  );
}
