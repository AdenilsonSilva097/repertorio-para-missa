"use client";

import { useEffect, useRef, useState } from "react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { useAuth } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Music, Upload, Loader2 } from "lucide-react";
import { TEMPOS_LITURGICOS } from "@/lib/constants";
import { removeStorageFileByUrl } from "@/lib/storage";
import { EditorDeCifra, prepararCifraParaSalvar } from "@/components/editor-cifra";
import { FontesDaMusica } from "@/components/fontes-musica";
import { ItensDasMissas } from "@/components/itens-missas";
import { SemanasIndicadas } from "@/components/semanas-indicadas";
import { SeletorDeMomentos } from "@/components/seletor-momentos";
import { useMomentosDaParoquia } from "@/components/use-momentos-paroquia";
import { evitarEnterQueSalva } from "@/lib/formulario";
import { COLUNAS_MISSA, type MissaDoCadastro } from "@/lib/missas";
import { aplicarIndicacao, indicacaoDaFonte, textoIndicada, type Fonte } from "@/lib/fontes";

type Missa = MissaDoCadastro;

export default function CadastroMusicaPage() {
  const supabase = createSupabaseBrowser();
  const { isEditor } = useAuth();
  const { daParoquia, criar: criarMomento } = useMomentosDaParoquia();
  const [missas, setMissas] = useState<Missa[]>([]);
  const [loading, setLoading] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: "sucesso" | "erro"; texto: string } | null>(null);

  // Form state
  const [abrangencia, setAbrangencia] = useState<"todas" | "tempo_liturgico" | "data_especifica">("data_especifica");
  const [tempoLiturgico, setTempoLiturgico] = useState("");
  const [missaId, setMissaId] = useState("");
  const [titulo, setTitulo] = useState("");
  const [autorLetra, setAutorLetra] = useState("");
  const [autorMelodia, setAutorMelodia] = useState("");
  const [momentos, setMomentos] = useState<string[]>([]);
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [cifraFile, setCifraFile] = useState<File | null>(null);
  const [partituraFile, setPartituraFile] = useState<File | null>(null);
  const [cifraTexto, setCifraTexto] = useState("");
  const [tomOriginal, setTomOriginal] = useState("");
  const [fontes, setFontes] = useState<Fonte[]>([]);
  const [semanaDe, setSemanaDe] = useState<number | null>(null);
  const [semanaAte, setSemanaAte] = useState<number | null>(null);
  const [avisoFonte, setAvisoFonte] = useState<string | null>(null);

  const cifraInputRef = useRef<HTMLInputElement>(null);
  const partituraInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    async function fetchMissas() {
      const { data, error } = await supabase
        .from("missas")
        .select(COLUNAS_MISSA)
        .order("ordem", { ascending: true });

      if (error) {
        setMensagem({ tipo: "erro", texto: `Erro ao carregar missas: ${error.message}` });
      } else if (data) {
        setMissas(data);
      }
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchMissas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function resetForm() {
    setAbrangencia("data_especifica");
    setTempoLiturgico("");
    setMissaId("");
    setTitulo("");
    setAutorLetra("");
    setAutorMelodia("");
    setMomentos([]);
    setYoutubeUrl("");
    setCifraFile(null);
    setPartituraFile(null);
    setCifraTexto("");
    setTomOriginal("");
    setFontes([]);
    setSemanaDe(null);
    setSemanaAte(null);
    setAvisoFonte(null);
    if (cifraInputRef.current) cifraInputRef.current.value = "";
    if (partituraInputRef.current) partituraInputRef.current.value = "";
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
    setAvisoFonte(`Abrangência preenchida pela fonte: ${onde}.`);
  }

  async function uploadPdf(file: File, bucket: string, path: string): Promise<string | null> {
    const { error } = await supabase.storage.from(bucket).upload(path, file, {
      contentType: "application/pdf",
      upsert: false,
    });
    if (error) {
      console.error(`Erro ao fazer upload para ${bucket}:`, error.message);
      return null;
    }
    const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(path);
    return urlData.publicUrl;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMensagem(null);

    if (!titulo.trim() || momentos.length === 0) {
      setMensagem({ tipo: "erro", texto: "Preencha os campos obrigatórios: Título e Momentos." });
      return;
    }

    if (abrangencia === "data_especifica" && !missaId) {
      setMensagem({ tipo: "erro", texto: "Selecione a missa para abrangência 'Missa específica'." });
      return;
    }

    if (abrangencia === "tempo_liturgico" && !tempoLiturgico) {
      setMensagem({ tipo: "erro", texto: "Selecione o tempo litúrgico." });
      return;
    }

    setLoading(true);

    try {
      const timestamp = Date.now();
      let cifraUrl: string | null = null;
      let partituraUrl: string | null = null;

      if (cifraFile) {
        const safeName = cifraFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        cifraUrl = await uploadPdf(cifraFile, "cifras", `${timestamp}_${safeName}`);
        if (!cifraUrl) {
          setMensagem({ tipo: "erro", texto: "Falha ao enviar o PDF da cifra." });
          setLoading(false);
          return;
        }
      }

      if (partituraFile) {
        const safeName = partituraFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        partituraUrl = await uploadPdf(partituraFile, "partituras", `${timestamp}_${safeName}`);
        if (!partituraUrl) {
          setMensagem({ tipo: "erro", texto: "Falha ao enviar o PDF da partitura." });
          setLoading(false);
          return;
        }
      }

      const comSemanas = abrangencia === "tempo_liturgico" && semanaDe != null && semanaAte != null;
      const { error } = await supabase.from("musicas").insert({
        abrangencia,
        missa_id: abrangencia === "data_especifica" ? missaId : null,
        tempo_liturgico: abrangencia === "tempo_liturgico" ? tempoLiturgico : null,
        semana_de: comSemanas ? semanaDe : null,
        semana_ate: comSemanas ? semanaAte : null,
        titulo: titulo.trim(),
        autor_letra: autorLetra.trim() || null,
        autor_melodia: autorMelodia.trim() || null,
        momentos,
        youtube_url: youtubeUrl.trim() || null,
        cifra_pdf_url: cifraUrl,
        partitura_pdf_url: partituraUrl,
        ...prepararCifraParaSalvar(cifraTexto, tomOriginal),
        fontes,
      });

      if (error) {
        // Insert falhou: remove os PDFs recém-enviados para não deixar órfãos.
        await removeStorageFileByUrl(supabase, cifraUrl, "cifras");
        await removeStorageFileByUrl(supabase, partituraUrl, "partituras");
        setMensagem({ tipo: "erro", texto: `Erro ao salvar: ${error.message}` });
      } else {
        setMensagem({ tipo: "sucesso", texto: "Música cadastrada com sucesso!" });
        resetForm();
      }
    } catch {
      setMensagem({ tipo: "erro", texto: "Erro inesperado. Tente novamente." });
    } finally {
      setLoading(false);
    }
  }

  function handleFileChange(
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (f: File | null) => void
  ) {
    const file = e.target.files?.[0] ?? null;
    if (file && file.type !== "application/pdf") {
      setMensagem({ tipo: "erro", texto: "Apenas arquivos PDF são aceitos." });
      e.target.value = "";
      return;
    }
    setter(file);
  }

  if (!isEditor) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-muted-foreground">
        Você não tem permissão para acessar esta página.
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-lg px-4 py-8">
        {/* Header */}
        <div className="mb-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
            <Music className="h-6 w-6 text-primary" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Cadastro de Música</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Adicione uma nova música ao repertório da missa
          </p>
        </div>

        {/* Mensagem de feedback */}
        {mensagem && (
          <div
            className={`mb-6 rounded-md p-3 text-sm ${
              mensagem.tipo === "sucesso"
                ? "bg-green-50 text-green-800 border border-green-200 dark:bg-green-950/40 dark:text-green-300 dark:border-green-800"
                : "bg-red-50 text-red-800 border border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800"
            }`}
          >
            {mensagem.texto}
          </div>
        )}

        {/* Formulário */}
        <form onSubmit={handleSubmit} onKeyDown={evitarEnterQueSalva} className="space-y-5">
          {/* Abrangência */}
          <div className="space-y-2">
            <Label htmlFor="abrangencia">
              Abrangência <span className="text-destructive">*</span>
            </Label>
            <Select value={abrangencia} onValueChange={(v) => {
              setAbrangencia(v as "todas" | "tempo_liturgico" | "data_especifica");
              setMissaId("");
              setTempoLiturgico("");
              setSemanaDe(null);
              setSemanaAte(null);
              setAvisoFonte(null);
            }}>
              <SelectTrigger id="abrangencia">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas as missas</SelectItem>
                <SelectItem value="tempo_liturgico">Tempo litúrgico</SelectItem>
                <SelectItem value="data_especifica">Missa específica</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Tempo Litúrgico (se abrangência = tempo_liturgico) */}
          {abrangencia === "tempo_liturgico" && (
            <div className="space-y-2">
              <Label htmlFor="tempo-liturgico">
                Tempo Litúrgico <span className="text-destructive">*</span>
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
                  <SelectValue placeholder="Selecione o tempo..." />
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

          {/* Semanas mais indicadas (se o tempo tem semanas) */}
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

          {/* Missa (se abrangência = data_especifica) */}
          {abrangencia === "data_especifica" && (
            <div className="space-y-2">
              <Label htmlFor="missa">
                Missa <span className="text-destructive">*</span>
              </Label>
              <Select value={missaId} onValueChange={setMissaId}>
                <SelectTrigger id="missa">
                  <SelectValue placeholder="Selecione a missa..." />
                </SelectTrigger>
                <SelectContent>
                  <ItensDasMissas missas={missas} />
                </SelectContent>
              </Select>
            </div>
          )}

          {/* De onde vem (fontes) */}
          <div className="space-y-2">
            <FontesDaMusica
              fontes={fontes}
              missas={missas}
              aoAdicionar={adicionarFonte}
              aoRemover={(i) => {
                setFontes((atuais) => atuais.filter((_, j) => j !== i));
                setAvisoFonte(null);
              }}
            />
            {avisoFonte && (
              <p className="text-xs text-green-700 dark:text-green-400">{avisoFonte}</p>
            )}
          </div>

          {/* Título */}
          <div className="space-y-2">
            <Label htmlFor="titulo">
              Título da Música <span className="text-destructive">*</span>
            </Label>
            <Input
              id="titulo"
              placeholder="Ex: Acolhe, Senhor"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
            />
          </div>

          {/* Autor da Letra */}
          <div className="space-y-2">
            <Label htmlFor="autor-letra">Autor da Letra</Label>
            <Input
              id="autor-letra"
              placeholder="Ex: Pe. José Weber"
              value={autorLetra}
              onChange={(e) => setAutorLetra(e.target.value)}
            />
          </div>

          {/* Autor da Melodia */}
          <div className="space-y-2">
            <Label htmlFor="autor-melodia">Autor da Melodia</Label>
            <Input
              id="autor-melodia"
              placeholder="Ex: Pe. José Weber"
              value={autorMelodia}
              onChange={(e) => setAutorMelodia(e.target.value)}
            />
          </div>

          {/* Momentos da Missa (um ou mais) */}
          <SeletorDeMomentos
            id="momentos"
            rotulo={
              <>
                Momentos da Missa <span className="text-destructive">*</span>
              </>
            }
            valor={momentos}
            aoMudar={setMomentos}
            daParoquia={daParoquia}
            aoCriar={criarMomento}
          />

          {/* YouTube URL */}
          <div className="space-y-2">
            <Label htmlFor="youtube">Link do YouTube</Label>
            <Input
              id="youtube"
              type="url"
              placeholder="https://www.youtube.com/watch?v=..."
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
            />
          </div>

          {/* Upload Cifra */}
          <div className="space-y-2">
            <Label>Cifra (PDF)</Label>
            <label
              className="flex cursor-pointer items-center gap-3 rounded-md border border-dashed border-input p-4 transition-colors hover:border-primary hover:bg-accent/50"
            >
              <Upload className="h-5 w-5 shrink-0 text-muted-foreground" />
              <span className="truncate text-sm text-muted-foreground">
                {cifraFile ? cifraFile.name : "Clique para selecionar o PDF da cifra"}
              </span>
              <input
                ref={cifraInputRef}
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={(e) => handleFileChange(e, setCifraFile)}
              />
            </label>
          </div>

          {/* Cifra em texto (muda de tom) */}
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

          {/* Upload Partitura */}
          <div className="space-y-2">
            <Label>Partitura (PDF)</Label>
            <label
              className="flex cursor-pointer items-center gap-3 rounded-md border border-dashed border-input p-4 transition-colors hover:border-primary hover:bg-accent/50"
            >
              <Upload className="h-5 w-5 shrink-0 text-muted-foreground" />
              <span className="truncate text-sm text-muted-foreground">
                {partituraFile ? partituraFile.name : "Clique para selecionar o PDF da partitura"}
              </span>
              <input
                ref={partituraInputRef}
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={(e) => handleFileChange(e, setPartituraFile)}
              />
            </label>
          </div>

          {/* Submit */}
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? (
              <>
                <Loader2 className="animate-spin" />
                Salvando...
              </>
            ) : (
              "Cadastrar Música"
            )}
          </Button>
        </form>
      </div>
    </main>
  );
}
