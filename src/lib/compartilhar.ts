/**
 * Compartilhar o repertório com quem canta: um texto para o WhatsApp com a missa e, em cada momento, o título e
 * o link do YouTube (como o folheto de celular que a skill `repertorio-liturgico` monta à mão). Sem data: o
 * repertório é da missa.
 */

export type CantoParaCompartilhar = { momento: string; titulo: string; youtube: string | null };

/**
 * O link curto do vídeo, `https://youtu.be/<id>`, sem os parâmetros de rastreio (`si=`, `utm_*`...), mas com o
 * `t=` (onde a melodia começa). Endereço que não é do YouTube (ou que não dá para ler) fica como está.
 */
export function linkDoYoutube(endereco: string): string {
  const texto = endereco.trim();
  let url: URL;
  try {
    url = new URL(texto);
  } catch {
    return texto;
  }
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = url.pathname.split("/")[1] || null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const [, primeiro, segundo] = url.pathname.split("/");
    if (primeiro === "watch") id = url.searchParams.get("v");
    else if (["shorts", "live", "embed", "v"].includes(primeiro)) id = segundo || null;
  }
  if (!id) return texto;
  const t = url.searchParams.get("t") ?? url.searchParams.get("start");
  return `https://youtu.be/${id}${t ? `?t=${encodeURIComponent(t)}` : ""}`;
}

/**
 * O texto, com a formatação do WhatsApp (*negrito*, _itálico_):
 *
 *     *2º Domingo do Advento*
 *     _Advento II — Matriz_
 *
 *     *Entrada*
 *     Preparai os caminhos
 *     ▶ https://youtu.be/...
 *
 * Os cantos seguidos do mesmo momento ficam sob um título só. O `subtitulo` (o nome do repertório) só aparece
 * quando diz algo além do nome da missa. O ano litúrgico, quando a montagem tem, vai ao lado da missa
 * ("*2º Domingo do Advento* · Ano C").
 */
export function textoParaCompartilhar(
  missa: string,
  subtitulo: string | null,
  cantos: CantoParaCompartilhar[],
  ano: string | null = null
): string {
  const linhas = [ano ? `*${missa}* · Ano ${ano}` : `*${missa}*`];
  if (subtitulo && subtitulo.trim() && subtitulo.trim() !== missa) linhas.push(`_${subtitulo.trim()}_`);
  let anterior: string | null = null;
  for (const c of cantos) {
    if (c.momento !== anterior) {
      linhas.push("", `*${c.momento}*`);
      anterior = c.momento;
    }
    linhas.push(c.titulo);
    if (c.youtube?.trim()) linhas.push(`▶ ${linkDoYoutube(c.youtube)}`);
  }
  return linhas.join("\n");
}

export type ResultadoDoCompartilhar = "compartilhado" | "copiado" | "cancelado" | "erro";

/**
 * No celular (toque), o compartilhar do aparelho, que oferece o WhatsApp; no computador (ou sem ele), o texto vai
 * para a área de transferência, para colar no WhatsApp Web. Chamar direto do toque (o navegador exige).
 */
export async function compartilharTexto(titulo: string, texto: string): Promise<ResultadoDoCompartilhar> {
  const toque = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  if (toque && typeof navigator.share === "function") {
    try {
      await navigator.share({ title: titulo, text: texto });
      return "compartilhado";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelado";
      // Outro erro (o aparelho recusou): tenta copiar.
    }
  }
  try {
    await navigator.clipboard.writeText(texto);
    return "copiado";
  } catch {
    return "erro";
  }
}

/** A mensagem para a tela depois de compartilhar (nada quando deu certo ou a pessoa desistiu). */
export function avisoDoCompartilhar(r: ResultadoDoCompartilhar): { tipo: "sucesso" | "erro"; texto: string } | null {
  if (r === "copiado") return { tipo: "sucesso", texto: "Texto copiado. Cole na conversa do WhatsApp." };
  if (r === "erro") return { tipo: "erro", texto: "Não foi possível compartilhar nem copiar o texto." };
  return null;
}
