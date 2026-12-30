/**
 * As pessoas do app, para compartilhar um repertório (migração 023). Cada um só lê o próprio perfil: achar alguém e
 * ver o nome do dono passam por funções do banco que devolvem só o nome, nunca o e-mail (o cadastro é aberto, e a
 * lista de e-mails ficaria à mão de qualquer um).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { ENDERECO_NOVO, noEnderecoAntigo } from "./endereco";

export type Pessoa = { id: string; nome: string | null };
/** Quem recebeu o repertório; `com_aviso`: tem ao menos um aparelho com as notificações ativadas. */
export type PessoaDoRepertorio = Pessoa & { com_aviso: boolean };

/** O recado do dono ("Troquei o canto final"); o mesmo limite de `repertorio_pessoas.recado`. */
export const LIMITE_DO_RECADO = 120;

/** Quem entrou sem nome na conta do Google ou do Facebook e ainda não o escreveu na Conta. */
export const nomeDaPessoa = (nome: string | null | undefined) => nome?.trim() || "Sem nome";

/** "De Fulano", nos repertórios de outra pessoa; vazio quando a conta de quem montou foi apagada. */
export const deQuem = (nome: string | null | undefined, meu: boolean) =>
  meu || !nome?.trim() ? null : `De ${nome.trim()}`;

