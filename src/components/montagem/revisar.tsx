"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, FileDown, FileMusic, FileText, Loader2, Music2, Share2 } from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { Aviso, type Mensagem } from "@/components/aviso";
import { Cabecalho } from "@/components/cabecalho";
import { useConfirmar } from "@/components/confirmacao";
import { AnotacaoDoCanto } from "@/components/anotacao-do-canto";
import { EtiquetaDoFormato } from "@/components/etiqueta-do-formato";
import { FolhaDoPdf, type PdfGerado } from "@/components/gerar-pdf";
import { QuemVe } from "@/components/quem-ve";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AnoLiturgico } from "@/lib/ano-liturgico";
import { anotacaoLimpa } from "@/lib/anotacao";
import { avisoDoCompartilhar, compartilharTexto, textoParaCompartilhar } from "@/lib/compartilhar";
import { corDoPdf, type CantoDaFolha } from "@/lib/folha-pdf";
import { FORMATOS, formatoQueSai, rotuloDoFormato, temFormato, usaCifraDigitada, type Formato } from "@/lib/itens-pdf";
import type { CorLiturgica } from "@/lib/liturgia";
import type { MissaDoCadastro } from "@/lib/missas";
import { quemVe } from "@/lib/pessoas";
import { tempoDoId } from "@/lib/repertorio-do-tempo";
import { chaveDoCanto, rotuloDoTipo, type ItemDoRepertorio, type TipoDeMissa } from "@/lib/tipos-de-missa";
import { cn } from "@/lib/utils";
import { ehAclamacao } from "@/lib/versiculos";
import { Conclusao, type SalvoNaConclusao } from "./conclusao";
import { FolhaDoCanto } from "./folha-do-canto";
import type { Musica } from "./tipos";
import type { VersiculoDaMontagem } from "./versiculo";

/** `para_todos` e `pessoas` (com quantas foi compartilhado): quem vê o que vai ser atualizado (023). */
type Salvo = { id: string; nome: string; updated_at: string; para_todos: boolean; pessoas: number };

/** Onde o repertório vai: um salvo (o id), um novo ou nenhum (só o PDF). */
const NOVO = "novo";
const SO_PDF = "so-pdf";

const ICONE: Record<Formato, typeof Music2> = { letra: FileText, cifra: Music2, partitura: FileMusic };

/**
 * Ao abrir a letra, a cifra ou a música pela folha do canto: o "Salvar como" e a rolagem, para a volta (a home
 * volta ao Revisar pela entrada da história, page.tsx). Na sessão, com o prefixo que o "Sair" apaga.
 */
const CHAVE_DA_VOLTA = "repertorio-revisar";
type Volta = { destino: string; nomeNovo: string; paraTodos?: boolean; rolagem: number };

function lerVolta(): Volta | null {
  try {
    const valor = sessionStorage.getItem(CHAVE_DA_VOLTA);
    return valor ? (JSON.parse(valor) as Volta) : null;
  } catch {
    return null;
  }
}

/** Marca, no `history.state`, a entrada da tela de conclusão (a da folha do PDF, trocada depois de gerar). */
export const NA_CONCLUSAO = "conclusaoDoPdf";

/** O PDF gerado e onde ficou salvo: a tela de conclusão. */
type Concluido = { missaId: string; gerado: PdfGerado; salvo: SalvoNaConclusao | null };

/**
 * A última conclusão, fora do componente: o "Ver o repertório salvo" sai da home, e o "voltar" de lá a encontra
 * de novo (a entrada da história é a dela). Recarregar a página a perde (o PDF era só da memória): aí o Revisar
 * tira a entrada que sobrou.
 */
