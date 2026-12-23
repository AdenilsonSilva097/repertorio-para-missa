"use client";

import {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ChevronDown, ChevronUp, CircleCheck, ClipboardPaste, Info, Pencil } from "lucide-react";
import { Cifra } from "@/components/cifra";
import { useConfirmar } from "@/components/confirmacao";
import { TELA, useMidia } from "@/components/use-midia";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  analisarCifra,
  lerChordPro,
  paraAcordesEmCima,
  paraChordPro,
  tipoDaLinha,
  TONS_MAIORES,
  TONS_MENORES,
} from "@/lib/cifras";
import { linhasDaCifra } from "@/lib/cifra-linhas";
import {
  letraEmMaiusculas,
  letraEmMinusculas,
  nomeEmMinusculas,
  tituloEmMinusculas,
} from "@/lib/minusculas";
import { acordesDoTexto, frasesDoVersiculo, textoSemAcordes } from "@/lib/versiculos";

const EXEMPLO = `A                      E
Esperamos o Senhor que vem,
F#m             D         E
com as lâmpadas acesas na mão;`;

/**
 * Onde se cola (a tela cheia e o computador largo). No resumo do formulário não aparece: o título "Letra ou
 * cifra" e o "Colar a letra ou cifra" já dizem o resto.
 */
const EXPLICACAO = "Cole de qualquer site, com ou sem os acordes em cima da letra. Com os acordes, dá para mudar o tom.";

/** Título e autores da música, que passam para minúsculas junto com a letra (se estiverem em maiúsculas). */
export type TextosDaMusica = { titulo: string; autorLetra: string; autorMelodia: string };

const textosEmMinusculas = (t: TextosDaMusica): TextosDaMusica => ({
  titulo: tituloEmMinusculas(t.titulo),
  autorLetra: nomeEmMinusculas(t.autorLetra),
  autorMelodia: nomeEmMinusculas(t.autorMelodia),
});

const mesmosTextos = (a?: TextosDaMusica, b?: TextosDaMusica) =>
  a === b ||
  (!!a && !!b && a.titulo === b.titulo && a.autorLetra === b.autorLetra && a.autorMelodia === b.autorMelodia);

/** O texto lido: o ChordPro, as linhas com acordes, o tom provável e se a letra está em maiúsculas (null sem texto). */
function analisar(texto: string) {
  const chordpro = paraChordPro(texto);
  return chordpro ? { chordpro, ...analisarCifra(chordpro), emMaiusculas: letraEmMaiusculas(chordpro) } : null;
}

/** Os tons para escolher. `provavel`, o deduzido pelos acordes, vem marcado (na tela cheia). */
function ItensDoTom({ provavel }: { provavel?: string | null }) {
  const item = (t: string) => (
    <SelectItem key={t} value={t}>
      {t}
      {t === provavel && " · provável"}
    </SelectItem>
  );
  return (
    <SelectContent>
      <SelectItem value="nenhum">Não informado</SelectItem>
      <SelectGroup>
        <SelectLabel>Maiores</SelectLabel>
        {TONS_MAIORES.map(item)}
      </SelectGroup>
      <SelectGroup>
        <SelectLabel>Menores</SelectLabel>
        {TONS_MENORES.map(item)}
      </SelectGroup>
    </SelectContent>
  );
}

/**
 * A letra ou a cifra em texto no cadastro da música: cola-se de qualquer site, com os acordes em cima da letra ou
 * só a letra (migração 016: sem acordes, a música tem a "Letra"; com eles, a "Cifra" e a "Letra"). O app
 * reconhece os acordes e o tom provável e mostra a prévia; sem acordes, o tom sai (fica nulo). Ao salvar, o texto vira ChordPro
 * (`prepararCifraParaSalvar`), que é o que permite mudar o tom depois. Com a letra em maiúsculas (comum
 * nas cifras da internet), oferece "Passar para minúsculas", que dá para desfazer.
 *
 * No computador largo (como no Cantate), a prévia fica sempre ao lado da cifra, e a caixa cresce com o
 * texto: as duas descem juntas com a página. Quem usa deixa o bloco sair da coluna do formulário nessa
 * largura (o formulário da música faz isso). No celular e no tablet, o formulário mostra só o resumo (o
 * começo da letra desenhado e o que foi reconhecido), e "Editar a letra ou cifra" abre a tela cheia
 * (`TelaDaCifra`; `docs/proposta-editor-cifra-celular.html`, a opção A).
 */
