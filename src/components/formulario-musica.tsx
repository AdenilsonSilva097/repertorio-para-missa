"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Eye, FileUp, Loader2, Plus, Undo2 } from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { Aviso, type Mensagem } from "@/components/aviso";
import { cifraParaEditar, EditorDeCifra, prepararCifraParaSalvar } from "@/components/editor-cifra";
import { FontesDaMusica, type NotaDaFonte } from "@/components/fontes-musica";
import { QuandoCantar, type AcoesDoQuandoCantar } from "@/components/quando-cantar";
import { useMomentosDaParoquia } from "@/components/use-momentos-paroquia";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LIMITE_DA_OBSERVACAO } from "@/components/observacao";
import { VersiculoDaMusica, type AcoesDoVersiculoDaMusica } from "@/components/versiculo-da-musica";
import { nomeCurto } from "@/lib/catalogo";
import { evitarEnterQueSalva } from "@/lib/formulario";
import { lerFontes, type Fonte } from "@/lib/fontes";
import {
  aplicarFonte,
  indicacaoVazia,
  lerIndicacoes,
  ordinal,
  oQueFalta,
  paraGravar,
  situacaoDaFonte,
  type Indicacao,
} from "@/lib/indicacoes";
import type { MissaDoCadastro } from "@/lib/missas";
import { removeStorageFileByUrl } from "@/lib/storage";
import { cn } from "@/lib/utils";
import { MOMENTO_DA_ACLAMACAO } from "@/lib/versiculos";

/** A música como o formulário de edição a recebe (com o texto da cifra digitada). */
export type MusicaDoFormulario = {
  id: string;
  titulo: string;
  autor_letra: string | null;
  autor_melodia: string | null;
  /** Quando cantar (lib/indicacoes.ts). */
  indicacoes: unknown;
  youtube_url: string | null;
  cifra_pdf_url: string | null;
  partitura_pdf_url: string | null;
  fontes: unknown;
  cifra_chordpro: string | null;
  tom_original: string | null;
  /** A orientação de uso (migração 015). */
  observacao: string | null;
  /** Na Aclamação, a letra é só o refrão e o versículo vem de cada missa (migração 020). */
  versiculo_da_missa?: boolean;
};

export const COLUNAS_DO_FORMULARIO =
  "id, titulo, autor_letra, autor_melodia, indicacoes, youtube_url, cifra_pdf_url, partitura_pdf_url, fontes, cifra_chordpro, tom_original, observacao, versiculo_da_missa";

/** As indicações da música (ao menos uma, para o formulário ter onde marcar). */
function indicacoesDe(musica: MusicaDoFormulario | null): Indicacao[] {
  const lidas = lerIndicacoes(musica?.indicacoes);
  return lidas.length > 0 ? lidas : [indicacaoVazia()];
}

/** Um PDF da música (cifra ou partitura): ver, trocar, remover ou enviar; tudo vale ao salvar. */
type EstadoDoPdf = { arquivo: File | null; remover: boolean };

