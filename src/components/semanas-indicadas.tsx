"use client";

import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { rotuloDaSemana, semanasDoTempo, TEMPO_DAS_SEMANAS } from "@/lib/fontes";

/**
 * Semanas do tempo em que a música é mais indicada (ex.: Tempo Comum, da 5ª à 8ª semana). Não esconde a
 * música nas outras semanas: só a põe primeiro na lista quando a data cai nessas semanas.
 */
export function SemanasIndicadas({
  id,
  tempoLiturgico,
  de,
  ate,
  aoMudar,
}: {
  id: string;
  /** Valor de `musicas.tempo_liturgico` ("Tempo Comum"). */
  tempoLiturgico: string;
  de: number | null;
  ate: number | null;
  aoMudar: (de: number | null, ate: number | null) => void;
}) {
  const semanas = semanasDoTempo(tempoLiturgico);
  if (semanas.length === 0) return null;
  const tempo = TEMPO_DAS_SEMANAS[tempoLiturgico];
  const rotulo = (n: number) =>
    tempo === "quaresma" && n === 0 ? "Cinzas" : `${rotuloDaSemana(tempo, n)} semana`;

  return (
    <div className="space-y-2">
      <Label htmlFor={`${id}-de`}>
        Mais indicada <span className="font-normal text-muted-foreground">(opcional)</span>
      </Label>
      <div className="flex items-center gap-2">
        <Select
          value={de == null ? "qualquer" : String(de)}
          onValueChange={(v) => {
            if (v === "qualquer") return aoMudar(null, null);
            const n = Number(v);
            aoMudar(n, ate == null || ate < n ? n : ate);
          }}
        >
          <SelectTrigger id={`${id}-de`} className="flex-1">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="qualquer">Qualquer semana</SelectItem>
            {semanas.map((n) => (
              <SelectItem key={n} value={String(n)}>
                {rotulo(n)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-sm text-muted-foreground">até</span>
        <Select
          disabled={de == null}
          value={ate == null ? "" : String(ate)}
          onValueChange={(v) => aoMudar(de, Number(v))}
        >
          <SelectTrigger aria-label="Até a semana" className="flex-1">
            <SelectValue placeholder="—" />
          </SelectTrigger>
          <SelectContent>
            {semanas
              .filter((n) => de == null || n >= de)
              .map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {rotulo(n)}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      </div>
      <p className="text-xs text-muted-foreground">
        Não esconde a música nas outras semanas: só a põe primeiro na lista.
      </p>
    </div>
  );
}
