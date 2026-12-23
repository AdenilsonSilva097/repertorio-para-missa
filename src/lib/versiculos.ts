/**
 * O versículo da Aclamação ao Evangelho (migração 020; docs/proposta-versiculo-da-aclamacao.html, decisões do
 * usuário, 2026-12-22 e 23). O que sai na Aclamação é a soma de três peças, guardadas separadas:
 * - a música, só com o refrão (`musicas.versiculo_da_missa`: o versículo vem de cada missa);
 * - o versículo da missa (`versiculos`): um por missa e ano, lido uma vez da API (supabase/versiculos/) ou escrito
 *   por quem monta;
 * - os acordes do versículo (`cifras_do_versiculo`): um por música e versículo, postos uma vez por quem canta,
 *   no tom original da música.
 *
 * Dois tipos de missa (`tipoDoVersiculo`): na maioria o versículo é sempre o mesmo e fica na missa ("fixo"); no
 * Casamento e nos outros sacramentos, nas memórias com as leituras do dia e nos dias de semana, ele muda a cada
 * celebração ("muda") e fica só no repertório (`repertorios.versiculo_id`), com os já usados à mão.
 *
 * Sem a chordsheetjs (a tela inicial usa este arquivo): os acordes saem do texto pelos colchetes do ChordPro.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { ehAnoLiturgico, leiturasMudamComOAno, type AnoLiturgico } from "./ano-liturgico";
import { celebracaoDoCatalogo } from "./catalogo";
import { semAcento } from "./momentos";
import { tempoDoId } from "./repertorio-do-tempo";

/** O momento em que o versículo entra (o nome do momento da missa, `MOMENTOS_DA_MISSA`). */
export const MOMENTO_DA_ACLAMACAO = "Aclamação";

export const ehAclamacao = (momento: string | null | undefined) => momento === MOMENTO_DA_ACLAMACAO;

export type Versiculo = {
  id: string;
  missa_id: string;
  /** A, B ou C; null = todos os anos. */
  ano_liturgico: AnoLiturgico | null;
  texto: string;
  referencia: string | null;
  /** O versículo da missa (vem sozinho); falso: escrito para uma celebração (os "Já usados nesta missa"). */
  da_missa: boolean;
  criado_por: string | null;
  criado_em: string;
};

export const COLUNAS_DO_VERSICULO = "id, missa_id, ano_liturgico, texto, referencia, da_missa, criado_por, criado_em";

/** Os acordes de uma música num versículo: o versículo em ChordPro, no tom original da música. */
export type CifraDoVersiculo = {
  musica_id: string;
  versiculo_id: string;
  cifra: string;
  criado_por: string | null;
};

export const COLUNAS_DA_CIFRA_DO_VERSICULO = "musica_id, versiculo_id, cifra, criado_por";

/** Fixo: o versículo é da missa (e do ano). Muda: é de cada celebração, e fica no repertório. */
export type TipoDoVersiculo = "fixo" | "muda";

/**
 * O tipo da missa: se a base tem o versículo dela, é fixo; domingos, solenidades, festas, o Tríduo, as missas do
 * Natal e as vigílias também, mesmo sem ele (falta escrever uma vez). O Casamento e os outros sacramentos, os
 * Comuns, as memórias (quase todas com as leituras do dia de semana) e o "Dia de semana do ..." mudam a cada
 * celebração. O repertório de um tempo inteiro não tem versículo (null): ele muda a cada domingo.
 */
export function tipoDoVersiculo(
  missa: { id: string; chave: string | null },
  versiculos: Pick<Versiculo, "missa_id" | "da_missa">[],
): TipoDoVersiculo | null {
  if (tempoDoId(missa.id)) return null;
  if (versiculos.some((v) => v.da_missa && v.missa_id === missa.id)) return "fixo";
  const chave = missa.chave ?? "";
  if (!chave || chave.startsWith("semana:")) return "muda";
  const c = celebracaoDoCatalogo(chave);
  if (!c || c.categoria === "comuns" || c.categoria === "sacramentos") return "muda";
  if (c.grau === "memoria" || c.grau === "memoria_facultativa") return "muda";
  return "fixo";
}

/** O ano em que o versículo escrito fica guardado na missa: o da montagem, se as leituras mudam com o ano. */
export function anoDoVersiculo(
  chave: string | null,
  ano: AnoLiturgico | null,
  versiculos: Pick<Versiculo, "da_missa" | "ano_liturgico">[] = [],
): AnoLiturgico | null {
  if (!ano) return null;
  return leiturasMudamComOAno(chave) || versiculos.some((v) => v.da_missa && v.ano_liturgico) ? ano : null;
}

