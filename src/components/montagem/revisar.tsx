"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, FileDown, FileMusic, FileText, Loader2, Music2, Share2 } from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { Aviso, type Mensagem } from "@/components/aviso";
import { Cabecalho } from "@/components/cabecalho";
import { EtiquetaDoFormato } from "@/components/etiqueta-do-formato";
import { FolhaDoPdf } from "@/components/gerar-pdf";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { avisoDoCompartilhar, compartilharTexto, textoParaCompartilhar } from "@/lib/compartilhar";
import { corDoPdf, type CantoDaFolha } from "@/lib/folha-pdf";
import { FORMATOS, formatoQueSai, rotuloDoFormato, temFormato, usaCifraDigitada, type Formato } from "@/lib/itens-pdf";
import type { CorLiturgica } from "@/lib/liturgia";
import type { MissaDoCadastro } from "@/lib/missas";
import { tempoDoId } from "@/lib/repertorio-do-tempo";
import { rotuloDoTipo, type ItemDoRepertorio, type TipoDeMissa } from "@/lib/tipos-de-missa";
import { cn } from "@/lib/utils";
import { FolhaDoCanto } from "./folha-do-canto";
import type { Musica } from "./tipos";

type Salvo = { id: string; nome: string; updated_at: string };

/** Onde o repertório vai: um salvo (o id), um novo ou nenhum (só o PDF). */
const NOVO = "novo";
const SO_PDF = "so-pdf";

const ICONE: Record<Formato, typeof Music2> = { letra: FileText, cifra: Music2, partitura: FileMusic };

/**
 * Ao abrir a letra, a cifra ou a música pela folha do canto: o "Salvar como" e a rolagem, para a volta (a home
 * volta ao Revisar pela entrada da história, page.tsx). Na sessão, com o prefixo que o "Sair" apaga.
 */
const CHAVE_DA_VOLTA = "repertorio-revisar";
type Volta = { destino: string; nomeNovo: string; rolagem: number };

function lerVolta(): Volta | null {
  try {
    const valor = sessionStorage.getItem(CHAVE_DA_VOLTA);
    return valor ? (JSON.parse(valor) as Volta) : null;
  } catch {
    return null;
  }
}

/** Entrar no Revisar pelo Montar começa do jeito de sempre (não com o "Salvar como" de uma volta antiga). */
export function esquecerAVoltaDoRevisar() {
  try {
    sessionStorage.removeItem(CHAVE_DA_VOLTA);
  } catch {
    // sem a sessão, não há o que esquecer
  }
}

/**
 * O último passo da montagem. "Como os cantos saem": o formato de todos (letra, cifra ou partitura) e, logo
 * embaixo, os cantos na ordem dos momentos, cada um com o que sai (`EtiquetaDoFormato`; o momento escrito só no
 * primeiro canto dele). O canto que não sai no formato de todos porque a música não o tem diz por quê ("Não tem
 * partitura"). Tocar num canto abre a folha dele (`FolhaDoCanto`: o formato, só os que a música tem, o tom da
 * cifra digitada e o "Ver"); nenhum botão na linha (decisão do usuário, 2026-12-04, a P2 de
 * docs/proposta-revisar-previa.html). Depois, onde salvar (um novo, atualizar o salvo que se está editando ou só
 * gerar o PDF), que a barra de baixo repete numa linha. "Gerar PDF" abre a folha das escolhas do PDF
 * (components/gerar-pdf.tsx), que salva pela RPC `salvar_repertorio` (atômica) e gera o PDF em `/api/merge-pdfs`.
 *
 * O repertório de um tempo inteiro (`missa` é o tempo, lib/repertorio-do-tempo.ts) salva o tempo, sem a missa
 * nem o tipo de missa, e só oferece os salvos do mesmo tempo.
 *
 * O formato e o tom ficam na montagem (voltar e mudar um canto não os perde). A montagem aberta de um salvo
 * (`salvoId`: "Começar por ele", "Editar" ou o já salvo nesta montagem) vem marcada para atualizá-lo, e só ele
 * pode ser atualizado; sem ele, um novo (decisão do usuário, 2026-12-04: ninguém sobrescreve sem querer outro
 * repertório da missa).
 *
 * "Compartilhar", no cabeçalho, manda para quem canta o texto com os cantos e os links do YouTube
 * (lib/compartilhar.ts), sem precisar salvar; os cantos sem PDF nem cifra vão também.
 */
