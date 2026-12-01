"use client";

import { useCallback, useEffect, useState } from "react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { momentoComONome, valorDaParoquia, type MomentoDaParoquia } from "@/lib/momentos";

/**
 * Os momentos criados pela paróquia (`momentos_paroquia`), em ordem alfabética, e `criar`, que devolve o
 * valor do momento para gravar na música: o que já existe com o mesmo nome (da missa ou da paróquia) ou
 * o recém-criado ("p:<id>").
 */
export function useMomentosDaParoquia() {
  const [daParoquia, setDaParoquia] = useState<MomentoDaParoquia[]>([]);
  const [erro, setErro] = useState<string | null>(null);

  const recarregar = useCallback(async () => {
    const { data, error } = await createSupabaseBrowser()
      .from("momentos_paroquia")
      .select("id, nome")
      .order("nome", { ascending: true });
    if (error) setErro(`Erro ao carregar os momentos: ${error.message}`);
    else setDaParoquia(data ?? []);
    return data ?? [];
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    recarregar();
  }, [recarregar]);

  const criar = useCallback(
    async (nome: string): Promise<string> => {
      const limpo = nome.trim().replace(/\s+/g, " ");
      const existente = momentoComONome(limpo, daParoquia);
      if (existente) return existente;
      const { data, error } = await createSupabaseBrowser()
        .from("momentos_paroquia")
        .insert({ nome: limpo })
        .select("id")
        .single();
      if (error) {
        // Criado por outra pessoa nesse meio-tempo: usa o que já existe.
        if (error.code === "23505") {
          const atual = await recarregar();
          const achado = momentoComONome(limpo, atual);
          if (achado) return achado;
        }
        throw new Error(`Erro ao criar o momento: ${error.message}`);
      }
      await recarregar();
      return valorDaParoquia(data.id);
    },
    [daParoquia, recarregar],
  );

  return { daParoquia, erro, recarregar, criar };
}
