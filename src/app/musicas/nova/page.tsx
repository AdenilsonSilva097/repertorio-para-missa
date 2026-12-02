"use client";

import { useEffect, useState } from "react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { useAuth } from "@/components/auth-provider";
import { Aviso, type Mensagem } from "@/components/aviso";
import { AvisoDePermissao } from "@/components/aviso-de-permissao";
import { Cabecalho } from "@/components/cabecalho";
import { FormularioMusica } from "@/components/formulario-musica";
import { COLUNAS_MISSA, type MissaDoCadastro } from "@/lib/missas";

/** Cadastrar uma música (editor e admin). Depois de salvar, o formulário fica limpo para a próxima. */
export default function NovaMusicaPage() {
  const { isEditor, loading: carregandoPerfil } = useAuth();
  const [missas, setMissas] = useState<MissaDoCadastro[]>([]);
  const [erro, setErro] = useState<Mensagem | null>(null);

  useEffect(() => {
    createSupabaseBrowser()
      .from("missas")
      .select(COLUNAS_MISSA)
      .order("ordem", { ascending: true })
      .then(({ data, error }) => {
        if (error) setErro({ tipo: "erro", texto: `Erro ao carregar missas: ${error.message}` });
        else setMissas((data ?? []) as MissaDoCadastro[]);
      });
  }, []);

  if (!isEditor) return <AvisoDePermissao carregando={carregandoPerfil} />;

  return (
    <div className="mx-auto max-w-2xl px-4 sm:py-8">
      <Cabecalho titulo="Nova música" descricao="Adicione uma música ao repertório da paróquia" voltar="/musicas" />
      <Aviso mensagem={erro} className="mb-3" />
      <FormularioMusica musica={null} missas={missas} />
    </div>
  );
}
