/**
 * Instalar o app na tela de início (PWA), como no Cantate (pastoral_musica/src/lib/instalacao.ts). No
 * Android e no computador (Chrome, Edge), o navegador avisa que dá para instalar (evento
 * `beforeinstallprompt`) e o app usa esse aviso no próprio botão. No iPhone não há aviso: só dá para
 * instalar pelo menu Compartilhar do navegador, e o app explica o caminho.
 */

export type Plataforma = "iphone" | "android" | "computador";

/**
 * Como instalar neste aparelho: `botao` quando o navegador deixa o app abrir a janela de instalação; senão,
 * o passo a passo da plataforma.
 */
export type ComoInstalar = "instalado" | "botao" | Plataforma;

/** O iPad recente se apresenta como Mac; a tela de toque o denuncia. */
export function plataformaDe(userAgent: string, pontosDeToque = 0): Plataforma {
  if (/iPhone|iPad|iPod/.test(userAgent)) return "iphone";
  if (/Macintosh/.test(userAgent) && pontosDeToque > 1) return "iphone";
  if (/Android/.test(userAgent)) return "android";
  return "computador";
}

/** Navegador dentro de outro app (Instagram, Facebook, Line, WebView do Android), que não deixa instalar. */
export function navegadorEmbutido(userAgent: string): boolean {
  return /FBAN|FBAV|FB_IAB|Instagram|Line\/|; wv\)/.test(userAgent);
}

/** Aberto pelo ícone da tela de início (já instalado). */
export function estaInstalado(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

type AvisoDeInstalacao = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export type EstadoInstalacao = { podeInstalar: boolean; instalado: boolean };

const NO_SERVIDOR: EstadoInstalacao = { podeInstalar: false, instalado: false };
let aviso: AvisoDeInstalacao | null = null;
let estado: EstadoInstalacao = NO_SERVIDOR;
let escutando = false;
const ouvintes = new Set<() => void>();

function mudar(novo: Partial<EstadoInstalacao>) {
  estado = { ...estado, ...novo };
  for (const ouvinte of ouvintes) ouvinte();
}

/** Chamado uma vez, o quanto antes: o aviso do navegador pode chegar logo no começo. */
export function escutarInstalacao() {
  if (escutando || typeof window === "undefined") return;
  escutando = true;
  estado = { ...estado, instalado: estaInstalado() };
  window.addEventListener("beforeinstallprompt", (e) => {
    // O app mostra o próprio botão no lugar da barrinha do navegador.
    e.preventDefault();
    aviso = e as AvisoDeInstalacao;
    mudar({ podeInstalar: true });
  });
  window.addEventListener("appinstalled", () => {
    aviso = null;
    mudar({ podeInstalar: false, instalado: true });
  });
}

export function assinarInstalacao(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  return () => {
    ouvintes.delete(ouvinte);
  };
}

export const lerInstalacao = (): EstadoInstalacao => estado;
/** Na renderização do servidor (Next), nada se sabe do aparelho. */
export const lerInstalacaoNoServidor = (): EstadoInstalacao => NO_SERVIDOR;

/** Abre a janela de instalação do navegador. Devolve se a pessoa aceitou. */
export async function instalar(): Promise<boolean> {
  const atual = aviso;
  if (!atual) return false;
  // O aviso só pode ser usado uma vez; se a pessoa recusar, o navegador manda outro mais tarde.
  aviso = null;
  await atual.prompt();
  const { outcome } = await atual.userChoice;
  const aceitou = outcome === "accepted";
  mudar({ podeInstalar: false, instalado: estado.instalado || aceitou });
  return aceitou;
}

// ------------------------------------------------------------------------------------------------
// "Agora não": o cartão do início some por 7 dias e volta
// ------------------------------------------------------------------------------------------------

const CHAVE_PAUSA = "repertorio-instalar-depois";
const SETE_DIAS = 7 * 24 * 60 * 60 * 1000;

export function instalarPausado(agora: number): boolean {
  try {
    return Number(localStorage.getItem(CHAVE_PAUSA)) > agora;
  } catch {
    return false;
  }
}

export function pausarInstalar(agora: number) {
  try {
    localStorage.setItem(CHAVE_PAUSA, String(agora + SETE_DIAS));
  } catch {
    // Sem armazenamento: vale só enquanto a tela estiver aberta.
  }
}