/**
 * O formulário da música, o mesmo para "Nova" e para editar (`musica`). Em blocos: a música, quando
 * cantar, de onde vem, os arquivos e a letra ou a cifra digitada; "Salvar" fica fixo embaixo.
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
  const [indicacoes, setIndicacoes] = useState<Indicacao[]>(() => indicacoesDe(musica));
  const [observacao, setObservacao] = useState(musica?.observacao ?? "");
  // Sem observação, só o "+ Observação": o campo vazio pesava mais que as indicações e o "+ Também".
  const [observacaoAberta, setObservacaoAberta] = useState(Boolean(musica?.observacao));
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
  // "O versículo muda com a missa" (020): na música nova, já marcado (quase todo Aleluia serve a todas as missas).
  const [versiculoDaMissa, setVersiculoDaMissa] = useState(musica ? Boolean(musica.versiculo_da_missa) : true);
  const versiculoDaMusica = useRef<AcoesDoVersiculoDaMusica>(null);
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState<Mensagem | null>(null);
  // Muda a cada "Nova" salva: os campos de arquivo voltam vazios.
  const [rodada, setRodada] = useState(0);
  const quandoCantar = useRef<AcoesDoQuandoCantar>(null);

  // A opção do versículo só aparece (e só vale) quando alguma indicação tem a Aclamação.
  const temAclamacao = indicacoes.some((i) => i.momentos.includes(MOMENTO_DA_ACLAMACAO));
  const comVersiculoDaMissa = temAclamacao && versiculoDaMissa;

  const chaveDaMissa = (id: string) => missas.find((m) => m.id === id)?.chave ?? null;
  const missaDaChave = (chave: string) => missas.find((m) => m.chave === chave) ?? null;

  function mudarIndicacoes(novas: Indicacao[]) {
    setIndicacoes(novas);
    setAvisoFonte(null);
  }

  /* Fonte nova: entra na lista; amplia a ficha que já está numa indicação ou, se ainda não foi escolhido
     onde a música vale, preenche pelo livro. */
  function adicionarFonte(fonte: Fonte) {
    setFontes((atuais) => [...atuais, fonte]);
    const r = aplicarFonte(indicacoes, fonte, missaDaChave, chaveDaMissa);
    if (r) setIndicacoes(r.indicacoes);
    setAvisoFonte(r?.aviso ?? null);
  }

  /* O que cada fonte faz em "Quando cantar": amplia uma ficha (até onde, a linha da indicação diz, com o
     livro) ou, sem ficha numa indicação, nada. */
  const notasDasFontes: (NotaDaFonte | null)[] = fontes.map((f) => {
    const s = situacaoDaFonte(f, indicacoes, chaveDaMissa);
    if (s.tipo === "junto" && s.extras.length > 0) {
      const ficha = missas.find((m) => m.id === s.ficha)?.nome ?? "";
      const qual = indicacoes.length > 1 ? ` (${ordinal(s.indice)} indicação)` : "";
      return { tipo: "amplia", texto: `Amplia a ficha ${ficha}${qual}.` };
    }
    if (s.tipo === "solta") {
      const nome = missaDaChave(s.celebracoes[0])?.nome ?? nomeCurto(s.celebracoes[0]);
      return {
        tipo: "alerta",
        texto: `Sozinha, não muda a montagem: para valer, ponha ${nome} nas missas de uma indicação.`,
      };
    }
    return null;
  });

  function limpar() {
    setTitulo("");
    setAutorLetra("");
    setAutorMelodia("");
    setIndicacoes([indicacaoVazia()]);
    setObservacao("");
    setObservacaoAberta(false);
    setAvisoFonte(null);
    setFontes([]);
    setYoutubeUrl("");
    setCifraPdf({ arquivo: null, remover: false });
    setPartituraPdf({ arquivo: null, remover: false });
    setCifraTexto("");
    setTomOriginal("");
    setVersiculoDaMissa(true);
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
    if (!titulo.trim()) {
      setMensagem({ tipo: "erro", texto: "Preencha o título." });
      return;
    }
    // Falta algo numa indicação: ela abre, com a frase embaixo do campo que falta.
    const falta = indicacoes.findIndex((ind) => oQueFalta(ind));
    if (falta >= 0) {
      quandoCantar.current?.mostrarOQueFalta(falta);
      return;
    }

    setSalvando(true);
    const enviados: { url: string; bucket: string }[] = [];
    try {
      // O versículo separado da letra vai antes da música: se falhar, a letra ainda o tem (nada se perde).
      const doVersiculo = comVersiculoDaMissa ? await versiculoDaMusica.current?.antesDeSalvar() : null;
      if (doVersiculo) {
        setMensagem({ tipo: "erro", texto: doVersiculo });
        return;
      }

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

      // As colunas de antes (momentos, abrangência, missa...) o banco calcula a partir das indicações.
      const dados = {
        titulo: titulo.trim(),
        autor_letra: autorLetra.trim() || null,
        autor_melodia: autorMelodia.trim() || null,
        indicacoes: indicacoes.map(paraGravar),
        observacao: observacao.trim() || null,
        versiculo_da_missa: comVersiculoDaMissa,
        youtube_url: youtubeUrl.trim() || null,
        fontes,
        ...pdfs,
        ...prepararCifraParaSalvar(cifraTexto, tomOriginal, cifraGuardada ?? undefined),
      };

      // A nova volta com o id (para os acordes do versículo, depois).
      const { data: gravada, error } = editando
        ? { data: null, error: (await supabase.from("musicas").update(dados).eq("id", musica.id)).error }
        : await supabase.from("musicas").insert(dados).select("id").single();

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
      // A música nova já tem o id: os acordes do versículo separado da letra.
      const depois =
        comVersiculoDaMissa && gravada
          ? await versiculoDaMusica.current?.depoisDeSalvar((gravada as { id: string }).id)
          : null;
      limpar();
      setMensagem(
        depois
          ? { tipo: "alerta", texto: depois }
          : { tipo: "sucesso", texto: `"${dados.titulo}" cadastrada. Dá para cadastrar a próxima.` }
      );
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
        <QuandoCantar
          ref={quandoCantar}
          indicacoes={indicacoes}
          aoMudar={mudarIndicacoes}
          missas={missas}
          fontes={fontes}
          daParoquia={daParoquia}
          aoCriarMomento={criarMomento}
        />
        {/* A observação completa o "Quando cantar": o que os momentos e as missas não dizem. Só o que muda
            a escolha, porque no Montar ela pede confirmação antes de escolher a música. Poucas músicas têm:
            sem ela, o botão "+ Observação" (com borda, como o "+ Também em outro momento"), que abre o campo. */}
        {!observacaoAberta ? (
          <Button type="button" variant="outline" size="lg" className="w-full px-4" onClick={() => setObservacaoAberta(true)}>
            <Plus />
            Observação
          </Button>
        ) : (
          <div className="space-y-2 border-t pt-3">
            <Label htmlFor="observacao">Observação</Label>
            <Textarea
              id="observacao"
              // Aberta pelo botão (a música não tinha observação), o cursor já vai para o campo.
              autoFocus={!musica?.observacao}
              rows={3}
              maxLength={LIMITE_DA_OBSERVACAO}
              placeholder="Ex.: pode ser usada até o dia 16 de dezembro, quando se encerra a primeira dimensão do Advento."
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              aria-describedby="observacao-dica"
              className="min-h-[76px] resize-y"
            />
            <div className="flex items-start justify-between gap-3">
              <p id="observacao-dica" className="text-xs text-muted-foreground">
                Só o que muda a escolha da música. Aparece na página dela e, no Montar, antes de escolher.
              </p>
              <span
                className={cn(
                  "shrink-0 text-xs tabular-nums text-muted-foreground",
                  observacao.length >= LIMITE_DA_OBSERVACAO - 50 && "font-semibold text-dourado-texto"
                )}
              >
                {observacao.length}/{LIMITE_DA_OBSERVACAO}
              </span>
            </div>
          </div>
        )}
      </Bloco>

      <Bloco>
        <FontesDaMusica
          fontes={fontes}
          notas={notasDasFontes}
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
        {/* Na Aclamação: o versículo de cada missa, que não fica na letra (020). */}
        {temAclamacao && (
          <VersiculoDaMusica
            key={`versiculo-${rodada}`}
            ref={versiculoDaMusica}
            musicaId={musica?.id ?? null}
            titulo={titulo}
            missas={missas}
            ligado={versiculoDaMissa}
            aoLigar={setVersiculoDaMissa}
            textoDaLetra={cifraTexto}
            aoMudarTextoDaLetra={setCifraTexto}
          />
        )}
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
