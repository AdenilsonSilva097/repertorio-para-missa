/**
 * A chave das notificações (023). Uma por ambiente (produção, testes). Da raiz do projeto:
 *
 *     node supabase/avisos/gerar-chave.mjs [arquivo]
 *
 * Cria a chave no arquivo (`.env.avisos`, se não disser outro; todo `.env*` fica fora do git) quando ele ainda não a
 * tem, e mostra o SQL que grava no banco o resumo do segredo que sai dela. A chave não aparece na tela.
 *
 * 1. Rode o SQL no banco (depois da migração 023).
 * 2. No servidor, crie a variável VAPID_PRIVATE_KEY com o valor do arquivo, só o que vem depois do "=" (na Vercel, em
 *    Environment Variables, do tipo Secret e só em Production), e publique de novo.
 *
 * Trocar a chave desliga as notificações de quem já ativou, até a pessoa abrir o app de novo.
 */
import { createECDH, createHash, createHmac } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const arquivo = process.argv[2] ?? ".env.avisos";
if (!/(^|[\\/])\.env[^\\/]*$/.test(arquivo)) {
  console.error(`O arquivo precisa começar com ".env", que fica fora do git: ${arquivo}`);
  process.exit(1);
}

const NOME = "VAPID_PRIVATE_KEY";
const antes = existsSync(arquivo) ? readFileSync(arquivo, "utf8") : "";
let chave = antes.match(new RegExp(`^${NOME}=([\\w-]+)\\s*$`, "m"))?.[1];
if (chave) console.error(`A chave de ${arquivo} continua a mesma.`);
else {
  const par = createECDH("prime256v1");
  par.generateKeys();
  // 32 bytes sempre: o Node tira os zeros do começo.
  const privada = par.getPrivateKey();
  chave = Buffer.concat([Buffer.alloc(32 - privada.length), privada]).toString("base64url");
  writeFileSync(arquivo, `${antes}${antes && !antes.endsWith("\n") ? "\n" : ""}${NOME}=${chave}\n`, { mode: 0o600 });
  console.error(`Chave criada em ${arquivo}.`);
}

// O mesmo segredo de src/lib/avisos-servidor.ts (`chavesDosAvisos`); o banco guarda só o resumo.
const segredo = createHmac("sha256", Buffer.from(chave, "base64url"))
  .update("repertorio-para-missa: avisos")
  .digest("base64url");
const resumo = createHash("sha256").update(segredo).digest("hex");

console.log(`INSERT INTO public.segredos_do_servidor (nome, hash) VALUES ('avisos', '${resumo}')
ON CONFLICT (nome) DO UPDATE SET hash = excluded.hash;`);
