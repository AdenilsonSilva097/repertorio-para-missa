"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Loader2, Music2, Trash2 } from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { useAuth } from "@/components/auth-provider";
import { Aviso, deixarRecado, type Mensagem } from "@/components/aviso";
import { AvisoDePermissao } from "@/components/aviso-de-permissao";
import { Cabecalho } from "@/components/cabecalho";
import {
  COLUNAS_DO_FORMULARIO,
  FormularioMusica,
  type MusicaDoFormulario,
} from "@/components/formulario-musica";
import { MenuDeAcoes } from "@/components/menu-acoes";
import { COLUNAS_MISSA, type MissaDoCadastro } from "@/lib/missas";
import { removeStorageFileByUrl } from "@/lib/storage";

/**
 * Editar uma música (editor e admin), numa página própria com o mesmo formulário de "Nova". Excluir fica
 * no menu ⋮ do alto. Salvar ou excluir volta para a lista, com o recado.
 */
export default function EditarMusicaPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const supabase = createSupabaseBrowser();
  const { isEditor, loading: carregandoPerfil } = useAuth();
  const [musica, setMusica] = useState<MusicaDoFormulario | null>(null);
  const [missas, setMissas] = useState<MissaDoCadastro[]>([]);
  const [erro, setErro] = useState<Mensagem | null>(null);
  const [excluindo, setExcluindo] = useState(false);

  useEffect(() => {
    Promise.all([
      supabase.from("musicas").select(COLUNAS_DO_FORMULARIO).eq("id", id).maybeSingle(),
      supabase.from("missas").select(COLUNAS_MISSA).order("ordem", { ascending: true }),
    ]).then(([rMusica, rMissas]) => {
      if (rMusica.error || rMissas.error) {
        setErro({
          tipo: "erro",
          texto: `Erro ao carregar a música: ${(rMusica.error ?? rMissas.error)?.message}`,
        });
        return;
      }
      if (!rMusica.data) {
        setErro({ tipo: "erro", texto: "Música não encontrada." });
        return;
      }
      setMissas((rMissas.data ?? []) as MissaDoCadastro[]);
      setMusica(rMusica.data as MusicaDoFormulario);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function excluir() {
    if (!musica || !confirm(`Excluir "${musica.titulo}"?`)) return;
    setExcluindo(true);
    const { error } = await supabase.from("musicas").delete().eq("id", musica.id);
    if (error) {
      setErro({ tipo: "erro", texto: `Erro ao excluir: ${error.message}` });
      setExcluindo(false);
      return;
    }
    // Exclusão OK: os PDFs saem do Storage (best-effort).
    await removeStorageFileByUrl(supabase, musica.cifra_pdf_url, "cifras");
    await removeStorageFileByUrl(supabase, musica.partitura_pdf_url, "partituras");
    deixarRecado({ tipo: "sucesso", texto: `"${musica.titulo}" excluída.` });
    router.push("/musicas");
  }

  if (!isEditor) return <AvisoDePermissao carregando={carregandoPerfil} />;

  return (
    // Larga no computador largo só para a cifra ficar ao lado da prévia; o resto fica na coluna de 2xl.
    <div className="mx-auto max-w-2xl px-4 sm:py-8 xl:max-w-6xl">
      <div className="xl:mx-auto xl:max-w-2xl">
        <Cabecalho
          titulo="Editar música"
          descricao={musica?.titulo}
          voltar="/musicas"
          acoes={
            musica && (
              <MenuDeAcoes
                acoes={[
                  ...(musica.cifra_chordpro
                    ? [
                        {
                          rotulo: "Ver a cifra",
                          icone: <Music2 />,
                          aoEscolher: () => window.open(`/cifra/${musica.id}`, "_blank"),
                        },
                      ]
                    : []),
                  {
                    rotulo: "Excluir música…",
                    icone: <Trash2 />,
                    perigo: true,
                    desabilitada: excluindo,
                    aoEscolher: () => void excluir(),
                  },
                ]}
              />
            )
          }
        />
        <Aviso mensagem={erro} className="mb-3" />
      </div>
      {musica ? (
        <FormularioMusica
          key={musica.id}
          musica={musica}
          missas={missas}
          aoSalvar={(titulo) => {
            deixarRecado({ tipo: "sucesso", texto: `"${titulo}" salva.` });
            router.push("/musicas");
          }}
        />
      ) : (
        !erro && (
          <p className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Carregando a música...
          </p>
        )
      )}
    </div>
  );
}
