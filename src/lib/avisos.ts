/**
 * As notificações neste aparelho (Web Push): ativar, desativar e manter. Cada navegador dá um endereço, que o banco
 * guarda no nome de quem está com o app aberto (`guardar_aparelho`, 023); quem manda é o servidor (`/api/avisar`).
 *
 * No iPhone só funciona no app instalado na tela de início (iOS 16.4 ou mais novo), e em todos a permissão só se pede
 * num toque. O `yarn dev` não tem service worker, e sem ele não há notificação.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { noEnderecoAntigo } from "./endereco";
import { estaInstalado, plataformaDe } from "./instalacao";
import { servicoConhecido } from "./servicos-de-aviso";

export type SituacaoDosAvisos =
  /** Este navegador não tem notificações. */
  | "sem-suporte"
  /** No iPhone, primeiro é preciso instalar o app. */
  | "instalar"
  /** A pessoa (ou o aparelho) não deixa: só se muda nas configurações. */
  | "bloqueada"
  | "desligada"
  | "ligada"
  /** O servidor não tem a chave, não há service worker ou é o endereço antigo do app. */
  | "indisponivel";

/** O que a rota `/api/avisar` devolve: os ids das pessoas em cada caso. */
export type ResultadoDosAvisos = {
  avisadas: string[];
  /** Ainda não ativou as notificações em nenhum aparelho. */
  semAparelho: string[];
  /** Tem aparelho, mas o aviso não saiu (o serviço falhou ou já foram muitos avisos nesta hora). */
  naoSaiu: string[];
};

/**
 * De quem é o aparelho e quando foi conferido: fica no navegador, e uma vez por dia o banco é avisado de novo. `pessoa`
 * vazia: foi desligado, mas o banco ainda não sabe (estava sem internet).
 */
const CHAVE_DO_APARELHO = "repertorio-avisos";
type Guardado = { pessoa: string; endereco: string; em: number };
const UM_DIA = 24 * 60 * 60 * 1000;

function lerGuardado(): Guardado | null {
  try {
    const g = JSON.parse(localStorage.getItem(CHAVE_DO_APARELHO) ?? "null") as Guardado | null;
    return g && typeof g.pessoa === "string" && typeof g.endereco === "string" ? g : null;
  } catch {
    return null;
  }
}
function guardar(g: Guardado | null) {
  try {
    if (g) localStorage.setItem(CHAVE_DO_APARELHO, JSON.stringify(g));
    else localStorage.removeItem(CHAVE_DO_APARELHO);
  } catch {
    // Sem armazenamento: a Conta mostra as notificações como desligadas, e dá para ativar de novo.
  }
}

const temSuporte = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** O service worker do app; nulo se não há (o `yarn dev`) ou se ele não ficou pronto a tempo. */
async function registroDoApp(): Promise<ServiceWorkerRegistration | null> {
  if (process.env.NODE_ENV !== "production") return null;
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((pronto) => setTimeout(() => pronto(null), 6000)),
  ]);
}

/** A chave pública do servidor, a mesma enquanto o app está aberto. */
let chaveDoServidor: Promise<string | null> | null = null;
function lerChave(): Promise<string | null> {
  chaveDoServidor ??= fetch("/api/avisar")
    .then((r) => (r.ok ? (r.json() as Promise<{ chave: string | null }>) : Promise.reject(new Error(String(r.status)))))
    .then((r) => r.chave)
    .catch(() => {
      // Sem internet agora: tenta de novo na próxima vez.
      chaveDoServidor = null;
      return null;
    });
  return chaveDoServidor;
}

function emBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const texto = atob(base64url.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64url.length / 4) * 4, "="));
  const bytes = new Uint8Array(texto.length);
  for (let i = 0; i < texto.length; i++) bytes[i] = texto.charCodeAt(i);
  return bytes;
}