/** O versículo da missa no ano: o do ano, ou o de todos os anos. */
export function versiculoDaMissa<V extends Pick<Versiculo, "missa_id" | "da_missa" | "ano_liturgico">>(
  versiculos: V[],
  missaId: string,
  ano: AnoLiturgico | null,
): V | null {
  const daMissa = versiculos.filter((v) => v.da_missa && v.missa_id === missaId);
  return (ano ? daMissa.find((v) => v.ano_liturgico === ano) : undefined) ?? daMissa.find((v) => !v.ano_liturgico) ?? null;
}

/** "Versículo · Mc 1,15" (ou só "Versículo"): o rótulo que vai na cifra, no app e no PDF. */
export const ROTULO_DO_VERSICULO = "Versículo";
export const rotuloDoVersiculo = (referencia: string | null | undefined) =>
  referencia?.trim() ? `${ROTULO_DO_VERSICULO} · ${referencia.trim()}` : ROTULO_DO_VERSICULO;

/**
 * Até quantas letras numa linha do versículo: o que cabe na caixa da tela dos acordes no celular (16 px, letra de
 * largura fixa, numa tela de 360 a 390 px), onde a linha não quebra sozinha (o acorde fica em cima da sílaba).
 */
const LINHA_DO_VERSICULO = 34;

/**
 * O texto do versículo quebrado nas frases (na exclamação, no ponto, na interrogação, no ponto e vírgula, nos
 * dois-pontos) e a frase longa nas vírgulas ou, sem elas, entre as palavras, em linhas do mesmo tamanho: quem põe
 * os acordes começa com as linhas prontas, que cabem no celular. Dá para juntar ou quebrar depois.
 */
export function frasesDoVersiculo(texto: string): string[] {
  const limpo = texto.replace(/\s+/g, " ").trim();
  const frases: string[] = [];
  let inicio = 0;
  for (let i = 0; i < limpo.length; i++) {
    if (!".!?;:".includes(limpo[i])) continue;
    // As aspas e os parênteses que fecham ficam com a frase.
    let fim = i + 1;
    while (fim < limpo.length && "”\"')»".includes(limpo[fim])) fim++;
    if (fim < limpo.length && limpo[fim] !== " ") continue;
    frases.push(limpo.slice(inicio, fim).trim());
    inicio = fim;
    i = fim - 1;
  }
  const resto = limpo.slice(inicio).trim();
  if (resto) frases.push(resto);
  return frases.filter(Boolean).flatMap(quebrarFraseLonga);
}

/** A frase que não cabe numa linha: nas vírgulas (juntando os pedaços que cabem juntos) e, sem elas, nas palavras. */
function quebrarFraseLonga(frase: string): string[] {
  if (frase.length <= LINHA_DO_VERSICULO) return [frase];
  const linhas: string[] = [];
  for (const pedaco of frase.replace(/,\s+/g, ",\n").split("\n")) {
    const ultima = linhas[linhas.length - 1];
    if (ultima !== undefined && ultima.length + 1 + pedaco.length <= LINHA_DO_VERSICULO) linhas[linhas.length - 1] = `${ultima} ${pedaco}`;
    else linhas.push(pedaco);
  }
  return linhas.flatMap(quebrarNasPalavras);
}

/**
 * Nas palavras, no menor número de linhas que cabem, do mesmo tamanho: cada corte é o espaço mais perto da divisão
 * em partes iguais (o corte guloso deixava uma palavra sozinha na última linha).
 */
function quebrarNasPalavras(frase: string): string[] {
  if (frase.length <= LINHA_DO_VERSICULO) return [frase];
  const espacos: number[] = [];
  for (let i = 0; i < frase.length; i++) if (frase[i] === " ") espacos.push(i);
  for (let partes = Math.ceil(frase.length / LINHA_DO_VERSICULO); partes <= espacos.length + 1; partes++) {
    const linhas: string[] = [];
    let inicio = 0;
    for (let i = 1; i < partes; i++) {
      const alvo = (frase.length * i) / partes;
      const depois = espacos.filter((e) => e >= inicio);
      if (depois.length === 0) break;
      const corte = depois.reduce((a, b) => (Math.abs(b - alvo) < Math.abs(a - alvo) ? b : a));
      linhas.push(frase.slice(inicio, corte));
      inicio = corte + 1;
    }
    linhas.push(frase.slice(inicio));
    if (linhas.every((l) => l.length <= LINHA_DO_VERSICULO) || partes === espacos.length + 1) return linhas.filter(Boolean);
  }
  return [frase];
}

