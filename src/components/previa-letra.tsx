"use client";

import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Cifra } from "@/components/cifra";
import { lerChordPro } from "@/lib/cifras";

/** Três linhas no mínimo (mesmo que a página role) e oito no máximo: é a prévia, a letra toda é outra tela. */
const MINIMO_REM = 4.75;
const MAXIMO_REM = 12.5;
/** O quanto do fim esmaece (a última linha). */
const ESMAECE = "1.75rem";

/**
 * O começo da letra (sem acordes nem o rótulo "REFRÃO"), para reconhecer a música: duas de título igual se
 * distinguem por ela. Cresce até ocupar o que sobra da tela sem fazer a página rolar (`pagina` é o
 * elemento cujo fim é o fim da página): no celular do leitor, que não tem o quadro do cadastro, mostra mais
 * linhas; no menor, fica nas três. Nunca passa da letra inteira. O resto esmaece. Usa a `chordsheetjs`: a
 * página da música carrega este componente à parte (`next/dynamic`), só quando há cifra digitada.
 */
export default function PreviaDaLetra({
  chordpro,
  pagina,
}: {
  chordpro: string;
  pagina: RefObject<HTMLElement | null>;
}) {
  const musica = useMemo(() => lerChordPro(chordpro), [chordpro]);
  const caixa = useRef<HTMLDivElement>(null);
  const texto = useRef<HTMLDivElement>(null);
  const [altura, setAltura] = useState<number | null>(null);
  // Esmaece só quando a letra passa da caixa (uma curta aparece inteira, sem sumir no fim).
  const [cortada, setCortada] = useState(true);

  useLayoutEffect(() => {
    const elCaixa = caixa.current;
    const elTexto = texto.current;
    const elPagina = pagina.current;
    if (!elCaixa || !elTexto || !elPagina) return;
    // As abas do celular ficam por cima do pé: o <main> reserva o lugar delas embaixo.
    const main = elCaixa.closest("main");

    const medir = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const inteira = elTexto.offsetHeight;
      const abas = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 0;
      const fimDaPagina = elPagina.getBoundingClientRect().bottom + window.scrollY;
      // O que cabe se a prévia ocupar tudo o que sobra (sem contar a altura que ela já tem).
      const cabe = window.innerHeight - abas - (fimDaPagina - elCaixa.offsetHeight);
      const nova = Math.max(Math.min(MINIMO_REM * rem, inteira), Math.min(cabe, MAXIMO_REM * rem, inteira));
      setAltura(Math.floor(nova));
      setCortada(Math.floor(nova) < inteira - 1);
    };

    medir();
    // A página muda de altura quando o quadro do cadastro carrega ou aparece um aviso; a tela, ao girar.
    const observador = new ResizeObserver(medir);
    observador.observe(elPagina);
    observador.observe(elTexto);
    window.addEventListener("resize", medir);
    return () => {
      observador.disconnect();
      window.removeEventListener("resize", medir);
    };
  }, [musica, pagina]);

  const mascara = cortada ? `linear-gradient(to bottom, black calc(100% - ${ESMAECE}), transparent)` : undefined;

  return (
    <div
      ref={caixa}
      className="overflow-hidden"
      style={{
        // Antes de medir, as três linhas (o mesmo lugar que a página guarda enquanto carrega).
        height: altura ?? undefined,
        maxHeight: altura == null ? `${MINIMO_REM}rem` : undefined,
        maskImage: mascara,
        WebkitMaskImage: mascara,
      }}
    >
      <div ref={texto}>
        <Cifra musica={musica} modo="letra" rotulos={false} className="font-serif text-[15px] leading-relaxed" />
      </div>
    </div>
  );
}
