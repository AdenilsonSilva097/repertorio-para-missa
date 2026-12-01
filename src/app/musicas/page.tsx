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
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Pencil, Trash2, Loader2, Search, Save, X, Eye, FileX, SlidersHorizontal, Music2 } from "lucide-react";
import Link from "next/link";
import { TEMPOS_LITURGICOS } from "@/lib/constants";
import { removeStorageFileByUrl } from "@/lib/storage";
import { cifraParaEditar, EditorDeCifra, prepararCifraParaSalvar } from "@/components/editor-cifra";
import { FontesDaMusica } from "@/components/fontes-musica";
import { ItensDasMissas } from "@/components/itens-missas";
import { SemanasIndicadas } from "@/components/semanas-indicadas";
import { SeletorDeMomentos } from "@/components/seletor-momentos";
import { useMomentosDaParoquia } from "@/components/use-momentos-paroquia";
import { COLUNAS_MISSA, rotuloDaMissa, type MissaDoCadastro } from "@/lib/missas";
import { MOMENTOS_DA_MISSA, rotuloDoMomento, valorDaParoquia } from "@/lib/momentos";
import {
  aplicarIndicacao,
  indicacaoDaFonte,
  LIVROS,
  lerFontes,
  rotuloDaFonte,
  textoIndicada,
  type Fonte,
} from "@/lib/fontes";

type Missa = MissaDoCadastro;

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
  tom_original: string | null;
  missas: { nome: string; tempos: string[] } | null;
};

