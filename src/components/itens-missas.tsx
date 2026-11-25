"use client";

import { SelectGroup, SelectItem, SelectLabel } from "@/components/ui/select";
import { gruposDasMissas, type MissaDoCadastro } from "@/lib/calendario-missas";

/**
 * Os itens de um <SelectContent> com as missas agrupadas (Advento, Tempo Comum, Santos e festas · Março...).
 * Com `valor="chave"`, o valor de cada item é a chave da celebração (só as missas com chave aparecem).
 */
export function ItensDasMissas({
  missas,
  valor = "id",
  comGrupo = true,
}: {
  missas: MissaDoCadastro[];
  valor?: "id" | "chave";
  /** Mostrar o rótulo de cada grupo (com um grupo só, como na tela inicial, não precisa). */
  comGrupo?: boolean;
}) {
  const lista = valor === "chave" ? missas.filter((m) => m.chave) : missas;
  const grupos = gruposDasMissas(lista);
  return (
    <>
      {grupos.map((g) => (
        <SelectGroup key={g.grupo}>
          {(comGrupo || grupos.length > 1) && <SelectLabel>{g.grupo}</SelectLabel>}
          {g.missas.map((m) => (
            <SelectItem key={m.id} value={valor === "chave" ? m.chave! : m.id}>
              {m.nome}
            </SelectItem>
          ))}
        </SelectGroup>
      ))}
    </>
  );
}
