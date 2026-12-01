"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import { ListOrdered, Loader2, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { useAuth } from "@/components/auth-provider";
import { useMomentosDaParoquia } from "@/components/use-momentos-paroquia";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  MOMENTOS_DA_MISSA,
  momentoComONome,
  valorDaParoquia,
  type MomentoDaParoquia,
} from "@/lib/momentos";

/**
 * Momentos da paróquia (editor e admin): os criados no cadastro da música ("Outro momento") ou aqui.
 * Renomear muda em todas as músicas; "Juntar com" passa as músicas para outro momento (da paróquia ou da
 * missa) e apaga este; só se apaga o momento que nenhuma música usa. Os momentos da missa são fixos.
 */
export default function MomentosPage() {
  const supabase = createSupabaseBrowser();
  const { isEditor } = useAuth();
  const { daParoquia, recarregar, criar } = useMomentosDaParoquia();
  const [usos, setUsos] = useState<Map<string, number> | null>(null);
  const [novo, setNovo] = useState("");
  const [editando, setEditando] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [juntando, setJuntando] = useState<string | null>(null);
  const [destino, setDestino] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: "sucesso" | "erro"; texto: string } | null>(null);

  /* quantas músicas usam cada momento */
  async function contarUsos() {
    const { data, error } = await supabase.from("musicas").select("momentos");
    if (error) {
      setMensagem({ tipo: "erro", texto: `Erro ao carregar as músicas: ${error.message}` });
      return;
    }
    const contagem = new Map<string, number>();
    for (const m of data ?? [])
      for (const v of (m.momentos as string[]) ?? []) contagem.set(v, (contagem.get(v) ?? 0) + 1);
    setUsos(contagem);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    contarUsos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const usosDe = (m: MomentoDaParoquia) => usos?.get(valorDaParoquia(m.id)) ?? 0;

  async function executar(acao: () => Promise<string>) {
    setOcupado(true);
    setMensagem(null);
    try {
      const texto = await acao();
      setMensagem({ tipo: "sucesso", texto });
      await Promise.all([recarregar(), contarUsos()]);
    } catch (e) {
      setMensagem({ tipo: "erro", texto: e instanceof Error ? e.message : "Erro inesperado." });
    } finally {
      setOcupado(false);
    }
  }

  function criarNovo() {
    const limpo = novo.trim();
    if (!limpo) return;
    const existente = momentoComONome(limpo, daParoquia);
    if (existente) {
      setMensagem({ tipo: "erro", texto: `Já existe o momento "${limpo}".` });
      return;
    }
    executar(async () => {
      await criar(limpo);
      setNovo("");
      return `Momento "${limpo}" criado.`;
    });
  }

  function renomear(m: MomentoDaParoquia) {
    const limpo = nome.trim().replace(/\s+/g, " ");
    if (!limpo || limpo === m.nome) {
      setEditando(null);
      return;
    }
    const existente = momentoComONome(limpo, daParoquia.filter((x) => x.id !== m.id));
    if (existente) {
      setMensagem({
        tipo: "erro",
        texto: `Já existe um momento chamado "${limpo}". Para unir os dois, use "Juntar com".`,
      });
      return;
    }
    executar(async () => {
      const { error } = await supabase.from("momentos_paroquia").update({ nome: limpo }).eq("id", m.id);
      if (error) throw new Error(`Erro ao renomear: ${error.message}`);
      setEditando(null);
      return `"${m.nome}" agora se chama "${limpo}".`;
    });
  }

  function juntar(m: MomentoDaParoquia) {
    if (!destino) return;
    const nomeDestino = destino.startsWith("p:")
      ? daParoquia.find((x) => valorDaParoquia(x.id) === destino)?.nome
      : destino;
    if (!confirm(`Passar as músicas de "${m.nome}" para "${nomeDestino}" e apagar "${m.nome}"?`)) return;
    executar(async () => {
      const { error } = await supabase.rpc("juntar_momentos", { p_de: m.id, p_para: destino });
      if (error) throw new Error(`Erro ao juntar: ${error.message}`);
      setJuntando(null);
      return `"${m.nome}" foi juntado com "${nomeDestino}".`;
    });
  }

  function apagar(m: MomentoDaParoquia) {
    if (!confirm(`Apagar o momento "${m.nome}"?`)) return;
    executar(async () => {
      const { error } = await supabase.from("momentos_paroquia").delete().eq("id", m.id);
      if (error) throw new Error(`Erro ao apagar: ${error.message}`);
      return `Momento "${m.nome}" apagado.`;
    });
  }

  // Enter no campo faz a ação dele.
  const comEnter = (acao: () => void) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    acao();
  };

  if (!isEditor) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-muted-foreground">
        Você não tem permissão para acessar esta página.
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-lg px-4 py-8">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
            <ListOrdered className="h-6 w-6 text-primary" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Momentos da Missa</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Os momentos próprios da paróquia, além dos da missa
          </p>
        </div>

        {mensagem && (
          <div
            className={`mb-6 rounded-md p-3 text-sm ${
              mensagem.tipo === "sucesso"
                ? "border border-green-200 bg-green-50 text-green-800 dark:border-green-800 dark:bg-green-950/40 dark:text-green-300"
                : "border border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
            }`}
          >
            {mensagem.texto}
          </div>
        )}

        <section className="space-y-3">
          <h2 className="text-sm font-medium">Da paróquia</h2>

          <div className="flex gap-2">
            <Input
              aria-label="Nome do novo momento"
              placeholder="Novo momento (ex.: Homenagem às mães)"
              value={novo}
              maxLength={60}
              onChange={(e) => setNovo(e.target.value)}
              onKeyDown={comEnter(criarNovo)}
            />
            <Button type="button" onClick={criarNovo} disabled={!novo.trim() || ocupado}>
              <Plus />
              Criar
            </Button>
          </div>

          {usos === null ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Carregando...
            </div>
          ) : daParoquia.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
              Nenhum momento próprio ainda. Crie aqui ou em &ldquo;Outro momento&rdquo;, no cadastro da
              música.
            </p>
          ) : (
            <div className="space-y-2">
              {daParoquia.map((m) => {
                const n = usosDe(m);
                return (
                  <div key={m.id} className="rounded-lg border bg-card p-3">
                    {editando === m.id ? (
                      <div className="flex gap-2">
                        <Input
                          aria-label={`Novo nome de ${m.nome}`}
                          value={nome}
                          maxLength={60}
                          onChange={(e) => setNome(e.target.value)}
                          onKeyDown={comEnter(() => renomear(m))}
                          autoFocus
                        />
                        <Button type="button" size="icon" title="Salvar" onClick={() => renomear(m)} disabled={ocupado}>
                          <Save />
                        </Button>
                        <Button type="button" size="icon" variant="ghost" title="Cancelar" onClick={() => setEditando(null)}>
                          <X />
                        </Button>
                      </div>
                    ) : (
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium">{m.nome}</p>
                          <p className="text-xs text-muted-foreground">
                            {n === 0 ? "Nenhuma música" : n === 1 ? "1 música" : `${n} músicas`}
                          </p>
                          <div className="-ml-2 mt-1 flex gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-8 text-xs"
                              onClick={() => {
                                setEditando(m.id);
                                setNome(m.nome);
                                setJuntando(null);
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Renomear
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-8 text-xs"
                              aria-expanded={juntando === m.id}
                              onClick={() => {
                                setJuntando(juntando === m.id ? null : m.id);
                                setDestino("");
                                setEditando(null);
                              }}
                            >
                              Juntar com
                            </Button>
                          </div>
                        </div>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          title={n > 0 ? "Usado por músicas: junte com outro para apagar" : "Apagar"}
                          aria-label={`Apagar ${m.nome}`}
                          disabled={n > 0 || ocupado}
                          onClick={() => apagar(m)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    )}

                    {juntando === m.id && (
                      <div className="mt-3 flex gap-2 border-t pt-3">
                        <Select value={destino} onValueChange={setDestino}>
                          <SelectTrigger aria-label={`Juntar ${m.nome} com`} className="flex-1">
                            <SelectValue placeholder="Escolha o momento..." />
                          </SelectTrigger>
                          <SelectContent>
                            {daParoquia.length > 1 && (
                              <SelectGroup>
                                <SelectLabel>Da paróquia</SelectLabel>
                                {daParoquia
                                  .filter((x) => x.id !== m.id)
                                  .map((x) => (
                                    <SelectItem key={x.id} value={valorDaParoquia(x.id)}>
                                      {x.nome}
                                    </SelectItem>
                                  ))}
                              </SelectGroup>
                            )}
                            <SelectGroup>
                              <SelectLabel>Da missa</SelectLabel>
                              {MOMENTOS_DA_MISSA.map((x) => (
                                <SelectItem key={x} value={x}>
                                  {x}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                        <Button type="button" onClick={() => juntar(m)} disabled={!destino || ocupado}>
                          Juntar
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="mt-8 space-y-2">
          <h2 className="text-sm font-medium">Da missa</h2>
          <p className="text-xs text-muted-foreground">
            Fixos, na ordem da celebração: {MOMENTOS_DA_MISSA.join(", ")}.
          </p>
        </section>
      </div>
    </main>
  );
}
