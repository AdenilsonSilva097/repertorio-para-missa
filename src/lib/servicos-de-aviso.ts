/**
 * Os serviços que entregam as notificações aos navegadores: o endereço de cada aparelho (`aparelhos.endereco`, 023) é
 * de um deles. Chrome, Samsung Internet e Opera usam o do Google; o Edge, o da Microsoft; o Firefox, o da Mozilla; o
 * Safari, o da Apple. O servidor só manda para estes: o endereço vem do navegador de cada pessoa, e sem a lista
 * alguém faria o servidor do app chamar um endereço qualquer. O navegador usa a mesma lista: um aparelho de outro
 * serviço apareceria como ligado e nunca receberia nada.
 *
 * Fonte: github.com/pushpad/known-push-services (conferida em 2026-12-30).
 */
const SERVICOS = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "jmt17.google.com",
  "updates.push.services.mozilla.com",
];
const FAMILIAS = [".notify.windows.com", ".push.apple.com"];

export function servicoConhecido(endereco: string): boolean {
  try {
    const { protocol, hostname, port, username, password } = new URL(endereco);
    if (protocol !== "https:" || port || username || password) return false;
    return SERVICOS.includes(hostname) || FAMILIAS.some((familia) => hostname.endsWith(familia));
  } catch {
    return false;
  }
}
