"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-provider";
import { useConfirmar } from "@/components/confirmacao";
import { conferirAparelho } from "@/lib/avisos";
import { createSupabaseBrowser } from "@/lib/supabase-browser";

type Novidades = {
  /** Os repertórios que compartilharam comigo e ainda não abri (novos ou alterados): o número na aba Salvos. */
  porVer: number;
  /** Muda quando chega algo com o app aberto: a lista dos salvos e o repertório aberto buscam de novo. */
  chegou: number;
  /** Conta de novo (abri um, tirei um da minha lista). A mesma função sempre: pode ser dependência de um efeito. */
  atualizar: () => void;
};

const Contexto = createContext<Novidades>({ porVer: 0, chegou: 0, atualizar: () => {} });

export const useNovidades = () => useContext(Contexto);

/** De volta ao app, conta de novo só se já passou este tempo. */
const MEIO_MINUTO = 30_000;
const NO_FORMULARIO = /^\/musicas\/(nova|[^/]+\/editar)$/;

/**
 * O que chegou para quem está com o app aberto (023): quantos repertórios compartilhados faltam abrir, contados ao
 * entrar, ao voltar para o app e quando chega uma notificação. O toque na notificação, com o app aberto, também vem
 * para cá (o service worker, public/sw.js, avisa a tela): ela abre o repertório sem recarregar.
 */
export function NovidadesProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const eu = user?.id ?? null;
  const caminho = usePathname();
  const router = useRouter();
  const confirmar = useConfirmar();
  // De quem é a conta: outra pessoa pode entrar no mesmo aparelho.
  const [contagem, setContagem] = useState<{ de: string; total: number } | null>(null);
  const [chegou, setChegou] = useState(0);
  // A última contagem. `total` nulo: a próxima não diz que chegou algo (a tela acabou de buscar, ou já vai buscar).
  const ultima = useRef<{ de: string | null; em: number; total: number | null }>({ de: null, em: 0, total: null });

  const contar = useCallback(() => {
    const { de } = ultima.current;
    if (!de) return;
    ultima.current.em = Date.now();
    createSupabaseBrowser()
      .from("repertorio_pessoas")
      .select("repertorio_id", { count: "exact", head: true })
      .eq("pessoa_id", de)
      .eq("por_ver", true)
      .then(({ count, error }) => {
        // Sem internet: fica o número de antes.
        if (error || ultima.current.de !== de) return;
        const total = count ?? 0;
        if (ultima.current.total !== null && total > ultima.current.total) setChegou((n) => n + 1);
        ultima.current.total = total;
        setContagem({ de, total });
      });
  }, []);

  useEffect(() => {
    ultima.current = { de: eu, em: 0, total: null };
    if (!eu) return;
    contar();
    // As notificações deste aparelho são de quem está com o app aberto (lib/avisos.ts).
    conferirAparelho(createSupabaseBrowser(), eu).catch(() => {});
    const aoVoltar = () => {
      if (document.visibilityState === "visible" && Date.now() - ultima.current.em > MEIO_MINUTO) contar();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => document.removeEventListener("visibilitychange", aoVoltar);
  }, [eu, contar]);

  const abrir = useCallback(
    async (url: string) => {
      if (caminho === url) {
        setChegou((n) => n + 1);
        return;
      }
      // Nova e editar música só guardam ao salvar; a montagem do repertório fica guardada na sessão.
      if (
        NO_FORMULARIO.test(caminho) &&
        !(await confirmar({
          titulo: "Abrir o repertório?",
          texto: "O que ainda não foi salvo nesta música se perde.",
          acao: "Abrir",
          perigo: true,
        }))
      )
        return;
      router.push(url);
    },
    [caminho, confirmar, router]
  );

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const ouvir = (e: MessageEvent<{ tipo?: string; url?: unknown } | null>) => {
      if (e.data?.tipo === "AVISO") {
        ultima.current.total = null;
        setChegou((n) => n + 1);
        contar();
      } else if (e.data?.tipo === "ABRIR" && typeof e.data.url === "string" && /^\/(?!\/)/.test(e.data.url)) {
        // Responde já: sem resposta, o service worker abre o endereço em outra janela.
        e.ports[0]?.postMessage("abrindo");
        void abrir(e.data.url);
      }
    };
    navigator.serviceWorker.addEventListener("message", ouvir);
    return () => navigator.serviceWorker.removeEventListener("message", ouvir);
  }, [contar, abrir]);

  const porVer = contagem && contagem.de === eu ? contagem.total : 0;
  const valor = useMemo(() => ({ porVer, chegou, atualizar: contar }), [porVer, chegou, contar]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}
