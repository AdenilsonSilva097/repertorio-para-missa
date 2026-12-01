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
import {
  analisarCifra,
  lerChordPro,
  paraAcordesEmCima,
  paraChordPro,
  TONS_MAIORES,
  TONS_MENORES,
} from "@/lib/cifras";
import {
  letraEmMaiusculas,
  letraEmMinusculas,
  nomeEmMinusculas,
  tituloEmMinusculas,
} from "@/lib/minusculas";

const EXEMPLO = `A                      E
Esperamos o Senhor que vem,
F#m             D         E
com as lâmpadas acesas na mão;`;

/** Título e autores da música, que passam para minúsculas junto com a letra (se estiverem em maiúsculas). */
export type TextosDaMusica = { titulo: string; autorLetra: string; autorMelodia: string };

/**
 * Cifra em texto no cadastro da música: cola-se a cifra de qualquer site (acordes em cima da letra), o app
 * reconhece os acordes e o tom provável e mostra a prévia. Ao salvar, o texto vira ChordPro
 * (`prepararCifraParaSalvar`), que é o que permite mudar o tom depois. Com a letra em maiúsculas (comum
 * nas cifras da internet), oferece "Passar para minúsculas", que dá para desfazer.
 */
export function EditorDeCifra({
  id,
  cifra,
  aoMudarCifra,
  tomOriginal,
  aoMudarTom,
  textos,
  aoMudarTextos,
}: {
  id: string;
  cifra: string;
  aoMudarCifra: (texto: string) => void;
  /** "" = não informado (o app deduz pelos acordes). */
  tomOriginal: string;
  aoMudarTom: (tom: string) => void;
  textos?: TextosDaMusica;
  aoMudarTextos?: (textos: TextosDaMusica) => void;
}) {
  const [verPrevia, setVerPrevia] = useState(false);
  const adiada = useDeferredValue(cifra);
  const analise = useMemo(() => {
    const chordpro = paraChordPro(adiada);
    return chordpro
      ? { chordpro, ...analisarCifra(chordpro), emMaiusculas: letraEmMaiusculas(chordpro) }
      : null;
  }, [adiada]);

  // Como estava antes de passar para minúsculas: dá para desfazer até mexer na cifra de novo.
  const [antes, setAntes] = useState<{ cifra: string; textos?: TextosDaMusica } | null>(null);
  function passarParaMinusculas() {
    setAntes({ cifra, textos });
    aoMudarCifra(letraEmMinusculas(cifra));
    if (textos && aoMudarTextos)
      aoMudarTextos({
        titulo: tituloEmMinusculas(textos.titulo),
        autorLetra: nomeEmMinusculas(textos.autorLetra),
        autorMelodia: nomeEmMinusculas(textos.autorMelodia),
      });
  }
  function desfazerMinusculas() {
    if (!antes) return;
    aoMudarCifra(antes.cifra);
    if (antes.textos && aoMudarTextos) aoMudarTextos(antes.textos);
    setAntes(null);
  }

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
        onChange={(e) => {
          aoMudarCifra(e.target.value);
          setAntes(null);
        }}
        // Sem quebrar as linhas (rola para o lado): quebradas, a linha de acordes e a da letra quebram
        // em pontos diferentes, e os acordes saem de cima das sílabas.
        wrap="off"
        className="font-mono leading-snug"
      />

      {antes ? (
        <div className="flex gap-2 rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800 dark:border-green-800 dark:bg-green-950/40 dark:text-green-300">
          <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Passada para minúsculas, com maiúscula no começo das frases e nos nomes (Deus, Jesus,
            Maria...). Confira antes de salvar.{" "}
            <button type="button" className="font-semibold underline" onClick={desfazerMinusculas}>
              Desfazer
            </button>
          </p>
        </div>
      ) : (
        analise?.emMaiusculas && (
          <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              A letra está em maiúsculas.{" "}
              <button type="button" className="font-semibold underline" onClick={passarParaMinusculas}>
                Passar para minúsculas
              </button>
            </p>
          </div>
        )
      )}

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
 * A cifra guardada, para editar: volta para o formato dos sites (acordes em cima da letra). Só vira
 * ChordPro de novo ao salvar; se ninguém mexer nela, é salva como estava (`prepararCifraParaSalvar`).
 */
export const cifraParaEditar = (chordpro: string | null) => paraAcordesEmCima(chordpro ?? "");

/**
 * O que vai para o banco: o texto convertido para ChordPro (null se vazio) e o tom (o informado ou, sem
 * ele, o deduzido pelos acordes). Na edição, com `guardada` (a cifra como estava no banco) e o texto igual
 * ao que foi aberto para editar (`aberta`), a cifra fica como estava: a volta para o ChordPro poderia
 * mudar algum detalhe.
 */
export function prepararCifraParaSalvar(
  cifra: string,
  tomOriginal: string,
  edicao?: { guardada: string | null; aberta: string },
): { cifra_chordpro: string | null; tom_original: string | null } {
  const chordpro =
    edicao && cifra === edicao.aberta && edicao.guardada ? edicao.guardada : paraChordPro(cifra);
  if (!chordpro) return { cifra_chordpro: null, tom_original: tomOriginal || null };
  return {
    cifra_chordpro: chordpro,
    tom_original: tomOriginal || analisarCifra(chordpro).tomProvavel || null,
  };
}
