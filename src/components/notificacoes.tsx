"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { Bell, BellOff, BellRing, Loader2 } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";
import { avisosNaHora, desligarAvisos, lerAvisos, ligarAvisos, type SituacaoDosAvisos } from "@/lib/avisos";
import { ENDERECO_NOVO, noEnderecoAntigo } from "@/lib/endereco";
import { plataformaDe, type Plataforma } from "@/lib/instalacao";
import { createSupabaseBrowser } from "@/lib/supabase-browser";

/** As notificações deste aparelho (null enquanto confere), com o ativar e o desligar. */
function useAvisosDoAparelho() {
  const { user } = useAuth();
  const eu = user?.id ?? null;
  const [situacao, setSituacao] = useState<SituacaoDosAvisos | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!eu) return;
    let vale = true;
    const ler = () =>
      lerAvisos(eu).then(
        (s) => vale && setSituacao(s),
        () => {}
      );
    void ler();
    // Mudou a permissão nas configurações do aparelho e voltou para o app.
    const aoVoltar = () => {
      if (document.visibilityState === "visible") void ler();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      vale = false;
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [eu]);

  async function fazer(acao: () => Promise<SituacaoDosAvisos>) {
    setErro(null);
    setOcupado(true);
    try {
      setSituacao(await acao());
    } catch (e) {
      // O erro do navegador vem em inglês ("Registration failed - push service error").
      setErro(
        e instanceof Error && !(e instanceof DOMException)
          ? e.message
          : "O navegador não ativou as notificações. Confira a internet e tente de novo."
      );
    } finally {
      setOcupado(false);
    }
  }

  return {
    situacao,
    ocupado,
    erro,
    // Direto do toque: a pergunta do navegador só aparece assim.
    ativar: () => {
      if (eu) void fazer(() => ligarAvisos(createSupabaseBrowser(), eu));
    },
    desligar: () =>
      void fazer(async () => {
        await desligarAvisos(createSupabaseBrowser());
        return "desligada";
      }),
  };
}

/**
 * As notificações neste aparelho, na Conta: ativar, desligar ou o que falta para funcionarem (no iPhone, instalar o
 * app; bloqueadas, onde liberar). São de cada aparelho.
 */
export function NotificacoesDoAparelho() {
  const { situacao, ocupado, erro, ativar, desligar } = useAvisosDoAparelho();
  const cartao = (icone: ReactNode, titulo: string, texto: ReactNode, botao?: ReactNode) => (
    <div className="rounded-xl border bg-card p-3">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-dourado/15 text-dourado-texto [&_svg]:h-4 [&_svg]:w-4"
        >
          {icone}
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <h3 className="text-sm font-semibold leading-tight">{titulo}</h3>
          <div className="mt-1 text-xs text-muted-foreground">{texto}</div>
        </div>
      </div>
      {botao}
      {erro && (
        <p role="alert" className="mt-2 text-xs font-medium text-red-700 dark:text-red-400">
          {erro}
        </p>
      )}
    </div>
  );

  if (!situacao) return cartao(<Loader2 className="animate-spin" />, "Notificações", "Conferindo este aparelho...");
  const plataforma = plataformaDe(navigator.userAgent, navigator.maxTouchPoints);
  if (situacao === "ligada")
    return cartao(
      <BellRing />,
      "Ativadas neste aparelho",
      "Uma notificação chega quando alguém compartilha um repertório com você, ou avisa que mudou um deles.",
      <Button variant="outline" className="mt-3 h-11 w-full" disabled={ocupado} onClick={desligar}>
        {ocupado ? <Loader2 className="animate-spin" /> : <BellOff />}
        Desligar neste aparelho
      </Button>
    );
  if (situacao === "desligada")
    return cartao(
      <Bell />,
      "Desligadas neste aparelho",
      "Ative para saber na hora quando alguém compartilhar um repertório com você, ou avisar que mudou um deles.",
      <Button className="mt-3 h-11 w-full" disabled={ocupado} onClick={ativar}>
        {ocupado ? <Loader2 className="animate-spin" /> : <Bell />}
        Ativar as notificações
      </Button>
    );
  if (situacao === "bloqueada")
    return cartao(<BellOff />, "Bloqueadas neste aparelho", <ComoLiberar plataforma={plataforma} />);
  if (situacao === "instalar")
    return cartao(
      <BellOff />,
      "No iPhone, só com o app instalado",
      "Instale o app (o passo a passo está logo abaixo), abra pelo ícone novo e volte aqui para ativar."
    );
  if (situacao === "sem-suporte")
    return cartao(
      <BellOff />,
      "Este navegador não recebe",
      plataforma === "iphone"
        ? "O iPhone recebe as notificações a partir do iOS 16.4. Atualize em Ajustes, Geral, Atualização de Software."
        : "Abra o app no Chrome ou no Edge para ativar as notificações."
    );
  return cartao(
    <BellOff />,
    "Indisponíveis agora",
    noEnderecoAntigo()
      ? `As notificações são do endereço novo do app: ${ENDERECO_NOVO}.`
      : "Abra esta tela de novo daqui a pouco, com internet."
  );
}

