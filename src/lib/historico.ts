/**
 * O histórico das músicas (migração 012): cada cadastro, edição e exclusão, com quem fez e o que mudou.
 * Quem grava é o trigger do banco (o app não escreve no histórico); aqui só se lê e se traduz cada coluna
 * de `musicas` para o que a tela mostra ("missa_id" → o nome da missa, "p:<id>" → o momento da paróquia).
 */
import { lerFontes, rotuloDaFonte, textoDasSemanas, textoIndicada } from "@/lib/fontes";
import { anosRestritos, soNosAnos } from "@/lib/ano-liturgico";
import { ABRANGENCIAS, lerIndicacoes, type Indicacao } from "@/lib/indicacoes";
import { rotuloNoSeletor, type MissaDoCadastro } from "@/lib/missas";
import { ordenarMomentos, rotuloDoMomento, type MomentoDaParoquia } from "@/lib/momentos";

/** Uma linha de `musicas_historico`. */
export type RegistroDoHistorico = {
  id: number;
  operacao: "criou" | "editou" | "excluiu";
  usuario_id: string | null;
  usuario_nome: string | null;
  /** De onde veio, quando não foi o formulário ("Juntou o momento ... com ..."). */
  origem: string | null;
  em: string;
  /** Editou: só as colunas que mudaram, `{ coluna: { de, para } }`. Excluiu: a linha inteira. */
  alteracoes: Record<string, { de: unknown; para: unknown }> | null;
};

export const COLUNAS_DO_HISTORICO = "id, operacao, usuario_id, usuario_nome, origem, em, alteracoes";

/** Quem fez: o nome guardado na hora; sem login (SQL Editor, migração), o sistema. */
export const quemFez = (r: Pick<RegistroDoHistorico, "usuario_id" | "usuario_nome">) =>
  r.usuario_nome ?? (r.usuario_id ? "Usuário sem nome" : "Sistema");

export const dataDoRegistro = (em: string) => new Date(em).toLocaleDateString("pt-BR");

