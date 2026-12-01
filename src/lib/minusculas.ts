/**
 * Letra em maiúsculas (comum nas cifras da internet) passada para minúsculas, como nos livros de canto: a
 * primeira letra de cada linha e de cada frase em maiúscula, e os nomes da liturgia também (Deus, Jesus,
 * Maria, Espírito Santo, Nossa Senhora, Jerusalém...). Os acordes ficam como estão: em cima da letra, na
 * mesma sílaba; no ChordPro, mesmo no meio da palavra ("ENTRA[Dm]RÁ" → "entra[Dm]rá"). Só mudam as linhas
 * em maiúsculas: as que já estão escritas em minúsculas ficam como estão. É uma regra: quem cadastra
 * confere antes de salvar.
 *
 * Portado do Cantate (pastoral_musica/src/lib/minusculas.ts): ao corrigir uma regra, corrija nos dois.
 */
import { MARCA_NO_FIM, tipoDaLinha } from "./cifras";

/** Sempre com maiúscula. Comparados sem acento e sem diferença de caixa ("JOSE" também conta). */
const NOMES = `Deus Jesus Cristo Senhor Senhora Javé Iahweh Emanuel Messias Salvador Redentor Altíssimo
  Onipotente Criador Verbo Trindade Paráclito Pai Filho Rei Virgem Imaculada Maria José Joaquim Ana Isabel
  Zacarias João Pedro Paulo Tiago André Tomé Mateus Marcos Lucas Madalena Marta Lázaro Davi Abraão Isaac
  Jacó Moisés Elias Isaías Jeremias Salomão Noé Adão Eva Israel Jerusalém Sião Belém Nazaré Galileia
  Jordão Egito Emaús Calvário Gólgota Sinai Tabor Betânia Judá Aparecida Francisco Antônio Rita Teresinha
  Sebastião Benedito`;

/** Expressões: as palavras com maiúscula aqui ficam com maiúscula quando aparecem juntas no texto. */
const EXPRESSOES = [
  "Espírito Santo",
  "Santo Espírito",
  "Divino Espírito",
  "Espírito de Deus",
  "Espírito do Senhor",
  "Espírito Criador",
  "Nossa Senhora",
  "Cordeiro de Deus",
  "Bom Jesus",
  "Bom Pastor",
  "Santíssima Trindade",
  "Mãe de Deus",
  "Sagrada Família",
  "Sagrado Coração",
  "Imaculado Coração",
];

/** "São José", "Santa Rita", "Santo Antônio": antes de um dos nomes, também com maiúscula. */
const SANTO = new Set(["sao", "santo", "santa", "santos", "santas"]);

/** Diretivas do ChordPro com texto que aparece (comentário, rótulo do refrão). */
const DIRETIVAS_COM_TEXTO = new Set([
  "comment",
  "c",
  "comment_italic",
  "ci",
  "comment_box",
  "cb",
  "start_of_chorus",
  "soc",
  "start_of_verse",
  "sov",
  "start_of_bridge",
  "sob",
]);

/** Nos nomes de autores: "João de Deus", "Maria da Silva". */
const PARTICULAS = new Set(["de", "da", "do", "das", "dos", "e", "d"]);

const chave = (palavra: string) => palavra.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const NOMES_SEM_ACENTO = new Set(NOMES.split(/\s+/).filter(Boolean).map(chave));
const EXPRESSOES_SEM_ACENTO = EXPRESSOES.map((e) =>
  e.split(" ").map((p) => ({ chave: chave(p), maiuscula: /^\p{Lu}/u.test(p) })),
);

/** O texto está em maiúsculas? (ao menos 80% das letras; "(2x)" no fim não atrapalha) */
export function emMaiusculas(texto: string): boolean {
  const letras = texto.match(/\p{L}/gu) ?? [];
  if (letras.length < 2) return false;
  return letras.filter((l) => l !== l.toLowerCase()).length / letras.length >= 0.8;
}

/**
 * O texto (sem acordes) em minúsculas, com maiúscula no começo de cada frase e nos nomes. Troca letra por
 * letra, sem mudar o tamanho: assim os acordes voltam para as mesmas posições.
 */
