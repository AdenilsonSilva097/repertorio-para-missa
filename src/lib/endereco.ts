/**
 * O endereço do app. Desde 2026-12-23 é o repertorioparamissa.com.br. O de antes, o da Vercel, abre o mesmo app com o
 * mesmo banco, mas avisa da mudança (components/endereco-antigo.tsx) e, em `FIM_DO_ENDERECO_ANTIGO`, passa a levar
 * direto ao novo.
 *
 * O login e o que fica guardado no aparelho são de cada endereço. O login é preciso fazer de novo; as preferências vão
 * junto no link, depois do "#", que o navegador não manda ao servidor (o subtítulo do PDF é escrito por quem usa).
 */
export const ENDERECO_NOVO = "repertorioparamissa.com.br";
const ENDERECO_ANTIGO = "repertorio-para-missa.vercel.app";

/** Uma segunda-feira: a troca não cai num domingo, com alguém usando o app na missa. */
const FIM_DO_ENDERECO_ANTIGO = new Date("2027-02-01T00:00:00-03:00");

export const noEnderecoAntigo = () => typeof window !== "undefined" && window.location.hostname === ENDERECO_ANTIGO;

/** Passou do dia: o endereço antigo leva direto ao novo, sem perguntar. */
export const enderecoAntigoAcabou = () => Date.now() >= FIM_DO_ENDERECO_ANTIGO.getTime();

/** "31 de janeiro": o último dia em que o endereço antigo ainda abre o app. */
export const ultimoDiaDoEnderecoAntigo = () =>
  new Date(FIM_DO_ENDERECO_ANTIGO.getTime() - 1).toLocaleDateString("pt-BR", {
    day: "numeric",
    month: "long",
    timeZone: "America/Sao_Paulo",
  });

/**
 * As preferências do aparelho que vão para o endereço novo: as escolhas e o subtítulo do PDF, o tamanho da letra da
 * cifra e o tema. O "agora não" do convite de instalar não vai: no endereço novo, é preciso instalar de novo.
 */
const PREFERENCIAS = [
  "repertorio-pdf-missa",
  "repertorio-pdf-tempo",
  "repertorio-pdf-subtitulo",
  "repertorio-cifra-tamanho",
  "theme",
];
const MARCA = "#preferencias=";

/** A mesma tela no endereço novo, com as preferências deste aparelho. */
export function linkDoEnderecoNovo(): string {
  const { pathname, search } = window.location;
  const guardadas: Record<string, string> = {};
  try {
    for (const chave of PREFERENCIAS) {
      const valor = localStorage.getItem(chave);
      if (valor) guardadas[chave] = valor;
    }
  } catch {
    // Sem armazenamento: não há preferências para levar.
  }
  const levar = Object.keys(guardadas).length > 0 ? MARCA + encodeURIComponent(JSON.stringify(guardadas)) : "";
  return `https://${ENDERECO_NOVO}${pathname}${search}${levar}`;
}

/**
 * No endereço novo: guarda as preferências que vieram no link e as tira do endereço. As que o aparelho já tem aqui não
 * mudam. Devolve o tema, se veio um, para a tela trocar na hora.
 */
export function receberPreferencias(): string | null {
  const { hash, pathname, search } = window.location;
  if (!hash.startsWith(MARCA)) return null;
  let tema: string | null = null;
  try {
    const recebidas = JSON.parse(decodeURIComponent(hash.slice(MARCA.length))) as Record<string, unknown> | null;
    for (const chave of PREFERENCIAS) {
      const valor = recebidas?.[chave];
      if (typeof valor !== "string" || valor.length > 1000 || localStorage.getItem(chave) !== null) continue;
      if (chave === "theme") tema = ["light", "dark", "system"].includes(valor) ? valor : null;
      else localStorage.setItem(chave, valor);
    }
  } catch {
    // O link veio cortado, ou não há armazenamento: o app abre com o padrão.
  }
  history.replaceState(history.state, "", pathname + search);
  return tema;
}