/** A assinatura foi feita com a chave de agora do servidor (se ela mudou, os avisos não chegam mais). */
function daMesmaChave(assinatura: PushSubscription, chave: string): boolean {
  const dela = assinatura.options.applicationServerKey;
  if (!dela) return true; // O navegador não conta: vale a que ele tem.
  const a = new Uint8Array(dela);
  const b = emBytes(chave);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/**
 * O que o aparelho diz na hora, sem esperar o servidor nem o service worker: é o que decide o convite dos Salvos. A
 * conferência inteira é a do `lerAvisos`, que ainda pode dar "indisponivel" onde aqui é "desligada".
 */
export function avisosNaHora(pessoa: string): SituacaoDosAvisos {
  if (noEnderecoAntigo()) return "indisponivel";
  // No navegador do iPhone, as notificações só existem depois de instalar o app.
  if (plataformaDe(navigator.userAgent, navigator.maxTouchPoints) === "iphone" && !estaInstalado()) return "instalar";
  if (!temSuporte()) return "sem-suporte";
  if (process.env.NODE_ENV !== "production") return "indisponivel";
  if (Notification.permission === "denied") return "bloqueada";
  return Notification.permission === "granted" && lerGuardado()?.pessoa === pessoa ? "ligada" : "desligada";
}

/** Como estão as notificações neste aparelho, para a pessoa que está com o app aberto. */
export async function lerAvisos(pessoa: string): Promise<SituacaoDosAvisos> {
  const naHora = avisosNaHora(pessoa);
  if (naHora === "indisponivel" || naHora === "instalar" || naHora === "sem-suporte") return naHora;
  const [chave, registro] = await Promise.all([lerChave(), registroDoApp()]);
  if (!chave || !registro) return "indisponivel";
  if (Notification.permission === "denied") return "bloqueada";
  const assinatura = await registro.pushManager.getSubscription();
  const guardado = lerGuardado();
  const ligada =
    Notification.permission === "granted" &&
    assinatura !== null &&
    guardado?.pessoa === pessoa &&
    guardado.endereco === assinatura.endpoint;
  return ligada ? "ligada" : "desligada";
}

/** Assina (ou aproveita a assinatura que há) e guarda o aparelho no nome da pessoa. */
async function assinarEGuardar(
  supabase: SupabaseClient,
  registro: ServiceWorkerRegistration,
  pessoa: string,
  chave: string
) {
  let assinatura = await registro.pushManager.getSubscription();
  if (assinatura && !daMesmaChave(assinatura, chave)) {
    await assinatura.unsubscribe();
    assinatura = null;
  }
  assinatura ??= await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: emBytes(chave) });
  const { keys } = assinatura.toJSON();
  if (!servicoConhecido(assinatura.endpoint) || !keys?.p256dh || !keys.auth) {
    await assinatura.unsubscribe();
    throw new Error("Este navegador não recebe as notificações do app. No celular, use o Chrome ou o Safari.");
  }
  const { error } = await supabase.rpc("guardar_aparelho", {
    p_endereco: assinatura.endpoint,
    p_chave: keys.p256dh,
    p_segredo: keys.auth,
  });
  if (error) throw new Error("O aparelho não foi guardado. Confira a internet e tente de novo.");
  const antes = lerGuardado();
  guardar({ pessoa, endereco: assinatura.endpoint, em: Date.now() });
  // O navegador trocou o endereço: o de antes não recebe mais nada.
  if (antes && antes.endereco !== assinatura.endpoint)
    await supabase.rpc("esquecer_aparelho", { p_endereco: antes.endereco });
}

/**
 * "Ativar", no toque: a pergunta do navegador vem antes de qualquer espera, até a da chave (o iPhone só a mostra num
 * toque). Devolve a situação nova; erro com a frase para a tela.
 */
export async function ligarAvisos(supabase: SupabaseClient, pessoa: string): Promise<SituacaoDosAvisos> {
  const permissao = await Notification.requestPermission();
  if (permissao === "denied") return "bloqueada";
  if (permissao !== "granted") return "desligada";
  const [chave, registro] = await Promise.all([lerChave(), registroDoApp()]);
  if (!chave || !registro) throw new Error("As notificações não foram ativadas. Confira a internet e tente de novo.");
  // A versão nova do service worker (a que mostra os avisos) pode estar esperando o "Atualizar": assume já. A tela
  // não recarrega.
  registro.waiting?.postMessage({ tipo: "ATUALIZAR" });
  await assinarEGuardar(supabase, registro, pessoa, chave);
  return "ligada";
}

/** Desliga neste aparelho. Sem internet, ele já não recebe nada, e o banco fica sabendo na próxima vez que o app abrir. */
export async function desligarAvisos(supabase: SupabaseClient): Promise<void> {
  const guardado = lerGuardado();
  if (!temSuporte()) {
    guardar(null);
    return;
  }
  const registro = await navigator.serviceWorker.getRegistration();
  const assinatura = await registro?.pushManager.getSubscription();
  const endereco = assinatura?.endpoint ?? guardado?.endereco;
  if (!endereco) {
    guardar(null);
    return;
  }
  guardar({ pessoa: "", endereco, em: 0 });
  const { error } = await supabase.rpc("esquecer_aparelho", { p_endereco: endereco });
  // Se o serviço não responder, basta o banco ter esquecido: ninguém manda mais nada para cá.
  await assinatura?.unsubscribe().catch(() => false);
  if (!error) guardar(null);
}

/**
 * Ao abrir o app: outra pessoa entrou neste aparelho sem que a anterior saísse da conta, e os avisos dela param; os de
 * quem está com o app aberto continuam em dia (o navegador pode ter trocado o endereço, ou o servidor, a chave).
 */
export async function conferirAparelho(supabase: SupabaseClient, pessoa: string): Promise<void> {
  if (process.env.NODE_ENV !== "production" || !temSuporte() || noEnderecoAntigo()) return;
  const guardado = lerGuardado();
  if (!guardado) return;
  // De outra pessoa, ou desligado sem internet.
  if (guardado.pessoa !== pessoa) {
    await desligarAvisos(supabase);
    return;
  }
  const registro = await registroDoApp();
  if (!registro) return;
  const assinatura = await registro.pushManager.getSubscription();
  if (Notification.permission !== "granted") return;
  const emDia = assinatura?.endpoint === guardado.endereco && Date.now() - guardado.em < UM_DIA;
  if (emDia) return;
  const chave = await lerChave();
  if (chave) await assinarEGuardar(supabase, registro, pessoa, chave);
}

/** Pede ao servidor que avise quem recebeu o repertório (ou só `pessoas`). Falhou: nulo (a tela oferece o WhatsApp). */
export async function avisarPessoas(repertorio: string, pessoas?: string[]): Promise<ResultadoDosAvisos | null> {
  try {
    const r = await fetch("/api/avisar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ repertorio, pessoas }),
    });
    return r.ok ? ((await r.json()) as ResultadoDosAvisos) : null;
  } catch {
    return null;
  }
}
