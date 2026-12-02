"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Eye, FileUp, Loader2, Undo2 } from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { Aviso, type Mensagem } from "@/components/aviso";
import { cifraParaEditar, EditorDeCifra, prepararCifraParaSalvar } from "@/components/editor-cifra";
import { FontesDaMusica } from "@/components/fontes-musica";
import { SeletorDeMissa } from "@/components/seletor-de-missa";
import { SemanasIndicadas } from "@/components/semanas-indicadas";
import { SeletorDeMomentos } from "@/components/seletor-momentos";
import { useMomentosDaParoquia } from "@/components/use-momentos-paroquia";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TEMPOS_LITURGICOS } from "@/lib/constants";
import { evitarEnterQueSalva } from "@/lib/formulario";
import {
  ABRANGENCIAS,
  aplicarIndicacao,
  indicacaoDaFonte,
  lerFontes,
  textoIndicada,
  type Abrangencia,
  type Fonte,
} from "@/lib/fontes";
import type { MissaDoCadastro } from "@/lib/missas";
import { removeStorageFileByUrl } from "@/lib/storage";
import { cn } from "@/lib/utils";

/** A música como o formulário de edição a recebe (com o texto da cifra digitada). */
export type MusicaDoFormulario = {
  id: string;
  titulo: string;
  autor_letra: string | null;
  autor_melodia: string | null;
  momentos: string[];
  youtube_url: string | null;
  cifra_pdf_url: string | null;
  partitura_pdf_url: string | null;
  missa_id: string | null;
  abrangencia: Abrangencia;
  tempo_liturgico: string | null;
  semana_de: number | null;
  semana_ate: number | null;
  fontes: unknown;
  cifra_chordpro: string | null;
  tom_original: string | null;
};

export const COLUNAS_DO_FORMULARIO =
  "id, titulo, autor_letra, autor_melodia, momentos, youtube_url, cifra_pdf_url, partitura_pdf_url, missa_id, abrangencia, tempo_liturgico, semana_de, semana_ate, fontes, cifra_chordpro, tom_original";

/** Um PDF da música (cifra ou partitura): ver, trocar, remover ou enviar; tudo vale ao salvar. */
type EstadoDoPdf = { arquivo: File | null; remover: boolean };

/**
 * O formulário da música, o mesmo para "Nova" e para editar (`musica`). Em blocos: a música, quando
 * cantar, de onde vem, os arquivos e a cifra digitada; "Salvar" fica fixo embaixo.
 *
 * Os PDFs vão para o Storage antes de gravar a música; se a gravação falhar, os recém-enviados saem do
 * Storage, e os substituídos ou removidos só saem depois que ela deu certo (best-effort). A cifra digitada
 * volta com os acordes em cima da letra (`cifraParaEditar`); sem mexer nela, é salva como estava.
 */