/** Onde liberar o que foi bloqueado: o app não pode perguntar de novo. */
function ComoLiberar({ plataforma }: { plataforma: Plataforma }) {
  if (plataforma === "iphone")
    return <>Libere em Ajustes, Notificações, Repertório: ative &ldquo;Permitir Notificações&rdquo; e volte aqui.</>;
  if (plataforma === "android")
    return (
      <>
        No app instalado, segure o ícone dele, toque em &ldquo;Informações do app&rdquo; e ative as notificações. No
        Chrome, toque no ícone ao lado do endereço, em &ldquo;Permissões&rdquo;, e permita. Depois, volte aqui.
      </>
    );
  return <>Clique no ícone ao lado do endereço, permita as notificações deste site e volte aqui.</>;
}

const CHAVE_DO_DEPOIS = "repertorio-avisos-depois";
const TRINTA_DIAS = 30 * 24 * 60 * 60 * 1000;

function pausado(): boolean {
  try {
    return Number(localStorage.getItem(CHAVE_DO_DEPOIS)) > Date.now();
  } catch {
    return false;
  }
}

const semAssinatura = () => () => {};

/** O que o convite oferece: ativar ali mesmo ou, no iPhone, instalar o app antes. */
const convida = (situacao: SituacaoDosAvisos | null) => situacao === "desligada" || situacao === "instalar";

/**
 * O convite nos Salvos, para quem já recebeu um repertório e não ativou as notificações neste aparelho. "Agora não" o
 * esconde por 30 dias; na Conta, elas ficam sempre à mão.
 *
 * Aparece junto com a lista, com o que o aparelho diz na hora: esperar a conferência, que fala com o servidor, faria a
 * lista descer debaixo do dedo. Ela só pode tirá-lo.
 */
export function ConviteDasNotificacoes({ className }: { className?: string }) {
  const { user } = useAuth();
  const { situacao: conferida, ocupado, erro, ativar } = useAvisosDoAparelho();
  const [naHora] = useState(() => (user ? avisosNaHora(user.id) : null));
  const depois = useSyncExternalStore(semAssinatura, pausado, () => true);
  const [fechado, setFechado] = useState(false);
  const situacao = conferida ?? naHora;
  if (depois || fechado || !convida(naHora) || !convida(situacao)) return null;

  return (
    <section aria-label="Notificações" className={className}>
      <div className="rounded-xl border border-dourado/40 bg-dourado-suave/60 p-3">
        <div className="flex items-start gap-3">
          <span
            aria-hidden
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-dourado/15 text-dourado-texto"
          >
            <Bell className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <h2 className="text-sm font-semibold leading-tight">Saiba na hora quando chegar um repertório</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {situacao === "instalar"
                ? "No iPhone, as notificações funcionam com o app instalado na tela de início."
                : "Ative as notificações neste aparelho."}
            </p>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {situacao === "instalar" ? (
            <Button asChild className="h-11 px-3">
              <Link href="/conta">Como fazer</Link>
            </Button>
          ) : (
            <Button className="h-11 px-3" disabled={ocupado} onClick={ativar}>
              {ocupado && <Loader2 className="animate-spin" />}
              Ativar
            </Button>
          )}
          <Button
            variant="outline"
            className="h-11 px-3"
            onClick={() => {
              try {
                localStorage.setItem(CHAVE_DO_DEPOIS, String(Date.now() + TRINTA_DIAS));
              } catch {
                // Sem armazenamento: some só enquanto a tela estiver aberta.
              }
              setFechado(true);
            }}
          >
            Agora não
          </Button>
        </div>
        {erro && (
          <p role="alert" className="mt-2 text-xs font-medium text-red-700 dark:text-red-400">
            {erro}
          </p>
        )}
      </div>
    </section>
  );
}
