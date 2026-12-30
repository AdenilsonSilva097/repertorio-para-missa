/**
 * Para onde ir depois de entrar: quem abre o link de um repertório sem estar na conta passa pelo login e chega a ele, e
 * não ao Montar. O middleware guarda o endereço num cookie de 10 minutos; o login (o callback do Google e do Facebook,
 * ou o próprio middleware) o lê e apaga.
 */
export const COOKIE_DO_DESTINO = "repertorio-destino";

export const OPCOES_DO_DESTINO = {
  path: "/",
  httpOnly: true,
  // "lax": ele precisa vir na volta do Google.
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  maxAge: 10 * 60,
} as const;

/** Só um caminho do próprio app: nada de "//outro.site" nem de voltar ao login. */
export function destinoValido(valor: string | undefined): string | null {
  if (!valor || valor.length > 500 || !/^\/(?![/\\])/.test(valor) || /[\s\\]/.test(valor)) return null;
  if (/^\/(login|auth)(\/|\?|$)/.test(valor)) return null;
  return valor;
}