export function FormularioMusica({
  musica,
  missas,
  aoSalvar,
  aoCancelar,
}: {
  musica: MusicaDoFormulario | null;
  missas: MissaDoCadastro[];
  /** Depois de salvar uma música que já existia (a de "Nova" fica no formulário, limpo, para a próxima). */
  aoSalvar?: (titulo: string) => void;
  /** "Cancelar"/"Voltar" sem salvar; sem ele, vai para a lista. */
  aoCancelar?: () => void;
}) {
  const supabase = createSupabaseBrowser();
  const { daParoquia, criar: criarMomento } = useMomentosDaParoquia();
  const editando = musica !== null;

  const [titulo, setTitulo] = useState(musica?.titulo ?? "");
  const [autorLetra, setAutorLetra] = useState(musica?.autor_letra ?? "");
  const [autorMelodia, setAutorMelodia] = useState(musica?.autor_melodia ?? "");
  const [momentos, setMomentos] = useState<string[]>(musica?.momentos ?? []);
  const [abrangencia, setAbrangencia] = useState<Abrangencia>(musica?.abrangencia ?? "data_especifica");
  const [tempoLiturgico, setTempoLiturgico] = useState(musica?.tempo_liturgico ?? "");
  const [missaId, setMissaId] = useState(musica?.missa_id ?? "");
  const [semanaDe, setSemanaDe] = useState<number | null>(musica?.semana_de ?? null);
  const [semanaAte, setSemanaAte] = useState<number | null>(musica?.semana_ate ?? null);
  const [fontes, setFontes] = useState<Fonte[]>(lerFontes(musica?.fontes));
  const [avisoFonte, setAvisoFonte] = useState<string | null>(null);
  const [youtubeUrl, setYoutubeUrl] = useState(musica?.youtube_url ?? "");
  const [cifraPdf, setCifraPdf] = useState<EstadoDoPdf>({ arquivo: null, remover: false });
  const [partituraPdf, setPartituraPdf] = useState<EstadoDoPdf>({ arquivo: null, remover: false });
  // A cifra como está no banco e como foi aberta (acordes em cima da letra): sem mexer, salva como estava.
  const [cifraGuardada] = useState(() =>
    musica ? { guardada: musica.cifra_chordpro, aberta: cifraParaEditar(musica.cifra_chordpro) } : null
  );
  const [cifraTexto, setCifraTexto] = useState(cifraGuardada?.aberta ?? "");
  const [tomOriginal, setTomOriginal] = useState(musica?.tom_original ?? "");
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState<Mensagem | null>(null);
  // Muda a cada "Nova" salva: os campos de arquivo voltam vazios.
  const [rodada, setRodada] = useState(0);

  function trocarAbrangencia(valor: Abrangencia) {
    setAbrangencia(valor);
    setMissaId("");
    setTempoLiturgico("");
    setSemanaDe(null);
    setSemanaAte(null);
    setAvisoFonte(null);
  }

  /* Fonte nova: entra na lista e, se a abrangência ainda não foi escolhida, preenche pelo livro. */
  function adicionarFonte(fonte: Fonte) {
    setFontes((atuais) => [...atuais, fonte]);
    const novo = aplicarIndicacao(
      { abrangencia, tempo_liturgico: tempoLiturgico, missa_id: missaId, semana_de: semanaDe, semana_ate: semanaAte },
      indicacaoDaFonte(fonte),
      (chave) => missas.find((m) => m.chave === chave)?.id ?? null
    );
    if (!novo) {
      setAvisoFonte(null);
      return;
    }
    setAbrangencia(novo.abrangencia);
    setTempoLiturgico(novo.tempo_liturgico);
    setMissaId(novo.missa_id);
    setSemanaDe(novo.semana_de);
    setSemanaAte(novo.semana_ate);
    const onde =
      novo.abrangencia === "tempo_liturgico"
        ? [novo.tempo_liturgico, textoIndicada(novo.tempo_liturgico, novo.semana_de, novo.semana_ate)]
            .filter(Boolean)
            .join(", ")
        : missas.find((m) => m.id === novo.missa_id)?.nome;
    setAvisoFonte(`"Em quais missas" preenchido pela fonte: ${onde}.`);
  }

  function limpar() {
    setTitulo("");
    setAutorLetra("");
    setAutorMelodia("");
    setMomentos([]);
    trocarAbrangencia("data_especifica");
    setFontes([]);
    setYoutubeUrl("");
    setCifraPdf({ arquivo: null, remover: false });
    setPartituraPdf({ arquivo: null, remover: false });
    setCifraTexto("");
    setTomOriginal("");
    setRodada((r) => r + 1);
  }

  async function enviarPdf(arquivo: File, bucket: string): Promise<string | null> {
    const caminho = `${Date.now()}_${arquivo.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    const { error } = await supabase.storage.from(bucket).upload(caminho, arquivo, {
      contentType: "application/pdf",
      upsert: false,
    });
    if (error) {
      console.error(`Erro ao enviar para ${bucket}:`, error.message);
      return null;
    }
    return supabase.storage.from(bucket).getPublicUrl(caminho).data.publicUrl;
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setMensagem(null);
    if (!titulo.trim() || momentos.length === 0) {
      setMensagem({ tipo: "erro", texto: "Preencha o título e marque ao menos um momento." });
      return;
    }
    if (abrangencia === "data_especifica" && !missaId) {
      setMensagem({ tipo: "erro", texto: 'Em "Uma missa", escolha a missa.' });
      return;
    }
    if (abrangencia === "tempo_liturgico" && !tempoLiturgico) {
      setMensagem({ tipo: "erro", texto: 'Em "Um tempo", escolha o tempo litúrgico.' });
      return;
    }

    setSalvando(true);
    const enviados: { url: string; bucket: string }[] = [];
    try {
      // Os PDFs novos vão antes; o que for trocado ou removido sai do Storage depois de salvar.
      const pdfs: Record<string, string | null> = {};
      for (const [coluna, bucket, estado, atual] of [
        ["cifra_pdf_url", "cifras", cifraPdf, musica?.cifra_pdf_url ?? null],
        ["partitura_pdf_url", "partituras", partituraPdf, musica?.partitura_pdf_url ?? null],
      ] as const) {
        if (estado.arquivo) {
          const url = await enviarPdf(estado.arquivo, bucket);
          if (!url) {
            setMensagem({
              tipo: "erro",
              texto: `Falha ao enviar o PDF da ${bucket === "cifras" ? "cifra" : "partitura"}.`,
            });
            for (const p of enviados) await removeStorageFileByUrl(supabase, p.url, p.bucket);
            return;
          }
          enviados.push({ url, bucket });
          pdfs[coluna] = url;
        } else if (estado.remover) {
          pdfs[coluna] = null;
        } else if (!editando) {
          pdfs[coluna] = atual;
        }
      }

      const comSemanas = abrangencia === "tempo_liturgico" && semanaDe != null && semanaAte != null;
      const dados = {
        titulo: titulo.trim(),
        autor_letra: autorLetra.trim() || null,
        autor_melodia: autorMelodia.trim() || null,
        momentos,
        youtube_url: youtubeUrl.trim() || null,
        abrangencia,
        missa_id: abrangencia === "data_especifica" ? missaId : null,
        tempo_liturgico: abrangencia === "tempo_liturgico" ? tempoLiturgico : null,
        semana_de: comSemanas ? semanaDe : null,
        semana_ate: comSemanas ? semanaAte : null,
        fontes,
        ...pdfs,
        ...prepararCifraParaSalvar(cifraTexto, tomOriginal, cifraGuardada ?? undefined),
      };

      const { error } = editando
        ? await supabase.from("musicas").update(dados).eq("id", musica.id)
        : await supabase.from("musicas").insert(dados);

      if (error) {
        // Não gravou: os PDFs recém-enviados não ficam órfãos.
        for (const p of enviados) await removeStorageFileByUrl(supabase, p.url, p.bucket);
        setMensagem({ tipo: "erro", texto: `Erro ao salvar: ${error.message}` });
        return;
      }

      if (editando) {
        // Gravou: os PDFs trocados ou removidos saem do Storage (best-effort).
        if (musica.cifra_pdf_url && "cifra_pdf_url" in pdfs)
          await removeStorageFileByUrl(supabase, musica.cifra_pdf_url, "cifras");
        if (musica.partitura_pdf_url && "partitura_pdf_url" in pdfs)
          await removeStorageFileByUrl(supabase, musica.partitura_pdf_url, "partituras");
        aoSalvar?.(dados.titulo);
        return;
      }
      limpar();
      setMensagem({ tipo: "sucesso", texto: `"${dados.titulo}" cadastrada. Dá para cadastrar a próxima.` });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setMensagem({ tipo: "erro", texto: "Erro inesperado. Tente novamente." });
    } finally {
      setSalvando(false);
    }
  }

  const avisarSoPdf = (texto: string) => setMensagem({ tipo: "erro", texto });

  return (
    <form onSubmit={salvar} onKeyDown={evitarEnterQueSalva} className="space-y-3 pb-28">
      <Bloco titulo="A música">
        <div className="space-y-2">
          <Label htmlFor="titulo">
            Título <span className="text-destructive">*</span>
          </Label>
          <Input id="titulo" placeholder="Ex.: Acolhe, Senhor" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="autor-letra">Autor da letra</Label>
            <Input id="autor-letra" placeholder="Ex.: Pe. José Weber" value={autorLetra} onChange={(e) => setAutorLetra(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="autor-melodia">Autor da melodia</Label>
            <Input
              id="autor-melodia"
              placeholder="Ex.: Pe. José Weber"
              value={autorMelodia}
              onChange={(e) => setAutorMelodia(e.target.value)}
            />
          </div>
        </div>
      </Bloco>

      <Bloco titulo="Quando cantar">
        <SeletorDeMomentos
          id="momentos"
          rotulo={
            <>
              Momentos <span className="text-destructive">*</span>
            </>
          }
          valor={momentos}
          aoMudar={setMomentos}
          daParoquia={daParoquia}
          aoCriar={criarMomento}
        />
        <div className="space-y-2">
          <Label id="abrangencia-rotulo">Em quais missas</Label>
          <div role="radiogroup" aria-labelledby="abrangencia-rotulo" className="flex overflow-hidden rounded-lg border bg-background">
            {ABRANGENCIAS.map((a) => (
              <button
                key={a.valor}
                type="button"
                role="radio"
                aria-checked={abrangencia === a.valor}
                onClick={() => abrangencia !== a.valor && trocarAbrangencia(a.valor)}
                className={cn(
                  "h-10 flex-1 text-sm font-medium transition-colors [&+&]:border-l",
                  abrangencia === a.valor ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
                )}
              >
                {a.rotulo}
              </button>
            ))}
          </div>
        </div>
        {abrangencia === "tempo_liturgico" && (
          <div className="space-y-2">
            <Label htmlFor="tempo-liturgico">
              Tempo litúrgico <span className="text-destructive">*</span>
            </Label>
            <Select
              value={tempoLiturgico}
              onValueChange={(v) => {
                setTempoLiturgico(v);
                setSemanaDe(null);
                setSemanaAte(null);
              }}
            >
              <SelectTrigger id="tempo-liturgico">
                <SelectValue placeholder="Escolha o tempo..." />
              </SelectTrigger>
              <SelectContent>
                {TEMPOS_LITURGICOS.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {abrangencia === "tempo_liturgico" && tempoLiturgico && (
          <SemanasIndicadas
            id="semanas"
            tempoLiturgico={tempoLiturgico}
            de={semanaDe}
            ate={semanaAte}
            aoMudar={(de, ate) => {
              setSemanaDe(de);
              setSemanaAte(ate);
            }}
          />
        )}
        {abrangencia === "data_especifica" && (
          <div className="space-y-2">
            <Label htmlFor="missa">
              Missa <span className="text-destructive">*</span>
            </Label>
            <SeletorDeMissa id="missa" missas={missas} valor={missaId} aoEscolher={(v) => setMissaId(v)} />
          </div>
        )}
        {abrangencia === "todas" && (
          <p className="text-xs text-muted-foreground">Aparece em todas as missas, no momento marcado.</p>
        )}
      </Bloco>

      <Bloco>
        <FontesDaMusica
          fontes={fontes}
          missas={missas}
          aoAdicionar={adicionarFonte}
          aoRemover={(i) => {
            setFontes((atuais) => atuais.filter((_, j) => j !== i));
            setAvisoFonte(null);
          }}
        />
        {avisoFonte && <p className="text-xs text-green-700 dark:text-green-400">{avisoFonte}</p>}
      </Bloco>

      <Bloco titulo="Arquivos">
        <ArquivoPdf
          key={`cifra-${rodada}`}
          rotulo="Cifra em PDF"
          atual={musica?.cifra_pdf_url ?? null}
          estado={cifraPdf}
          aoMudar={setCifraPdf}
          aoErro={avisarSoPdf}
        />
        <ArquivoPdf
          key={`partitura-${rodada}`}
          rotulo="Partitura em PDF"
          atual={musica?.partitura_pdf_url ?? null}
          estado={partituraPdf}
          aoMudar={setPartituraPdf}
          aoErro={avisarSoPdf}
        />
        <div className="space-y-2 border-t pt-3">
          <Label htmlFor="youtube">Link do YouTube</Label>
          <Input
            id="youtube"
            type="url"
            placeholder="https://www.youtube.com/watch?v=..."
            value={youtubeUrl}
            onChange={(e) => setYoutubeUrl(e.target.value)}
          />
        </div>
      </Bloco>

      <Bloco largo>
        <EditorDeCifra
          id="cifra-texto"
          cifra={cifraTexto}
          aoMudarCifra={setCifraTexto}
          tomOriginal={tomOriginal}
          aoMudarTom={setTomOriginal}
          textos={{ titulo, autorLetra, autorMelodia }}
          aoMudarTextos={(t) => {
            setTitulo(t.titulo);
            setAutorLetra(t.autorLetra);
            setAutorMelodia(t.autorMelodia);
          }}
        />
      </Bloco>

      <div className="fixed inset-x-0 bottom-[var(--altura-abas)] z-30 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-background/85">
        <div className="mx-auto max-w-2xl space-y-2 px-4 py-3">
          <Aviso mensagem={mensagem} aoFechar={() => setMensagem(null)} />
          <div className="flex gap-2">
            {aoCancelar ? (
              <Button type="button" variant="ghost" size="lg" onClick={aoCancelar}>
                {editando ? "Cancelar" : "Voltar"}
              </Button>
            ) : (
              <Button asChild variant="ghost" size="lg">
                <Link href="/musicas">{editando ? "Cancelar" : "Voltar"}</Link>
              </Button>
            )}
            <Button type="submit" size="lg" className="flex-1" disabled={salvando}>
              {salvando ? (
                <>
                  <Loader2 className="animate-spin" />
                  Salvando...
                </>
              ) : editando ? (
                "Salvar"
              ) : (
                "Cadastrar música"
              )}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}

/**
 * Um bloco do formulário, na coluna do formulário. `largo`: no computador largo sai da coluna (a cifra,
 * para ficar ao lado da prévia); a página dá a largura (`max-w-2xl xl:max-w-6xl`).
 */
function Bloco({ titulo, largo = false, children }: { titulo?: string; largo?: boolean; children: ReactNode }) {
  return (
    <section
      className={cn("mx-auto w-full max-w-2xl space-y-3 rounded-2xl border bg-card p-4", largo && "xl:max-w-none")}
    >
      {titulo && <h2 className="font-serif text-base font-semibold">{titulo}</h2>}
      {children}
    </section>
  );
}

const botaoDoArquivo =
  "inline-flex h-9 items-center gap-1.5 rounded-lg border bg-background px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [&_svg]:h-3.5 [&_svg]:w-3.5";

/** Um PDF da música: o que há (ver, trocar, remover) ou enviar um. Nada muda até salvar. */
function ArquivoPdf({
  rotulo,
  atual,
  estado,
  aoMudar,
  aoErro,
}: {
  rotulo: string;
  atual: string | null;
  estado: EstadoDoPdf;
  aoMudar: (e: EstadoDoPdf) => void;
  aoErro: (texto: string) => void;
}) {
  const campo = useRef<HTMLInputElement>(null);
  const escolher = () => campo.current?.click();
  const situacao = estado.arquivo
    ? `${estado.arquivo.name} · vai ao salvar`
    : estado.remover
      ? "Será removido ao salvar"
      : atual
        ? "Enviado"
        : "Nenhum arquivo";

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="min-w-0 flex-1 basis-40">
        <p className="text-sm font-medium">{rotulo}</p>
        <p className={cn("truncate text-xs", estado.remover ? "text-destructive" : "text-muted-foreground")}>
          {situacao}
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {estado.arquivo || estado.remover ? (
          <button
            type="button"
            className={botaoDoArquivo}
            onClick={() => {
              aoMudar({ arquivo: null, remover: false });
              if (campo.current) campo.current.value = "";
            }}
          >
            <Undo2 />
            Desfazer
          </button>
        ) : atual ? (
          <>
            <a href={atual} target="_blank" rel="noopener noreferrer" className={botaoDoArquivo}>
              <Eye />
              Ver
            </a>
            <button type="button" className={botaoDoArquivo} onClick={escolher}>
              Trocar
            </button>
            <button
              type="button"
              className={cn(botaoDoArquivo, "text-destructive hover:text-destructive")}
              onClick={() => aoMudar({ arquivo: null, remover: true })}
            >
              Remover
            </button>
          </>
        ) : (
          <button type="button" className={botaoDoArquivo} onClick={escolher}>
            <FileUp />
            Enviar PDF
          </button>
        )}
      </div>
      <input
        ref={campo}
        type="file"
        accept="application/pdf"
        className="hidden"
        aria-label={rotulo}
        onChange={(e) => {
          const arquivo = e.target.files?.[0] ?? null;
          if (arquivo && arquivo.type !== "application/pdf") {
            aoErro("Apenas arquivos PDF são aceitos.");
            e.target.value = "";
            return;
          }
          if (arquivo) aoMudar({ arquivo, remover: false });
        }}
      />
    </div>
  );
}
