/**
 * As notificações, do lado do servidor (`/api/avisar`). Uma variável só, `VAPID_PRIVATE_KEY` (a chave que assina os
 * avisos; `supabase/avisos/gerar-chave.mjs` a cria): dela saem a chave pública, que o navegador pede para ativar as
 * notificações, e o segredo com que o banco entrega os aparelhos (`aparelhos_para_avisar`, 023). O banco guarda só o
 * resumo do segredo. Sem a variável, o app funciona do mesmo jeito, sem as notificações.
 */
import { createECDH, createHmac } from "node:crypto";
import { sendNotification, WebPushError } from "web-push";
import { BANCO_LOCAL } from "@/lib/banco-local";
import { ENDERECO_NOVO } from "@/lib/endereco";
import { servicoConhecido } from "@/lib/servicos-de-aviso";

type Chaves = { publica: string; privada: string; segredo: string };

export function chavesDosAvisos(): Chaves | null {
  const privada = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!privada) return null;
  try {
    // 32 bytes em base64url são 43 letras. Com aspas, sem um pedaço ou com o nome da variável junto, a conta daria outra
    // chave, sem erro nenhum: os aparelhos se ligariam a ela, e nada chegaria.
    if (!/^[\w-]{43}$/.test(privada)) throw new Error("formato");
    const bytes = Buffer.from(privada, "base64url");
    const par = createECDH("prime256v1");
    par.setPrivateKey(bytes);
    return {
      privada,
      publica: par.getPublicKey("base64url"),
      // Mudou aqui, mude em supabase/avisos/gerar-chave.mjs, e o resumo no banco.
      segredo: createHmac("sha256", bytes).update("repertorio-para-missa: avisos").digest("base64url"),
    };
  } catch {
    console.error("VAPID_PRIVATE_KEY não é uma chave válida: as notificações ficam desligadas.");
    return null;
  }
}

export type AparelhoParaAvisar = { endereco: string; chave: string; segredo: string };
/**
 * O que o service worker mostra (public/sw.js) e a tela que o toque abre. A `tag` (até 32 letras e números) é a do
 * assunto: no aparelho, o aviso novo toma o lugar do anterior dela.
 */
export type TextoDoAviso = { titulo: string; texto: string; url: string; tag: string };

/** O contato que os serviços de notificação exigem de quem manda; nos testes, um de exemplo. */
const CONTATO = BANCO_LOCAL ? "https://example.com" : `https://${ENDERECO_NOVO}`;
/** Aparelho desligado: o serviço guarda o aviso por uma semana (depois, o app ainda mostra o repertório como novo). */
const UMA_SEMANA = 7 * 24 * 60 * 60;

/**
 * Manda o aviso a um aparelho. "acabou": o serviço não o reconhece mais (o app foi desinstalado, a permissão foi
 * tirada), e ele sai da lista. Os outros erros não o tiram: podem ser do servidor do app, e não do aparelho.
 */
export async function mandarAviso(
  aparelho: AparelhoParaAvisar,
  aviso: TextoDoAviso,
  chaves: Chaves
): Promise<"saiu" | "acabou" | "falhou"> {
  if (!servicoConhecido(aparelho.endereco)) return "acabou";
  try {
    await sendNotification(
      { endpoint: aparelho.endereco, keys: { p256dh: aparelho.chave, auth: aparelho.segredo } },
      JSON.stringify(aviso),
      {
        vapidDetails: { subject: CONTATO, publicKey: chaves.publica, privateKey: chaves.privada },
        TTL: UMA_SEMANA,
        // Na hora, mesmo com o celular em repouso: a missa pode ser hoje.
        urgency: "high",
        // O aviso de antes, do mesmo assunto, que ainda não foi entregue dá lugar a este.
        topic: aviso.tag,
        timeout: 10_000,
      }
    );
    return "saiu";
  } catch (e) {
    if (e instanceof WebPushError && (e.statusCode === 404 || e.statusCode === 410)) return "acabou";
    console.error("Notificação não entregue:", e instanceof WebPushError ? `${e.statusCode} ${e.body}` : e);
    return "falhou";
  }
}
