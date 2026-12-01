"use client";

import { SelectGroup, SelectItem, SelectLabel } from "@/components/ui/select";
import { gruposDasMissas, rotuloNoSeletor, type MissaDoCadastro } from "@/lib/missas";

/**
 * Os itens de um <SelectContent> com as missas agrupadas. Com `tempo` (tela inicial), só as missas
 * desse tempo (Domingos e solenidades, Nossa Senhora, Santos · Março...); sem `tempo`, todas (Advento,
 * Tempo Comum, Santos · Março, Comuns...). Com `valor="chave"`, o valor de cada item é a chave da
 * celebração (só as missas com chave aparecem).
 */
export function ItensDasMissas({
  missas,
  valor = "id",
  tempo = null,
}: {
  missas: MissaDoCadastro[];
  valor?: "id" | "chave";
  tempo?: string | null;
}) {
  const lista = valor === "chave" ? missas.filter((m) => m.chave) : missas;
  const grupos = gruposDasMissas(lista, tempo);
  return (
    <>
      {grupos.map((g) => (
        <SelectGroup key={g.grupo}>
          {grupos.length > 1 && <SelectLabel>{g.grupo}</SelectLabel>}
          {g.missas.map((m) => (
            <SelectItem key={m.id} value={valor === "chave" ? m.chave! : m.id}>
              {rotuloNoSeletor(m)}
            </SelectItem>
          ))}
        </SelectGroup>
      ))}
    </>
  );
}
