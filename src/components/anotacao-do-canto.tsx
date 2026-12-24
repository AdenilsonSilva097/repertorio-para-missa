import { cn } from "@/lib/utils";

/**
 * A anotação do canto neste repertório (migração 021), com o fio dourado do lado: o Revisar, a página do salvo e a
 * tela da cifra. Só conteúdo de linha (span): vai dentro de botões e links.
 */
export function AnotacaoDoCanto({ texto, className }: { texto: string; className?: string }) {
  return (
    <span
      className={cn(
        "block border-l-[3px] border-dourado pl-2 text-xs font-semibold leading-snug text-dourado-texto [overflow-wrap:anywhere]",
        className
      )}
    >
      <span className="sr-only">Anotação: </span>
      {texto}
    </span>
  );
}