/** "02/12/2026 às 14:32" */
export const quandoFoi = (em: string) =>
  `${dataDoRegistro(em)} às ${new Date(em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;

/** Uma mudança como a tela mostra. */
export type Mudanca =
  /** Um valor que trocou: "Título: A → B" (null = vazio). */
  | { tipo: "valor"; rotulo: string; de: string | null; para: string | null }
  /** Itens que saíram e entraram: momentos, fontes. */
  | { tipo: "lista"; rotulo: string; saiu: string[]; entrou: string[] }
  /** Só o que aconteceu: "PDF da cifra: trocado". */
  | { tipo: "nota"; rotulo: string; texto: string }
  /** A cifra digitada, em ChordPro, para comparar as linhas. */
  | { tipo: "cifra"; rotulo: string; de: string | null; para: string | null };

export type ContextoDoHistorico = { missas: MissaDoCadastro[]; daParoquia: MomentoDaParoquia[] };

/**
 * A ordem do formulário. Desde a 013, "Quando cantar" muda em `indicacoes`; as colunas de antes (momentos,
 * abrangência, tempo, semanas e missa) ficam para os registros antigos. `semana_ate` vai com `semana_de` (o
 * trigger da 012 gravava as duas juntas). A observação (015) fica no fim de "Quando cantar".
 */
const ORDEM = [
  "titulo",
  "autor_letra",
  "autor_melodia",
  "indicacoes",
  "momentos",
  "abrangencia",
  "tempo_liturgico",
  "semana_de",
  "missa_id",
  "observacao",
  "fontes",
  "cifra_pdf_url",
  "partitura_pdf_url",
  "youtube_url",
  "tom_original",
  "cifra_chordpro",
  "versiculo_da_missa",
];

const posicao = (coluna: string) => {
  const i = ORDEM.indexOf(coluna);
  return i >= 0 ? i : ORDEM.length;
};

const texto = (v: unknown): string | null => (v == null || v === "" ? null : String(v));

const lista = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

const numero = (v: unknown): number | null => (typeof v === "number" ? v : null);

/** "da 5ª à 8ª semana"; a semana 0 (Cinzas) só existe na Quaresma. */
function semanas(de: number | null, ate: number | null): string | null {
  if (de == null || ate == null) return null;
  return textoDasSemanas(de === 0 ? "quaresma" : "", de, ate);
}

/** O que saiu e o que entrou; sem diferença de itens, a ordem mudou. */
function mudancaDeLista(rotulo: string, antes: string[], depois: string[]): Mudanca {
  const saiu = antes.filter((x) => !depois.includes(x));
  const entrou = depois.filter((x) => !antes.includes(x));
  if (saiu.length === 0 && entrou.length === 0) return { tipo: "nota", rotulo, texto: "Mudou a ordem" };
  return { tipo: "lista", rotulo, saiu, entrou };
}

function mudancaDoArquivo(rotulo: string, de: unknown, para: unknown): Mudanca {
  const situacao = !de ? "Enviado" : !para ? "Removido" : "Trocado";
  return { tipo: "nota", rotulo, texto: situacao };
}

function nomeDaMissa(id: unknown, missas: MissaDoCadastro[]): string | null {
  if (!id) return null;
  const missa = missas.find((m) => m.id === id);
  return missa ? rotuloNoSeletor(missa) : "Missa que não existe mais";
}

const rotuloDaAbrangencia = (v: unknown) => ABRANGENCIAS.find((a) => a.valor === v)?.rotulo ?? texto(v);

/** Uma indicação numa linha: "Entrada · São José, Comum dos Santos e Santas"; de alguns anos, "... · Só no Ano C". */
function textoDaIndicacao(ind: Indicacao, ctx: ContextoDoHistorico): string {
  const momentos =
    ordenarMomentos(ind.momentos, ctx.daParoquia)
      .map((v) => rotuloDoMomento(v, ctx.daParoquia))
      .join(", ") || "Sem momento";
  const onde =
    ind.abrangencia === "todas"
      ? "Todas as missas"
      : ind.abrangencia === "tempo_liturgico"
        ? [ind.tempo_liturgico ?? "—", textoIndicada(ind.tempo_liturgico, ind.semana_de, ind.semana_ate)]
            .filter(Boolean)
            .join(", ")
        : ind.missas.map((id) => nomeDaMissa(id, ctx.missas)).join(", ") || "—";
  const anos = anosRestritos(ind.anos);
  return anos ? `${momentos} · ${onde} · ${soNosAnos(anos)}` : `${momentos} · ${onde}`;
}

/** As mudanças de uma edição, na ordem do formulário, com os nomes que a tela mostra. */
export function mudancasDoRegistro(r: RegistroDoHistorico, ctx: ContextoDoHistorico): Mudanca[] {
  if (r.operacao !== "editou" || !r.alteracoes) return [];
  const alt = r.alteracoes;
  const valor = (rotulo: string, de: string | null, para: string | null): Mudanca => ({
    tipo: "valor",
    rotulo,
    de,
    para,
  });

  return Object.keys(alt)
    .sort((a, b) => posicao(a) - posicao(b))
    .flatMap((coluna): Mudanca[] => {
      const { de, para } = alt[coluna];
      switch (coluna) {
        case "titulo":
          return [valor("Título", texto(de), texto(para))];
        case "autor_letra":
          return [valor("Autor da letra", texto(de), texto(para))];
        case "autor_melodia":
          return [valor("Autor da melodia", texto(de), texto(para))];
        case "indicacoes": {
          const linhas = (v: unknown) => lerIndicacoes(v).map((ind) => textoDaIndicacao(ind, ctx));
          return [mudancaDeLista("Quando cantar", linhas(de), linhas(para))];
        }
        case "momentos": {
          const nome = (v: string) => rotuloDoMomento(v, ctx.daParoquia);
          return [mudancaDeLista("Momentos", lista(de).map(nome), lista(para).map(nome))];
        }
        case "abrangencia":
          return [valor("Em quais missas", rotuloDaAbrangencia(de), rotuloDaAbrangencia(para))];
        case "tempo_liturgico":
          return [valor("Tempo litúrgico", texto(de), texto(para))];
        case "semana_de": {
          const ate = alt.semana_ate ?? { de, para };
          return [
            valor(
              "Semanas mais indicadas",
              semanas(numero(de), numero(ate.de)),
              semanas(numero(para), numero(ate.para)),
            ),
          ];
        }
        case "semana_ate":
          return alt.semana_de ? [] : [valor("Semana final", texto(de), texto(para))];
        case "missa_id":
          return [valor("Missa", nomeDaMissa(de, ctx.missas), nomeDaMissa(para, ctx.missas))];
        case "observacao":
          return [valor("Observação", texto(de), texto(para))];
        case "fontes":
          return [
            mudancaDeLista("De onde vem", lerFontes(de).map(rotuloDaFonte), lerFontes(para).map(rotuloDaFonte)),
          ];
        case "cifra_pdf_url":
          return [mudancaDoArquivo("Cifra em PDF", de, para)];
        case "partitura_pdf_url":
          return [mudancaDoArquivo("Partitura em PDF", de, para)];
        case "youtube_url":
          return [valor("Link do YouTube", texto(de), texto(para))];
        case "tom_original":
          return [valor("Tom original", texto(de), texto(para))];
        case "cifra_chordpro":
          return [{ tipo: "cifra", rotulo: "Cifra digitada", de: texto(de), para: texto(para) }];
        case "versiculo_da_missa": {
          // 020: na Aclamação, a letra só com o refrão (o versículo vem de cada missa).
          const simNao = (v: unknown) => (v === true ? "Sim" : v === false ? "Não" : null);
          return [valor("O versículo muda com a missa", simNao(de), simNao(para))];
        }
        default:
          // Coluna nova que a tela ainda não conhece: ao menos diz que mudou.
          return [{ tipo: "nota", rotulo: coluna, texto: "Alterado" }];
      }
    });
}

/** Uma linha da comparação da cifra; "pulo" junta as linhas iguais longe das mudanças. */
export type LinhaComparada = { tipo: "igual" | "saiu" | "entrou"; texto: string } | { tipo: "pulo"; linhas: number };

/**
 * Compara dois textos linha a linha (a maior sequência comum): as linhas que saíram, as que entraram e as
 * iguais. As iguais a mais de `contexto` linhas de uma mudança viram um "pulo". As cifras têm poucas
 * centenas de linhas no máximo; a tabela cabe com folga.
 */
export function compararLinhas(antes: string, depois: string, contexto = 2): LinhaComparada[] {
  const a = antes ? antes.split("\n") : [];
  const b = depois ? depois.split("\n") : [];
  const comum = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      comum[i][j] = a[i] === b[j] ? comum[i + 1][j + 1] + 1 : Math.max(comum[i + 1][j], comum[i][j + 1]);

  const linhas: { tipo: "igual" | "saiu" | "entrou"; texto: string }[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      linhas.push({ tipo: "igual", texto: a[i] });
      i++;
      j++;
    } else if (j >= b.length || (i < a.length && comum[i + 1][j] >= comum[i][j + 1])) {
      linhas.push({ tipo: "saiu", texto: a[i++] });
    } else {
      linhas.push({ tipo: "entrou", texto: b[j++] });
    }
  }

  // Só as iguais perto de uma mudança ficam à vista.
  const perto = linhas.map(() => false);
  linhas.forEach((l, k) => {
    if (l.tipo === "igual") return;
    for (let d = Math.max(0, k - contexto); d <= Math.min(linhas.length - 1, k + contexto); d++) perto[d] = true;
  });
  const resultado: LinhaComparada[] = [];
  linhas.forEach((l, k) => {
    if (l.tipo !== "igual" || perto[k]) {
      resultado.push(l);
      return;
    }
    const ultimo = resultado[resultado.length - 1];
    if (ultimo?.tipo === "pulo") ultimo.linhas++;
    else resultado.push({ tipo: "pulo", linhas: 1 });
  });
  return resultado;
}