/**
 * O versículo como ele entra na cifra da música: o rótulo (`{comment: Versículo · Mc 1,15}`) e as linhas, com
 * os acordes desta música (`cifra`, em ChordPro) ou, sem eles, o texto quebrado nas frases. Os acordes postos
 * antes de o texto ser corrigido (`acordesValem`) não saem: trariam as palavras de antes.
 */
export function blocoDoVersiculo(versiculo: Pick<Versiculo, "texto" | "referencia">, cifra?: string | null): string {
  const linhas = cifra && acordesValem(cifra, versiculo.texto) ? cifra.trim() : frasesDoVersiculo(versiculo.texto).join("\n");
  return `{comment: ${rotuloDoVersiculo(versiculo.referencia)}}\n${linhas}`;
}

/** A cifra da música com o versículo depois do refrão (sem ele, como está). */
export const comVersiculo = (chordpro: string, bloco: string | null | undefined) =>
  bloco ? `${chordpro.trimEnd()}\n\n${bloco}` : chordpro;

/** Os acordes do texto em ChordPro, sem repetir, na ordem em que aparecem (a fileira do editor dos acordes). */
export function acordesDoTexto(chordpro: string): string[] {
  const vistos: string[] = [];
  for (const m of chordpro.matchAll(/\[([^\]]+)\]/g)) {
    const acorde = m[1].trim();
    if (acorde && !vistos.includes(acorde)) vistos.push(acorde);
  }
  return vistos;
}

/** O texto, sem os acordes nem as marcações, com os espaços e as quebras de linha juntos. */
export const textoSemAcordes = (chordpro: string) =>
  chordpro
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\{[^}]*\}/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Para achar o versículo na base: sem acento, sem pontuação, sem maiúsculas. */
export const chaveDoTexto = (texto: string) =>
  semAcento(textoSemAcordes(texto))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Os acordes de uma música no versículo ainda servem: as palavras deles são as do texto (sem contar acento,
 * pontuação nem maiúsculas). Quando alguém corrige o texto ("Corrigir"), os acordes já postos ficam com as palavras
 * de antes: o versículo sai só com o texto, e quem monta vê "Os acordes ... são do texto antigo" (decisão do
 * usuário, 2026-12-23).
 */
export const acordesValem = (cifra: string | null | undefined, texto: string) =>
  Boolean(cifra?.trim()) && chaveDoTexto(cifra!) === chaveDoTexto(texto);

// O refrão como a prévia o lê (`linhasDoRefrao`, lib/cifras.ts; aqui sem a chordsheetjs): entre {soc} e {eoc};
// depois do rótulo "Refrão" (o "[REFRÃO]" ou o "Refrão:" colado vira {comment: REFRÃO}) até a linha em branco ou
// o próximo rótulo; ou da linha que começa com "R." e o texto ("R. Aleluia") até a linha em branco.
const INICIO_DO_REFRAO = /^\s*\{\s*(?:soc|start_of_chorus)\b[^}]*\}\s*$/i;
const FIM_DO_REFRAO = /^\s*\{\s*(?:eoc|end_of_chorus)\s*\}\s*$/i;
const ROTULO_DE_REFRAO = /^\s*\{\s*(?:comment|c)\s*:\s*(?:refr[ãa]o|coro|chorus)\b[^}]*\}\s*$/i;
const REFRAO_NO_COMECO = /^\s*(?:R\.:?|R:|℟\.?)\s+\S/;
const DIRETIVA = /^\s*\{[^}]*\}\s*$/;

/**
 * A letra com um versículo depois do refrão (o Aleluia cadastrado com o versículo de uma missa dentro): o refrão
 * (até o fim do último: o `{eoc}` ou, no refrão com o rótulo, a linha antes da linha em branco) e o versículo (o
 * que vem depois, com os acordes; sem um rótulo que venha antes dele, porque o versículo ganha o seu). Null sem
 * refrão marcado ou sem nada depois dele.
 */
export function separarDaLetra(chordpro: string | null | undefined): { refrao: string; versiculo: string } | null {
  if (!chordpro) return null;
  const linhas = chordpro.replace(/\r\n?/g, "\n").split("\n");
  let fim = -1;
  let marcado: "diretiva" | "rotulo" | null = null;
  let comConteudo = false;
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i];
    if (INICIO_DO_REFRAO.test(l)) {
      marcado = "diretiva";
    } else if (FIM_DO_REFRAO.test(l)) {
      marcado = null;
      fim = i;
    } else if (DIRETIVA.test(l)) {
      if (marcado !== "diretiva") {
        marcado = ROTULO_DE_REFRAO.test(l) ? "rotulo" : null;
        comConteudo = false;
      }
    } else if (!l.trim()) {
      if (marcado === "rotulo" && comConteudo) marcado = null;
    } else {
      if (marcado !== "diretiva" && REFRAO_NO_COMECO.test(l.replace(/\[[^\]]*\]/g, ""))) marcado = "rotulo";
      if (marcado === "rotulo") {
        comConteudo = true;
        fim = i;
      }
    }
  }
  if (fim < 0) return null;
  const depois = linhas.slice(fim + 1);
  while (depois.length && (!depois[0].trim() || DIRETIVA.test(depois[0]))) depois.shift();
  while (depois.length && !depois[depois.length - 1].trim()) depois.pop();
  if (!depois.some((l) => l.trim() && !DIRETIVA.test(l))) return null;
  return { refrao: linhas.slice(0, fim + 1).join("\n").trimEnd(), versiculo: depois.join("\n") };
}

