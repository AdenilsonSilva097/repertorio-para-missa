"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { CircleCheck, Info } from "lucide-react";
import { Cifra } from "@/components/cifra";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { analisarCifra, lerChordPro, paraChordPro, TONS_MAIORES, TONS_MENORES } from "@/lib/cifras";

const EXEMPLO = `A                      E
Esperamos o Senhor que vem,
F#m             D         E
com as lâmpadas acesas na mão;`;

/**
 * Cifra em texto no cadastro da música: cola-se a cifra de qualquer site (acordes em cima da letra), o app
 * reconhece os acordes e o tom provável e mostra a prévia. Ao salvar, o texto vira ChordPro
 * (`prepararCifraParaSalvar`), que é o que permite mudar o tom depois.
 */
export function EditorDeCifra({
  id,
  cifra,
  aoMudarCifra,
  tomOriginal,
  aoMudarTom,
}: {
  id: string;
  cifra: string;
  aoMudarCifra: (texto: string) => void;
  /** "" = não informado (o app deduz pelos acordes). */
  tomOriginal: string;
  aoMudarTom: (tom: string) => void;
}) {
  const [verPrevia, setVerPrevia] = useState(false);
  const adiada = useDeferredValue(cifra);
  const analise = useMemo(() => {
    const chordpro = paraChordPro(adiada);
    return chordpro ? { chordpro, ...analisarCifra(chordpro) } : null;
  }, [adiada]);

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Cifra em texto</Label>
      <p className="text-xs text-muted-foreground">
        Cole a cifra de qualquer site, com os acordes em cima da letra. Com ela dá para mudar o tom
        na tela e no PDF do repertório.
      </p>
      <Textarea
        id={id}
        rows={10}
        spellCheck={false}
        placeholder={EXEMPLO}
        value={cifra}
        onChange={(e) => aoMudarCifra(e.target.value)}
        className="font-mono leading-snug"
      />

      {analise && (
        <div
          className={
            analise.linhasComAcordes > 0
              ? "flex gap-2 rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800 dark:border-green-800 dark:bg-green-950/40 dark:text-green-300"
              : "flex gap-2 rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground"
          }
        >
          {analise.linhasComAcordes > 0 ? (
            <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <div>
            {analise.linhasComAcordes > 0 ? (
              <>
                <strong>Cifra reconhecida</strong>
                <br />
                {analise.linhasComAcordes} {analise.linhasComAcordes === 1 ? "linha" : "linhas"} com
                acordes
                {analise.tomProvavel && <> · tom provável: {analise.tomProvavel}</>}
                {analise.tomProvavel && tomOriginal !== analise.tomProvavel && (
                  <>
                    {" · "}
                    <button
                      type="button"
                      className="font-semibold underline"
                      onClick={() => aoMudarTom(analise.tomProvavel!)}
                    >
                      usar {analise.tomProvavel}
                    </button>
                  </>
                )}
              </>
            ) : (
              "Nenhum acorde reconhecido: a música fica só com a letra."
            )}
            {" · "}
            <button
              type="button"
              className="font-semibold underline"
              onClick={() => setVerPrevia((v) => !v)}
            >
              {verPrevia ? "esconder prévia" : "ver prévia"}
            </button>
          </div>
        </div>
      )}
      {analise && verPrevia && (
        <div className="max-h-96 overflow-auto rounded-md border bg-background p-3">
          <Cifra musica={lerChordPro(analise.chordpro)} className="text-sm" />
        </div>
      )}

      <div className="space-y-2 pt-1">
        <Label htmlFor={`${id}-tom`}>Tom original</Label>
        <Select
          value={tomOriginal || "nenhum"}
          onValueChange={(v) => aoMudarTom(v === "nenhum" ? "" : v)}
        >
          <SelectTrigger id={`${id}-tom`} className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="nenhum">Não informado</SelectItem>
            <SelectGroup>
              <SelectLabel>Maiores</SelectLabel>
              {TONS_MAIORES.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectGroup>
            <SelectGroup>
              <SelectLabel>Menores</SelectLabel>
              {TONS_MENORES.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

/**
 * O que vai para o banco: o texto convertido para ChordPro (null se vazio) e o tom (o informado ou, sem
 * ele, o deduzido pelos acordes).
 */
export function prepararCifraParaSalvar(
  cifra: string,
  tomOriginal: string,
): { cifra_chordpro: string | null; tom_original: string | null } {
  const chordpro = paraChordPro(cifra);
  if (!chordpro) return { cifra_chordpro: null, tom_original: tomOriginal || null };
  return {
    cifra_chordpro: chordpro,
    tom_original: tomOriginal || analisarCifra(chordpro).tomProvavel || null,
  };
}
