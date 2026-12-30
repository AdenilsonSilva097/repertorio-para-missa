"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ArrowUpRight, Signpost } from "lucide-react";
import { useTheme } from "next-themes";
import { BOTAO_DA_FAIXA, BOTAO_PRINCIPAL_DA_FAIXA, FaixaDoAlto } from "@/components/faixa-do-alto";
import {
  ENDERECO_NOVO,
  enderecoAntigoAcabou,
  linkDoEnderecoNovo,
  noEnderecoAntigo,
  receberPreferencias,
  ultimoDiaDoEnderecoAntigo,
} from "@/lib/endereco";
import { estaInstalado } from "@/lib/instalacao";

const semAssinatura = () => () => {};
const nao = () => false;

/**
 * No endereço antigo (lib/endereco.ts), a faixa que avisa da mudança, com "Abrir o novo": a mesma tela, com as
 * preferências do aparelho. "Depois" a esconde até a próxima abertura do app (como a da versão nova), para não
 * atrapalhar quem está tocando. Passado o último dia, a tela vai sozinha para o endereço novo.
 *
 * No endereço novo não aparece nada: só recebe as preferências que vieram no link.
 */
export function EnderecoAntigo() {
  // Do navegador: na renderização do servidor (a mesma nos dois endereços) a faixa não aparece.
  const antigo = useSyncExternalStore(semAssinatura, noEnderecoAntigo, nao);
  const acabou = useSyncExternalStore(semAssinatura, enderecoAntigoAcabou, nao);
  const instalado = useSyncExternalStore(semAssinatura, estaInstalado, nao);
  const [depois, setDepois] = useState(false);
  const { setTheme } = useTheme();

  useEffect(() => {
    const tema = receberPreferencias();
    if (tema) setTheme(tema);
    if (noEnderecoAntigo() && enderecoAntigoAcabou()) window.location.replace(linkDoEnderecoNovo());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function abrirONovo() {
    // Do app instalado, no navegador: é de lá que se instala o do endereço novo.
    if (instalado) window.open(linkDoEnderecoNovo(), "_blank", "noopener");
    else window.location.assign(linkDoEnderecoNovo());
  }

  if (!antigo || depois) return null;

  return (
    <FaixaDoAlto
      alta
      icone={<Signpost className="h-5 w-5 text-dourado" />}
      botoes={
        <>
          {!acabou && (
            <button type="button" onClick={() => setDepois(true)} className={BOTAO_DA_FAIXA}>
              Depois
            </button>
          )}
          <button type="button" onClick={abrirONovo} className={BOTAO_PRINCIPAL_DA_FAIXA}>
            Abrir o novo
            <ArrowUpRight className="h-4 w-4" aria-hidden />
          </button>
        </>
      }
    >
      {/* No escuro a faixa é azul-clara, e o dourado não se lê nela. */}
      <p className="font-semibold">
        {acabou ? "Abrindo o endereço novo:" : "O app mudou de endereço:"}{" "}
        <span className="break-words text-dourado dark:text-primary-foreground">{ENDERECO_NOVO}</span>
      </p>
      {!acabou && (
        <p className="mt-0.5 text-primary-foreground/85">
          Entre por lá com a mesma conta: está tudo salvo.{" "}
          {instalado && "Instale o app de novo e apague este ícone. "}
          Este endereço vale até {ultimoDiaDoEnderecoAntigo()}.
        </p>
      )}
    </FaixaDoAlto>
  );
}
