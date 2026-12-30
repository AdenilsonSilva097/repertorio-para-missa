"use client";

import { useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { CircleCheck, Download, EllipsisVertical, MonitorDown, Share, SquarePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { noEnderecoAntigo } from "@/lib/endereco";
import { cn } from "@/lib/utils";
import {
  assinarInstalacao,
  instalar,
  instalarPausado,
  lerInstalacao,
  lerInstalacaoNoServidor,
  navegadorEmbutido,
  pausarInstalar,
  plataformaDe,
  type Plataforma,
} from "@/lib/instalacao";

const semAssinatura = () => () => {};
const icone = "mx-0.5 inline h-4 w-4 -translate-y-px align-middle";

/**
 * "Instale o app" (como no Cantate). Com o aviso do navegador (Android, Chrome e Edge no computador), o
 * botão Instalar abre a janela de instalação; sem ele (iPhone, outros navegadores), "Como fazer" mostra o
 * passo a passo.
 *
 * No Montar é uma faixa de uma linha: some quando o app está instalado, e o X ("Agora não") esconde por
 * 7 dias. Na Conta (`naConta`) fica sempre, sem o X, e diz quando o app já está instalado. No endereço antigo
 * (lib/endereco.ts) não aparece: o app se instala pelo novo.
 */
export function InstalarApp({ naConta = false }: { naConta?: boolean }) {
  const id = useId();
  const { podeInstalar, instalado } = useSyncExternalStore(
    assinarInstalacao,
    lerInstalacao,
    lerInstalacaoNoServidor
  );
  // Do aparelho, só no navegador: na renderização do servidor o cartão não aparece (e não pisca).
  const plataforma = useSyncExternalStore<Plataforma | null>(
    semAssinatura,
    () => plataformaDe(navigator.userAgent, navigator.maxTouchPoints),
    () => null
  );
  const embutido = useSyncExternalStore(
    semAssinatura,
    () => navegadorEmbutido(navigator.userAgent),
    () => false
  );
  const pausado = useSyncExternalStore(
    semAssinatura,
    () => instalarPausado(Date.now()),
    () => true
  );
  const [fechado, setFechado] = useState(false);
  const [comoFazer, setComoFazer] = useState(false);

  if (!plataforma || noEnderecoAntigo()) return null;
  if (naConta && instalado)
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <CircleCheck className="h-4 w-4 text-green-600 dark:text-green-400" aria-hidden />
        O app já está instalado neste aparelho.
      </p>
    );
  if (!naConta && (pausado || fechado || instalado)) return null;
  const computador = plataforma === "computador";
  const endereco = window.location.host;

  return (
    <section
      aria-labelledby={id}
      className={cn(
        "rounded-xl border",
        naConta ? "bg-card p-3" : "mb-4 border-dourado/40 bg-dourado-suave/60 py-1.5 pl-3 pr-1"
      )}
    >
      <div className="flex items-center gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-dourado/15 text-dourado-texto">
          <Download className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={id} className="text-sm font-semibold leading-tight">
            Instale o app {computador ? "neste computador" : "neste celular"}
          </h2>
          {naConta && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              Fica com ícone na tela de início e abre em tela cheia, como um aplicativo.
            </p>
          )}
        </div>
        {podeInstalar ? (
          <Button type="button" className="h-11 px-4" onClick={() => void instalar()}>
            Instalar
          </Button>
        ) : (
          <Button
            type="button"
            className="h-11 px-4"
            variant={comoFazer ? "outline" : "default"}
            aria-expanded={comoFazer}
            onClick={() => setComoFazer((v) => !v)}
          >
            {comoFazer ? "Esconder" : "Como fazer"}
          </Button>
        )}
        {!naConta && (
          <button
            type="button"
            className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-background/60 hover:text-foreground"
            aria-label="Agora não"
            title="Agora não (volta em 7 dias)"
            onClick={() => {
              pausarInstalar(Date.now());
              setFechado(true);
            }}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {comoFazer && !podeInstalar && (
        <div className={cn("mt-3 space-y-3 border-t border-dourado/20 pt-3", !naConta && "mr-1.5")}>
          {embutido && (
            <p className="rounded-md border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
              Você abriu o app dentro de outro aplicativo (Instagram, Facebook...), que não deixa
              instalar. Toque no menu dele (⋮ ou …), escolha &ldquo;Abrir no navegador&rdquo; e siga os
              passos por lá.
            </p>
          )}
          {plataforma === "iphone" && (
            <Passos>
              <Passo>
                No Safari, toque em <strong>Compartilhar</strong> <Share className={icone} aria-hidden />,
                na barra de baixo (no iPad, em cima). No Chrome do iPhone, ele fica ao lado do endereço.
              </Passo>
              <Passo>
                Role a lista e toque em{" "}
                <strong>
                  Adicionar à Tela de{" "}
                  <span className="whitespace-nowrap">
                    Início <SquarePlus className={icone} aria-hidden />.
                  </span>
                </strong>
              </Passo>
              <Passo>
                Toque em <strong>Adicionar</strong>, no canto de cima.
              </Passo>
              <Passo>
                Abra o app pelo ícone novo e entre de novo: no iPhone, o app instalado não aproveita o
                login feito no navegador.
              </Passo>
            </Passos>
          )}
          {plataforma === "android" && (
            <>
              <Passos>
                <Passo>
                  No Chrome, toque no menu <EllipsisVertical className={icone} aria-hidden />, no canto
                  de cima.
                </Passo>
                <Passo>
                  Toque em <strong>Instalar app</strong>. Em alguns celulares aparece{" "}
                  <strong>Adicionar à tela inicial</strong>.
                </Passo>
                <Passo>
                  Confirme em <strong>Instalar</strong>. O ícone do app aparece na tela de início.
                </Passo>
              </Passos>
              <p className="text-xs text-muted-foreground">
                Em outro navegador (Samsung Internet, Firefox), o caminho é parecido, pelo menu dele. Se
                não achar, abra {endereco} no Chrome.
              </p>
            </>
          )}
          {computador && (
            <p className="text-sm">
              Use o Chrome ou o Edge: o botão de instalar <MonitorDown className={icone} aria-hidden />{" "}
              aparece na barra de endereço. Para instalar no celular, abra {endereco} no navegador do
              celular.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function Passos({ children }: { children: ReactNode }) {
  return <ol className="space-y-2.5 [counter-reset:passo]">{children}</ol>;
}

function Passo({ children }: { children: ReactNode }) {
  return (
    <li className="flex gap-3 text-sm [counter-increment:passo] before:grid before:h-6 before:w-6 before:shrink-0 before:place-items-center before:rounded-full before:bg-primary/10 before:text-xs before:font-bold before:text-primary before:content-[counter(passo)]">
      <span className="pt-0.5">{children}</span>
    </li>
  );
}
