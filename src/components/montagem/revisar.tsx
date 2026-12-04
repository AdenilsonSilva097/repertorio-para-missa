"use client";

import { useEffect, useState, type ReactNode } from "react";
import { FileDown, FileMusic, Loader2, Music2, RotateCcw, Share2 } from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { Aviso, type Mensagem } from "@/components/aviso";
import { Cabecalho } from "@/components/cabecalho";
import { SeletorDeTom } from "@/components/seletor-tom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { avisoDoCompartilhar, compartilharTexto, textoParaCompartilhar } from "@/lib/compartilhar";
import { gerarPdfMesclado, type ItemPdf, type MergeProgresso } from "@/lib/merge-pdfs-client";
import { buscarCifras, itemDoPdf, temFormato, usaCifraDigitada, type Formato } from "@/lib/itens-pdf";
import type { MissaDoCadastro } from "@/lib/missas";
import { rotuloDoTipo, type ItemDoRepertorio, type TipoDeMissa } from "@/lib/tipos-de-missa";
import { cn } from "@/lib/utils";
import type { Musica } from "./tipos";

type Salvo = { id: string; nome: string; updated_at: string };

/** Onde o repertório vai: um salvo (o id), um novo ou nenhum (só o PDF). */
const NOVO = "novo";
const SO_PDF = "so-pdf";

const FORMATOS: { valor: Formato; rotulo: string; icone: typeof Music2 }[] = [
  { valor: "cifra", rotulo: "Cifras", icone: Music2 },
  { valor: "partitura", rotulo: "Partituras", icone: FileMusic },
];

/**
 * O último passo da montagem: os cantos na ordem da missa, com o formato (cifra ou partitura) e o tom de
 * cada um, e onde salvar o repertório (atualizar o que já existe para a missa, um novo ou só gerar o
 * PDF). Salva pela RPC `salvar_repertorio` (atômica) e gera o PDF unificado em `/api/merge-pdfs`.
 *
 * O formato e o tom ficam na montagem (voltar e mudar um canto não os perde). A montagem aberta de um salvo
 * (`salvoId`) vem marcada para atualizá-lo; sem ele, o mais recente da missa.
 *
 * "Compartilhar", no cabeçalho, manda para quem canta o texto com os cantos e os links do YouTube
 * (lib/compartilhar.ts), sem precisar salvar; os cantos sem PDF nem cifra vão também.
 */
