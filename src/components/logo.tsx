import { cn } from "@/lib/utils";

/**
 * O ícone do app (public/icons) em vetor, redesenhado sobre o PNG original.
 * A folha e a nota usam currentColor (azul-marinho; claro no modo escuro); a cruz é sempre dourada.
 *
 * - Sem `centralizado`: a caixa é justa no desenho, para ficar ao lado de um texto (a barra do alto).
 *   Dê a altura e deixe a largura automática: `className="h-7 w-auto"`.
 * - Com `centralizado`: caixa quadrada com o desenho no centro óptico (como nos ícones do app:
 *   um pouco à direita, porque a cruz e a cabeça da nota pesam à esquerda), para dentro de um círculo.
 */
export function Logo({ className, centralizado = false }: { className?: string; centralizado?: boolean }) {
  return (
    <svg
      viewBox={centralizado ? "-91 -24.5 764 764" : "25 15 574 725"}
      aria-hidden="true"
      className={cn(
        "shrink-0 text-[#002449] dark:text-[#c5d3e8]",
        centralizado ? "aspect-square" : "aspect-[574/725]",
        className,
      )}
    >
      {/* Cruz: a haste para antes da cabeça da nota, com a mesma folga do desenho original */}
      <path
        d="M221 603.5V161.5A23.5 23.5 0 0 1 268 161.5V579.2A115.3 95.8 -16.9 0 0 221 603.5Z"
        fill="#C78824"
      />
      <path d="M139.5 286.5H353.5" stroke="#C78824" strokeWidth="47" strokeLinecap="round" />
      {/* Folha com o canto dobrado */}
      <path
        d="M170 638H125A80.5 80.5 0 0 1 44.5 557.5V95.5A60.5 60.5 0 0 1 105 35H391.2A20 20 0 0 1 405.4 40.9L573.1 208.6A20 20 0 0 1 579 222.8V571A70.5 70.5 0 0 1 508.5 641.5H442M409 47V182.5A40.5 40.5 0 0 0 449.5 223H579"
        fill="none"
        stroke="currentColor"
        strokeWidth="38.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Nota: cabeça, haste e bandeirola */}
      <ellipse cx="294.1" cy="671.4" rx="85.3" ry="65.8" transform="rotate(-16.9 294.1 671.4)" fill="currentColor" />
      <path
        d="M356 662V399Q356 389 366 389H378C382.6 391.5 396.3 398.8 405.7 404C415.2 409.2 425.9 414.7 434.7 420C443.5 425.3 451.5 430.7 458.3 436C465.1 441.3 470.6 446.7 475.5 452C480.4 457.3 484.2 462.7 487.6 468C491 473.3 493.7 478.7 495.9 484C498.2 489.3 499.7 493.3 501.1 500C502.5 506.7 503.9 517.3 504.2 524C504.5 530.7 503.9 534.7 503.1 540C502.4 545.3 501.3 550.7 499.7 556C498.2 561.3 496.4 566.7 493.8 572C491.2 577.3 486.9 584.6 484.3 588C481.7 591.4 479.1 591.8 478 592.5C476.9 591.8 472.6 590.1 471.3 588C470 585.9 470.1 584.7 470.4 580C470.7 575.3 473.3 567.3 473.1 560C472.9 552.7 471.1 542.7 469 536C466.9 529.3 464.4 525.3 460.4 520C456.4 514.7 452 509.3 445.1 504C438.2 498.7 426.8 492 419.1 488C411.4 484 405.1 482.3 398.9 480C392.7 477.7 384.8 475 382 474V662Z"
        fill="currentColor"
      />
    </svg>
  );
}