function corrigir(texto: string): string {
  const saida = texto.split("").map((c) => {
    const m = c.toLowerCase();
    return m.length === 1 ? m : c;
  });
  const maiuscula = (i: number) => {
    const m = saida[i].toUpperCase();
    if (m.length === 1) saida[i] = m;
  };

  // A primeira letra da linha e a que vem depois de ". ! ? …". Um número começa a frase ("(2x)" fica assim).
  let comecoDeFrase = true;
  for (let i = 0; i < saida.length; i++) {
    const c = saida[i];
    if (/\p{L}/u.test(c)) {
      if (comecoDeFrase) maiuscula(i);
      comecoDeFrase = false;
    } else if (/\p{N}/u.test(c)) comecoDeFrase = false;
    else if (/[.!?…]/.test(c)) comecoDeFrase = true;
  }

  const palavras = [...texto.matchAll(/\p{L}+/gu)].map((m) => ({
    inicio: m.index,
    fim: m.index + m[0].length,
    chave: chave(m[0]),
  }));
  // Duas palavras seguidas, só com espaço entre elas (sem vírgula nem ponto).
  const juntas = (a: number, b: number) =>
    /^\s+$/.test(texto.slice(palavras[a].fim, palavras[b].inicio));
  for (let p = 0; p < palavras.length; p++) {
    if (NOMES_SEM_ACENTO.has(palavras[p].chave)) maiuscula(palavras[p].inicio);
    if (SANTO.has(palavras[p].chave) && p + 1 < palavras.length && juntas(p, p + 1)) {
      if (NOMES_SEM_ACENTO.has(palavras[p + 1].chave)) maiuscula(palavras[p].inicio);
    }
    for (const expressao of EXPRESSOES_SEM_ACENTO) {
      if (p + expressao.length > palavras.length) continue;
      const casa = expressao.every(
        (e, k) => palavras[p + k].chave === e.chave && (k === 0 || juntas(p + k - 1, p + k)),
      );
      if (casa) expressao.forEach((e, k) => e.maiuscula && maiuscula(palavras[p + k].inicio));
    }
  }
  // O "R." de "volta o refrão" no fim da linha continua "R." (o do começo já é começo de frase).
  const refrao = MARCA_NO_FIM.exec(texto);
  if (refrao) maiuscula(refrao.index + refrao[1].length);
  return saida.join("");
}

/** Uma linha do ChordPro: a letra (se em maiúsculas) muda; os acordes e as diretivas, não. */
function linhaEmMinusculas(linha: string): string {
  const diretiva = /^(\s*\{)([a-z_]+)(:\s*)([^}]*)(\}\s*)$/.exec(linha);
  if (diretiva) {
    const [, abre, nome, separador, valor, fecha] = diretiva;
    return DIRETIVAS_COM_TEXTO.has(nome) && emMaiusculas(valor)
      ? `${abre}${nome}${separador}${corrigir(valor)}${fecha}`
      : linha;
  }
  // A letra é corrigida junta, sem os acordes: uma palavra pode estar partida por um acorde ("JE[G]SUS").
  const partes = linha.split(/(\[[^\]]*\])/);
  const letra = partes.filter((_, i) => i % 2 === 0).join("");
  if (!emMaiusculas(letra)) return linha;
  const corrigida = corrigir(letra);
  let posicao = 0;
  return partes
    .map((parte, i) => {
      if (i % 2 === 1) return parte;
      const trecho = corrigida.slice(posicao, posicao + parte.length);
      posicao += parte.length;
      return trecho;
    })
    .join("");
}

/** As linhas de letra (sem diretivas e sem acordes), com ao menos três letras. */
function linhasDeLetra(chordpro: string): string[] {
  return chordpro
    .split("\n")
    .filter((l) => !l.trim().startsWith("{"))
    .map((l) => l.replace(/\[[^\]]*\]/g, ""))
    .filter((l) => (l.match(/\p{L}/gu) ?? []).length >= 3);
}

/** A letra está em maiúsculas? (metade das linhas, ao menos) */
export function letraEmMaiusculas(chordpro: string): boolean {
  const linhas = linhasDeLetra(chordpro);
  return linhas.length > 0 && linhas.filter(emMaiusculas).length / linhas.length >= 0.5;
}

/**
 * A cifra com a letra em minúsculas, no formato em que ela está: com os acordes em cima da letra (como nos
 * sites; as linhas de acordes, de tom e de tablatura ficam como estão, e cada acorde continua em cima da
 * mesma sílaba, porque a letra não muda de tamanho) ou em ChordPro.
 */
export function letraEmMinusculas(cifra: string): string {
  return cifra
    .split("\n")
    .map((linha) => {
      const tipo = tipoDaLinha(linha);
      if (tipo.tipo === "chordpro") return linhaEmMinusculas(linha);
      if (tipo.tipo === "rotulo")
        return emMaiusculas(tipo.nome) ? linha.replace(tipo.nome, corrigir(tipo.nome)) : linha;
      if (tipo.tipo === "texto") return emMaiusculas(linha) ? corrigir(linha) : linha;
      return linha;
    })
    .join("\n");
}

/** Um título em maiúsculas, como frase: "SENHOR QUEM ENTRARÁ" → "Senhor quem entrará". */
export function tituloEmMinusculas(titulo: string): string {
  return emMaiusculas(titulo) ? corrigir(titulo) : titulo;
}

/**
 * Um nome de autor em maiúsculas: cada palavra com maiúscula, menos "de", "da", "dos"...; as siglas, sem
 * vogal, ficam como estão. "PADRE JOÃO DE DEUS, SCJ" → "Padre João de Deus, SCJ".
 */
export function nomeEmMinusculas(nome: string): string {
  if (!emMaiusculas(nome)) return nome;
  let primeira = true;
  return nome.replace(/\p{L}+/gu, (palavra) => {
    const eraAPrimeira = primeira;
    primeira = false;
    if (!/[aeiouy]/.test(chave(palavra))) return palavra;
    const minuscula = palavra.toLowerCase();
    if (!eraAPrimeira && PARTICULAS.has(minuscula)) return minuscula;
    return minuscula.charAt(0).toUpperCase() + minuscula.slice(1);
  });
}