let conclusaoGuardada: Concluido | null = null;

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
 * cifra digitada, a anotação para quem toca, 021, e o "Ver"); nenhum botão na linha (decisão do usuário, 2026-12-04, a P2 de
 * docs/proposta-revisar-previa.html). Depois, onde salvar (um novo, atualizar o salvo que se está editando ou só
 * gerar o PDF), que a barra de baixo repete numa linha. "Gerar PDF" abre a folha das escolhas do PDF
 * (components/gerar-pdf.tsx), que salva pela RPC `salvar_repertorio` (atômica) e gera o PDF em `/api/merge-pdfs`.
 *
 * O repertório de um tempo inteiro (`missa` é o tempo, lib/repertorio-do-tempo.ts) salva o tempo, sem a missa
 * nem o tipo de missa, e só oferece os salvos do mesmo tempo.
 *
 * O formato, o tom e a anotação são de cada canto (a mesma música na entrada e no final pode sair em dois tons,
 * `chaveDoCanto`) e ficam na montagem: voltar e mudar um canto não os perde. A montagem aberta de um salvo
 * (`salvoId`: "Começar por ele", "Editar" ou o já salvo nesta montagem) vem marcada para atualizá-lo, e só ele
 * pode ser atualizado; sem ele, um novo (decisão do usuário, 2026-12-04: ninguém sobrescreve sem querer outro
 * repertório da missa). O salvo de outra pessoa (023) serve de base e não se atualiza: só há o novo. No novo, quem
 * monta diz quem vê: só ele (o padrão; depois dá para compartilhar) ou todos.
 *
 * "Compartilhar", no cabeçalho, manda para quem canta o texto com os cantos e os links do YouTube
 * (lib/compartilhar.ts), sem precisar salvar; os cantos sem PDF nem cifra vão também.
 *
 * O ano litúrgico (`ano`, quando aparece na montagem) vai embaixo do nome da missa, no salvo, no PDF e no texto do
 * WhatsApp. Ainda sem confirmar, a faixa (`lembreteDoAno`) lembra, sem impedir o PDF.
 *
 * Gerado o PDF, a tela de conclusão (`Conclusao`) fica no lugar do Revisar, na entrada da história que era a da
 * folha (`NA_CONCLUSAO`): mandar ou abrir o PDF, gerar outro, compartilhar a lista, ver o salvo, concluir.
 * O "voltar" volta ao Revisar, onde ele estava.
 *
 * Na Aclamação, a música cujo versículo vem da missa (migração 020) sai com o versículo depois do refrão (o da
 * missa no ano, ou o escolhido para esta celebração, que vai no salvo); a linha diz em âmbar o que falta ("Versículo
 * Mc 1,15 sem os acordes", "Esta missa ainda não tem o versículo"), e a folha do canto deixa resolver.
 */
export function Revisar({
  missa,
  cor,
  tipoMissa,
  ano,
  lembreteDoAno,
  salvoId,
  aoSalvar,
  escolhidas,
  formato,
  aoMudarFormato,
  formatoPorCanto,
  aoMudarFormatoDoCanto,
  tomPorCanto,
  aoMudarTom,
  aoVoltarAoTomOriginal,
  anotacoes,
  aoAnotar,
  aoVoltar,
  aoConcluir,
  versiculo,
}: {
  /** A missa ou, no repertório do tempo, o tempo (`missaDoTempo`). */
  missa: MissaDoCadastro;
  /** A cor litúrgica da tela (a do PDF). */
  cor: CorLiturgica | null;
  tipoMissa: TipoDeMissa;
  /** O ano litúrgico da montagem; null quando o ano não aparece (as leituras da missa não mudam). */
  ano: AnoLiturgico | null;
  /** A faixa do ano, quando ele ainda não foi confirmado (components/montagem/ano.tsx). */
  lembreteDoAno: ReactNode;
  /** O repertório salvo de onde a montagem veio (quando é desta missa, vem marcado). */
  salvoId: string | null;
  /** Salvou (atualizou ou criou): o id e o nome. */
  aoSalvar: (id: string, nome: string) => void;
  /** Os cantos na ordem dos momentos (a mesma música pode estar em dois). */
  escolhidas: { item: ItemDoRepertorio; musica: Musica }[];
  formato: Formato;
  aoMudarFormato: (f: Formato) => void;
  /** De cada canto (`chaveDoCanto`): o formato, só quando difere, e o tom, só quando não é o original. */
  formatoPorCanto: Record<string, Formato>;
  aoMudarFormatoDoCanto: (canto: string, f: Formato) => void;
  tomPorCanto: Record<string, string>;
  aoMudarTom: (canto: string, m: Musica, delta: number) => void;
  aoVoltarAoTomOriginal: (canto: string) => void;
  /** O recado para quem toca cada canto (021): vai no salvo e no PDF, não no WhatsApp. */
  anotacoes: Record<string, string>;
  aoAnotar: (canto: string, texto: string) => void;
  aoVoltar: () => void;
  /** Da conclusão ("Concluir"): descarta a montagem e volta a "Qual é a missa?". */
  aoConcluir: () => void;
  /** O versículo da Aclamação (components/montagem/versiculo.tsx). */
  versiculo: VersiculoDaMontagem;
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
  const [paraTodos, setParaTodos] = useState(volta?.paraTodos ?? false);
  const [folhaAberta, setFolhaAberta] = useState(false);
  // O canto com a folha aberta (a posição dele na lista).
  const [cantoAberto, setCantoAberto] = useState<number | null>(null);
  const [mensagem, setMensagem] = useState<Mensagem | null>(null);
  const confirmar = useConfirmar();
  // O PDF gerado (a tela de conclusão). De volta do repertório salvo, a que estava.
  const [concluido, setConcluido] = useState<Concluido | null>(() =>
    typeof window !== "undefined" && history.state?.[NA_CONCLUSAO] && conclusaoGuardada?.missaId === missa.id
      ? conclusaoGuardada
      : null
  );
  // O salvo pelo `salvar` de agora (null em "Só gerar o PDF"), para a conclusão.
  const ultimoSalvo = useRef<SalvoNaConclusao | null>(null);
  // Onde o Revisar estava quando a conclusão abriu (o "voltar" dela volta para lá).
  const rolagemDoRevisar = useRef(0);

  /* Só se atualiza o salvo que se está editando: o aberto no Montar, se for desta missa (ou deste tempo), vem
     marcado. Os outros salvos da missa não aparecem (decisão do usuário, 2026-12-04: atualizar um deles por engano
     o sobrescreveria com outra montagem). Sem salvo aberto, só o novo e o PDF; no "Usar em outra missa", o de
     origem é de outra missa e também não aparece; nem o de outra pessoa, que o banco não deixa mudar. */
  useEffect(() => {
    if (!salvoId) return;
    const consulta = supabase
      .from("repertorios")
      .select("id, nome, updated_at, meu, para_todos, repertorio_pessoas(count)")
      .eq("id", salvoId);
    (tempo ? consulta.eq("tempo", tempo) : consulta.eq("missa_id", missa.id)).then(({ data, error }) => {
      if (error) {
        setMensagem({ tipo: "erro", texto: `Erro ao ver o repertório salvo: ${error.message}` });
        setSalvos([]);
        return;
      }
      type Linha = Omit<Salvo, "pessoas"> & { meu: boolean; repertorio_pessoas: { count: number }[] };
      const lista: Salvo[] = ((data ?? []) as unknown as Linha[])
        .filter((s) => s.meu)
        .map((s) => ({
          id: s.id,
          nome: s.nome,
          updated_at: s.updated_at,
          para_todos: s.para_todos,
          pessoas: s.repertorio_pessoas[0]?.count ?? 0,
        }));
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

  /* Recarregou na conclusão (o PDF era só da memória): tira a entrada dela, e fica o Revisar. Uma vez só (o
     React do `yarn dev` roda o efeito duas vezes). */
  const entradaVelha = useRef(false);
  useEffect(() => {
    if (entradaVelha.current || concluido || !history.state?.[NA_CONCLUSAO]) return;
    entradaVelha.current = true;
    history.back();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* o "voltar" da conclusão: o Revisar de novo */
  useEffect(() => {
    if (!concluido) return;
    const aoVoltar = () => {
      if (history.state?.[NA_CONCLUSAO]) return;
      conclusaoGuardada = null;
      setConcluido(null);
    };
    window.addEventListener("popstate", aoVoltar);
    return () => window.removeEventListener("popstate", aoVoltar);
  }, [concluido]);

  /* a conclusão começa no alto; o Revisar volta onde estava */
  const mostrando = concluido !== null;
  const mostrandoAntes = useRef(mostrando);
  useEffect(() => {
    if (mostrandoAntes.current === mostrando) return;
    mostrandoAntes.current = mostrando;
    window.scrollTo(0, mostrando ? 0 : rolagemDoRevisar.current);
  }, [mostrando]);

  /* de volta: a lista onde estava */
  useEffect(() => {
    if (!volta) return;
    esquecerAVoltaDoRevisar();
    requestAnimationFrame(() => window.scrollTo(0, volta.rolagem));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* formato de um canto: o escolhido nele; senão o do repertório, se a música tiver, ou o próximo que ela tem (a
     ordem do Cantate: `formatoQueSai`) */
  const tipoPadrao = (m: Musica): Formato => formatoQueSai(m, formato) ?? formato;
  const tipoEfetivo = (item: ItemDoRepertorio, m: Musica): Formato =>
    formatoPorCanto[chaveDoCanto(item.id, m.id)] ?? tipoPadrao(m);
  /* o tom escolhido no canto (null = o original) e o tom em que ele sai */
  const tomEscolhido = (item: ItemDoRepertorio, m: Musica) => tomPorCanto[chaveDoCanto(item.id, m.id)] ?? null;
  const tomDe = (item: ItemDoRepertorio, m: Musica) => tomEscolhido(item, m) ?? m.tom_original;
  const anotacaoDe = (item: ItemDoRepertorio, m: Musica) => anotacaoLimpa(anotacoes[chaveDoCanto(item.id, m.id)]);
  const semNada = (m: Musica) => FORMATOS.every((f) => !temFormato(m, f));
  /* o que sai do canto: null = só o título */
  const queSai = (item: ItemDoRepertorio, m: Musica): Formato | null => (semNada(m) ? null : tipoEfetivo(item, m));
  const aberto = cantoAberto === null ? null : (escolhidas[cantoAberto] ?? null);
  const chaveDoAberto = aberto ? chaveDoCanto(aberto.item.id, aberto.musica.id) : "";

  /* os cantos para a folha do PDF, na ordem dos momentos: cada um no formato e no tom escolhidos */
  const cantosDaFolha: CantoDaFolha[] = escolhidas.map(({ item, musica: m }) => ({
    momento: item.rotulo,
    musica: m,
    formato: tipoEfetivo(item, m),
    tom: tomEscolhido(item, m),
    versiculo: versiculo.blocoDo(m, item.momento),
    anotacao: anotacaoDe(item, m),
  }));

  /* O que falta no versículo do canto da Aclamação (só quando sai a letra ou a cifra digitada, que o levam). */
  function faltaNoVersiculo(item: ItemDoRepertorio, m: Musica, sai: Formato | null): string | null {
    if (!ehAclamacao(item.momento) || !m.versiculo_da_missa || !versiculo.tipo || versiculo.carregando) return null;
    if (sai !== "letra" && !usaCifraDigitada(m, sai)) return null;
    if (!versiculo.atual)
      return versiculo.tipo === "muda"
        ? "O versículo desta celebração não foi escolhido"
        : "Esta missa ainda não tem o versículo";
    if (sai === "letra" || versiculo.cifraDe(m.id)) return null;
    const qual = versiculo.atual.referencia ? `Versículo ${versiculo.atual.referencia}` : "O versículo";
    return versiculo.acordesAntigos(m.id) ? `${qual} com os acordes do texto antigo` : `${qual} sem os acordes`;
  }

  /* o texto para quem canta: todos os cantos, na ordem da missa (salvar não é preciso); a mensagem do resultado */
  async function compartilharALista(): Promise<Mensagem | null> {
    const cantos = escolhidas.map(({ item, musica: m }) => ({
      momento: item.rotulo,
      titulo: m.titulo,
      youtube: m.youtube_url,
    }));
    return avisoDoCompartilhar(
      await compartilharTexto(missa.nome, textoParaCompartilhar(missa.nome, null, cantos, ano))
    );
  }

  async function compartilhar() {
    setMensagem(null);
    setMensagem(await compartilharALista());
  }

  /* O PDF baixou: a conclusão, no lugar do Revisar (a folha troca a entrada dela pela da conclusão). */
  function aoGerado(gerado: PdfGerado) {
    const novo = { missaId: missa.id, gerado, salvo: ultimoSalvo.current };
    if (!concluido) rolagemDoRevisar.current = window.scrollY;
    conclusaoGuardada = novo;
    setConcluido(novo);
  }

  function voltarDaConclusao() {
    if (history.state?.[NA_CONCLUSAO]) history.back();
    else {
      conclusaoGuardada = null;
      setConcluido(null);
    }
  }

  /* "Concluir": sem salvar, a montagem se perde (o PDF já está no aparelho); pergunta antes. */
  async function concluir() {
    if (
      !concluido?.salvo &&
      !(await confirmar({
        titulo: "Concluir sem salvar?",
        texto: "Este repertório não foi salvo: a montagem será descartada. O PDF já está no aparelho.",
        acao: "Concluir",
        perigo: true,
      }))
    )
      return;
    conclusaoGuardada = null;
    aoConcluir();
  }

  /* a folha do canto abre a letra, a cifra ou a música: guarda o "Salvar como" e a rolagem para a volta */
  function irPara(href: string) {
    try {
      sessionStorage.setItem(CHAVE_DA_VOLTA, JSON.stringify({ destino, nomeNovo, paraTodos, rolagem: window.scrollY }));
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

  /* Na folha, antes do PDF: salva (menos em "Só gerar o PDF"). Na ordem dos momentos: cada canto com o momento, o
     formato efetivo e o tom escolhido nele. O erro para a folha. */
  async function salvar(): Promise<string | null> {
    ultimoSalvo.current = null;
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
        tipo: tipoEfetivo(item, m),
        tom: usaCifraDigitada(m, tipoEfetivo(item, m)) ? tomEscolhido(item, m) : null,
        momento: item.rotulo,
        // Sempre vai (nula apaga): o canto sem a chave, do app antigo, mantém a que tinha.
        anotacao: anotacaoDe(item, m),
      })),
      p_tipo_missa: tempo ? null : tipoMissa,
      p_tempo: tempo,
      // Sem o ano na montagem, "" (o banco grava nulo); o app antigo, que não manda nada, não o apaga.
      p_ano_liturgico: ano ?? "",
      // O versículo escolhido para esta celebração (nas missas em que ele muda); "" apaga (o da missa vem dela).
      p_versiculo_id: versiculo.paraSalvar,
      // Quem vê: só no novo. Na atualização (nulo) fica como está; muda pela página do repertório.
      p_para_todos: salvo ? null : paraTodos,
    });
    if (error) throw new Error(`Erro ao salvar o repertório: ${error.message}`);
    // O novo passa a ser o que se está editando: gerar de novo o atualiza, em vez de criar outro.
    if (!salvo && typeof data === "string") {
      setSalvos([{ id: data, nome, updated_at: new Date().toISOString(), para_todos: paraTodos, pessoas: 0 }]);
      setDestino(data);
    }
    const id = salvo?.id ?? (typeof data === "string" ? data : null);
    if (id) {
      aoSalvar(id, nome);
      ultimoSalvo.current = { id, nome, paraTodos: salvo?.para_todos ?? paraTodos };
    }
    return `PDF gerado e repertório "${nome}" salvo.`;
  }

  const folha = folhaAberta && (
    <FolhaDoPdf
      tipo={tempo ? "tempo" : "missa"}
      resumo={`${missa.nome} · ${escolhidas.length} ${escolhidas.length === 1 ? "canto" : "cantos"}`}
      capa={{
        titulo: missa.nome,
        chamada: tempo ? "Repertório do tempo" : "Repertório da missa",
        cor: corDoPdf(cor),
        ano,
      }}
      cantos={cantosDaFolha}
      nomeDoArquivo={
        destino !== NOVO && destino !== SO_PDF
          ? (salvos?.find((s) => s.id === destino)?.nome ?? missa.nome)
          : destino === NOVO
            ? nomeNovo.trim()
            : missa.nome
      }
      antesDeGerar={salvar}
      aoGerado={aoGerado}
      entradaDepois={NA_CONCLUSAO}
      aoFechar={() => setFolhaAberta(false)}
    />
  );

  if (concluido)
    return (
      <>
        <Conclusao
          missa={missa.nome}
          gerado={concluido.gerado}
          salvo={concluido.salvo}
          aoVoltar={voltarDaConclusao}
          aoGerarOutro={() => setFolhaAberta(true)}
          aoCompartilhar={compartilharALista}
          aoConcluir={() => void concluir()}
        />
        {folha}
      </>
    );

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
          <p className="text-xs text-muted-foreground">
            {tempo ? "Repertório do tempo" : rotuloDoTipo(tipoMissa)}
            {ano && ` · Ano ${ano}`}
          </p>
        </div>
        {lembreteDoAno}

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
                  const sai = queSai(item, m);
                  // Não sai no formato de todos porque a música não o tem (e ninguém escolheu outro nela).
                  const motivo = !sai
                    ? "Não tem letra, cifra nem partitura"
                    : sai !== formato && sai === tipoPadrao(m)
                      ? `Não tem ${rotuloDoFormato(formato).toLowerCase()}`
                      : null;
                  const doVersiculo = faltaNoVersiculo(item, m, sai);
                  const anotacao = anotacaoDe(item, m);
                  return (
                    <li
                      key={chaveDoCanto(item.id, m.id)}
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
                          {[motivo, doVersiculo].filter(Boolean).map((texto) => (
                            <span
                              key={texto}
                              className="mt-0.5 block text-xs leading-snug text-amber-700 dark:text-amber-400"
                            >
                              {texto}
                            </span>
                          ))}
                          {anotacao && <AnotacaoDoCanto texto={anotacao} className="mt-1" />}
                        </span>
                        <EtiquetaDoFormato
                          formato={sai}
                          tom={usaCifraDigitada(m, sai) ? tomDe(item, m) : null}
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
              Toque num canto para mudar como ele sai ou escrever uma anotação para quem toca.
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
                  <>
                    <Input
                      aria-label="Nome do repertório"
                      className="h-11 text-base sm:text-sm"
                      value={nomeNovo}
                      maxLength={120}
                      onChange={(e) => setNomeNovo(e.target.value)}
                    />
                    <p className="mb-1.5 mt-3 text-sm font-medium">Quem vê</p>
                    <QuemVe paraTodos={paraTodos} aoMudar={setParaTodos} />
                  </>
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
                    quemVe(s.para_todos, s.pessoas),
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
          formato={queSai(aberto.item, aberto.musica)}
          padrao={formatoQueSai(aberto.musica, formato)}
          tom={tomDe(aberto.item, aberto.musica)}
          tomMudado={tomEscolhido(aberto.item, aberto.musica) !== null}
          versiculo={ehAclamacao(aberto.item.momento) ? versiculo : null}
          aoMudarFormato={(f) => aoMudarFormatoDoCanto(chaveDoAberto, f)}
          aoMudarTom={(d) => aoMudarTom(chaveDoAberto, aberto.musica, d)}
          aoVoltarAoTomOriginal={() => aoVoltarAoTomOriginal(chaveDoAberto)}
          anotacao={anotacoes[chaveDoAberto] ?? ""}
          aoAnotar={(texto) => aoAnotar(chaveDoAberto, texto)}
          aoIr={irPara}
          aoFechar={() => setCantoAberto(null)}
        />
      )}

      {folha}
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
    <div>
      <button
        type="button"
        role="radio"
        aria-checked={marcada}
        onClick={aoMarcar}
        className="flex w-full items-start gap-3 px-4 py-3 text-left"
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
      {children && <div className="pb-3 pl-12 pr-4">{children}</div>}
    </div>
  );
}
