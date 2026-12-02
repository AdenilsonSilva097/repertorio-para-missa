"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ehDaMissa, MOMENTOS_DA_MISSA, valorDaParoquia, type MomentoDaParoquia } from "@/lib/momentos";
import { lugarNaMissa, novoItem, type ItemDoRepertorio } from "@/lib/tipos-de-missa";

/** Valor do "Outro nome…" no seletor do momento a incluir. */
const OUTRO = "__outro";

/**
 * "Incluir momento": o da missa entra no lugar dele (`lugarNaMissa`); o da paróquia ou de outro nome,
 * onde quem monta escolhe. O momento de outro nome mostra todas as músicas que servem na missa.
 */
export function IncluirMomento({
  itens,
  daParoquia,
  aoIncluir,
}: {
  itens: ItemDoRepertorio[];
  daParoquia: MomentoDaParoquia[];
  aoIncluir: (item: ItemDoRepertorio, lugar: number) => void;
}) {
  const [incluindo, setIncluindo] = useState(false);
  const [novoMomento, setNovoMomento] = useState("");
  const [nomeOutro, setNomeOutro] = useState("");
  const [depoisDe, setDepoisDe] = useState("");

  function abrir() {
    setIncluindo(true);
    setNovoMomento("");
    setNomeOutro("");
    setDepoisDe(String(itens.length - 1));
  }

  function incluir() {
    const outro = novoMomento === OUTRO;
    const rotulo = outro
      ? nomeOutro.trim()
      : novoMomento.startsWith("p:")
        ? (daParoquia.find((m) => valorDaParoquia(m.id) === novoMomento)?.nome ?? "")
        : novoMomento;
    if (!rotulo) return;
    const item = novoItem(outro ? null : novoMomento, rotulo);
    aoIncluir(item, lugarNaMissa(itens, item.momento) ?? Number(depoisDe) + 1);
    setIncluindo(false);
  }

  const desabilitado = !novoMomento || (novoMomento === OUTRO && !nomeOutro.trim());

  if (!incluindo)
    return (
      <button
        type="button"
        onClick={abrir}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed text-sm font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
      >
        <Plus className="h-4 w-4" />
        Incluir momento
      </button>
    );

  return (
    <div role="group" aria-label="Incluir momento" className="space-y-3 rounded-xl border bg-card p-3">
      <div className="space-y-2">
        <Label htmlFor="novo-momento">Momento</Label>
        <Select value={novoMomento} onValueChange={setNovoMomento}>
          <SelectTrigger id="novo-momento">
            <SelectValue placeholder="Escolha o momento..." />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel>Da missa</SelectLabel>
              {MOMENTOS_DA_MISSA.map((m) => (
                <SelectItem key={m} value={m}>
                  {m}
                </SelectItem>
              ))}
            </SelectGroup>
            {daParoquia.length > 0 && (
              <SelectGroup>
                <SelectLabel>Da paróquia</SelectLabel>
                {daParoquia.map((m) => (
                  <SelectItem key={m.id} value={valorDaParoquia(m.id)}>
                    {m.nome}
                  </SelectItem>
                ))}
              </SelectGroup>
            )}
            <SelectGroup>
              <SelectLabel>Outro</SelectLabel>
              <SelectItem value={OUTRO}>Outro nome…</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
      {novoMomento === OUTRO && (
        <div className="space-y-2">
          <Label htmlFor="nome-outro">Nome do momento</Label>
          <Input
            id="nome-outro"
            value={nomeOutro}
            maxLength={60}
            placeholder="Ex.: Homenagem às mães"
            onChange={(e) => setNomeOutro(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">Mostra todas as músicas que servem nesta missa.</p>
        </div>
      )}
      {novoMomento && !ehDaMissa(novoMomento) && itens.length > 0 && (
        <div className="space-y-2">
          <Label htmlFor="depois-de">Onde entra</Label>
          <Select value={depoisDe} onValueChange={setDepoisDe}>
            <SelectTrigger id="depois-de">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="-1">No começo</SelectItem>
              {itens.map((i, k) => (
                <SelectItem key={i.id} value={String(k)}>
                  Depois de {i.rotulo}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <div className="flex gap-2">
        <Button type="button" disabled={desabilitado} onClick={incluir}>
          Incluir
        </Button>
        <Button type="button" variant="ghost" onClick={() => setIncluindo(false)}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}