export function Revisar({
  missa,
  tipoMissa,
  salvoId,
  aoSalvar,
  escolhidas,
  formato,
  aoMudarFormato,
  tipoPorMusica,
  aoMudarTipoDaMusica,
  tomPorMusica,
  aoMudarTom,
  aoVoltarAoTomOriginal,
  aoVoltar,
}: {
  missa: MissaDoCadastro;
  tipoMissa: TipoDeMissa;
  /** O repertório salvo de onde a montagem veio (quando é desta missa, vem marcado). */
  salvoId: string | null;
  /** Salvou (atualizou ou criou): o id e o nome. */
  aoSalvar: (id: string, nome: string) => void;
  /** Os cantos na ordem dos momentos (a mesma música pode estar em dois). */
  escolhidas: { item: ItemDoRepertorio; musica: Musica }[];
  formato: Formato;
  aoMudarFormato: (f: Formato) => void;
  tipoPorMusica: Record<string, Formato>;
  aoMudarTipoDaMusica: (id: string, f: Formato) => void;
  tomPorMusica: Record<string, string>;
  aoMudarTom: (m: Musica, delta: number) => void;
  aoVoltarAoTomOriginal: (id: string) => void;
  aoVoltar: () => void;
}) {
  const supabase = createSupabaseBrowser();
  const [salvos, setSalvos] = useState<Salvo[] | null>(null);
  const [destino, setDestino] = useState(NOVO);
  const [nomeNovo, setNomeNovo] = useState(`${missa.nome} — ${new Date().toLocaleDateString("pt-BR")}`);
  const [gerando, setGerando] = useState(false);
  const [progresso, setProgresso] = useState<MergeProgresso | null>(null);
  const [mensagem, setMensagem] = useState<Mensagem | null>(null);

  /* os repertórios já salvos para esta missa: o aberto no Montar (ou o mais recente) vem marcado para atualizar */
  useEffect(() => {
    supabase
      .from("repertorios")
      .select("id, nome, updated_at")
      .eq("missa_id", missa.id)
      .order("updated_at", { ascending: false })
      .then(({ data, error }) => {
        if (error) {
          setMensagem({ tipo: "erro", texto: `Erro ao ver os repertórios salvos: ${error.message}` });
          setSalvos([]);
          return;
        }
        const lista = (data ?? []) as Salvo[];
        setSalvos(lista);
        if (lista.length > 0) setDestino((lista.find((s) => s.id === salvoId) ?? lista[0]).id);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missa.id]);

  /* formato de uma música: o escolhido nela ou o do repertório, se ela tiver; senão o que ela tem */
  function tipoPadrao(m: Musica): Formato {
    const outro: Formato = formato === "cifra" ? "partitura" : "cifra";
    return temFormato(m, formato) ? formato : temFormato(m, outro) ? outro : formato;
  }
  const tipoEfetivo = (m: Musica): Formato => tipoPorMusica[m.id] ?? tipoPadrao(m);
  const tomDe = (m: Musica) => tomPorMusica[m.id] ?? m.tom_original;
  const unicas = [...new Map(escolhidas.map(({ musica }) => [musica.id, musica])).values()];
  const comPdf = unicas.filter((m) => temFormato(m, tipoEfetivo(m))).length;

  /* "3 em partitura · 7 em cifra · 1 sem PDF nem cifra": por que nem todo canto muda com o formato */
  const porFormato = { cifra: 0, partitura: 0, nada: 0 };
  for (const { musica: m } of escolhidas) {
    if (!temFormato(m, "cifra") && !temFormato(m, "partitura")) porFormato.nada++;
    else porFormato[tipoEfetivo(m)]++;
  }
  const outro: Formato = formato === "cifra" ? "partitura" : "cifra";
  const contagem = [
    porFormato[formato] && `${porFormato[formato]} em ${formato}`,
    porFormato[outro] && `${porFormato[outro]} em ${outro}`,
    porFormato.nada && `${porFormato.nada} sem PDF nem cifra`,
  ]
    .filter(Boolean)
    .join(" · ");

  /* os itens do PDF na ordem dos momentos; os títulos sem nada no formato ficam de fora */
  async function montarItens(): Promise<{ itens: ItemPdf[]; ignoradas: string[] }> {
    const cifras = await buscarCifras(
      supabase,
      unicas.filter((m) => usaCifraDigitada(m, tipoEfetivo(m))).map((m) => m.id)
    );
    const itens: ItemPdf[] = [];
    const ignoradas: string[] = [];
    for (const { musica: m } of escolhidas) {
      const item = itemDoPdf(m, tipoEfetivo(m), tomPorMusica[m.id] ?? null, cifras);
      if (item) itens.push(item);
      else if (!ignoradas.includes(m.titulo)) ignoradas.push(m.titulo);
    }
    return { itens, ignoradas };
  }

  function baixar(blob: Blob) {
    // Sufixo do arquivo: o formato, quando todas as incluídas têm o mesmo; "repertorio" quando há mistura.
    const tipos = new Set(unicas.filter((m) => temFormato(m, tipoEfetivo(m))).map(tipoEfetivo));
    const sufixo = tipos.size === 1 ? (tipos.has("partitura") ? "partituras" : "cifras") : "repertorio";
    const nome = `${missa.nome.replace(/[^a-zA-Z0-9À-ú\s_-]/g, "").replace(/\s+/g, "_")}_${sufixo}.pdf`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  /* o texto para quem canta: todos os cantos, na ordem da missa (salvar não é preciso) */
  async function compartilhar() {
    setMensagem(null);
    const cantos = escolhidas.map(({ item, musica: m }) => ({
      momento: item.rotulo,
      titulo: m.titulo,
      youtube: m.youtube_url,
    }));
    setMensagem(
      avisoDoCompartilhar(await compartilharTexto(missa.nome, textoParaCompartilhar(missa.nome, null, cantos)))
    );
  }

  async function gerar() {
    setMensagem(null);
    if (comPdf === 0) {
      setMensagem({ tipo: "erro", texto: "Nenhum canto escolhido tem PDF ou cifra no formato escolhido." });
      return;
    }
    const salvo = salvos?.find((s) => s.id === destino) ?? null;
    if (destino === NOVO && !nomeNovo.trim()) {
      setMensagem({ tipo: "erro", texto: "Dê um nome ao repertório novo." });
      return;
    }

    setGerando(true);
    setProgresso(null);
    try {
      let nomeSalvo: string | null = null;
      if (destino !== SO_PDF) {
        const nome = salvo?.nome ?? nomeNovo.trim();
        // Na ordem dos momentos: cada música com o momento, o formato efetivo e o tom escolhido.
        const { data, error } = await supabase.rpc("salvar_repertorio", {
          p_repertorio_id: salvo?.id ?? null,
          p_nome: nome,
          p_missa_id: missa.id,
          p_tipo_exportacao: formato,
          p_musicas: escolhidas.map(({ item, musica: m }) => ({
            id: m.id,
            tipo: tipoEfetivo(m),
            tom: usaCifraDigitada(m, tipoEfetivo(m)) ? (tomPorMusica[m.id] ?? null) : null,
            momento: item.rotulo,
          })),
          p_tipo_missa: tipoMissa,
        });
        if (error) {
          setMensagem({ tipo: "erro", texto: `Erro ao salvar o repertório: ${error.message}` });
          return;
        }
        nomeSalvo = nome;
        // O novo passa a ser o salvo: gerar de novo atualiza, em vez de criar outro.
        if (!salvo && typeof data === "string") {
          setSalvos((atuais) => [{ id: data, nome, updated_at: new Date().toISOString() }, ...(atuais ?? [])]);
          setDestino(data);
        }
        const id = salvo?.id ?? (typeof data === "string" ? data : null);
        if (id) aoSalvar(id, nome);
      }

      const { itens, ignoradas } = await montarItens();
      if (itens.length === 0) {
        setMensagem({ tipo: "erro", texto: "Nenhum canto escolhido tem PDF ou cifra no formato escolhido." });
        return;
      }
      const { blob } = await gerarPdfMesclado(itens, setProgresso);
      baixar(blob);
      const fora = ignoradas.length ? ` Sem PDF, ficaram de fora: ${ignoradas.join(", ")}.` : "";
      setMensagem({
        tipo: ignoradas.length ? "alerta" : "sucesso",
        texto: (nomeSalvo ? `PDF gerado e repertório "${nomeSalvo}" salvo.` : "PDF gerado.") + fora,
      });
    } catch (err) {
      setMensagem({
        tipo: "erro",
        texto: err instanceof Error ? err.message : "Erro de conexão. Tente novamente.",
      });
    } finally {
      setGerando(false);
      setProgresso(null);
    }
  }

  return (
    <>
      {/* Embaixo, o espaço da barra do "Gerar PDF" (com a mensagem); no computador também (sm:pt, não sm:py). */}
      <div className="mx-auto max-w-lg px-4 pb-44 sm:pt-8">
        <Cabecalho
          titulo="Revisar e gerar"
          descricao="O formato e o tom de cada canto, e onde salvar o repertório"
          aoVoltar={aoVoltar}
          acoes={
            // No cabeçalho, como o "Editar" da música: na barra de baixo, ao lado do "Gerar PDF", não cabia.
            <Button
              size="sm"
              variant="outline"
              className="h-9"
              disabled={gerando || escolhidas.length === 0}
              onClick={() => void compartilhar()}
            >
              <Share2 />
              Compartilhar
            </Button>
          }
        />

        <div className="relative overflow-hidden rounded-xl border bg-card py-3 pl-5 pr-4">
          <span aria-hidden className="absolute inset-y-0 left-0 w-1.5 bg-liturgica" />
          <p className="font-serif font-semibold leading-snug">{missa.nome}</p>
          <p className="text-xs text-muted-foreground">{rotuloDoTipo(tipoMissa)}</p>
        </div>

        <Grupo titulo="Formato do PDF">
          <div role="group" aria-label="Formato do PDF" className="flex overflow-hidden rounded-xl border bg-card">
            {FORMATOS.map((f) => {
              const Icone = f.icone;
              const ativo = formato === f.valor;
              return (
                <button
                  key={f.valor}
                  type="button"
                  aria-pressed={ativo}
                  onClick={() => aoMudarFormato(f.valor)}
                  className={cn(
                    "flex h-11 flex-1 items-center justify-center gap-2 text-sm font-medium transition-colors [&+&]:border-l",
                    ativo ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
                  )}
                >
                  <Icone className="h-4 w-4" />
                  {f.rotulo}
                </button>
              );
            })}
          </div>
          <p className="mt-2 px-1 text-xs font-medium" aria-live="polite">
            {contagem}
          </p>
          <p className="mt-0.5 px-1 text-xs text-muted-foreground">
            Trocar aqui muda todos os cantos que têm o formato; depois, cada um pode ter o seu, abaixo. Na
            cifra, a digitada (que muda de tom) vale mais que o PDF.
          </p>
        </Grupo>

        <Grupo titulo="Na ordem da missa">
          <ol className="divide-y rounded-xl border bg-card">
            {escolhidas.map(({ item, musica: m }, i) => {
              const efetivo = tipoEfetivo(m);
              const temCifra = temFormato(m, "cifra");
              const temPartitura = temFormato(m, "partitura");
              const tom = tomDe(m);
              const mostraTom = usaCifraDigitada(m, efetivo) && Boolean(tom);
              return (
                <li key={`${item.id}-${m.id}`} className="flex gap-3 px-4 py-3">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted-foreground">{item.rotulo}</p>
                    <p className="text-sm font-medium leading-snug">{m.titulo}</p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
                      {!temCifra && !temPartitura ? (
                        <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                          Sem PDF nem cifra: fica de fora
                        </span>
                      ) : (
                        <div className="flex overflow-hidden rounded-lg border" role="group" aria-label={`Formato de ${m.titulo}`}>
                          {(["cifra", "partitura"] as const).map((tipo) => {
                            const disponivel = tipo === "cifra" ? temCifra : temPartitura;
                            const ativo = efetivo === tipo;
                            return (
                              <button
                                key={tipo}
                                type="button"
                                disabled={!disponivel}
                                aria-pressed={ativo}
                                onClick={() => aoMudarTipoDaMusica(m.id, tipo)}
                                title={disponivel ? undefined : `Esta música não tem ${tipo}`}
                                className={cn(
                                  "h-8 px-2.5 text-xs font-medium transition-colors [&+&]:border-l",
                                  ativo ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-accent",
                                  !disponivel && "cursor-not-allowed opacity-40 hover:bg-background"
                                )}
                              >
                                {tipo === "cifra" ? "Cifra" : "Partitura"}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {mostraTom && tom && (
                        <div className="flex items-center gap-0.5">
                          <SeletorDeTom compacto tom={tom} aoMudar={(d) => aoMudarTom(m, d)} />
                          {/* Sempre no lugar (invisível no tom original): mudar o tom não empurra a linha. */}
                          <button
                            type="button"
                            className={cn(
                              "flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
                              !tomPorMusica[m.id] && "invisible"
                            )}
                            onClick={() => aoVoltarAoTomOriginal(m.id)}
                            aria-label={`Voltar ao tom original (${m.tom_original})`}
                            title={`Voltar ao tom original (${m.tom_original})`}
                          >
                            <RotateCcw className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </Grupo>

        <Grupo titulo="Salvar como">
          {salvos === null ? (
            <p className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Vendo os repertórios salvos...
            </p>
          ) : (
            <div role="radiogroup" aria-label="Salvar como" className="divide-y rounded-xl border bg-card">
              {salvos.map((s) => (
                <Opcao
                  key={s.id}
                  marcada={destino === s.id}
                  aoMarcar={() => setDestino(s.id)}
                  titulo={`Atualizar "${s.nome}"`}
                  detalhe={[
                    s.id === salvoId && "Aberto no Montar",
                    `Salvo em ${new Date(s.updated_at).toLocaleDateString("pt-BR")}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                />
              ))}
              <Opcao
                marcada={destino === NOVO}
                aoMarcar={() => setDestino(NOVO)}
                titulo={salvos.length > 0 ? "Novo repertório" : "Salvar o repertório"}
                detalhe={salvos.length > 0 ? "Com outro nome" : "Fica em Salvos, para gerar de novo depois"}
              >
                {destino === NOVO && (
                  <Input
                    aria-label="Nome do repertório"
                    className="mt-2"
                    value={nomeNovo}
                    maxLength={120}
                    onChange={(e) => setNomeNovo(e.target.value)}
                  />
                )}
              </Opcao>
              <Opcao
                marcada={destino === SO_PDF}
                aoMarcar={() => setDestino(SO_PDF)}
                titulo="Só gerar o PDF"
                detalhe="Sem salvar"
              />
            </div>
          )}
        </Grupo>
      </div>

      <div className="fixed inset-x-0 bottom-[var(--altura-abas)] z-30 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-background/85 print:hidden">
        <div className="mx-auto max-w-lg space-y-2 px-4 py-3">
          <Aviso mensagem={mensagem} aoFechar={() => setMensagem(null)} />
          <Button size="lg" className="w-full" disabled={gerando || salvos === null} onClick={gerar}>
            {gerando ? (
              <>
                <Loader2 className="animate-spin" />
                {progresso
                  ? progresso.fase === "download"
                    ? `Baixando PDFs ${progresso.baixados}/${progresso.total}...`
                    : "Juntando os PDFs..."
                  : destino === SO_PDF
                    ? "Gerando o PDF..."
                    : "Salvando..."}
              </>
            ) : (
              <>
                <FileDown />
                Gerar PDF · {escolhidas.length} {escolhidas.length === 1 ? "canto" : "cantos"}
              </>
            )}
          </Button>
        </div>
      </div>
    </>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{titulo}</h2>
      {children}
    </section>
  );
}

function Opcao({
  marcada,
  aoMarcar,
  titulo,
  detalhe,
  children,
}: {
  marcada: boolean;
  aoMarcar: () => void;
  titulo: string;
  detalhe: string;
  children?: ReactNode;
}) {
  return (
    <div className="px-4 py-3">
      <button
        type="button"
        role="radio"
        aria-checked={marcada}
        onClick={aoMarcar}
        className="flex w-full items-start gap-3 text-left"
      >
        <span
          aria-hidden
          className={cn(
            "mt-0.5 h-5 w-5 shrink-0 rounded-full border-2 transition-all",
            marcada ? "border-[6px] border-primary" : "border-muted-foreground/50"
          )}
        />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium leading-snug">{titulo}</span>
          <span className="block text-xs text-muted-foreground">{detalhe}</span>
        </span>
      </button>
      {children && <div className="pl-8">{children}</div>}
    </div>
  );
}