// ------------------------------------------------------------------------------------------------
// Do banco
// ------------------------------------------------------------------------------------------------

const comAno = <V extends { ano_liturgico: unknown }>(v: V) =>
  ({ ...v, ano_liturgico: ehAnoLiturgico(v.ano_liturgico) ? v.ano_liturgico : null }) as V & {
    ano_liturgico: AnoLiturgico | null;
  };

/** Os versículos de uma missa (o dela e os das celebrações) e os acordes postos neles. */
export async function versiculosDaMissa(
  supabase: SupabaseClient,
  missaId: string,
): Promise<{ versiculos: Versiculo[]; cifras: CifraDoVersiculo[] }> {
  const { data, error } = await supabase
    .from("versiculos")
    .select(COLUNAS_DO_VERSICULO)
    .eq("missa_id", missaId)
    .order("criado_em", { ascending: false });
  if (error) throw new Error(`Erro ao carregar o versículo da missa: ${error.message}`);
  const versiculos = ((data ?? []) as Versiculo[]).map(comAno);
  if (versiculos.length === 0) return { versiculos, cifras: [] };
  const r = await supabase
    .from("cifras_do_versiculo")
    .select(COLUNAS_DA_CIFRA_DO_VERSICULO)
    .in(
      "versiculo_id",
      versiculos.map((v) => v.id),
    );
  if (r.error) throw new Error(`Erro ao carregar os acordes do versículo: ${r.error.message}`);
  return { versiculos, cifras: (r.data ?? []) as CifraDoVersiculo[] };
}

/** O versículo de um repertório salvo e os acordes das músicas dele nesse versículo. */
export type VersiculoDoSalvo = { versiculo: Versiculo; cifras: Map<string, string> } | null;

/**
 * O versículo do salvo: o da celebração (`versiculo_id`) ou, sem ele, o da missa no ano salvo. O do tempo
 * inteiro não tem (o versículo muda a cada domingo). Sem a migração 020 (ou com erro), sem versículo: o PDF sai
 * só com o refrão, como antes.
 */
export async function versiculoDoSalvo(
  supabase: SupabaseClient,
  rep: { missa_id: string | null; ano_liturgico: string | null; versiculo_id?: string | null },
  musicas: string[],
): Promise<VersiculoDoSalvo> {
  if (!rep.missa_id) return null;
  const consulta = supabase.from("versiculos").select(COLUNAS_DO_VERSICULO);
  const { data, error } = rep.versiculo_id
    ? await consulta.eq("id", rep.versiculo_id)
    : await consulta.eq("missa_id", rep.missa_id).eq("da_missa", true);
  if (error || !data) return null;
  const lidos = (data as Versiculo[]).map(comAno);
  const versiculo = rep.versiculo_id
    ? (lidos[0] ?? null)
    : versiculoDaMissa(lidos, rep.missa_id, ehAnoLiturgico(rep.ano_liturgico) ? rep.ano_liturgico : null);
  if (!versiculo) return null;
  const cifras = new Map<string, string>();
  if (musicas.length > 0) {
    const r = await supabase
      .from("cifras_do_versiculo")
      .select("musica_id, cifra")
      .eq("versiculo_id", versiculo.id)
      .in("musica_id", [...new Set(musicas)]);
    for (const c of (r.data ?? []) as { musica_id: string; cifra: string }[]) cifras.set(c.musica_id, c.cifra);
  }
  return { versiculo, cifras };
}

/** O versículo de um canto do salvo: só na Aclamação e na música cujo versículo vem da missa. */
export function blocoDoCanto(
  musica: { id: string; versiculo_da_missa?: boolean | null },
  momento: string | null,
  doSalvo: VersiculoDoSalvo,
): string | null {
  if (!doSalvo || !musica.versiculo_da_missa || !ehAclamacao(momento)) return null;
  return blocoDoVersiculo(doSalvo.versiculo, doSalvo.cifras.get(musica.id));
}