/** "Ana, Edu e Lia"; com mais de `ate`, "Ana, Edu e mais 3 pessoas". */
export function juntarNomes(pessoas: Pick<Pessoa, "nome">[], ate = 3): string {
  const nomes = pessoas.map((p) => nomeDaPessoa(p.nome));
  if (nomes.length <= 1) return nomes[0] ?? "";
  if (nomes.length <= ate) return `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
  const resto = nomes.length - (ate - 1);
  return `${nomes.slice(0, ate - 1).join(", ")} e mais ${quantasPessoas(resto)}`;
}

export const quantasPessoas = (n: number) => `${n} ${n === 1 ? "pessoa" : "pessoas"}`;

/** Quem vê o repertório, para o dono: "Só você vê", "Você e mais 3 pessoas" ou "Todos veem". */
export function quemVe(paraTodos: boolean, pessoas: number): string {
  if (paraTodos) return "Todos veem";
  return pessoas > 0 ? `Você e mais ${quantasPessoas(pessoas)}` : "Só você vê";
}

/** A linha de `repertorio_pessoas` de quem recebeu: "Novo" até abrir; "Alterado" quando o dono avisa de uma mudança. */
export type Recebido = {
  pessoa_id: string;
  recado: string | null;
  avisado_em: string;
  visto_em: string | null;
  por_ver: boolean;
};
export const COLUNAS_DO_RECEBIDO = "repertorio_pessoas(pessoa_id, recado, avisado_em, visto_em, por_ver)";

export const etiquetaDoRecebido = (r: Recebido | null | undefined): "Novo" | "Alterado" | null =>
  !r?.por_ver ? null : r.visto_em ? "Alterado" : "Novo";

/** O erro do banco (a frase das funções da 023, já em português) ou, sem internet, o que fazer. */
function falha(o_que: string, error: { message: string; code?: string }): Error {
  // O navegador sem rede ("Failed to fetch", "Load failed") não traz código.
  if (!error.code) return new Error(`${o_que} Confira a internet e tente de novo.`);
  return new Error(`${o_que} ${error.message}`);
}

async function chamar<T>(supabase: SupabaseClient, funcao: string, dados: object, o_que: string): Promise<T> {
  const { data, error } = await supabase.rpc(funcao, dados);
  if (error) throw falha(o_que, error);
  return data as T;
}

/** Ao menos 3 letras seguidas do nome ou o e-mail inteiro: menos que isso, o banco não acha ninguém. */
export const daParaProcurar = (busca: string) =>
  busca.includes("@") ? /^\S+@\S+\.\S{2,}$/.test(busca) : /[\p{L}\p{N}]{3}/u.test(busca);

/** O máximo que a busca devolve (`procurar_pessoas`). */
export const LIMITE_DA_BUSCA = 8;

export const procurarPessoas = (supabase: SupabaseClient, busca: string) =>
  chamar<Pessoa[]>(supabase, "procurar_pessoas", { p_busca: busca }, "A busca não funcionou.");

/** Quem já recebeu algum repertório meu, do mais recente ao mais antigo. */
export const pessoasRecentes = (supabase: SupabaseClient) =>
  chamar<Pessoa[]>(supabase, "pessoas_recentes", {}, "Não deu para ver com quem você já compartilhou.");

export const pessoasDoRepertorio = (supabase: SupabaseClient, repertorioId: string) =>
  chamar<PessoaDoRepertorio[]>(
    supabase,
    "pessoas_do_repertorio",
    { p_repertorio_id: repertorioId },
    "Não deu para ver com quem o repertório foi compartilhado."
  );

/** Os ids de quem passou a ver agora (quem já via continua como estava). */
export const compartilharRepertorio = (
  supabase: SupabaseClient,
  repertorioId: string,
  pessoas: string[],
  recado: string
) =>
  chamar<string[]>(
    supabase,
    "compartilhar_repertorio",
    { p_repertorio_id: repertorioId, p_pessoas: pessoas, p_recado: recado.trim() || null },
    "O repertório não foi compartilhado."
  );

/** O repertório volta a aparecer como "Alterado" para quem o recebeu, com o recado. Os ids de todos. */
export const avisarDaMudanca = (supabase: SupabaseClient, repertorioId: string, recado: string) =>
  chamar<string[]>(
    supabase,
    "avisar_da_mudanca",
    { p_repertorio_id: repertorioId, p_recado: recado.trim() || null },
    "O aviso não foi dado."
  );

export const marcarVisto = (supabase: SupabaseClient, repertorioId: string) =>
  chamar<null>(supabase, "marcar_visto", { p_repertorio_id: repertorioId }, "O repertório não foi marcado como visto.");

export const mudarMeuNome = (supabase: SupabaseClient, nome: string) =>
  chamar<string>(supabase, "mudar_meu_nome", { p_nome: nome }, "O nome não foi salvo.");

/** Tira o acesso: o dono, de uma pessoa; quem recebeu, da própria lista. */
export async function tirarPessoa(supabase: SupabaseClient, repertorioId: string, pessoaId: string) {
  const { error } = await supabase
    .from("repertorio_pessoas")
    .delete()
    .eq("repertorio_id", repertorioId)
    .eq("pessoa_id", pessoaId);
  if (error) throw falha("O acesso não foi tirado.", error);
}

export async function mudarQuemVe(supabase: SupabaseClient, repertorioId: string, paraTodos: boolean) {
  const { data, error } = await supabase
    .from("repertorios")
    .update({ para_todos: paraTodos })
    .eq("id", repertorioId)
    .select("id");
  if (error) throw falha("Quem vê não mudou.", error);
  // Sem permissão, o banco não dá erro: só não muda nada.
  if (!data?.length) throw new Error("Só quem montou o repertório muda quem o vê.");
}

/** O endereço do repertório, para mandar a alguém. Só abre para quem o vê. */
export function linkDoRepertorio(repertorioId: string): string {
  const origem = noEnderecoAntigo() ? `https://${ENDERECO_NOVO}` : window.location.origin;
  return `${origem}/repertorios/${repertorioId}`;
}

/** A mensagem do WhatsApp para quem recebeu o repertório (ou a mudança dele). */
export function textoDoAviso({
  repertorio,
  mudou,
  recado,
  pessoas,
}: {
  repertorio: { id: string; nome: string };
  mudou: boolean;
  recado: string;
  pessoas: number;
}): string {
  const linhas = [
    mudou
      ? `Mudei o repertório *${repertorio.nome}*, que ${pessoas === 1 ? "está com você" : "está com vocês"} no app Repertório para Missa.`
      : `Compartilhei com ${pessoas === 1 ? "você" : "vocês"} o repertório *${repertorio.nome}*, no app Repertório para Missa.`,
  ];
  if (recado.trim()) linhas.push(`_${recado.trim()}_`);
  linhas.push("", `Está em Salvos, no app, ou por aqui: ${linkDoRepertorio(repertorio.id)}`);
  return linhas.join("\n");
}