export default function EditarMusicasPage() {
  const supabase = createSupabaseBrowser();
  const { isEditor } = useAuth();
  const { daParoquia, criar: criarMomento } = useMomentosDaParoquia();
  const [missas, setMissas] = useState<Missa[]>([]);
  const [musicas, setMusicas] = useState<Musica[]>([]);
  const [filtroData, setFiltroData] = useState("");
  const [filtroBusca, setFiltroBusca] = useState("");
  const [filtroAbrangencia, setFiltroAbrangencia] = useState("");
  const [filtroMomento, setFiltroMomento] = useState("");
  const [filtroFonte, setFiltroFonte] = useState("");
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [loading, setLoading] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: "sucesso" | "erro"; texto: string } | null>(null);

  // Edit state
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    titulo: "",
    autor_letra: "",
    autor_melodia: "",
    momentos: [] as string[],
    youtube_url: "",
    abrangencia: "data_especifica" as "todas" | "tempo_liturgico" | "data_especifica",
    tempo_liturgico: "",
    missa_id: "",
    semana_de: null as number | null,
    semana_ate: null as number | null,
    fontes: [] as Fonte[],
    cifra: "",
    tom_original: "",
  });
  // A cifra em texto só é lida ao abrir a edição (a lista não traz o texto inteiro). Enquanto não foi
  // lida, salvar não mexe nela (senão o texto vazio do formulário apagaria a cifra guardada).
  const [carregandoCifra, setCarregandoCifra] = useState(false);
  const [cifraCarregada, setCifraCarregada] = useState(true);
  // A cifra como está no banco e como foi aberta (acordes em cima da letra): sem mexer, salva como estava.
  const [cifraGuardada, setCifraGuardada] = useState<{ guardada: string | null; aberta: string } | null>(
    null
  );
  const [avisoFonte, setAvisoFonte] = useState<string | null>(null);
  const [editCifraFile, setEditCifraFile] = useState<File | null>(null);
  const [editPartituraFile, setEditPartituraFile] = useState<File | null>(null);
  const [removeCifra, setRemoveCifra] = useState(false);
  const [removePartitura, setRemovePartitura] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const cifraInputRef = useRef<HTMLInputElement>(null);
  const partituraInputRef = useRef<HTMLInputElement>(null);
  const edicaoAtual = useRef<string | null>(null);

  useEffect(() => {
    supabase
      .from("missas")
      .select(COLUNAS_MISSA)
      .order("ordem", { ascending: true })
      .then(({ data, error }) => {
        if (error) {
          setMensagem({ tipo: "erro", texto: `Erro ao carregar missas: ${error.message}` });
          return;
        }
        if (data) setMissas(data);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect
  }, []);

  async function fetchMusicas() {
    setLoading(true);
    const { data, error } = await supabase
      .from("musicas")
      .select("id, titulo, autor_letra, autor_melodia, momentos, youtube_url, cifra_pdf_url, partitura_pdf_url, missa_id, abrangencia, tempo_liturgico, semana_de, semana_ate, fontes, tem_cifra, tom_original, missas(nome, tempos)")
      .order("titulo", { ascending: true });
    if (error) {
      setMensagem({ tipo: "erro", texto: `Erro ao carregar músicas: ${error.message}` });
    } else if (data) {
      setMusicas(data as unknown as Musica[]);
    }
    setLoading(false);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchMusicas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function startEdit(musica: Musica) {
    setEditandoId(musica.id);
    setEditForm({
      titulo: musica.titulo,
      autor_letra: musica.autor_letra || "",
      autor_melodia: musica.autor_melodia || "",
      momentos: musica.momentos,
      youtube_url: musica.youtube_url || "",
      abrangencia: musica.abrangencia,
      tempo_liturgico: musica.tempo_liturgico || "",
      missa_id: musica.missa_id || "",
      semana_de: musica.semana_de,
      semana_ate: musica.semana_ate,
      fontes: lerFontes(musica.fontes),
      cifra: "",
      tom_original: musica.tom_original || "",
    });
    setAvisoFonte(null);
    setEditCifraFile(null);
    setEditPartituraFile(null);
    setRemoveCifra(false);
    setRemovePartitura(false);
    if (cifraInputRef.current) cifraInputRef.current.value = "";
    if (partituraInputRef.current) partituraInputRef.current.value = "";
    setMensagem(null);

    edicaoAtual.current = musica.id;
    setCifraGuardada(null);
    setCifraCarregada(!musica.tem_cifra);
    if (!musica.tem_cifra) {
      setCarregandoCifra(false);
      return;
    }
    setCarregandoCifra(true);
    const { data, error } = await supabase
      .from("musicas")
      .select("cifra_chordpro")
      .eq("id", musica.id)
      .single();
    // Outra música foi aberta para edição enquanto esta carregava.
    if (edicaoAtual.current !== musica.id) return;
    setCarregandoCifra(false);
    if (error) {
      setMensagem({ tipo: "erro", texto: `Erro ao carregar a cifra em texto: ${error.message}` });
      return;
    }
    // Para editar, a cifra volta para o formato dos sites (acordes em cima da letra).
    const guardada = data?.cifra_chordpro ?? null;
    const aberta = cifraParaEditar(guardada);
    setEditForm((f) => ({ ...f, cifra: aberta }));
    setCifraGuardada({ guardada, aberta });
    setCifraCarregada(true);
  }

  /* Fonte nova: entra na lista e, se a abrangência ainda não foi escolhida, preenche pelo livro. */
  function adicionarFonte(fonte: Fonte) {
    const novo = aplicarIndicacao(
      {
        abrangencia: editForm.abrangencia,
        tempo_liturgico: editForm.tempo_liturgico,
        missa_id: editForm.missa_id,
        semana_de: editForm.semana_de,
        semana_ate: editForm.semana_ate,
      },
      indicacaoDaFonte(fonte),
      (chave) => missas.find((m) => m.chave === chave)?.id ?? null
    );
    setEditForm((f) => ({ ...f, ...(novo ?? {}), fontes: [...f.fontes, fonte] }));
    if (!novo) {
      setAvisoFonte(null);
      return;
    }
    const onde =
      novo.abrangencia === "tempo_liturgico"
        ? [novo.tempo_liturgico, textoIndicada(novo.tempo_liturgico, novo.semana_de, novo.semana_ate)]
            .filter(Boolean)
            .join(", ")
        : missas.find((m) => m.id === novo.missa_id)?.nome;
    setAvisoFonte(`Abrangência preenchida pela fonte: ${onde}.`);
  }

  function cancelEdit() {
    edicaoAtual.current = null;
    setEditandoId(null);
    setEditCifraFile(null);
    setEditPartituraFile(null);
    setRemoveCifra(false);
    setRemovePartitura(false);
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

  async function handleSave(musicaId: string) {
    setMensagem(null);
    if (editForm.momentos.length === 0) {
      setMensagem({ tipo: "erro", texto: "Marque ao menos um momento da missa." });
      return;
    }
    setSaving(true);

    try {
      const comSemanas =
        editForm.abrangencia === "tempo_liturgico" &&
        editForm.semana_de != null &&
        editForm.semana_ate != null;
      const updates: Record<string, string | number | null | string[] | Fonte[]> = {
        titulo: editForm.titulo.trim(),
        autor_letra: editForm.autor_letra.trim() || null,
        autor_melodia: editForm.autor_melodia.trim() || null,
        momentos: editForm.momentos,
        youtube_url: editForm.youtube_url.trim() || null,
        abrangencia: editForm.abrangencia,
        missa_id: editForm.abrangencia === "data_especifica" ? editForm.missa_id : null,
        tempo_liturgico: editForm.abrangencia === "tempo_liturgico" ? editForm.tempo_liturgico : null,
        semana_de: comSemanas ? editForm.semana_de : null,
        semana_ate: comSemanas ? editForm.semana_ate : null,
        fontes: editForm.fontes,
        ...(cifraCarregada
          ? prepararCifraParaSalvar(editForm.cifra, editForm.tom_original, cifraGuardada ?? undefined)
          : {}),
      };

      const timestamp = Date.now();
      const atual = musicas.find((m) => m.id === musicaId);
      // PDFs antigos que serão substituídos/removidos (apagar após salvar).
      const cifraOrfa = removeCifra || editCifraFile ? atual?.cifra_pdf_url ?? null : null;
      const partituraOrfa = removePartitura || editPartituraFile ? atual?.partitura_pdf_url ?? null : null;

      if (removeCifra) {
        updates.cifra_pdf_url = null;
      } else if (editCifraFile) {
        const safeName = editCifraFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const url = await uploadPdf(editCifraFile, "cifras", `${timestamp}_${safeName}`);
        if (!url) {
          setMensagem({ tipo: "erro", texto: "Falha ao enviar o PDF da cifra." });
          setSaving(false);
          return;
        }
        updates.cifra_pdf_url = url;
      }

      if (removePartitura) {
        updates.partitura_pdf_url = null;
      } else if (editPartituraFile) {
        const safeName = editPartituraFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const url = await uploadPdf(editPartituraFile, "partituras", `${timestamp}_${safeName}`);
        if (!url) {
          setMensagem({ tipo: "erro", texto: "Falha ao enviar o PDF da partitura." });
          setSaving(false);
          return;
        }
        updates.partitura_pdf_url = url;
      }

      const { error } = await supabase.from("musicas").update(updates).eq("id", musicaId);

      if (error) {
        setMensagem({ tipo: "erro", texto: `Erro ao salvar: ${error.message}` });
      } else {
        // Update OK: remove os PDFs antigos que ficaram órfãos (best-effort).
        if (cifraOrfa && cifraOrfa !== updates.cifra_pdf_url) {
          await removeStorageFileByUrl(supabase, cifraOrfa, "cifras");
        }
        if (partituraOrfa && partituraOrfa !== updates.partitura_pdf_url) {
          await removeStorageFileByUrl(supabase, partituraOrfa, "partituras");
        }
        setMensagem({ tipo: "sucesso", texto: "Música atualizada com sucesso!" });
        setEditandoId(null);
        fetchMusicas();
      }
    } catch {
      setMensagem({ tipo: "erro", texto: "Erro inesperado. Tente novamente." });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(musica: Musica) {
    if (!confirm(`Tem certeza que deseja excluir "${musica.titulo}"?`)) return;

    setDeletingId(musica.id);
    setMensagem(null);

    const { error } = await supabase.from("musicas").delete().eq("id", musica.id);

    if (error) {
      setMensagem({ tipo: "erro", texto: `Erro ao excluir: ${error.message}` });
    } else {
      // Exclusão OK: remove os PDFs associados do Storage (best-effort).
      await removeStorageFileByUrl(supabase, musica.cifra_pdf_url, "cifras");
      await removeStorageFileByUrl(supabase, musica.partitura_pdf_url, "partituras");
      setMensagem({ tipo: "sucesso", texto: `"${musica.titulo}" excluída com sucesso.` });
      fetchMusicas();
    }
    setDeletingId(null);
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

  const musicasFiltradas = musicas.filter((m) => {
    if (filtroBusca && !m.titulo.toLowerCase().includes(filtroBusca.toLowerCase())) return false;
    if (filtroAbrangencia && m.abrangencia !== filtroAbrangencia) return false;
    if (filtroMomento && !m.momentos.includes(filtroMomento)) return false;
    if (filtroFonte && !lerFontes(m.fontes).some((f) => f.livro === filtroFonte)) return false;
    if (filtroData) {
      const missaSel = missas.find((ms) => ms.id === filtroData);
      if (m.abrangencia === "data_especifica" && m.missa_id !== filtroData) return false;
      if (
        m.abrangencia === "tempo_liturgico" &&
        (!missaSel || !m.tempo_liturgico || !missaSel.tempos.includes(m.tempo_liturgico))
      )
        return false;
    }
    return true;
  });

  const hasFilters = !!(filtroData || filtroBusca || filtroAbrangencia || filtroMomento || filtroFonte);
  const activeFilterCount = [filtroAbrangencia, filtroMomento, filtroData, filtroFonte].filter(Boolean).length;

  function clearFilters() {
    setFiltroData("");
    setFiltroBusca("");
    setFiltroAbrangencia("");
    setFiltroMomento("");
    setFiltroFonte("");
  }

  if (!isEditor) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-muted-foreground">
        Você não tem permissão para acessar esta página.
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      {/* Header */}
      <div className="mb-8 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
          <Pencil className="h-6 w-6 text-primary" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight">Editar Músicas</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Visualize, edite ou exclua músicas cadastradas
        </p>
      </div>

      {/* Mensagem */}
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

      {/* Filtros */}
      <div className="mb-6 space-y-3">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Buscar por título..."
              value={filtroBusca}
              onChange={(e) => setFiltroBusca(e.target.value)}
              className="pl-9"
            />
          </div>
          <Button
            variant={activeFilterCount > 0 ? "default" : "outline"}
            size="icon"
            className="relative shrink-0 sm:hidden"
            onClick={() => setFiltrosAbertos((v) => !v)}
            aria-label="Filtros"
          >
            <SlidersHorizontal className="h-4 w-4" />
            {activeFilterCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground">
                {activeFilterCount}
              </span>
            )}
          </Button>
        </div>

        <div className={`grid grid-cols-1 gap-2 sm:grid sm:grid-cols-4 ${filtrosAbertos ? "grid" : "hidden sm:grid"}`}>
          <Select value={filtroAbrangencia} onValueChange={setFiltroAbrangencia}>
            <SelectTrigger>
              <SelectValue placeholder="Abrangência" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todas as missas</SelectItem>
              <SelectItem value="tempo_liturgico">Tempo litúrgico</SelectItem>
              <SelectItem value="data_especifica">Missa específica</SelectItem>
            </SelectContent>
          </Select>

          <Select value={filtroMomento} onValueChange={setFiltroMomento}>
            <SelectTrigger>
              <SelectValue placeholder="Momento" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {daParoquia.length > 0 && <SelectLabel>Da missa</SelectLabel>}
                {MOMENTOS_DA_MISSA.map((m) => (
                  <SelectItem key={m} value={m}>{m}</SelectItem>
                ))}
              </SelectGroup>
              {daParoquia.length > 0 && (
                <SelectGroup>
                  <SelectLabel>Da paróquia</SelectLabel>
                  {daParoquia.map((m) => (
                    <SelectItem key={m.id} value={valorDaParoquia(m.id)}>{m.nome}</SelectItem>
                  ))}
                </SelectGroup>
              )}
            </SelectContent>
          </Select>

          <Select value={filtroData} onValueChange={setFiltroData}>
            <SelectTrigger>
              <SelectValue placeholder="Missa" />
            </SelectTrigger>
            <SelectContent>
              <ItensDasMissas missas={missas} />
            </SelectContent>
          </Select>

          <Select value={filtroFonte} onValueChange={setFiltroFonte}>
            <SelectTrigger>
              <SelectValue placeholder="Fonte" />
            </SelectTrigger>
            <SelectContent>
              {LIVROS.map((l) => (
                <SelectItem key={l.valor} value={l.valor}>
                  {l.rotulo}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">
            {musicasFiltradas.length} música{musicasFiltradas.length !== 1 ? "s" : ""} encontrada{musicasFiltradas.length !== 1 ? "s" : ""}
          </span>
          {hasFilters && (
            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={clearFilters}>
              <X className="mr-1 h-3 w-3" /> Limpar filtros
            </Button>
          )}
        </div>
      </div>

      {/* Lista */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : musicasFiltradas.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          {filtroData || filtroBusca
            ? "Nenhuma música encontrada com os filtros aplicados."
            : "Nenhuma música cadastrada ainda."}
        </div>
      ) : (
        <div className="space-y-3">
          {musicasFiltradas.map((musica) => (
            <div key={musica.id} className="rounded-lg border bg-card p-4">
              {editandoId === musica.id ? (
                /* ---- Modo edição ---- */
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label>Abrangência</Label>
                    <Select
                      value={editForm.abrangencia}
                      onValueChange={(v) => {
                        setEditForm({ ...editForm, abrangencia: v as "todas" | "tempo_liturgico" | "data_especifica", missa_id: "", tempo_liturgico: "", semana_de: null, semana_ate: null });
                        setAvisoFonte(null);
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="todas">Todas as missas</SelectItem>
                        <SelectItem value="tempo_liturgico">Tempo litúrgico</SelectItem>
                        <SelectItem value="data_especifica">Missa específica</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {editForm.abrangencia === "tempo_liturgico" && (
                    <div className="space-y-2">
                      <Label>Tempo Litúrgico</Label>
                      <Select
                        value={editForm.tempo_liturgico}
                        onValueChange={(v) => setEditForm({ ...editForm, tempo_liturgico: v, semana_de: null, semana_ate: null })}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Selecione o tempo..." />
                        </SelectTrigger>
                        <SelectContent>
                          {TEMPOS_LITURGICOS.map((t) => (
                            <SelectItem key={t} value={t}>{t}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  {editForm.abrangencia === "tempo_liturgico" && editForm.tempo_liturgico && (
                    <SemanasIndicadas
                      id={`semanas-${musica.id}`}
                      tempoLiturgico={editForm.tempo_liturgico}
                      de={editForm.semana_de}
                      ate={editForm.semana_ate}
                      aoMudar={(de, ate) => setEditForm({ ...editForm, semana_de: de, semana_ate: ate })}
                    />
                  )}

                  {editForm.abrangencia === "data_especifica" && (
                    <div className="space-y-2">
                      <Label>Missa</Label>
                      <Select
                        value={editForm.missa_id}
                        onValueChange={(v) => setEditForm({ ...editForm, missa_id: v })}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Selecione a missa..." />
                        </SelectTrigger>
                        <SelectContent>
                          <ItensDasMissas missas={missas} />
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  <div className="space-y-2">
                    <FontesDaMusica
                      fontes={editForm.fontes}
                      missas={missas}
                      aoAdicionar={adicionarFonte}
                      aoRemover={(i) => {
                        setEditForm({ ...editForm, fontes: editForm.fontes.filter((_, j) => j !== i) });
                        setAvisoFonte(null);
                      }}
                    />
                    {avisoFonte && (
                      <p className="text-xs text-green-700 dark:text-green-400">{avisoFonte}</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label>Título</Label>
                    <Input
                      value={editForm.titulo}
                      onChange={(e) => setEditForm({ ...editForm, titulo: e.target.value })}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>Autor da Letra</Label>
                    <Input
                      value={editForm.autor_letra}
                      onChange={(e) => setEditForm({ ...editForm, autor_letra: e.target.value })}
                      placeholder="Ex: Pe. José Weber"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>Autor da Melodia</Label>
                    <Input
                      value={editForm.autor_melodia}
                      onChange={(e) => setEditForm({ ...editForm, autor_melodia: e.target.value })}
                      placeholder="Ex: Pe. José Weber"
                    />
                  </div>

                  <SeletorDeMomentos
                    id={`momentos-${musica.id}`}
                    rotulo="Momentos"
                    valor={editForm.momentos}
                    aoMudar={(momentos) => setEditForm((f) => ({ ...f, momentos }))}
                    daParoquia={daParoquia}
                    aoCriar={criarMomento}
                  />

                  <div className="space-y-2">
                    <Label>YouTube URL</Label>
                    <Input
                      value={editForm.youtube_url}
                      onChange={(e) => setEditForm({ ...editForm, youtube_url: e.target.value })}
                      placeholder="https://youtube.com/watch?v=..."
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>Cifra (PDF)</Label>
                    {musica.cifra_pdf_url && !removeCifra ? (
                      <div className="flex items-center gap-2 rounded-md border p-2">
                        <span className="flex-1 truncate text-sm text-muted-foreground">Cifra cadastrada</span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => window.open(musica.cifra_pdf_url!, "_blank")}
                        >
                          <Eye className="mr-1 h-3.5 w-3.5" /> Visualizar
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="text-destructive hover:text-destructive"
                          onClick={() => { setRemoveCifra(true); setEditCifraFile(null); if (cifraInputRef.current) cifraInputRef.current.value = ""; }}
                        >
                          <FileX className="mr-1 h-3.5 w-3.5" /> Remover
                        </Button>
                      </div>
                    ) : (
                      <div>
                        {removeCifra && (
                          <div className="mb-2 flex items-center gap-2 rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
                            <span className="flex-1">Cifra será removida ao salvar.</span>
                            <Button type="button" variant="ghost" size="sm" className="h-6 text-xs" onClick={() => setRemoveCifra(false)}>Desfazer</Button>
                          </div>
                        )}
                        <Input
                          ref={cifraInputRef}
                          type="file"
                          accept="application/pdf"
                          onChange={(e) => handleFileChange(e, setEditCifraFile)}
                        />
                        <p className="mt-1 text-xs text-muted-foreground">{removeCifra ? "Envie um novo arquivo ou salve para remover." : "Nenhuma cifra cadastrada. Envie um PDF."}</p>
                      </div>
                    )}
                  </div>

                  {carregandoCifra ? (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Carregando a cifra em texto...
                    </div>
                  ) : cifraCarregada ? (
                    <EditorDeCifra
                      id={`cifra-${musica.id}`}
                      cifra={editForm.cifra}
                      aoMudarCifra={(cifra) => setEditForm((f) => ({ ...f, cifra }))}
                      tomOriginal={editForm.tom_original}
                      aoMudarTom={(tom_original) => setEditForm((f) => ({ ...f, tom_original }))}
                      textos={{
                        titulo: editForm.titulo,
                        autorLetra: editForm.autor_letra,
                        autorMelodia: editForm.autor_melodia,
                      }}
                      aoMudarTextos={(t) =>
                        setEditForm((f) => ({
                          ...f,
                          titulo: t.titulo,
                          autor_letra: t.autorLetra,
                          autor_melodia: t.autorMelodia,
                        }))
                      }
                    />
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Não foi possível carregar a cifra em texto: ao salvar, ela fica como está.
                    </p>
                  )}

                  <div className="space-y-2">
                    <Label>Partitura (PDF)</Label>
                    {musica.partitura_pdf_url && !removePartitura ? (
                      <div className="flex items-center gap-2 rounded-md border p-2">
                        <span className="flex-1 truncate text-sm text-muted-foreground">Partitura cadastrada</span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => window.open(musica.partitura_pdf_url!, "_blank")}
                        >
                          <Eye className="mr-1 h-3.5 w-3.5" /> Visualizar
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="text-destructive hover:text-destructive"
                          onClick={() => { setRemovePartitura(true); setEditPartituraFile(null); if (partituraInputRef.current) partituraInputRef.current.value = ""; }}
                        >
                          <FileX className="mr-1 h-3.5 w-3.5" /> Remover
                        </Button>
                      </div>
                    ) : (
                      <div>
                        {removePartitura && (
                          <div className="mb-2 flex items-center gap-2 rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
                            <span className="flex-1">Partitura será removida ao salvar.</span>
                            <Button type="button" variant="ghost" size="sm" className="h-6 text-xs" onClick={() => setRemovePartitura(false)}>Desfazer</Button>
                          </div>
                        )}
                        <Input
                          ref={partituraInputRef}
                          type="file"
                          accept="application/pdf"
                          onChange={(e) => handleFileChange(e, setEditPartituraFile)}
                        />
                        <p className="mt-1 text-xs text-muted-foreground">{removePartitura ? "Envie um novo arquivo ou salve para remover." : "Nenhuma partitura cadastrada. Envie um PDF."}</p>
                      </div>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <Button onClick={() => handleSave(musica.id)} disabled={saving || carregandoCifra}>
                      {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                      Salvar
                    </Button>
                    <Button variant="outline" onClick={cancelEdit} disabled={saving}>
                      <X className="mr-2 h-4 w-4" />
                      Cancelar
                    </Button>
                  </div>
                </div>
              ) : (
                /* ---- Modo visualização ---- */
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <h3 className="font-medium">{musica.titulo}</h3>
                    {(musica.autor_letra || musica.autor_melodia) && (
                      <p className="text-xs text-muted-foreground">
                        {musica.autor_letra && <>L: {musica.autor_letra}</>}
                        {musica.autor_letra && musica.autor_melodia && " · "}
                        {musica.autor_melodia && <>M: {musica.autor_melodia}</>}
                      </p>
                    )}
                    {lerFontes(musica.fontes).length > 0 && (
                      <p className="text-xs text-muted-foreground">
                        {lerFontes(musica.fontes).map(rotuloDaFonte).join(" · ")}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                        musica.abrangencia === "todas"
                          ? "bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-300"
                          : musica.abrangencia === "tempo_liturgico"
                          ? "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300"
                          : "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                      }`}>
                        {musica.abrangencia === "todas"
                          ? "Todas as missas"
                          : musica.abrangencia === "tempo_liturgico"
                          ? [
                              musica.tempo_liturgico,
                              textoIndicada(musica.tempo_liturgico, musica.semana_de, musica.semana_ate),
                            ]
                              .filter(Boolean)
                              .join(", ")
                          : musica.missas
                          ? rotuloDaMissa(musica.missas)
                          : "—"}
                      </span>
                      <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                        {musica.momentos.map((m) => rotuloDoMomento(m, daParoquia)).join(" · ") || "Sem momento"}
                      </span>
                      {musica.cifra_pdf_url && (
                        <a
                          href={musica.cifra_pdf_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 hover:bg-blue-100 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-900/50"
                        >
                          <Eye className="h-3 w-3" /> Cifra
                        </a>
                      )}
                      {musica.tem_cifra && (
                        <Link
                          href={`/cifra/${musica.id}`}
                          target="_blank"
                          className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 hover:bg-blue-100 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-900/50"
                        >
                          <Music2 className="h-3 w-3" /> Cifra em texto
                          {musica.tom_original && ` (${musica.tom_original})`}
                        </Link>
                      )}
                      {musica.partitura_pdf_url && (
                        <a
                          href={musica.partitura_pdf_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-2.5 py-0.5 text-xs font-medium text-purple-700 hover:bg-purple-100 dark:bg-purple-950/40 dark:text-purple-300 dark:hover:bg-purple-900/50"
                        >
                          <Eye className="h-3 w-3" /> Partitura
                        </a>
                      )}
                      {musica.youtube_url && (
                        <a
                          href={musica.youtube_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-900/50"
                        >
                          YouTube
                        </a>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => startEdit(musica)}
                      title="Editar"
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDelete(musica)}
                      disabled={deletingId === musica.id}
                      title="Excluir"
                      className="text-destructive hover:text-destructive"
                    >
                      {deletingId === musica.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
