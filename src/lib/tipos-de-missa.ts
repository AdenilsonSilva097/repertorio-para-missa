/**
 * Tipos de missa na montagem do repertório (como no Cantate): cada tipo traz os momentos na ordem da
 * celebração, e quem monta inclui, move e remove momentos. Avisos do tempo litúrgico (Glória, Aleluia)
 * avisam, não bloqueiam.
 */
import { celebracaoDoCatalogo } from "./catalogo";
import { MOMENTOS_DA_MISSA, ehDaMissa, semAcento } from "./momentos";

export type TipoDeMissa = "dominical" | "ferial" | "livre";

export const TIPOS_DE_MISSA: { valor: TipoDeMissa; rotulo: string }[] = [
  { valor: "dominical", rotulo: "Domingo, solenidade ou festa" },
  { valor: "ferial", rotulo: "Ferial (dia de semana)" },
  { valor: "livre", rotulo: "Livre" },
];

export const rotuloDoTipo = (valor: string | null) =>
  TIPOS_DE_MISSA.find((t) => t.valor === valor)?.rotulo ?? TIPOS_DE_MISSA[0].rotulo;

const MOMENTOS_DO_TIPO: Record<TipoDeMissa, string[]> = {
  // Com o Kyrie depois do ato penitencial (o modelo do Cantate não tem).
  dominical: [
    "Entrada",
    "Ato Penitencial",
    "Kyrie",
    "Glória",
    "Salmo",
    "Aclamação",
    "Ofertório",
    "Santo",
    "Cordeiro",
    "Comunhão",
    "Pós-comunhão",
    "Final",
  ],
  // Sem Glória (só nas festas e solenidades) e sem o canto de pós-comunhão.
  ferial: [
    "Entrada",
    "Ato Penitencial",
    "Kyrie",
    "Salmo",
    "Aclamação",
    "Ofertório",
    "Santo",
    "Cordeiro",
    "Comunhão",
    "Final",
  ],
  livre: [],
};

type MissaComChave = { chave: string | null };

/**
 * O tipo que faz sentido para a missa: domingos, solenidades e festas com Glória ("dominical"); memórias,
 * dias de semana, Quarta-feira de Cinzas, Finados e Exéquias, "ferial"; a Sexta-feira da Paixão, que não é
 * missa, "livre".
 */
export function tipoSugerido(missa: MissaComChave): TipoDeMissa {
  const chave = missa.chave ?? "";
  if (chave === "tempo:sexta-paixao") return "livre";
  if (chave.startsWith("semana:") || chave === "tempo:cinzas" || chave === "sacramento:exequias")
    return "ferial";
  if (chave.startsWith("sacramento:") || chave.startsWith("comum:")) return "dominical";
  const celebracao = celebracaoDoCatalogo(chave);
  if (!celebracao) return "dominical";
  if (celebracao.grau === "domingo" || celebracao.grau === "solenidade" || celebracao.grau === "festa")
    return "dominical";
  // Ceia do Senhor e Missa do Crisma: com Glória.
  if (chave === "tempo:quinta-santa" || chave === "tempo:missa-crisma") return "dominical";
  return "ferial";
}

/**
 * Domingos do Advento e da Quaresma (e Ramos) e as missas dos fiéis defuntos (Finados, mesmo num
 * domingo, e Exéquias): não se canta o Glória.
 */
export function semGloria(missa: MissaComChave): "Advento" | "Quaresma" | "Defuntos" | null {
  const chave = missa.chave ?? "";
  if (/^tempo:advento-\d+$/.test(chave)) return "Advento";
  if (/^tempo:quaresma-\d+$/.test(chave) || chave === "tempo:ramos") return "Quaresma";
  if (chave === "santo:11-02" || chave === "sacramento:exequias") return "Defuntos";
  return null;
}

const SEM_GLORIA: Record<"Advento" | "Quaresma" | "Defuntos", string> = {
  Advento: "Nos domingos do Advento não se canta o Glória.",
  Quaresma: "Nos domingos da Quaresma não se canta o Glória.",
  Defuntos: "Na missa dos fiéis defuntos não se canta o Glória.",
};

/** Páscoa e Pentecostes (e o repertório do Tempo Pascal, que os cobre): a Sequência, depois do salmo. */
export const temSequencia = (missa: MissaComChave) =>
  missa.chave === "tempo:pascoa" ||
  missa.chave === "tempo:pentecostes" ||
  missa.chave === "tempo-inteiro:Tempo Pascal";

/** Na Quaresma e no Tríduo (menos na Vigília Pascal), a aclamação ao Evangelho não tem Aleluia. */
export const semAleluia = (missa: MissaComChave, tempo: string | null) =>
  tempo === "Quaresma" || (tempo === "Tríduo Pascal" && missa.chave !== "tempo:vigilia-pascal");

/** Os momentos do tipo para esta missa: sem o Glória quando não se canta (`semGloria`); com a Sequência. */
export function momentosDoTipo(tipo: TipoDeMissa, missa: MissaComChave): string[] {
  return MOMENTOS_DO_TIPO[tipo].flatMap((m) => {
    if (m === "Glória" && semGloria(missa)) return [];
    if (m === "Salmo" && temSequencia(missa)) return [m, "Sequência"];
    return [m];
  });
}

