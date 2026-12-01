"use client";

import { Loader2 } from "lucide-react";

/**
 * O que a tela restrita mostra quando o usuário não pode vê-la. Enquanto o perfil ainda carrega (ao
 * recarregar a página), "Carregando..." no lugar do aviso de permissão, que piscava para quem pode.
 */
export function AvisoDePermissao({ carregando }: { carregando: boolean }) {
  return (
    <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
      {carregando ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin" />
          Carregando...
        </>
      ) : (
        "Você não tem permissão para acessar esta página."
      )}
    </div>
  );
}