export function Revisar({
  missa,
  cor,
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
  /** A missa ou, no repertório do tempo, o tempo (`missaDoTempo`). */
  missa: MissaDoCadastro;
  /** A cor litúrgica da tela (a do PDF). */
  cor: CorLiturgica | null;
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
  const router = useRouter();
  // O repertório de um tempo inteiro: o tempo; null no de uma missa.
  const tempo = tempoDoId(missa.id);
  // De volta da letra, da cifra ou da música aberta pela folha do canto: como estava.
  const [volta] = useState(lerVolta);
  // O salvo que se está editando (no máximo um); null enquanto ele carrega. Sem salvo aberto, não há o que ler.
  const [salvos, setSalvos] = useState<Salvo[] | null>(salvoId ? null : []);
  const [destino, setDestino] = useState(volta?.destino ?? NOVO);
  const [nomeNovo, setNomeNovo] = useState(
    volta?.nomeNovo ?? `${missa.nome} — ${new Date().toLocaleDateString("pt-BR")}`
  );
  const [folhaAberta, setFolhaAberta] = useState(false);
  // O canto com a folha aberta (a posição dele na lista).
  const [cantoAberto, setCantoAberto] = useState<number | null>(null);
  const [mensagem, setMensagem] = useState<Mensagem | null>(null);

  /* Só se atualiza o salvo que se está editando: o aberto no Montar, se for desta missa (ou deste tempo), vem
     marcado. Os outros salvos da missa não aparecem (decisão do usuário, 2026-12-04: atualizar um deles por engano
     o sobrescreveria com outra montagem). Sem salvo aberto, só o novo e o PDF; no "Usar em outra missa", o de
     origem é de outra missa e também não aparece. */
  useEffect(() => {
    if (!salvoId) return;
    const consulta = supabase.from("repertorios").select("id, nome, updated_at").eq("id", salvoId);
    (tempo ? consulta.eq("tempo", tempo) : consulta.eq("missa_id", missa.id)).then(({ data, error }) => {
      if (error) {
        setMensagem({ tipo: "erro", texto: `Erro ao ver o repertório salvo: ${error.message}` });
        setSalvos([]);
        return;
      }
      const lista = (data ?? []) as Salvo[];
      setSalvos(lista);
      const [aberto] = lista;
      if (!volta) {
        if (aberto) setDestino(aberto.id);
      } else if (volta.destino !== NOVO && volta.destino !== SO_PDF && volta.destino !== aberto?.id) {
        // O salvo marcado antes de sair não existe mais.
        setDestino(aberto?.id ?? NOVO);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missa.id]);

  /* de volta: a lista onde estava */
  useEffect(() => {
    if (!volta) return;
    esquecerAVoltaDoRevisar();
    requestAnimationFrame(() => window.scrollTo(0, volta.rolagem));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* formato de uma música: o escolhido nela; senão o do repertório, se ela tiver, ou o próximo que ela tem (a
     ordem do Cantate: `formatoQueSai`) */
  const tipoPadrao = (m: Musica): Formato => formatoQueSai(m, formato) ?? formato;
  const tipoEfetivo = (m: Musica): Formato => tipoPorMusica[m.id] ?? tipoPadrao(m);
  const tomDe = (m: Musica) => tomPorMusica[m.id] ?? m.tom_original;
  const semNada = (m: Musica) => FORMATOS.every((f) => !temFormato(m, f));
  /* o que sai do canto: null = só o título */
  const queSai = (m: Musica): Formato | null => (semNada(m) ? null : tipoEfetivo(m));
  const aberto = cantoAberto === null ? null : (escolhidas[cantoAberto] ?? null);

  /* os cantos para a folha do PDF, na ordem dos momentos: cada um no formato e no tom escolhidos */
  const cantosDaFolha: CantoDaFolha[] = escolhidas.map(({ item, musica: m }) => ({
    momento: item.rotulo,
    musica: m,
    formato: tipoEfetivo(m),
    tom: tomPorMusica[m.id] ?? null,
  }));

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

  /* a folha do canto abre a letra, a cifra ou a música: guarda o "Salvar como" e a rolagem para a volta */
  function irPara(href: string) {
    try {
      sessionStorage.setItem(CHAVE_DA_VOLTA, JSON.stringify({ destino, nomeNovo, rolagem: window.scrollY }));
    } catch {
      // sem a sessão, volta ao topo
    }
    router.push(href);
  }

  /* "Gerar PDF" abre a folha; antes dela, o nome do repertório novo */
  function abrirFolha() {
    setMensagem(null);
    if (destino === NOVO && !nomeNovo.trim()) {
      setMensagem({ tipo: "erro", texto: "Dê um nome ao repertório novo." });
      return;
    }
    setFolhaAberta(true);
  }

  /* Na folha, antes do PDF: salva (menos em "Só gerar o PDF"). Na ordem dos momentos: cada música com o momento,
     o formato efetivo e o tom escolhido. O erro para a folha. */
  async function salvar(): Promise<string | null> {
    if (destino === SO_PDF) return null;
    const salvo = salvos?.find((s) => s.id === destino) ?? null;
    const nome = salvo?.nome ?? nomeNovo.trim();
    const { data, error } = await supabase.rpc("salvar_repertorio", {
      p_repertorio_id: salvo?.id ?? null,
      p_nome: nome,
      p_missa_id: tempo ? null : missa.id,
      p_tipo_exportacao: formato,
      p_musicas: escolhidas.map(({ item, musica: m }) => ({
        id: m.id,
        tipo: tipoEfetivo(m),
        tom: usaCifraDigitada(m, tipoEfetivo(m)) ? (tomPorMusica[m.id] ?? null) : null,
        momento: item.rotulo,
      })),
      p_tipo_missa: tempo ? null : tipoMissa,
      p_tempo: tempo,
    });
    if (error) throw new Error(`Erro ao salvar o repertório: ${error.message}`);
    // O novo passa a ser o que se está editando: gerar de novo o atualiza, em vez de criar outro.
    if (!salvo && typeof data === "string") {
      setSalvos([{ id: data, nome, updated_at: new Date().toISOString() }]);
      setDestino(data);
    }
    const id = salvo?.id ?? (typeof data === "string" ? data : null);
    if (id) aoSalvar(id, nome);
    return `PDF gerado e repertório "${nome}" salvo.`;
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
              disabled={escolhidas.length === 0}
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
          <p className="text-xs text-muted-foreground">{tempo ? "Repertório do tempo" : rotuloDoTipo(tipoMissa)}</p>
        </div>

        <Grupo titulo="Como os cantos saem">
          <div className="overflow-hidden rounded-xl border bg-card">
            <div className="p-3">
              <p id="formato-de-todos" className="mb-2 px-0.5 text-sm font-medium">
                Todos os cantos em
              </p>
              <div
                role="group"
                aria-labelledby="formato-de-todos"
                className="flex overflow-hidden rounded-lg border bg-background"
              >
                {FORMATOS.map((f) => {
                  const Icone = ICONE[f];
                  const ativo = formato === f;
                  return (
                    <button
                      key={f}
                      type="button"
                      aria-pressed={ativo}
                      onClick={() => aoMudarFormato(f)}
                      className={cn(
                        "flex h-11 flex-1 items-center justify-center gap-2 text-sm font-medium transition-colors [&+&]:border-l",
                        ativo ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
                      )}
                    >
                      <Icone className="h-4 w-4" />
                      {rotuloDoFormato(f, true)}
                    </button>
                  );
                })}
              </div>
            </div>
            {escolhidas.length > 0 && (
              <ol className="border-t">
                {escolhidas.map(({ item, musica: m }, i) => {
                  // O momento só no primeiro canto dele; nos outros, a linha fina começa depois da coluna.
                  const inicio = i === 0 || escolhidas[i - 1].item.rotulo !== item.rotulo;
                  const sai = queSai(m);
                  // Não sai no formato de todos porque a música não o tem (e ninguém escolheu outro nela).
                  const motivo = !sai
                    ? "Não tem letra, cifra nem partitura"
                    : sai !== formato && sai === tipoPadrao(m)
                      ? `Não tem ${rotuloDoFormato(formato).toLowerCase()}`
                      : null;
                  return (
                    <li
                      key={`${item.id}-${m.id}`}
                      className={cn(
                        i > 0 &&
                          (inicio
                            ? "border-t"
                            : "relative before:absolute before:left-[106px] before:right-0 before:top-0 before:h-px before:bg-border/60")
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setCantoAberto(i)}
                        className="grid min-h-12 w-full grid-cols-[84px_minmax(0,1fr)_auto_16px] items-center gap-2 py-2 pl-3.5 pr-3 text-left transition-colors hover:bg-accent/50"
                      >
                        <span className="text-xs leading-snug text-muted-foreground">
                          {inicio ? item.rotulo : <span className="sr-only">{item.rotulo}</span>}
                        </span>
                        <span className="min-w-0">
                          <span className="line-clamp-2 text-sm font-medium leading-snug">{m.titulo}</span>
                          {motivo && (
                            <span className="mt-0.5 block text-xs leading-snug text-amber-700 dark:text-amber-400">
                              {motivo}
                            </span>
                          )}
                        </span>
                        <EtiquetaDoFormato
                          formato={sai}
                          tom={usaCifraDigitada(m, sai) ? tomDe(m) : null}
                          aviso={Boolean(motivo)}
                        />
                        <ChevronRight aria-hidden className="h-4 w-4 text-muted-foreground" />
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
          {escolhidas.length > 0 && (
            <p className="mt-2 px-1 text-xs text-muted-foreground">
              Toque num canto para ver como ele sai ou mudar só ele.
            </p>
          )}
        </Grupo>

        <Grupo titulo="Salvar como">
          {salvos === null ? (
            <p className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Vendo os repertórios salvos...
            </p>
          ) : (
            <div role="radiogroup" aria-label="Salvar como" className="divide-y rounded-xl border bg-card">
              {/* A ordem não muda: o novo, o salvo que se está editando (se houver) e só o PDF. */}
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
          {/* Onde vai salvar: o "Salvar como" fica depois da lista, e quem não rola até ele sabe o que acontece. */}
          {salvos !== null && escolhidas.length > 0 && (
            <p className="truncate text-center text-xs text-muted-foreground">
              {destino === NOVO ? (
                <>
                  Salva como novo: <span className="font-semibold text-foreground">{nomeNovo.trim() || "sem nome"}</span>
                </>
              ) : destino === SO_PDF ? (
                "Só gera o PDF, sem salvar"
              ) : (
                <>
                  Atualiza{" "}
                  <span className="font-semibold text-foreground">
                    {`"${salvos.find((s) => s.id === destino)?.nome ?? ""}"`}
                  </span>
                </>
              )}
            </p>
          )}
          <Button size="lg" className="w-full" disabled={salvos === null || escolhidas.length === 0} onClick={abrirFolha}>
            <FileDown />
            Gerar PDF · {escolhidas.length} {escolhidas.length === 1 ? "canto" : "cantos"}
          </Button>
        </div>
      </div>

      {aberto && (
        <FolhaDoCanto
          momento={aberto.item.rotulo}
          musica={aberto.musica}
          formato={queSai(aberto.musica)}
          padrao={formatoQueSai(aberto.musica, formato)}
          tom={tomDe(aberto.musica)}
          tomMudado={Boolean(tomPorMusica[aberto.musica.id])}
          aoMudarFormato={(f) => aoMudarTipoDaMusica(aberto.musica.id, f)}
          aoMudarTom={(d) => aoMudarTom(aberto.musica, d)}
          aoVoltarAoTomOriginal={() => aoVoltarAoTomOriginal(aberto.musica.id)}
          aoIr={irPara}
          aoFechar={() => setCantoAberto(null)}
        />
      )}

      {folhaAberta && (
        <FolhaDoPdf
          tipo={tempo ? "tempo" : "missa"}
          resumo={`${missa.nome} · ${escolhidas.length} ${escolhidas.length === 1 ? "canto" : "cantos"}`}
          capa={{
            titulo: missa.nome,
            chamada: tempo ? "Repertório do tempo" : "Repertório da missa",
            cor: corDoPdf(cor),
          }}
          cantos={cantosDaFolha}
          nomeDoArquivo={destino !== NOVO && destino !== SO_PDF ? (salvos?.find((s) => s.id === destino)?.nome ?? missa.nome) : destino === NOVO ? nomeNovo.trim() : missa.nome}
          antesDeGerar={salvar}
          aoGerado={setMensagem}
          aoFechar={() => setFolhaAberta(false)}
        />
      )}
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