// ------------------------------------------------------------------------------------------------
// Os momentos do repertório
// ------------------------------------------------------------------------------------------------

/**
 * Um momento do repertório que está sendo montado. `momento`: o valor que casa com `musicas.momentos`
 * ("Entrada" ou "p:<id>"); null num momento de outro nome, que mostra todas as músicas.
 */
export type ItemDoRepertorio = {
  id: string;
  momento: string | null;
  rotulo: string;
  musicas: string[];
};

/**
 * O canto na montagem: o momento (o id do item) e a música. A mesma música na entrada e no final são dois cantos,
 * cada um com o seu formato, o seu tom e a sua anotação.
 */
export const chaveDoCanto = (itemId: string, musicaId: string) => `${itemId}|${musicaId}`;

let sequencial = 0;
export function novoItem(momento: string | null, rotulo: string): ItemDoRepertorio {
  sequencial += 1;
  return { id: `item-${sequencial}`, momento, rotulo, musicas: [] };
}

/** Depois de trazer de volta uma montagem guardada (a página recarregou): os novos não repetem os ids dela. */
export function continuarNumeracao(itens: ItemDoRepertorio[]) {
  for (const { id } of itens) {
    const n = Number(id.replace(/^item-/, ""));
    if (Number.isFinite(n) && n > sequencial) sequencial = n;
  }
}

/**
 * Os momentos do tipo. Ao trocar de tipo, as músicas já escolhidas ficam no momento equivalente; os
 * momentos com música que não têm lugar no tipo novo vão para o fim (nada se perde).
 */
export function aplicarTipo(
  tipo: TipoDeMissa,
  missa: MissaComChave,
  atuais: ItemDoRepertorio[] = [],
): ItemDoRepertorio[] {
  const sobra = atuais.filter((i) => i.musicas.length > 0);
  const itens = momentosDoTipo(tipo, missa).map((m) => {
    const i = sobra.findIndex((x) => x.momento === m);
    if (i < 0) return novoItem(m, m);
    return sobra.splice(i, 1)[0];
  });
  return [...itens, ...sobra];
}

/**
 * Onde entra um momento da missa que se inclui: logo depois do momento da missa que vem antes dele (o
 * Glória depois do ato penitencial); sem nenhum antes, antes do primeiro que vem depois; sem nenhum
 * depois, no fim. Momento da paróquia ou de outro nome: null (quem monta escolhe).
 */
export function lugarNaMissa(itens: Pick<ItemDoRepertorio, "momento">[], momento: string | null): number | null {
  if (!ehDaMissa(momento)) return null;
  const ordem = (m: string | null) => (m ? MOMENTOS_DA_MISSA.indexOf(m) : -1);
  const dele = ordem(momento);
  const ordens = itens.map((i) => ordem(i.momento));
  const antes = ordens.reduce((ultimo, o, n) => (o >= 0 && o <= dele ? n : ultimo), -1);
  const depois = ordens.findIndex((o, n) => n > antes && o > dele);
  if (depois < 0) return itens.length;
  return antes < 0 ? depois : antes + 1;
}

/** Leva um item de um lugar a outro (`para`: o lugar na lista sem ele, de 0 até o fim). */
export function mover<T>(lista: T[], de: number, para: number): T[] {
  if (para < 0 || para >= lista.length || de === para) return lista;
  const nova = [...lista];
  const [item] = nova.splice(de, 1);
  nova.splice(para, 0, item);
  return nova;
}

// ------------------------------------------------------------------------------------------------
// Avisos do tempo litúrgico
// ------------------------------------------------------------------------------------------------

export type Aviso = { itemId: string; texto: string; remover?: boolean };

/**
 * - Glória num domingo do Advento ou da Quaresma ou numa missa de defuntos (incluído à mão): avisa e
 *   oferece remover;
 * - música com "Aleluia" no título na aclamação, na Quaresma e no Tríduo (menos na Vigília Pascal).
 */
export function avisosDoRepertorio(
  itens: ItemDoRepertorio[],
  missa: MissaComChave,
  tempo: string | null,
  tituloDe: (musicaId: string) => string | undefined,
): Aviso[] {
  const avisos: Aviso[] = [];
  const missaSemGloria = semGloria(missa);
  for (const item of itens) {
    if (item.momento === "Glória" && missaSemGloria)
      avisos.push({ itemId: item.id, texto: SEM_GLORIA[missaSemGloria], remover: true });
    if (item.momento === "Aclamação" && semAleluia(missa, tempo)) {
      const comAleluia = item.musicas.some((id) => semAcento(tituloDe(id) ?? "").includes("aleluia"));
      if (comAleluia)
        avisos.push({
          itemId: item.id,
          texto:
            tempo === "Quaresma"
              ? "Na Quaresma, a aclamação antes do Evangelho não tem Aleluia."
              : "No Tríduo, o Aleluia volta só na Vigília Pascal.",
        });
    }
  }
  return avisos;
}
