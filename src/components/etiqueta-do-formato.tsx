import { rotuloDoFormato, type Formato } from "@/lib/itens-pdf";
import { cn } from "@/lib/utils";

/**
 * O que sai de um canto no PDF: "Letra", "Cifra · G" (a digitada, no tom), "Partitura" ou, sem nada, "Só o
 * título". Âmbar quando o canto não sai como se pediu (`aviso`) e quando sai só o título. A mesma no "Revisar e
 * gerar" e na página do repertório salvo.
 */
export function EtiquetaDoFormato({
  formato,
  tom = null,
  aviso = false,
}: {
  /** O formato que sai; null = só o título. */
  formato: Formato | null;
  /** O tom da cifra digitada (só nela). */
  tom?: string | null;
  aviso?: boolean;
}) {
  return (
    <span
      className={cn(
        "whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold",
        aviso || !formato
          ? "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
          : "bg-muted text-muted-foreground"
      )}
    >
      {formato ? (
        <>
          {rotuloDoFormato(formato)}
          {tom && <span className="font-mono"> · {tom}</span>}
        </>
      ) : (
        "Só o título"
      )}
    </span>
  );
}
