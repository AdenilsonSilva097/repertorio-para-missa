"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowUpRight,
  ChevronRight,
  FileDown,
  FolderMinus,
  ListMusic,
  Loader2,
  MessageCircle,
  Pencil,
  Repeat,
  Share2,
  Trash2,
  UserRound,
} from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { AnotacaoDoCanto } from "@/components/anotacao-do-canto";
import { useAuth } from "@/components/auth-provider";
import { Aviso, deixarRecado, type Mensagem } from "@/components/aviso";
import { Cabecalho } from "@/components/cabecalho";
import { FolhaDoCompartilhar } from "@/components/compartilhar-repertorio";
import { useConfirmar } from "@/components/confirmacao";
import { EtiquetaDoFormato } from "@/components/etiqueta-do-formato";
import { MenuDeAcoes, type AcaoDoMenu } from "@/components/menu-acoes";
import { useNovidades } from "@/components/novidades";
import { FolhaDoPdf, PdfPronto, type PdfGerado } from "@/components/gerar-pdf";
import { JanelaDeMissas } from "@/components/seletor-de-missa";
import { avisoDoCompartilhar, compartilharTexto, textoParaCompartilhar } from "@/lib/compartilhar";
import { corDoPdf } from "@/lib/folha-pdf";
import {
  COLUNAS_DA_MUSICA_DO_PDF,
  formatoDe,
  formatoQueSai,
  resumoDosFormatos,
  rotuloDoFormato,
  usaCifraDigitada,
  type MusicaDoPdf,
} from "@/lib/itens-pdf";
import { COLUNAS_MISSA, corDaMissa, corDoTempo, type MissaDoCadastro } from "@/lib/missas";
import { deQuem, etiquetaDoRecebido, marcarVisto, quantasPessoas, quemVe, tirarPessoa } from "@/lib/pessoas";
import { nomeDoTempoInteiro } from "@/lib/repertorio-do-tempo";
import { enderecoDoCanto, guardarRoteiro, type CantoDoRoteiro, type RoteiroDaCifra } from "@/lib/roteiro-da-cifra";
import {
  cantosDasLinhas,
  COLUNAS_DO_SALVO,
  emOrdem,
  pedirAbertura,
  recebidoDe,
  type MusicaDoSalvo,
  type RepertorioSalvo,
} from "@/lib/repertorio-salvo";
import { rotuloDoTipo } from "@/lib/tipos-de-missa";
import { cn } from "@/lib/utils";
import { ehAclamacao, versiculoDoSalvo, type VersiculoDoSalvo } from "@/lib/versiculos";

/** O grupo do salvo, como na lista: o tempo principal da missa; os sacramentos à parte. */
function grupoDa(missa: MissaDoCadastro | null): string {
  if (missa?.chave?.startsWith("sacramento:")) return "Sacramento";
  return missa?.tempo ?? "Celebração";
}

/**
 * O repertório salvo (todos que o veem): os cantos na ordem da missa, com o que de cada um vai no PDF (a letra e a
 * cifra digitadas, no tom salvo, abrem no app; o PDF da cifra ou da partitura, fora dele). "PDF" abre a folha das
 * escolhas do PDF (components/gerar-pdf.tsx).
 *
 * O dono (023) tem "Editar" (leva a montagem como foi salva à tela inicial), "Compartilhar" (a folha com as pessoas e
 * quem vê, components/compartilhar-repertorio.tsx; dela também sai a lista em texto) e, no ⋮, "Excluir…". Quem o
 * recebeu, ou o vê em "Todos", tem "Usar como base" (a mesma montagem, para salvar um próprio) e "Compartilhar" só
 * com o texto dos cantos e os links do YouTube (lib/compartilhar.ts); quem o recebeu pode tirá-lo da própria lista.
 * Abrir marca como visto o que chegou ("Novo", "Alterado"). Os dois têm, no ⋮, "Usar em outra missa" (os cantos, na
 * missa escolhida na janela; não no repertório do tempo).
 */
