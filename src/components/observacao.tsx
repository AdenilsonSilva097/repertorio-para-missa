import { Info } from "lucide-react";
import { cn } from "@/lib/utils";

/** O tamanho da observação (o CHECK `chk_musicas_observacao`, migração 015). */
export const LIMITE_DA_OBSERVACAO = 300;

/**
 * O ícone da observação, o mesmo em toda tela. O "i" no círculo e não um bilhete: pequeno, o bilhete parece
 * uma folha (a partitura, os PDFs), e "nota", num app de música, é outra coisa.
 */
export const IconeDaObservacao = Info;

/**
 * A observação da música (migração 015): a orientação de uso de quem cadastrou ("pode ser usada até o dia
 * 16 de dezembro..."), com o ícone e as quebras de linha que a pessoa escreveu.
 */
export function Observacao({ texto, className }: { texto: string; className?: string }) {
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-xl border border-dourado/30 bg-dourado-suave/60 px-3 py-2 text-sm",
        className
      )}
    >
      <IconeDaObservacao aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-dourado-texto" />
      <p className="min-w-0 whitespace-pre-line [overflow-wrap:anywhere]">{texto}</p>
    </div>
  );
}