export function EditorDeCifra({
  id,
  cifra,
  aoMudarCifra,
  tomOriginal,
  aoMudarTom,
  textos,
  aoMudarTextos,
}: {
  id: string;
  cifra: string;
  aoMudarCifra: (texto: string) => void;
  /** "" = não informado (o app deduz pelos acordes). */
  tomOriginal: string;
  aoMudarTom: (tom: string) => void;
  textos?: TextosDaMusica;
  aoMudarTextos?: (textos: TextosDaMusica) => void;
}) {
  const ladoALado = useMidia(TELA.xl);
  const campo = useRef<HTMLTextAreaElement>(null);
  const adiada = useDeferredValue(cifra);
  // A tela cheia (celular e tablet) e quantas vezes ela foi concluída: o resumo pisca em dourado a cada uma.
  const [aberta, setAberta] = useState(false);
  const [concluidas, setConcluidas] = useState(0);
  const fechar = useCallback(() => setAberta(false), []);

  // Lado a lado, a caixa da cifra cresce com o texto, como a prévia: as duas descem juntas com a página, em
  // vez de a caixa rolar por dentro e a prévia não.
  useLayoutEffect(() => {
    const caixa = campo.current;
    if (!caixa) return;
    caixa.style.height = "";
    // A altura conta as bordas e a barra de rolagem de lado (as linhas não quebram), que o scrollHeight não tem.
    if (ladoALado && caixa.scrollHeight > caixa.clientHeight)
      caixa.style.height = `${caixa.scrollHeight + caixa.offsetHeight - caixa.clientHeight}px`;
  }, [cifra, ladoALado]);
  const analise = useMemo(() => analisar(adiada), [adiada]);

  // Como estava antes de passar para minúsculas: dá para desfazer até mexer na cifra de novo.
  const [antes, setAntes] = useState<{ cifra: string; textos?: TextosDaMusica } | null>(null);
  function passarParaMinusculas() {
    setAntes({ cifra, textos });
    aoMudarCifra(letraEmMinusculas(cifra));
    if (textos && aoMudarTextos) aoMudarTextos(textosEmMinusculas(textos));
  }
  function desfazerMinusculas() {
    if (!antes) return;
    aoMudarCifra(antes.cifra);
    if (antes.textos && aoMudarTextos) aoMudarTextos(antes.textos);
    setAntes(null);
  }

  // Só a letra: sem o tom.
  const semAcordes = Boolean(analise && analise.linhasComAcordes === 0);

  if (!ladoALado) {
    const n = analise?.linhasComAcordes ?? 0;
    const tom = tomOriginal ? `tom ${tomOriginal}` : analise?.tomProvavel ? `tom provável ${analise.tomProvavel}` : null;
    return (
      <div className="space-y-2">
        <p className="text-sm font-medium leading-none">Letra ou cifra</p>
        {analise && (
          // Pisca em dourado depois do "Concluir" (a chave nova recomeça a animação).
          <div key={concluidas} className={cn("-mx-2 rounded-lg px-2 py-1", concluidas > 0 && "animate-[destaque_1.8s_ease-out]")}>
            {/* O começo da letra, que some embaixo. Tocar nele também abre a tela cheia (o botão é o caminho
                para o teclado e o leitor de tela). */}
            <div
              aria-hidden
              onClick={() => setAberta(true)}
              className="max-h-40 cursor-pointer overflow-hidden [mask-image:linear-gradient(to_bottom,black_55%,transparent)]"
            >
              <Cifra musica={lerChordPro(analise.chordpro)} className="text-[15px]" />
            </div>
            <p
              className={cn(
                "mt-1 flex items-center gap-1.5 text-xs",
                semAcordes ? "text-muted-foreground" : "text-green-700 dark:text-green-400",
              )}
            >
              {semAcordes ? (
                <>
                  <Info className="h-3.5 w-3.5 shrink-0" />
                  Só a letra, sem acordes
                </>
              ) : (
                <>
                  <CircleCheck className="h-3.5 w-3.5 shrink-0" />
                  {n} {n === 1 ? "linha" : "linhas"} com acordes{tom && ` · ${tom}`}
                </>
              )}
            </p>
          </div>
        )}
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="w-full px-4"
          aria-haspopup="dialog"
          onClick={() => setAberta(true)}
        >
          {analise ? <Pencil /> : <ClipboardPaste />}
          {analise ? "Editar a letra ou cifra" : "Colar a letra ou cifra"}
        </Button>
        {aberta && (
          <TelaDaCifra
            id={id}
            inicial={{ cifra, tom: tomOriginal, textos }}
            aoConcluir={(v) => {
              aoMudarCifra(v.cifra);
              aoMudarTom(v.tom);
              if (v.textos && aoMudarTextos && !mesmosTextos(v.textos, textos)) aoMudarTextos(v.textos);
              setAntes(null);
              setConcluidas((c) => c + 1);
            }}
            aoFechar={fechar}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">{EXPLICACAO}</p>
      <div className="grid grid-cols-2 items-start gap-x-6">
        <div className="min-w-0 space-y-2">
          {/* Em bloco, como o título "Prévia": a caixa e a prévia começam na mesma altura. */}
          <Label htmlFor={id} className="block">
            Letra ou cifra
          </Label>
          <Textarea
            ref={campo}
            id={id}
            rows={10}
            spellCheck={false}
            placeholder={EXEMPLO}
            value={cifra}
            onChange={(e) => {
              aoMudarCifra(e.target.value);
              setAntes(null);
            }}
            // Sem quebrar as linhas (rola para o lado): quebradas, a linha de acordes e a da letra quebram
            // em pontos diferentes, e os acordes saem de cima das sílabas.
            wrap="off"
            // A altura acompanha o texto (acima); a alça de puxar só atrapalharia.
            className="min-h-56 resize-none font-mono leading-snug"
          />

          {antes ? (
            <div className="flex gap-2 rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800 dark:border-green-800 dark:bg-green-950/40 dark:text-green-300">
              <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                Passada para minúsculas, com maiúscula no começo das frases e nos nomes (Deus, Jesus,
                Maria...). Confira antes de salvar.{" "}
                <button type="button" className="font-semibold underline" onClick={desfazerMinusculas}>
                  Desfazer
                </button>
              </p>
            </div>
          ) : (
            analise?.emMaiusculas && (
              <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  A letra está em maiúsculas.{" "}
                  <button type="button" className="font-semibold underline" onClick={passarParaMinusculas}>
                    Passar para minúsculas
                  </button>
                </p>
              </div>
            )
          )}

          {analise && (
            <div
              className={
                analise.linhasComAcordes > 0
                  ? "flex gap-2 rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800 dark:border-green-800 dark:bg-green-950/40 dark:text-green-300"
                  : "flex gap-2 rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground"
              }
            >
              {analise.linhasComAcordes > 0 ? (
                <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <div>
                {analise.linhasComAcordes > 0 ? (
                  <>
                    <strong>Cifra reconhecida</strong>
                    <br />
                    {analise.linhasComAcordes} {analise.linhasComAcordes === 1 ? "linha" : "linhas"} com
                    acordes
                    {analise.tomProvavel && <> · tom provável: {analise.tomProvavel}</>}
                    {analise.tomProvavel && tomOriginal !== analise.tomProvavel && (
                      <>
                        {" · "}
                        <button
                          type="button"
                          className="font-semibold underline"
                          onClick={() => aoMudarTom(analise.tomProvavel!)}
                        >
                          usar {analise.tomProvavel}
                        </button>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <strong>Sem acordes:</strong> a música fica com a <strong>Letra</strong>. Com acordes, fica com a
                    Cifra e a Letra.
                  </>
                )}
              </div>
            </div>
          )}

          {!semAcordes && (
            <div className="space-y-2 pt-1">
              <Label htmlFor={`${id}-tom`}>Tom original</Label>
              <Select value={tomOriginal || "nenhum"} onValueChange={(v) => aoMudarTom(v === "nenhum" ? "" : v)}>
                <SelectTrigger id={`${id}-tom`} className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <ItensDoTom />
              </Select>
            </div>
          )}
        </div>
        <section aria-labelledby={`${id}-previa`} className="min-w-0 space-y-2">
          <h3 id={`${id}-previa`} className="text-sm font-medium leading-none">
            Prévia
          </h3>
          {analise ? (
            <div className="rounded-md border bg-background px-3 py-2">
              {/* Em 15px, a linha da prévia tem quase a altura da linha da caixa ao lado: o trecho que se
                  edita à esquerda fica na mesma altura à direita. */}
              <Cifra musica={lerChordPro(analise.chordpro)} className="text-[15px]" />
            </div>
          ) : (
            <div className="grid min-h-56 place-items-center rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
              Cole a letra ou a cifra ao lado: aqui aparece como ela vai ficar.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// A tela cheia (celular e tablet)
// ------------------------------------------------------------------------------------------------

/** O que a tela cheia edita numa cópia e entrega no "Concluir". */
type ValoresDaCifra = { cifra: string; tom: string; textos?: TextosDaMusica };

/**
 * A tela cheia no modo dos acordes do versículo da Aclamação (lib/versiculos.ts; migração 020): o texto já vem
 * quebrado nas frases, em cima do teclado ficam os acordes da música (tocar num o põe em cima da sílaba do cursor) e
 * a prévia mostra o canto inteiro, com o refrão. Só os acordes mudam: o texto do versículo fica como está.
 */
type ModoDoVersiculo = {
  /** "Aleluia Festival · Mc 1,15". */
  subtitulo: string;
  /** Os acordes da música: a fileira em cima do teclado. */
  acordes: string[];
  /** A cifra da música (o refrão), para a prévia. */
  refrao: string;
  /** O rótulo do versículo ("Versículo · Mc 1,15"). */
  rotulo: string;
  /** O texto do versículo, que não muda aqui. */
  texto: string;
  /** Os acordes desta música em outro versículo (ou neste, antes da correção do texto), para lembrar o molde. */
  molde?: Molde | null;
};

/**
 * O molde da tela dos acordes: "Como ficou em 3º Domingo do Advento" (os acordes desta música em outro versículo)
 * ou "Como estava antes da correção" (neste, com as palavras de antes).
 */
export type Molde = { titulo: string; cifra: string };

/** Marca, no `history.state`, a entrada que a tela cheia da cifra pôs na história. */
const NA_HISTORIA = "cifraAberta";

const DIRETIVA = /^\s*\{[^}]*\}\s*$/;
const INICIO_DO_REFRAO = /^\s*\{(?:soc|start_of_chorus)(?::[^}]*)?\}\s*$/i;
const FIM_DO_REFRAO = /^\s*\{(?:eoc|end_of_chorus)\}\s*$/i;

/** A linha do texto (de 0 em diante) em que fica a posição `pos`. */
const linhaNaPosicao = (texto: string, pos: number) => texto.slice(0, pos).split("\n").length - 1;

/** A posição em que começa a linha `n` do texto. */
function inicioDaLinha(texto: string, n: number): number {
  const linhas = texto.split("\n");
  let pos = 0;
  for (let i = 0; i < n && i < linhas.length; i++) pos += linhas[i].length + 1;
  return Math.min(pos, texto.length);
}

/**
 * Quantas linhas a prévia desenha (de letra ou de acordes) do começo do texto até a linha `n`, inclusive: a
 * conversão do `paraChordPro` junta a linha de acordes com a letra de baixo, tira as tablaturas e faz das
 * seções um rótulo, então se converte o pedaço e se contam as linhas que não são diretivas. É o `data-linha`
 * que a `Cifra` põe em cada uma.
 */
function desenhadasAte(linhas: string[], n: number): number {
  return paraChordPro(linhas.slice(0, n + 1).join("\n"))
    .split("\n")
    .filter((l) => l.trim() && !DIRETIVA.test(l)).length;
}

/** A linha da prévia (o `data-linha`) da posição `pos` do texto. */
const linhaDaPrevia = (texto: string, pos: number) =>
  Math.max(1, desenhadasAte(texto.split("\n"), linhaNaPosicao(texto, pos)));

/** A linha do texto (de 0 em diante) da linha `k` da prévia: a de letra, quando os acordes estão em cima dela. */
function linhaDoTexto(texto: string, k: number): number {
  const linhas = texto.split("\n");
  for (let i = 0; i < linhas.length; i++) {
    if (desenhadasAte(linhas, i) < k) continue;
    const juntaComABaixo =
      tipoDaLinha(linhas[i]).tipo === "acordes" && i + 1 < linhas.length && desenhadasAte(linhas, i + 1) === k;
    return juntaComABaixo ? i + 1 : i;
  }
  return Math.max(0, linhas.length - 1);
}

/**
 * Põe o acorde na linha de acordes, na coluna `col` (o formato dos sites: a linha de acordes em cima da letra). Em
 * cima de outro acorde, troca-o; sem espaço até o acorde de antes, fica um espaço depois dele. Os acordes que vêm
 * depois ficam onde estavam, se couber.
 */
function porNaColuna(linha: string, col: number, acorde: string): string {
  const l = linha.padEnd(col, " ");
  for (const m of l.matchAll(/\S+/g)) {
    const ini = m.index ?? 0;
    const fim = ini + m[0].length;
    if (ini <= col && col < fim) {
      // Troca o acorde: os espaços depois dele dão lugar ao novo, se for mais comprido.
      let depois = l.slice(fim);
      const sobra = acorde.length - m[0].length;
      if (sobra > 0) {
        const espacos = depois.length - depois.trimStart().length;
        depois = depois.slice(Math.min(sobra, Math.max(0, espacos - 1)));
      }
      return (l.slice(0, ini) + acorde + (sobra < 0 && depois.trim() ? " ".repeat(-sobra) : "") + depois).trimEnd();
    }
  }
  const c = col > 0 && l[col - 1] !== " " ? col + 1 : col;
  const antes = l.padEnd(c, " ").slice(0, c);
  const resto = l.slice(c);
  // Por cima dos espaços; sem espaço bastante até o próximo acorde, ele vai para a frente.
  const livres = resto.length - resto.trimStart().length;
  const depois = resto.trim() ? (livres > acorde.length ? resto.slice(acorde.length) : ` ${resto.trimStart()}`) : "";
  return (antes + acorde + depois).trimEnd();
}

/** Quantas linhas (de letra ou de acordes) a prévia desenha de uma cifra: o refrão antes do versículo. */
const linhasDesenhadas = (chordpro: string) =>
  linhasDaCifra(lerChordPro(chordpro), "cifra").filter((l) => l.tipo === "letra" || l.tipo === "acordes").length;

/** O refrão (`{soc}` ... `{eoc}`) em que está a linha `i`: as linhas das marcas (`fim` pode faltar, no fim do texto). */
function refraoEm(linhas: string[], i: number): { inicio: number; fim: number } | null {
  for (let j = Math.min(i, linhas.length - 1); j >= 0; j--) {
    if (j < i && FIM_DO_REFRAO.test(linhas[j])) return null;
    if (INICIO_DO_REFRAO.test(linhas[j])) {
      let fim = j + 1;
      while (fim < linhas.length && !FIM_DO_REFRAO.test(linhas[fim])) fim++;
      return { inicio: j, fim };
    }
  }
  return null;
}

/**
 * A parte da tela que se vê: com o teclado aberto, a de cima dele. A tela cheia segue essa altura, e assim a
 * barra de ferramentas fica logo em cima do teclado (no iPhone o teclado não encolhe a página, só o que se vê).
 */
function assinarArea(aviso: () => void) {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  vv.addEventListener("resize", aviso);
  vv.addEventListener("scroll", aviso);
  return () => {
    vv.removeEventListener("resize", aviso);
    vv.removeEventListener("scroll", aviso);
  };
}
const lerArea = () => {
  const vv = window.visualViewport;
  return vv ? `${Math.round(vv.offsetTop)} ${Math.round(vv.height)}` : "";
};
function useAreaVisivel(): { topo: number; altura: number } | null {
  const area = useSyncExternalStore(assinarArea, lerArea, () => "");
  if (!area) return null;
  const [topo, altura] = area.split(" ").map(Number);
  return { topo, altura };
}

/**
 * A letra ou a cifra em tela cheia, no celular e no tablet: em cima, "Texto | Prévia" (a prévia abre na linha
 * em que o cursor estava, que pisca em dourado; tocar numa linha da prévia volta ao texto com o cursor nela);
 * a caixa ocupa o resto e só ela rola; embaixo, logo em cima do teclado, "Refrão" (marca ou desmarca a
 * estrofe do cursor, ou as linhas escolhidas, sem digitar `{soc}`), "Minúsculas" e o tom.
 *
 * Mexe numa cópia: "Concluir" entrega o que mudou (a cifra, o tom e as minúsculas do título e dos autores),
 * e nada vai para o banco antes do "Salvar" do formulário. O "voltar" (a seta, o do celular, o Esc)
 * descarta, mas com algo mudado pergunta antes; o "voltar" dado com a pergunta aberta fecha só a pergunta.
 */
function TelaDaCifra({
  id,
  inicial,
  versiculo,
  aoConcluir,
  aoFechar,
}: {
  id: string;
  inicial: ValoresDaCifra;
  /** Os acordes do versículo da Aclamação, no lugar da letra ou cifra da música. */
  versiculo?: ModoDoVersiculo;
  aoConcluir: (valores: ValoresDaCifra) => void;
  /** Deve ser estável. */
  aoFechar: () => void;
}) {
  const confirmar = useConfirmar();
  const [inicio] = useState(inicial);
  const [cifra, setCifra] = useState(inicial.cifra);
  const [tom, setTom] = useState(inicial.tom);
  const [textos, setTextos] = useState(inicial.textos);
  // Como estava antes de passar para minúsculas: dá para desfazer até mexer na cifra de novo.
  const [antes, setAntes] = useState<{ cifra: string; textos?: TextosDaMusica } | null>(null);
  const [aba, setAba] = useState<"texto" | "previa">("texto");
  // A linha do cursor no texto; -1 antes de tocar nele (aí o "Refrão" não sabe que estrofe marcar).
  const [linhaDoCursor, setLinhaDoCursor] = useState(-1);
  // A dica do "Refrão" tocado antes de pôr o cursor no texto.
  const [dica, setDica] = useState<string | null>(null);
  const tela = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const previa = useRef<HTMLDivElement>(null);
  // A linha a mostrar ao trocar de aba: a da prévia (o `data-linha`) ou a do texto.
  const irParaAPrevia = useRef<number | null>(null);
  const irParaOTexto = useRef<number | null>(null);
  const area = useAreaVisivel();

  const adiada = useDeferredValue(cifra);
  const analise = useMemo(() => analisar(adiada), [adiada]);
  // O versículo tem sempre a prévia: ela mostra o canto inteiro, com o refrão.
  const comAcordes = Boolean(versiculo) || Boolean(analise && analise.linhasComAcordes > 0);
  // Só a letra não tem prévia (seria o mesmo texto).
  const abaVisivel = comAcordes ? aba : "texto";
  // No versículo, a prévia começa pelo refrão: as linhas dele vêm antes das do texto.
  const refraoDaPrevia = versiculo?.refrao;
  const deslocamento = useMemo(() => (refraoDaPrevia ? linhasDesenhadas(refraoDaPrevia) : 0), [refraoDaPrevia]);
  const [moldeAberto, setMoldeAberto] = useState(false);
  const noRefrao = useMemo(() => refraoEm(cifra.split("\n"), linhaDoCursor) !== null, [cifra, linhaDoCursor]);

  // Para o "voltar", que é tratado fora do React (popstate): mudou algo? já está saindo?
  const mudou = cifra !== inicio.cifra || tom !== inicio.tom || !mesmosTextos(textos, inicio.textos);
  const mudouAgora = useRef(mudou);
  useEffect(() => {
    mudouAgora.current = mudou;
  }, [mudou]);
  const saindo = useRef(false);

  // Ao abrir: trava a rolagem da página e põe a tela na história. O "voltar" sem mudanças fecha; com elas,
  // a entrada volta para a história (a tela fica) e a pergunta aparece.
  useEffect(() => {
    const antesDoFoco = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Sem texto, o cursor já vai para a caixa (para colar); com texto, toca-se onde se quer mexer.
    if (!inicio.cifra.trim()) campo.current?.focus({ preventScroll: true });
    else tela.current?.focus({ preventScroll: true });
    if (!history.state?.[NA_HISTORIA]) history.pushState({ ...history.state, [NA_HISTORIA]: true }, "");
    let perguntando = false;
    const aoVoltar = async () => {
      // A pergunta, que estava por cima, fechou: a história voltou para a entrada desta tela.
      if (history.state?.[NA_HISTORIA]) return;
      if (saindo.current || !mudouAgora.current) {
        aoFechar();
        return;
      }
      if (perguntando) return;
      history.pushState({ ...history.state, [NA_HISTORIA]: true }, "");
      perguntando = true;
      const descartar = await confirmar({
        titulo: "Descartar as mudanças?",
        texto: versiculo
          ? "Os acordes que você pôs no versículo serão perdidos."
          : "O que você mudou na letra ou cifra será perdido.",
        acao: "Descartar",
        perigo: true,
        cancelar: "Continuar editando",
      });
      perguntando = false;
      if (descartar) {
        saindo.current = true;
        history.back();
      }
    };
    window.addEventListener("popstate", aoVoltar);
    return () => {
      window.removeEventListener("popstate", aoVoltar);
      document.body.style.overflow = overflow;
      if (antesDoFoco?.isConnected) antesDoFoco.focus({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aoFechar, confirmar, inicio]);

  // A linha do cursor, para o "Refrão" saber se ela já está num refrão. Só com a caixa em foco: a
  // seleção que muda em outro lugar da tela não é o cursor.
  const lerCursor = useCallback(() => {
    const t = campo.current;
    if (!t || document.activeElement !== t) return;
    setLinhaDoCursor(linhaNaPosicao(t.value, t.selectionStart));
    setDica(null);
  }, []);
  useEffect(() => {
    document.addEventListener("selectionchange", lerCursor);
    return () => document.removeEventListener("selectionchange", lerCursor);
  }, [lerCursor]);

  // Trocou de aba: a prévia abre na linha do cursor (que pisca); o texto, na linha tocada na prévia.
  useLayoutEffect(() => {
    if (aba === "previa") {
      const k = irParaAPrevia.current;
      const caixa = previa.current;
      irParaAPrevia.current = null;
      const el = k && caixa?.querySelector<HTMLElement>(`[data-linha="${k}"]`);
      if (!caixa || !el) return;
      caixa.scrollTop = Math.max(0, el.offsetTop - caixa.clientHeight / 4);
      el.style.animation = "destaque 1.8s ease-out";
      el.addEventListener("animationend", () => (el.style.animation = ""), { once: true });
      return;
    }
    const linha = irParaOTexto.current;
    const t = campo.current;
    irParaOTexto.current = null;
    if (linha === null || !t) return;
    const altura = parseFloat(getComputedStyle(t).lineHeight) || 22;
    // Um quarto abaixo do alto: com o teclado aberto, a linha fica na metade que se vê.
    t.scrollTop = Math.max(0, linha * altura - t.clientHeight / 4);
    const pos = inicioDaLinha(t.value, linha);
    t.focus({ preventScroll: true });
    t.setSelectionRange(pos, pos);
  }, [aba]);

  function verAPrevia() {
    const t = campo.current;
    if (t) {
      irParaAPrevia.current = linhaDaPrevia(t.value, t.selectionStart) + deslocamento;
      t.blur();
    }
    setAba("previa");
  }

  function tocarNaPrevia(e: MouseEvent<HTMLDivElement>) {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-linha]");
    const k = Number(el?.dataset.linha) - deslocamento;
    // No versículo, a linha do refrão não é do texto.
    if (!(k > 0)) return;
    irParaOTexto.current = linhaDoTexto(cifra, k);
    setAba("texto");
  }

  /** Troca o texto todo e põe o cursor em `cursor`. Pelo comando do navegador, o "desfazer" do teclado desfaz a troca. */
  function trocarTexto(novo: string, cursor: number) {
    const t = campo.current;
    if (!t) return;
    const rolagem = t.scrollTop;
    if (document.activeElement === t) {
      t.setSelectionRange(0, t.value.length);
      if (document.execCommand("insertText", false, novo)) {
        t.setSelectionRange(cursor, cursor);
        t.scrollTop = rolagem;
        return;
      }
    }
    setCifra(novo);
    setAntes(null);
    requestAnimationFrame(() => {
      t.setSelectionRange(cursor, cursor);
      t.scrollTop = rolagem;
    });
  }

  /**
   * Marca como refrão as linhas escolhidas ou, sem escolha, a estrofe do cursor (as linhas até a linha em
   * branco); no refrão, tira as marcas dele.
   */
  function alternarRefrao() {
    const t = campo.current;
    if (!t) return;
    if (linhaDoCursor < 0) {
      setDica("Toque numa linha da estrofe e depois em “Refrão”.");
      return;
    }
    const texto = t.value;
    const linhas = texto.split("\n");
    const a0 = linhaNaPosicao(texto, t.selectionStart);
    const b0 = linhaNaPosicao(texto, t.selectionEnd);
    const atual = refraoEm(linhas, a0);
    let novas: string[];
    let linhaDoNovoCursor: number;
    if (atual) {
      novas = linhas.filter((_, i) => i !== atual.inicio && i !== atual.fim);
      linhaDoNovoCursor = atual.inicio;
    } else {
      let a = a0;
      let b = b0;
      if (a === b) {
        if (!linhas[a]?.trim() || DIRETIVA.test(linhas[a])) {
          setDica("Toque numa linha da estrofe (não numa linha em branco) e depois em “Refrão”.");
          return;
        }
        while (a > 0 && linhas[a - 1].trim() && !DIRETIVA.test(linhas[a - 1])) a--;
        while (b < linhas.length - 1 && linhas[b + 1].trim() && !DIRETIVA.test(linhas[b + 1])) b++;
      }
      novas = [...linhas.slice(0, a), "{soc}", ...linhas.slice(a, b + 1), "{eoc}", ...linhas.slice(b + 1)];
      linhaDoNovoCursor = a + 1;
    }
    const novo = novas.join("\n");
    trocarTexto(novo, inicioDaLinha(novo, linhaDoNovoCursor));
    setLinhaDoCursor(linhaDoNovoCursor);
  }

  function passarParaMinusculas() {
    setAntes({ cifra, textos });
    setCifra(letraEmMinusculas(cifra));
    if (textos) setTextos(textosEmMinusculas(textos));
  }
  function desfazerMinusculas() {
    if (!antes) return;
    setCifra(antes.cifra);
    setTextos(antes.textos);
    setAntes(null);
  }

  /**
   * O acorde tocado na fileira (o versículo): em cima da sílaba onde está o cursor. Com o cursor na linha de acordes,
   * vai nela; na da letra, na linha de acordes de cima (sem ela, uma nova). Pelo `trocarTexto`, o "desfazer" do
   * teclado desfaz.
   */
  function porAcorde(acorde: string) {
    const t = campo.current;
    if (!t) return;
    if (linhaDoCursor < 0 || document.activeElement !== t) {
      setDica("Toque na sílaba em que o acorde entra e depois no acorde.");
      return;
    }
    const texto = t.value;
    const pos = t.selectionStart;
    const linhas = texto.split("\n");
    const n = linhaNaPosicao(texto, pos);
    const col = pos - inicioDaLinha(texto, n);
    const deAcordes = (l: string | undefined) => l !== undefined && l.trim() !== "" && tipoDaLinha(l).tipo === "acordes";
    let cursor = pos;
    if (deAcordes(linhas[n])) {
      const antes = linhas[n];
      linhas[n] = porNaColuna(antes, col, acorde);
      cursor = inicioDaLinha(texto, n) + Math.min(linhas[n].length, col + acorde.length);
    } else if (n > 0 && deAcordes(linhas[n - 1])) {
      const antes = linhas[n - 1];
      linhas[n - 1] = porNaColuna(antes, col, acorde);
      cursor = pos + linhas[n - 1].length - antes.length;
    } else {
      linhas.splice(n, 0, porNaColuna("", col, acorde));
      cursor = pos + linhas[n].length + 1;
    }
    setDica(null);
    trocarTexto(linhas.join("\n"), cursor);
  }

  /** Fecha pelo "voltar" (que pergunta, se algo mudou). */
  function voltar() {
    if (history.state?.[NA_HISTORIA]) history.back();
    else aoFechar();
  }

  function concluir() {
    // No versículo, só os acordes mudam: o texto fica como está na base (corrigi-lo é outra tela).
    if (versiculo && textoSemAcordes(paraChordPro(cifra)) !== textoSemAcordes(versiculo.texto)) {
      setAba("texto");
      setDica("O texto do versículo mudou. Aqui só se põem os acordes: confira as palavras antes de concluir.");
      return;
    }
    aoConcluir({ cifra, tom, textos });
    saindo.current = true;
    voltar();
  }

  function teclas(e: KeyboardEvent<HTMLDivElement>) {
    // Só o Esc dado aqui dentro: o da lista dos tons (que abre fora da tela) fecha só a lista.
    if (e.key === "Escape" && tela.current?.contains(e.target as Node)) {
      e.preventDefault();
      voltar();
    }
  }

  // Os botões da barra não tiram o foco da caixa: o teclado continua aberto.
  const manterOTeclado = (e: PointerEvent) => e.preventDefault();
  const tecladoAberto = area !== null && area.altura < window.innerHeight - 120;
  const provavel = analise?.tomProvavel ?? null;

  // O portal leva a tela para o <body>, mas os eventos do React sobem para quem a abriu (o formulário da
  // música): param aqui.
  return createPortal(
    <div
      ref={tela}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-tela-titulo`}
      tabIndex={-1}
      onKeyDown={(e) => {
        teclas(e);
        e.stopPropagation();
      }}
      onClick={(e) => e.stopPropagation()}
      style={area ? { top: area.topo, height: area.altura } : undefined}
      className="fixed inset-x-0 top-0 z-[49] flex h-dvh flex-col bg-background outline-none"
    >
      <header className="flex min-h-14 shrink-0 items-center gap-2 border-b bg-card px-2 pt-[env(safe-area-inset-top)]">
        <button
          type="button"
          onClick={voltar}
          aria-label="Voltar"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-lg transition-colors hover:bg-accent"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 id={`${id}-tela-titulo`} className="truncate font-serif text-lg font-semibold leading-tight">
            {versiculo ? "Acordes do versículo" : "Letra ou cifra"}
          </h2>
          {versiculo && <p className="truncate text-xs text-muted-foreground">{versiculo.subtitulo}</p>}
        </div>
        <Button type="button" onClick={concluir} className="mr-2 h-11 px-5">
          Concluir
        </Button>
      </header>

      <div className="shrink-0 space-y-2 px-4 pt-3">
        {comAcordes && (
          <div role="radiogroup" aria-label="Mostrar" className="flex gap-0.5 rounded-lg bg-muted p-0.5">
            {(
              [
                ["texto", "Texto"],
                ["previa", "Prévia"],
              ] as const
            ).map(([valor, rotulo]) => {
              const ativa = abaVisivel === valor;
              return (
                <button
                  key={valor}
                  type="button"
                  role="radio"
                  aria-checked={ativa}
                  onClick={() => {
                    if (ativa) return;
                    if (valor === "previa") verAPrevia();
                    else setAba("texto");
                  }}
                  className={cn(
                    "h-11 flex-1 rounded-md text-sm transition-colors",
                    ativa
                      ? "bg-card font-semibold text-foreground shadow-sm dark:bg-white/10"
                      : "font-medium text-muted-foreground hover:text-foreground",
                  )}
                >
                  {rotulo}
                </button>
              );
            })}
          </div>
        )}
        <p
          role={dica ? "status" : undefined}
          className={cn(
            "flex items-start gap-1.5 text-xs",
            dica
              ? "font-medium text-amber-700 dark:text-amber-400"
              : versiculo
                ? "text-muted-foreground"
                : antes || comAcordes
                ? "text-green-700 dark:text-green-400"
                : "text-muted-foreground",
          )}
        >
          {dica ? (
            <>
              <Info className="mt-px h-3.5 w-3.5 shrink-0" />
              {dica}
            </>
          ) : versiculo ? (
            <>
              <Info className="mt-px h-3.5 w-3.5 shrink-0" />
              Toque na sílaba e depois no acorde. Dá para juntar ou quebrar as linhas; as palavras ficam como estão.
            </>
          ) : antes ? (
            <>
              <CircleCheck className="mt-px h-3.5 w-3.5 shrink-0" />
              Passada para minúsculas, com maiúscula no começo das frases e nos nomes. Confira antes de concluir.
            </>
          ) : !analise ? (
            <>
              <Info className="mt-px h-3.5 w-3.5 shrink-0" />
              {EXPLICACAO}
            </>
          ) : comAcordes ? (
            <>
              <CircleCheck className="mt-px h-3.5 w-3.5 shrink-0" />
              {analise.linhasComAcordes} {analise.linhasComAcordes === 1 ? "linha" : "linhas"} com acordes
              {provavel && ` · tom provável ${provavel}`}
            </>
          ) : (
            <>
              <Info className="mt-px h-3.5 w-3.5 shrink-0" />
              Sem acordes: a música fica com a Letra. Com acordes, fica com a Cifra e a Letra.
            </>
          )}
        </p>
      </div>

      {/* A caixa fica montada também com a prévia à mostra: guarda a rolagem, o cursor e o "desfazer". */}
      <textarea
        ref={campo}
        id={id}
        aria-labelledby={`${id}-tela-titulo`}
        // Sem corretor nem maiúscula automática: trocariam os acordes ("Bm") e o começo das linhas da letra.
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="off"
        placeholder={EXEMPLO}
        value={cifra}
        onChange={(e) => {
          setCifra(e.target.value);
          setAntes(null);
          lerCursor();
        }}
        onClick={lerCursor}
        onKeyUp={lerCursor}
        // Sem quebrar as linhas (rola para o lado): quebradas, os acordes sairiam de cima das sílabas. Em 16 px:
        // com menos, o iPhone aproxima a tela ao tocar na caixa.
        wrap="off"
        className={cn(
          "min-h-0 w-full flex-1 resize-none bg-transparent px-4 py-2 font-mono text-base leading-snug outline-none placeholder:text-muted-foreground",
          abaVisivel !== "texto" && "hidden",
        )}
      />
      {abaVisivel === "previa" && analise && (
        <div
          ref={previa}
          onClick={tocarNaPrevia}
          className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-2 [&_[data-linha]]:cursor-pointer [&_[data-linha]]:rounded"
        >
          <p className="mb-3 text-xs text-muted-foreground">
            {versiculo ? "O canto inteiro, como vai sair. " : ""}Toque numa linha para mexer nela no texto.
          </p>
          <Cifra
            musica={lerChordPro(
              versiculo
                ? `${versiculo.refrao.trimEnd()}\n\n{comment: ${versiculo.rotulo}}\n${analise.chordpro}`
                : analise.chordpro,
            )}
          />
        </div>
      )}

      {abaVisivel === "texto" && versiculo && (
        <div
          className={cn(
            "shrink-0 space-y-2 border-t bg-card px-3 pt-2",
            tecladoAberto ? "pb-2" : "pb-[max(0.5rem,env(safe-area-inset-bottom))]",
          )}
        >
          {versiculo.molde && (
            <>
              <button
                type="button"
                aria-expanded={moldeAberto}
                onPointerDown={manterOTeclado}
                onClick={() => setMoldeAberto((v) => !v)}
                className="flex min-h-11 w-full items-center gap-1.5 text-left text-xs font-semibold text-muted-foreground hover:text-foreground"
              >
                {moldeAberto ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
                <span className="truncate">{versiculo.molde.titulo}</span>
              </button>
              {moldeAberto && (
                <div className="max-h-32 overflow-y-auto rounded-lg border bg-background px-3 py-2">
                  <Cifra musica={lerChordPro(versiculo.molde.cifra)} className="text-sm" />
                </div>
              )}
            </>
          )}
          <div role="group" aria-label="Os acordes da música" className="flex gap-1.5 overflow-x-auto pb-0.5">
            {versiculo.acordes.map((a) => (
              <Button
                key={a}
                type="button"
                variant="outline"
                size="lg"
                aria-label={`Pôr ${a} no cursor`}
                onPointerDown={manterOTeclado}
                onClick={() => porAcorde(a)}
                className="min-w-11 shrink-0 px-3 font-mono font-bold text-dourado-texto"
              >
                {a}
              </Button>
            ))}
          </div>
        </div>
      )}

      {abaVisivel === "texto" && analise && !versiculo && (
        <div
          className={cn(
            "flex shrink-0 items-center gap-2 border-t bg-card px-3 pt-2",
            tecladoAberto ? "pb-2" : "pb-[max(0.5rem,env(safe-area-inset-bottom))]",
          )}
        >
          <Button
            type="button"
            variant="outline"
            size="lg"
            aria-pressed={noRefrao}
            onPointerDown={manterOTeclado}
            onClick={alternarRefrao}
            className="px-3 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          >
            Refrão
          </Button>
          {antes ? (
            <Button type="button" variant="outline" size="lg" className="px-3" onPointerDown={manterOTeclado} onClick={desfazerMinusculas}>
              Desfazer minúsculas
            </Button>
          ) : (
            analise.emMaiusculas && (
              <Button type="button" variant="outline" size="lg" className="px-3" onPointerDown={manterOTeclado} onClick={passarParaMinusculas}>
                Minúsculas
              </Button>
            )
          )}
          {comAcordes && (
            <Select value={tom || "nenhum"} onValueChange={(v) => setTom(v === "nenhum" ? "" : v)}>
              <SelectTrigger aria-label="Tom original" className="ml-auto h-11 w-auto gap-1.5 px-3 font-semibold">
                <SelectValue>{tom ? `Tom ${tom}` : provavel ? `Tom ${provavel}?` : "Tom"}</SelectValue>
              </SelectTrigger>
              <ItensDoTom provavel={provavel} />
            </Select>
          )}
        </div>
      )}
    </div>,
    document.body,
  );
}

/**
 * Os acordes de uma música num versículo da Aclamação (migração 020; docs/proposta-versiculo-da-aclamacao.html): a
 * tela cheia da cifra, com o texto do versículo já quebrado nas frases (ou os acordes já postos) e a fileira dos
 * acordes da música (os do refrão e os do molde, o versículo de outra missa). "Concluir" entrega o versículo em
 * ChordPro, ou null quando ficou sem nenhum acorde; o "voltar" descarta (com algo mudado, pergunta antes).
 */
export function TelaDosAcordes({
  musica,
  referencia,
  rotulo,
  texto,
  refrao,
  cifra,
  molde,
  aoConcluir,
  aoFechar,
}: {
  musica: string;
  referencia: string | null;
  rotulo: string;
  texto: string;
  /** A cifra da música (o refrão), em ChordPro. */
  refrao: string;
  /** Os acordes já postos (ChordPro); null, sem eles. */
  cifra: string | null;
  molde?: Molde | null;
  aoConcluir: (cifra: string | null) => void;
  /** Deve ser estável. */
  aoFechar: () => void;
}) {
  const [inicial] = useState<ValoresDaCifra>(() => ({
    cifra: cifra ? cifraParaEditar(cifra) : frasesDoVersiculo(texto).join("\n"),
    tom: "",
  }));
  const acordes = useMemo(() => {
    const todos = acordesDoTexto(refrao);
    for (const a of molde ? acordesDoTexto(molde.cifra) : []) if (!todos.includes(a)) todos.push(a);
    return todos;
  }, [refrao, molde]);
  return (
    <TelaDaCifra
      id="acordes-do-versiculo"
      inicial={inicial}
      versiculo={{
        subtitulo: [musica, referencia].filter(Boolean).join(" · "),
        acordes,
        refrao,
        rotulo,
        texto,
        molde,
      }}
      aoConcluir={(v) => {
        const chordpro = paraChordPro(v.cifra);
        aoConcluir(chordpro && /\[[^\]]+\]/.test(chordpro) ? chordpro : null);
      }}
      aoFechar={aoFechar}
    />
  );
}

/**
 * A cifra guardada, para editar: volta para o formato dos sites (acordes em cima da letra). Só vira
 * ChordPro de novo ao salvar; se ninguém mexer nela, é salva como estava (`prepararCifraParaSalvar`).
 */
export const cifraParaEditar = (chordpro: string | null) => paraAcordesEmCima(chordpro ?? "");

/**
 * O que vai para o banco: o texto convertido para ChordPro (null se vazio) e o tom (o informado ou, sem
 * ele, o deduzido pelos acordes; só a letra, sem acordes, não tem tom). Na edição, com `guardada` (a cifra como estava no banco) e o texto igual
 * ao que foi aberto para editar (`aberta`), a cifra fica como estava: a volta para o ChordPro poderia
 * mudar algum detalhe.
 */
export function prepararCifraParaSalvar(
  cifra: string,
  tomOriginal: string,
  edicao?: { guardada: string | null; aberta: string },
): { cifra_chordpro: string | null; tom_original: string | null } {
  const chordpro =
    edicao && cifra === edicao.aberta && edicao.guardada ? edicao.guardada : paraChordPro(cifra);
  if (!chordpro) return { cifra_chordpro: null, tom_original: tomOriginal || null };
  const analise = analisarCifra(chordpro);
  return {
    cifra_chordpro: chordpro,
    tom_original: analise.linhasComAcordes === 0 ? null : tomOriginal || analise.tomProvavel || null,
  };
}