export default function RepertorioPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { chegou, atualizar: contarNovidades } = useNovidades();
  const confirmar = useConfirmar();
  const [rep, setRep] = useState<RepertorioSalvo | null>(null);
  const [missas, setMissas] = useState<MissaDoCadastro[]>([]);
  const [musicas, setMusicas] = useState<Map<string, MusicaDoPdf>>(new Map());
  // O versículo da Aclamação do salvo (020) e os acordes das músicas dele: vão no PDF, na cifra e no roteiro.
  const [doSalvo, setDoSalvo] = useState<VersiculoDoSalvo>(null);
  const [naoAchou, setNaoAchou] = useState(false);
  const [mensagem, setMensagem] = useState<Mensagem | null>(null);
  // O PDF que a folha acabou de gerar: o aviso fixo embaixo, com "Abrir o PDF".
  const [pdfPronto, setPdfPronto] = useState<PdfGerado | null>(null);
  const [folhaAberta, setFolhaAberta] = useState(false);
  const [compartilhando, setCompartilhando] = useState(false);
  // Quem vê o repertório, para o dono: muda pela folha do "Compartilhar".
  const [acesso, setAcesso] = useState({ paraTodos: false, pessoas: 0 });
  const [excluindo, setExcluindo] = useState(false);
  const [escolhendoMissa, setEscolhendoMissa] = useState(false);

  // De novo quando chega algo com a página aberta: o dono pode ter mudado este.
  useEffect(() => {
    const supabase = createSupabaseBrowser();
    let vale = true;
    Promise.all([
      supabase.from("repertorios").select(COLUNAS_DO_SALVO).eq("id", id).maybeSingle(),
      supabase.from("missas").select(COLUNAS_MISSA).order("ordem", { ascending: true }),
    ]).then(async ([{ data, error }, rMissas]) => {
      if (!vale) return;
      if (error) {
        setMensagem({ tipo: "erro", texto: `Erro ao carregar o repertório: ${error.message}` });
        return;
      }
      if (!data) {
        setNaoAchou(true);
        return;
      }
      const salvo = data as unknown as RepertorioSalvo;
      const ids = [...new Set(salvo.repertorio_musicas.map((l) => l.musica_id))];
      const [rMusicas, versiculo] = await Promise.all([
        ids.length
          ? supabase.from("musicas").select(COLUNAS_DA_MUSICA_DO_PDF).in("id", ids)
          : Promise.resolve({ data: [], error: null }),
        versiculoDoSalvo(supabase, salvo, ids),
      ]);
      if (!vale) return;
      if (rMusicas.error) setMensagem({ tipo: "erro", texto: `Erro ao carregar as músicas: ${rMusicas.error.message}` });
      setMusicas(new Map(((rMusicas.data ?? []) as MusicaDoPdf[]).map((m) => [m.id, m])));
      setDoSalvo(versiculo);
      setMissas((rMissas.data ?? []) as MissaDoCadastro[]);
      setRep(salvo);
      setAcesso({ paraTodos: salvo.para_todos, pessoas: salvo.repertorio_pessoas.length });
      // Aberto: sai do número da aba. Falhou (sem internet): continua como novo, e a próxima vez marca.
      if (recebidoDe(salvo)?.por_ver) marcarVisto(supabase, salvo.id).then(contarNovidades, () => {});
    });
    return () => {
      vale = false;
    };
  }, [id, chegou, contarNovidades]);

  // Volta para os Salvos (ou de onde veio); aberta direto, vai para a lista.
  const voltar = () => (window.history.length > 1 ? router.back() : router.push("/repertorios"));

  const missa = rep ? (missas.find((m) => m.id === rep.missa_id) ?? null) : null;
  // O repertório de um tempo inteiro (016): o tempo no lugar da missa.
  const tempo = rep?.tempo ?? null;
  const cor = tempo ? corDoTempo(tempo) : missa ? corDaMissa(missa, null) : null;
  const nomeDaCelebracao = tempo ? nomeDoTempoInteiro(tempo) : (missa?.nome ?? null);
  const linhas = rep ? emOrdem(rep.repertorio_musicas).filter((l) => musicas.has(l.musica_id)) : [];
  // O que chegou de quem montou: a etiqueta e o recado de quando a página abriu (abrir já marca como visto).
  const recebido = rep ? recebidoDe(rep) : null;
  const etiqueta = etiquetaDoRecebido(recebido);
  const dono = rep ? deQuem(rep.nome_do_dono, rep.meu) : null;
  /* Os cantos na ordem, para o "Anterior" e o "Próximo" da tela da cifra (guardado ao abrir um canto) */
  const roteiro: RoteiroDaCifra | null = rep
    ? {
        repertorio: rep.id,
        nome: rep.nome,
        cantos: linhas.map((l) => cantoDoRoteiro(l, musicas.get(l.musica_id)!, doSalvo)),
      }
    : null;

  /* "Editar" (o dono) e "Usar como base" (os outros): a mesma montagem; o Revisar só oferece atualizar o que é meu. */
  function abrirNoMontar() {
    if (!rep) return;
    pedirAbertura({ id: rep.id });
    router.push("/");
  }

  function usarEmOutraMissa(missaId: string, tempo: string | null) {
    if (!rep) return;
    pedirAbertura({ id: rep.id, missaId, tempo });
    // A janela, ao fechar, tira da história a entrada que pôs (history.back): ir ao Montar antes disso fazia o
    // "voltar" dela desfazer a ida. Vai depois do popstate (ou, se ela não tinha entrada, logo em seguida).
    let foi = false;
    const ir = () => {
      if (foi) return;
      foi = true;
      window.removeEventListener("popstate", ir);
      router.push("/");
    };
    window.addEventListener("popstate", ir);
    setTimeout(ir, 600);
  }

  /* a lista dos cantos em texto, para quem canta (com ou sem o app); a mensagem do resultado */
  async function mandarLista(): Promise<Mensagem | null> {
    if (!rep) return null;
    const cantos = linhas.map((l) => {
      const m = musicas.get(l.musica_id)!;
      return { momento: l.momento ?? "Outros cantos", titulo: m.titulo, youtube: m.youtube_url };
    });
    const titulo = nomeDaCelebracao ?? rep.nome;
    return avisoDoCompartilhar(
      await compartilharTexto(titulo, textoParaCompartilhar(titulo, rep.nome, cantos, rep.ano_liturgico))
    );
  }

  async function compartilhar() {
    setMensagem(null);
    if (rep?.meu) {
      setPdfPronto(null);
      setCompartilhando(true);
    } else setMensagem(await mandarLista());
  }

  /* Quem recebeu tira o repertório da própria lista: para tê-lo de novo, o dono compartilha outra vez. */
  async function tirarDaMinhaLista() {
    if (!rep || !user) return;
    const ok = await confirmar({
      titulo: "Tirar da sua lista?",
      texto: (
        <>
          <strong className="font-semibold text-foreground">{rep.nome}</strong> sai dos seus Salvos. Para ver de novo, só
          se {rep.nome_do_dono?.trim() || "quem montou"} compartilhar outra vez.
        </>
      ),
      acao: "Tirar",
      perigo: true,
    });
    if (!ok) return;
    try {
      await tirarPessoa(createSupabaseBrowser(), rep.id, user.id);
    } catch (e) {
      setMensagem({ tipo: "erro", texto: e instanceof Error ? e.message : "O repertório não saiu da sua lista." });
      return;
    }
    contarNovidades();
    deixarRecado({ tipo: "sucesso", texto: `"${rep.nome}" saiu da sua lista.` });
    router.replace("/repertorios");
  }

  async function excluir() {
    if (!rep) return;
    const { paraTodos, pessoas } = acesso;
    const ok = await confirmar({
      titulo: "Excluir repertório?",
      texto: (
        <>
          <strong className="font-semibold text-foreground">{rep.nome}</strong> será excluído
          {paraTodos
            ? ", também para as outras pessoas do app"
            : pessoas > 0
              ? `, também para ${pessoas === 1 ? "a pessoa" : `as ${quantasPessoas(pessoas)}`} com quem foi compartilhado`
              : ""}
          . Esta ação não pode ser desfeita.
        </>
      ),
      acao: "Excluir",
      perigo: true,
    });
    if (!ok) return;
    setExcluindo(true);
    const { error } = await createSupabaseBrowser().from("repertorios").delete().eq("id", rep.id);
    if (error) {
      setExcluindo(false);
      setMensagem({ tipo: "erro", texto: `Erro ao excluir: ${error.message}` });
      return;
    }
    deixarRecado({ tipo: "sucesso", texto: `"${rep.nome}" excluído.` });
    router.replace("/repertorios");
  }

  const maisAcoes: AcaoDoMenu[] = [];
  // O repertório do tempo não vai para uma missa: as sugestões de uma missa são outras.
  if (!tempo)
    maisAcoes.push({ rotulo: "Usar em outra missa", icone: <Repeat />, aoEscolher: () => setEscolhendoMissa(true) });
  if (rep?.meu)
    maisAcoes.push({
      rotulo: "Excluir…",
      icone: <Trash2 />,
      perigo: true,
      desabilitada: excluindo,
      aoEscolher: () => void excluir(),
    });
  // O que está em "Todos" continua na lista de todos: não há o que tirar.
  else if (recebido && !rep?.para_todos)
    maisAcoes.push({
      rotulo: "Tirar da minha lista…",
      icone: <FolderMinus />,
      perigo: true,
      aoEscolher: () => void tirarDaMinhaLista(),
    });

  return (
    <div className={cn("mx-auto max-w-2xl px-4 sm:pt-8", pdfPronto ? "pb-44" : "pb-8")}>
      <Cabecalho
        className="mb-3"
        titulo={
          rep ? (
            <>
              <span className="sm:hidden">Repertório</span>
              <span className="hidden sm:inline">{rep.nome}</span>
            </>
          ) : (
            "Repertório"
          )
        }
        descricao={nomeDaCelebracao ?? undefined}
        aoVoltar={voltar}
        acoes={
          rep &&
          maisAcoes.length > 0 && <MenuDeAcoes rotulo={`Mais ações de ${rep.nome}`} acoes={maisAcoes} />
        }
      />
      <Aviso mensagem={mensagem} aoFechar={() => setMensagem(null)} className="mb-3" />

      {naoAchou && (
        <div className="py-16 text-center text-sm text-muted-foreground">
          <p className="mx-auto max-w-sm">
            Este repertório não está disponível: pode ter sido excluído, ou quem montou não o compartilhou com você.
          </p>
          <Link href="/repertorios" className="mt-4 inline-block font-semibold text-primary underline-offset-2 hover:underline">
            Ver os repertórios salvos
          </Link>
        </div>
      )}

      {!rep && !naoAchou && !mensagem && (
        <p className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Carregando o repertório...
        </p>
      )}

      {rep && (
        <div data-cor={cor ?? undefined} className="space-y-3">
          <div>
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <span aria-hidden className={cn("h-2 w-2 rounded-full", cor ? "bg-liturgica" : "bg-border")} />
              {tempo ? `${tempo} · repertório do tempo` : grupoDa(missa)}
            </p>
            {/* No computador o nome já é o título da página. */}
            <h2 className="mt-1 font-serif text-xl font-semibold leading-snug sm:hidden">{rep.nome}</h2>
            {/* O nome da missa (ou do tempo), quando o do repertório é outro. */}
            {nomeDaCelebracao !== rep.nome && <p className="mt-0.5 text-sm sm:hidden">{nomeDaCelebracao ?? "—"}</p>}
            <p className="mt-0.5 text-xs text-muted-foreground">
              {[
                !tempo && rotuloDoTipo(rep.tipo_missa),
                rep.ano_liturgico && `Ano ${rep.ano_liturgico}`,
                `salvo em ${new Date(rep.updated_at).toLocaleDateString("pt-BR")}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {/* Como os cantos saem no PDF "Como salvo": as mesmas palavras da folha e do "Revisar e gerar". */}
            {linhas.length > 0 && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                {resumoDosFormatos(
                  linhas.map((l) => ({ musica: musicas.get(l.musica_id)!, formato: formatoDe(l.tipo_exportacao) }))
                )}
              </p>
            )}
            {(etiqueta || dono) && (
              <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                {etiqueta && (
                  <span className="rounded-full bg-dourado-suave px-2 py-0.5 text-[11px] font-semibold text-dourado-texto">
                    {etiqueta}
                  </span>
                )}
                {dono && (
                  <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
                    <UserRound className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{dono}</span>
                  </span>
                )}
              </p>
            )}
          </div>

          {recebido?.recado && (
            <div className="flex items-start gap-2 rounded-xl border border-dourado/30 bg-dourado-suave/60 px-3 py-2 text-sm">
              <MessageCircle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-dourado-texto" />
              <p className="min-w-0 [overflow-wrap:anywhere]">
                <span className="sr-only">Recado: </span>
                {recebido.recado}
              </p>
            </div>
          )}

          {/* No celular, Editar e PDF lado a lado e o Compartilhar embaixo; no computador, os três numa linha. */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
            {rep.meu ? (
              <Acao
                principal
                icone={<Pencil />}
                rotulo="Editar"
                detalhe="Trocar cantos e tons"
                aoTocar={abrirNoMontar}
              />
            ) : (
              <Acao
                principal
                icone={<ListMusic />}
                rotulo="Usar como base"
                detalhe="Para montar o seu"
                aoTocar={abrirNoMontar}
              />
            )}
            <Acao
              icone={<FileDown />}
              rotulo="PDF"
              detalhe="Para imprimir ou o celular"
              desabilitada={linhas.length === 0}
              aoTocar={() => {
                setPdfPronto(null);
                setFolhaAberta(true);
              }}
            />
            <Acao
              className="col-span-2 sm:col-span-1"
              icone={<Share2 />}
              rotulo="Compartilhar"
              detalhe={rep.meu ? quemVe(acesso.paraTodos, acesso.pessoas) : "Os cantos e os links para ouvir"}
              desabilitada={!rep.meu && linhas.length === 0}
              aoTocar={() => void compartilhar()}
            />
          </div>

          <section className="rounded-2xl border bg-card px-3.5 pb-1 pt-3">
            <h2 className="font-serif text-base font-semibold">{tempo ? "Na ordem dos momentos" : "Na ordem da missa"}</h2>
            {linhas.length === 0 ? (
              <p className="py-3 text-sm text-muted-foreground">Este repertório não tem músicas.</p>
            ) : (
              <ol className="mt-1 divide-y">
                {linhas.map((l, i) => (
                  <li key={`${i}-${l.musica_id}`}>
                    <LinhaDoSalvo
                      linha={l}
                      musica={musicas.get(l.musica_id)!}
                      posicao={i}
                      doSalvo={doSalvo}
                      aoAbrirNoApp={() => roteiro && guardarRoteiro(roteiro)}
                    />
                  </li>
                ))}
              </ol>
            )}
          </section>
          {linhas.length > 0 && (
            <p className="px-1 text-xs text-muted-foreground">
              Tocar num canto abre a letra ou a cifra (no tom salvo), ou o PDF.
            </p>
          )}
        </div>
      )}

      {folhaAberta && rep && (
        <FolhaDoPdf
          tipo={tempo ? "tempo" : "missa"}
          resumo={`${rep.nome} · ${linhas.length} ${linhas.length === 1 ? "canto" : "cantos"}`}
          capa={{
            titulo: nomeDaCelebracao ?? rep.nome,
            chamada: tempo ? "Repertório do tempo" : "Repertório da missa",
            cor: corDoPdf(cor),
            ano: rep.ano_liturgico,
          }}
          cantos={cantosDasLinhas(rep.repertorio_musicas, (id) => musicas.get(id), doSalvo)}
          escolherFormato
          nomeDoArquivo={rep.nome}
          aoGerado={setPdfPronto}
          aoFechar={() => setFolhaAberta(false)}
        />
      )}

      {pdfPronto && <PdfPronto gerado={pdfPronto} aoFechar={() => setPdfPronto(null)} />}

      {compartilhando && rep && (
        <FolhaDoCompartilhar
          repertorio={rep}
          paraTodos={acesso.paraTodos}
          aoMudar={setAcesso}
          aoMandarLista={mandarLista}
          aoFechar={() => setCompartilhando(false)}
        />
      )}

      {escolhendoMissa && rep && (
        <JanelaDeMissas
          missas={missas.filter((m) => m.tempos.length > 0)}
          valor={rep.missa_id ?? ""}
          tempo={null}
          aoEscolher={usarEmOutraMissa}
          aoFechar={() => setEscolhendoMissa(false)}
        />
      )}
    </div>
  );
}

/** Um dos botões grandes (como os da página da música): o ícone num círculo, o nome e o detalhe. */
function Acao({
  principal = false,
  icone,
  rotulo,
  detalhe,
  desabilitada = false,
  className,
  aoTocar,
}: {
  principal?: boolean;
  icone: ReactNode;
  rotulo: string;
  detalhe: string;
  desabilitada?: boolean;
  className?: string;
  aoTocar: () => void;
}) {
  return (
    <button
      type="button"
      onClick={aoTocar}
      disabled={desabilitada}
      className={cn(
        "flex min-h-14 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors disabled:opacity-70",
        principal ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90" : "bg-card hover:bg-accent",
        className
      )}
    >
      <span
        aria-hidden
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-full [&_svg]:h-[17px] [&_svg]:w-[17px]",
          principal ? "bg-primary-foreground/15" : "bg-secondary text-primary"
        )}
      >
        {icone}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold leading-tight">{rotulo}</span>
        <span className={cn("block text-xs", principal ? "opacity-80" : "text-muted-foreground")}>{detalhe}</span>
      </span>
    </button>
  );
}

/**
 * Como um canto do salvo sai: o formato salvo ou, sem ele, o próximo que a música tem (`formatoQueSai`); a cifra
 * digitada no tom salvo, a letra, o PDF da cifra ou da partitura, ou nada (no PDF, só o título).
 */
function comoSai(linha: MusicaDoSalvo, musica: MusicaDoPdf) {
  const salvo = formatoDe(linha.tipo_exportacao);
  const formato = formatoQueSai(musica, salvo);
  // O formato salvo, que a música não tem (a partitura saiu depois, por exemplo): sai o próximo que ela tiver.
  const trocou = formato !== null && formato !== salvo;
  const tom = linha.tom ?? musica.tom_original;
  const digitada = usaCifraDigitada(musica, formato);
  const letra = formato === "letra";
  const pdf =
    formato === "cifra" && !digitada ? musica.cifra_pdf_url : formato === "partitura" ? musica.partitura_pdf_url : null;
  return { salvo, formato, trocou, tom, digitada, letra, pdf };
}

/** O canto no roteiro da tela da cifra (lib/roteiro-da-cifra.ts); na Aclamação, com o versículo do salvo. */
function cantoDoRoteiro(linha: MusicaDoSalvo, musica: MusicaDoPdf, doSalvo: VersiculoDoSalvo): CantoDoRoteiro {
  const s = comoSai(linha, musica);
  return {
    versiculo: doSalvo && musica.versiculo_da_missa && ehAclamacao(linha.momento) ? doSalvo.versiculo.id : null,
    id: musica.id,
    momento: linha.momento ?? "Outros cantos",
    titulo: musica.titulo,
    abre: s.digitada ? "cifra" : s.letra ? "letra" : s.pdf ? "pdf" : "nada",
    tom: s.digitada ? s.tom : null,
    anotacao: linha.anotacao,
    pdf: s.pdf,
    pdfDe: s.pdf ? (s.formato === "partitura" ? "partitura" : "cifra") : null,
  };
}

/**
 * Um canto do salvo: o momento, o título e o que vai no PDF (`comoSai`; quando o formato troca, a linha avisa).
 * A letra e a cifra digitadas abrem no app, a cifra no tom salvo (o "voltar" volta para cá), com o roteiro do
 * salvo (o "Anterior" e o "Próximo" da tela da cifra); o PDF da cifra ou da partitura abre fora. Sem nada, não
 * abre: no PDF, sai só o título.
 */
function LinhaDoSalvo({
  linha,
  musica,
  posicao,
  doSalvo,
  aoAbrirNoApp,
}: {
  linha: MusicaDoSalvo;
  musica: MusicaDoPdf;
  /** A posição do canto no salvo (a do roteiro). */
  posicao: number;
  doSalvo: VersiculoDoSalvo;
  aoAbrirNoApp: () => void;
}) {
  const { salvo, formato, trocou, tom, digitada, letra, pdf } = comoSai(linha, musica);

  const classe = "grid grid-cols-[5.5rem_minmax(0,1fr)_auto_1rem] items-center gap-2 py-2.5 sm:grid-cols-[8rem_minmax(0,1fr)_auto_1rem]";
  const conteudo = (
    <>
      <span className="text-xs text-muted-foreground">{linha.momento ?? ""}</span>
      <span className="text-sm leading-snug">
        {musica.titulo}
        {trocou && (
          <span className="mt-0.5 block text-[11px] leading-snug text-amber-700 dark:text-amber-400">
            Salvo em {rotuloDoFormato(salvo).toLowerCase()}, que esta música não tem
          </span>
        )}
        {linha.anotacao && <AnotacaoDoCanto texto={linha.anotacao} className="mt-1" />}
      </span>
      <EtiquetaDoFormato formato={digitada || letra || pdf ? formato : null} tom={digitada ? tom : null} aviso={trocou} />
      {digitada || letra ? (
        <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
      ) : pdf ? (
        <ArrowUpRight className="h-4 w-4 text-muted-foreground" aria-hidden />
      ) : (
        <span />
      )}
    </>
  );

  if (digitada || letra)
    return (
      <Link
        href={enderecoDoCanto(cantoDoRoteiro(linha, musica, doSalvo), posicao)}
        onClick={aoAbrirNoApp}
        className={cn(classe, "-mx-1.5 rounded-lg px-1.5 transition-colors hover:bg-accent/50")}
      >
        {conteudo}
      </Link>
    );
  if (pdf)
    return (
      <a
        href={pdf}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(classe, "-mx-1.5 rounded-lg px-1.5 transition-colors hover:bg-accent/50")}
      >
        {conteudo}
      </a>
    );
  return <div className={classe}>{conteudo}</div>;
}
