"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, UserX, UserCheck } from "lucide-react";
import { Aviso, type Mensagem } from "@/components/aviso";
import { Cabecalho } from "@/components/cabecalho";
import { useRouter } from "next/navigation";

type PerfilUsuario = {
  id: string;
  nome: string | null;
  email: string | null;
  role: string;
  ativo: boolean;
  created_at: string;
};

export default function AdminUsuariosPage() {
  const { isAdmin, loading: authLoading, perfil } = useAuth();
  const [usuarios, setUsuarios] = useState<PerfilUsuario[]>([]);
  const [loading, setLoading] = useState(true);
  const [mensagem, setMensagem] = useState<Mensagem | null>(null);
  const supabase = createSupabaseBrowser();
  const router = useRouter();

  useEffect(() => {
    if (!authLoading && !isAdmin) {
      router.replace("/");
    }
  }, [authLoading, isAdmin, router]);

  async function fetchUsuarios() {
    setLoading(true);
    const { data, error } = await supabase
      .from("perfis")
      .select("id, nome, email, role, ativo, created_at")
      .order("created_at", { ascending: true });

    if (error) {
      setMensagem({ tipo: "erro", texto: `Erro ao carregar usuários: ${error.message}` });
    } else if (data) {
      setUsuarios(data);
    }
    setLoading(false);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isAdmin) fetchUsuarios();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  async function handleChangeRole(userId: string, newRole: string) {
    setMensagem(null);
    const { error } = await supabase
      .from("perfis")
      .update({ role: newRole, updated_at: new Date().toISOString() })
      .eq("id", userId);

    if (error) {
      setMensagem({ tipo: "erro", texto: `Erro: ${error.message}` });
    } else {
      setMensagem({ tipo: "sucesso", texto: "Permissão atualizada." });
      fetchUsuarios();
    }
  }

  async function handleToggleAtivo(usuario: PerfilUsuario) {
    setMensagem(null);
    const { error } = await supabase
      .from("perfis")
      .update({ ativo: !usuario.ativo, updated_at: new Date().toISOString() })
      .eq("id", usuario.id);

    if (error) {
      setMensagem({ tipo: "erro", texto: `Erro: ${error.message}` });
    } else {
      setMensagem({ tipo: "sucesso", texto: `Usuário ${usuario.ativo ? "desativado" : "ativado"}.` });
      fetchUsuarios();
    }
  }

  if (authLoading || (!isAdmin && !authLoading)) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pb-8 sm:py-8">
      <Cabecalho titulo="Usuários" descricao="Papéis e acesso de quem usa o app" voltar="/conta" />

      <Aviso mensagem={mensagem} aoFechar={() => setMensagem(null)} className="mb-4" />

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="space-y-3">
          {usuarios.map((u) => (
            <div
              key={u.id}
              className={`rounded-lg border bg-card p-4 ${!u.ativo ? "opacity-60" : ""}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 basis-56">
                  <h3 className="font-medium">
                    {u.nome || "Sem nome"}
                    {u.id === perfil?.id && (
                      <span className="ml-2 text-xs text-muted-foreground">(você)</span>
                    )}
                  </h3>
                  <p className="text-sm text-muted-foreground">{u.email}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Cadastrado em {new Date(u.created_at).toLocaleDateString("pt-BR")}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Select
                    value={u.role}
                    onValueChange={(v) => handleChangeRole(u.id, v)}
                    disabled={u.id === perfil?.id}
                  >
                    <SelectTrigger className="w-32">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">Admin</SelectItem>
                      <SelectItem value="editor">Editor</SelectItem>
                      <SelectItem value="leitor">Leitor</SelectItem>
                    </SelectContent>
                  </Select>

                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleToggleAtivo(u)}
                    disabled={u.id === perfil?.id}
                    title={u.ativo ? "Desativar usuário" : "Ativar usuário"}
                    className={u.ativo ? "text-destructive hover:text-destructive" : "text-green-700 hover:text-green-700 dark:text-green-400"}
                  >
                    {u.ativo ? <UserX className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
                    {u.ativo ? "Desativar" : "Ativar"}
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
