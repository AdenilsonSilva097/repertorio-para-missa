import { NextRequest, NextResponse } from "next/server";
import { chavesDosAvisos, mandarAviso, type AparelhoParaAvisar, type TextoDoAviso } from "@/lib/avisos-servidor";
import type { ResultadoDosAvisos } from "@/lib/avisos";
import { createSupabaseServer } from "@/lib/supabase-server";

/** A resposta de `aparelhos_para_avisar` (023): o texto e os aparelhos de cada pessoa que recebeu o repertório. */
type ParaAvisar = {
  dono: string | null;
  repertorio: string;
  pessoas: { id: string; recado: string | null; mudou: boolean; limite: boolean; aparelhos: AparelhoParaAvisar[] }[];
};

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Os aparelhos avisados de cada vez (cada um é uma chamada a um serviço de notificação). */
const POR_VEZ = 25;

/** A chave pública, para o navegador ativar as notificações; nula quando o servidor não tem a dele. */
export function GET() {
  return NextResponse.json(
    { chave: chavesDosAvisos()?.publica ?? null },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

/**
 * Avisa quem recebeu o repertório: o compartilhar ou, depois, uma mudança. Só o dono (o banco confere, com o login de
 * quem pede), e só as pessoas do repertório (ou as de `pessoas`, entre elas). O texto sai do banco, não do pedido.
 */
export async function POST(request: NextRequest) {
  const corpo = (await request.json().catch(() => null)) as { repertorio?: unknown; pessoas?: unknown } | null;
  const repertorio = corpo?.repertorio;
  const pessoas = corpo?.pessoas ?? null;
  if (typeof repertorio !== "string" || !UUID.test(repertorio))
    return NextResponse.json({ error: "Diga qual é o repertório." }, { status: 400 });
  if (
    pessoas !== null &&
    !(Array.isArray(pessoas) && pessoas.length <= 100 && pessoas.every((p) => typeof p === "string" && UUID.test(p)))
  )
    return NextResponse.json({ error: "A lista de pessoas não é válida." }, { status: 400 });

  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Entre de novo no app." }, { status: 401 });

  const chaves = chavesDosAvisos();
  const nada: ResultadoDosAvisos = { avisadas: [], semAparelho: [], naoSaiu: [] };
  // Sem a chave no servidor: ninguém é avisado por aqui (a tela oferece o WhatsApp).
  if (!chaves) return NextResponse.json(nada);

  const { data, error } = await supabase.rpc("aparelhos_para_avisar", {
    p_segredo: chaves.segredo,
    p_repertorio_id: repertorio,
    p_pessoas: pessoas,
  });
  if (error) {
    console.error("aparelhos_para_avisar:", error.message);
    return NextResponse.json({ error: "Os avisos não saíram." }, { status: error.code === "42501" ? 403 : 500 });
  }
  const { dono, repertorio: nome, pessoas: quem } = data as ParaAvisar;

  const envios = quem.flatMap((p) => p.aparelhos.map((aparelho) => ({ pessoa: p, aparelho })));
  const saiuPara = new Set<string>();
  const falhouPara = new Set<string>();
  const acabaram: string[] = [];
  for (let i = 0; i < envios.length; i += POR_VEZ) {
    await Promise.all(
      envios.slice(i, i + POR_VEZ).map(async ({ pessoa, aparelho }) => {
        const r = await mandarAviso(aparelho, textoDoAviso(repertorio, nome, dono, pessoa), chaves);
        if (r === "saiu") saiuPara.add(pessoa.id);
        else if (r === "acabou") acabaram.push(aparelho.endereco);
        else falhouPara.add(pessoa.id);
      })
    );
  }
  if (acabaram.length > 0)
    await supabase.rpc("esquecer_aparelhos", { p_segredo: chaves.segredo, p_enderecos: acabaram });

  // Basta um aparelho ter recebido. "naoSaiu": tem aparelho, mas falhou ou passou do limite de avisos por hora.
  const resultado = { ...nada };
  resultado.avisadas = quem.filter((p) => saiuPara.has(p.id)).map((p) => p.id);
  resultado.naoSaiu = quem
    .filter((p) => !saiuPara.has(p.id) && (p.limite || falhouPara.has(p.id)))
    .map((p) => p.id);
  resultado.semAparelho = quem
    .filter((p) => !resultado.avisadas.includes(p.id) && !resultado.naoSaiu.includes(p.id))
    .map((p) => p.id);
  return NextResponse.json(resultado);
}

function textoDoAviso(
  id: string,
  nome: string,
  dono: string | null,
  { mudou, recado }: ParaAvisar["pessoas"][number]
): TextoDoAviso {
  const titulo = dono
    ? `${dono} ${mudou ? "mudou" : "compartilhou"} um repertório`
    : mudou
      ? "Um repertório seu mudou"
      : "Compartilharam um repertório com você";
  return {
    titulo,
    texto: [nome.slice(0, 200), recado].filter(Boolean).join("\n"),
    url: `/repertorios/${id}`,
    tag: id.replaceAll("-", ""),
  };
}
