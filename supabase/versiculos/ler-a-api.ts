/**
 * A base de versículos da Aclamação (migração 020; docs/proposta-versiculo-da-aclamacao.html): lê, dia a dia, a
 * API não oficial da liturgia diária (https://liturgia.up.railway.app/v3/DD-MM-AAAA, de 2024 a 2027) e gera o SQL
 * que popula `versiculos_da_api` (tudo o que ela devolveu) e `versiculos` (o versículo de cada missa do app, onde
 * ainda não há). O app lê só a nossa base: a API serve só para montá-la, uma vez.
 *
 * Os textos são do Lecionário: o que a API devolve (cache/) e o SQL gerado (saida/) ficam FORA do git (o
 * repositório é público). Só este script é versionado.
 *
 * Como rodar (só o tsc no projeto; o motor litúrgico e o catálogo vêm de src/lib):
 *
 *   npx tsc --module commonjs --target es2020 --lib es2022,dom --skipLibCheck --outDir <pasta temporária> supabase/versiculos/ler-a-api.ts
 *   node <pasta temporária>/supabase/versiculos/ler-a-api.js [AAAA-MM-DD inicial] [AAAA-MM-DD final]
 *
 * Depois, o SQL: no banco local, `docker exec -i <container do banco> psql -U postgres -d postgres < saida/versiculos.sql`
 * (ou o SQL Editor). Na produção, só com o OK do usuário e com backup antes. Idempotente: não sobrescreve o que já
 * está em `versiculos` (o que alguém escreveu ou corrigiu no app fica).
 *
 * Como cada dia vira uma missa do app (a `chave` do catálogo):
 * - a celebração da API que o motor também dá para o dia (`diaLiturgico`), pelo nome; a memória facultativa, pela
 *   opção do dia de mesmo nome;
 * - pelo nome, as missas que o motor não separa: a do Crisma, a da Ceia do Senhor, as do Natal (a da Noite no dia
 *   24; no dia 25, a do Dia, que também fica para o "Natal do Senhor") e as vigílias que a API tiver;
 * - domingos e festas com leituras do Ano A, B ou C (`porAno`): um versículo por ano;
 * - as outras: um versículo só, se for o mesmo em todos os anos. Se mudar, numa memória são as leituras do dia de
 *   semana (a missa fica "muda": o versículo de cada celebração fica no repertório); numa festa ou solenidade, um por
 *   ano, para conferir no relatório.
 * Os nomes que não casam bem vão para o relatório (saida/relatorio.md), para conferir.
 */
import { mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { diaLiturgico } from "../../src/lib/liturgia";
import { celebracaoDoCatalogo } from "../../src/lib/catalogo";

const API = "https://liturgia.up.railway.app/v3/";
/** Roda da raiz do projeto: o cache e a saída ficam em supabase/versiculos/ (fora do git). */
const PASTA = join(process.cwd(), "supabase", "versiculos");
const CACHE = join(PASTA, "cache");
const SAIDA = join(PASTA, "saida");

type Opcao = { referencia: string | null; texto: string | null; refrao: string | null };
type Leitura = { ordem: number; tipo: string; rotulo: string; opcoes: Opcao[] };
type CelebracaoDaApi = { id: string; liturgia: string; cor: string; principal: boolean; leituras: Leitura[] };
type DiaDaApi = { data: string; celebracoes: CelebracaoDaApi[] };

/** Uma aclamação lida: o dia, a celebração da API e a missa do app que o script achou. */
type Lida = {
  data: string; // AAAA-MM-DD
  celebracao: string;
  nome: string;
  principal: boolean;
  texto: string | null;
  refrao: string | null;
  referencia: string | null;
  evangelho: string | null;
  /** As missas do app (chave) e o ano (A/B/C) do dia. */
  chaves: string[];
  ano: string;
  aviso: string | null;
};

const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

function dias(de: string, ate: string): string[] {
  const lista: string[] = [];
  const d = new Date(`${de}T12:00:00Z`);
  const fim = new Date(`${ate}T12:00:00Z`);
  while (d <= fim) {
    lista.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return lista;
}

const noFormatoDaApi = (iso: string) => {
  const [a, m, d] = iso.split("-");
  return `${d}-${m}-${a}`;
};

/** O dia, se a resposta é um dia (fora do período, a API devolve `{ erro }`). */
const comoDia = (corpo: unknown): DiaDaApi | null =>
  corpo && Array.isArray((corpo as DiaDaApi).celebracoes) ? (corpo as DiaDaApi) : null;

async function lerODia(iso: string): Promise<DiaDaApi | null> {
  const arquivo = join(CACHE, `${noFormatoDaApi(iso)}.json`);
  if (existsSync(arquivo)) return comoDia(JSON.parse(readFileSync(arquivo, "utf8")));
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    try {
      const r = await fetch(API + noFormatoDaApi(iso), { headers: { "User-Agent": "repertorio-script" } });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const corpo = await r.text();
      const dia = comoDia(JSON.parse(corpo));
      if (dia) writeFileSync(arquivo, corpo);
      await espera(250);
      return dia;
    } catch (e) {
      console.warn(`  ${iso}: ${(e as Error).message} (tentativa ${tentativa})`);
      await espera(2000 * tentativa);
    }
  }
  return null;
}

/**
 * Sem acento, sem pontuação, sem as palavras que não distinguem uma celebração da outra ("Sábado da 7ª semana do
 * Tempo Comum" casava com "Santa Maria no Sábado" pelo "sábado").
 */
const VAZIAS = new Set(
  "de da do das dos e o a os as em no na nos nas ao memoria facultativa solenidade festa missa feira sabado semana sao santo santa santos santas"
    .split(" ")
);
const palavras = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((p) => p.length > 1 && !VAZIAS.has(p));

/** Quanto os dois nomes têm em comum: a parte do menor (0 a 1) e quantas palavras (o desempate). */
function parecidos(a: string, b: string): { nota: number; comuns: number } {
  const pa = new Set(palavras(a));
  const pb = new Set(palavras(b));
  if (pa.size === 0 || pb.size === 0) return { nota: 0, comuns: 0 };
  let comuns = 0;
  for (const p of pa) if (pb.has(p)) comuns++;
  return { nota: comuns / Math.min(pa.size, pb.size), comuns };
}

const limpo = (t: string | null | undefined) => (t ? t.replace(/\s+/g, " ").trim() || null : null);

/** As missas do app de uma celebração da API, num dia. */
function chavesDa(c: CelebracaoDaApi, iso: string): { chaves: string[]; aviso: string | null } {
  const id = c.id;
  const [, mes, d] = iso.split("-");
  if (/crisma/.test(id)) return { chaves: ["tempo:missa-crisma"], aviso: null };
  if (/ceia-do-senhor/.test(id)) return { chaves: ["tempo:quinta-santa"], aviso: null };
  if (/natal/.test(id) && /missa-da-noite/.test(id)) return { chaves: ["tempo:natal:noite"], aviso: null };
  if (/natal/.test(id) && /aurora/.test(id)) return { chaves: ["tempo:natal:aurora"], aviso: null };
  if (/natal/.test(id) && /vigilia/.test(id)) return { chaves: ["tempo:natal:vigilia"], aviso: null };
  if (mes === "12" && d === "25" && /natal/.test(id)) return { chaves: ["tempo:natal:dia", "tempo:natal"], aviso: null };
  if (/vigilia/.test(id) && !/pascal/.test(id)) {
    // A API põe a missa da vigília no dia da solenidade (São João Batista: "missa-da-vigilia-..." em 24/6), não
    // na véspera; se um dia vier na véspera, a celebração é a do dia seguinte.
    const amanha = new Date(`${iso}T12:00:00Z`);
    amanha.setUTCDate(amanha.getUTCDate() + 1);
    const delas = [diaLiturgico(iso).chave, diaLiturgico(amanha.toISOString().slice(0, 10)).chave];
    const chave = delas.map((dela) => (dela ? `${dela}:vigilia` : null)).find((x) => x && celebracaoDoCatalogo(x));
    return chave
      ? { chaves: [chave], aviso: null }
      : { chaves: [], aviso: `vigília sem missa no app (${delas.filter(Boolean).join(", ") || "sem chave"})` };
  }
  // A do dia, pelo motor: a celebração dele ou, na memória facultativa, a opção de mesmo nome (que a API pode
  // trazer como a principal ou como outra celebração do dia).
  const dia = diaLiturgico(iso);
  const candidatas = [
    ...(dia.chave ? [{ chave: dia.chave, nome: dia.nome }] : []),
    ...dia.opcoes.map((o) => ({ chave: o.chave, nome: o.nome })),
  ].map((x) => ({ ...x, ...parecidos(c.liturgia, celebracaoDoCatalogo(x.chave)?.nome ?? x.nome) }));
  // No empate, a que tem mais palavras em comum: "Santa Maria no Sábado" (só "maria") e Santa Maria Madalena de Pazzi.
  candidatas.sort((a, b) => b.nota - a.nota || b.comuns - a.comuns);
  const melhor = candidatas[0];
  if (melhor && melhor.nota >= 0.5) return { chaves: [melhor.chave], aviso: null };
  // O dia de semana (sem celebração no motor) fica só em versiculos_da_api. Se o motor dá uma celebração e o
  // nome da principal é outro, fica para conferir (sem missa).
  if (!c.principal || !dia.chave) return { chaves: [], aviso: null };
  return {
    chaves: [],
    aviso: `nome diferente: API "${c.liturgia}" × motor "${celebracaoDoCatalogo(dia.chave)?.nome ?? dia.nome}" (${dia.chave})`,
  };
}

function lidasDoDia(dia: DiaDaApi, iso: string): Lida[] {
  const ano = diaLiturgico(iso).ano;
  return dia.celebracoes.map((c) => {
    const aclamacao = c.leituras.find((l) => l.tipo === "aclamacao")?.opcoes[0];
    const evangelho = c.leituras.find((l) => l.tipo === "evangelho")?.opcoes[0];
    const { chaves, aviso } = chavesDa(c, iso);
    return {
      data: iso,
      celebracao: c.id,
      nome: c.liturgia,
      principal: c.principal,
      texto: limpo(aclamacao?.texto),
      refrao: limpo(aclamacao?.refrao),
      referencia: limpo(aclamacao?.referencia),
      evangelho: limpo(evangelho?.referencia),
      chaves,
      ano,
      aviso,
    };
  });
}

/** Para comparar: sem acento, pontuação nem maiúsculas. */
const chaveDoTexto = (t: string) => palavras(t).join(" ");

type Versiculo = { chave: string; ano: string | null; texto: string; referencia: string | null };

/** Os versículos de cada missa, pela regra do cabeçalho; e o que fica para conferir. */
function versiculosDasMissas(lidas: Lida[]) {
  const porChave = new Map<string, Lida[]>();
  for (const l of lidas)
    if (l.texto)
      for (const chave of l.chaves) {
        const lista = porChave.get(chave) ?? [];
        lista.push(l);
        porChave.set(chave, lista);
      }
  const versiculos: Versiculo[] = [];
  const conferir: string[] = [];
  const mudam: string[] = [];
  const recente = (ls: Lida[]) => [...ls].sort((a, b) => b.data.localeCompare(a.data))[0];
  const iguais = (ls: Lida[]) => new Set(ls.map((l) => chaveDoTexto(l.texto!))).size === 1;
  for (const [chave, ls] of [...porChave].sort(([a], [b]) => a.localeCompare(b))) {
    const c = celebracaoDoCatalogo(chave);
    const nome = c?.nome ?? chave;
    if (c?.porAno) {
      const porAno = new Map<string, Lida[]>();
      for (const l of ls) porAno.set(l.ano, [...(porAno.get(l.ano) ?? []), l]);
      for (const [ano, doAno] of [...porAno].sort()) {
        const r = recente(doAno);
        if (!iguais(doAno)) conferir.push(`${nome} (Ano ${ano}): textos diferentes em ${doAno.map((l) => l.data).join(", ")}; ficou o de ${r.data}`);
        versiculos.push({ chave, ano, texto: r.texto!, referencia: r.referencia });
      }
      continue;
    }
    if (iguais(ls)) {
      const r = recente(ls);
      // Na memória, o versículo é próprio só se vier igual em mais de um ano e com o mesmo Evangelho: com as
      // leituras do dia de semana, o Evangelho muda (e o versículo pode coincidir: em 25/5, o Mt 11,25 de 2024 e
      // de 2027 era o de dois dias de semana diferentes). Vista num ano só, não dá para saber.
      const anos = new Set(ls.map((l) => l.data.slice(0, 4)));
      const evangelhos = new Set(ls.map((l) => (l.evangelho ?? "").replace(/\s+/g, "")));
      if (c?.grau === "memoria" || c?.grau === "memoria_facultativa") {
        if (anos.size < 2) {
          mudam.push(`${nome}: só em ${ls.map((l) => l.data).join(", ")} (não dá para saber se é próprio)`);
          continue;
        }
        if (evangelhos.size > 1) {
          mudam.push(`${nome}: o mesmo versículo, mas com o Evangelho do dia (${ls.map((l) => `${l.data} ${l.evangelho ?? "—"}`).join("; ")})`);
          continue;
        }
      }
      versiculos.push({ chave, ano: null, texto: r.texto!, referencia: r.referencia });
      continue;
    }
    if (c?.grau === "memoria" || c?.grau === "memoria_facultativa") {
      mudam.push(`${nome}: muda (${ls.map((l) => `${l.data} ${l.referencia ?? "—"}`).join("; ")})`);
      continue;
    }
    // Festa ou solenidade com textos diferentes: um por ano, para conferir.
    const porAno = new Map<string, Lida[]>();
    for (const l of ls) porAno.set(l.ano, [...(porAno.get(l.ano) ?? []), l]);
    for (const [ano, doAno] of [...porAno].sort()) {
      const r = recente(doAno);
      versiculos.push({ chave, ano, texto: r.texto!, referencia: r.referencia });
    }
    conferir.push(`${nome}: muda com o ano (${ls.map((l) => `${l.data} Ano ${l.ano} ${l.referencia ?? "—"}`).join("; ")}); ficou um por ano`);
  }
  return { versiculos, conferir, mudam };
}

const sql = (v: string | null | boolean) =>
  v === null ? "NULL" : typeof v === "boolean" ? (v ? "true" : "false") : `'${v.replace(/'/g, "''")}'`;

function oSql(lidas: Lida[], versiculos: Versiculo[]): string {
  const partes: string[] = [
    "-- Gerado por supabase/versiculos/ler-a-api.ts. NÃO VERSIONAR (textos do Lecionário).",
    "-- Idempotente: versiculos_da_api é refeita; versiculos só ganha o que ainda não tem.",
    "BEGIN;",
    "",
  ];
  const linhas = lidas.map(
    (l) =>
      `(${[l.data, l.celebracao, l.nome].map(sql).join(", ")}, ${sql(l.principal)}, ${[l.texto, l.refrao, l.referencia, l.evangelho, l.chaves[0] ?? null, l.chaves.length ? l.ano : null].map(sql).join(", ")})`
  );
  for (let i = 0; i < linhas.length; i += 500)
    partes.push(
      "INSERT INTO public.versiculos_da_api (data, celebracao, nome, principal, texto, refrao, referencia, evangelho, chave, ano_liturgico) VALUES",
      linhas.slice(i, i + 500).join(",\n"),
      "ON CONFLICT (data, celebracao) DO UPDATE SET nome = EXCLUDED.nome, principal = EXCLUDED.principal, texto = EXCLUDED.texto,",
      "  refrao = EXCLUDED.refrao, referencia = EXCLUDED.referencia, evangelho = EXCLUDED.evangelho, chave = EXCLUDED.chave,",
      "  ano_liturgico = EXCLUDED.ano_liturgico, lido_em = now();",
      ""
    );
  if (versiculos.length > 0)
    partes.push(
      "-- O versículo de cada missa (da_missa), onde ainda não há. A origem fica 'api' (sem login, o trigger não a troca).",
      "INSERT INTO public.versiculos (missa_id, ano_liturgico, texto, referencia, da_missa, origem)",
      "SELECT m.id, v.ano, v.texto, v.referencia, true, 'api'",
      "FROM (VALUES",
      versiculos.map((v) => `  (${[v.chave, v.ano, v.texto, v.referencia].map(sql).join(", ")})`).join(",\n"),
      ") AS v(chave, ano, texto, referencia)",
      "JOIN public.missas m ON m.chave = v.chave",
      "WHERE NOT EXISTS (",
      "  SELECT 1 FROM public.versiculos x",
      "  WHERE x.missa_id = m.id AND x.da_missa AND coalesce(x.ano_liturgico, '') = coalesce(v.ano, '')",
      ");",
      ""
    );
  partes.push("COMMIT;", "");
  return partes.join("\n");
}

async function principal() {
  const [de = "2024-01-01", ate = "2027-12-31"] = process.argv.slice(2);
  mkdirSync(CACHE, { recursive: true });
  mkdirSync(SAIDA, { recursive: true });
  const lidas: Lida[] = [];
  const semResposta: string[] = [];
  const todos = dias(de, ate);
  for (const [i, iso] of todos.entries()) {
    const dia = await lerODia(iso);
    if (!dia) semResposta.push(iso);
    else lidas.push(...lidasDoDia(dia, iso));
    if ((i + 1) % 100 === 0) console.log(`${i + 1}/${todos.length} dias (${iso})`);
  }
  const { versiculos, conferir, mudam } = versiculosDasMissas(lidas);
  writeFileSync(join(SAIDA, "versiculos.sql"), oSql(lidas, versiculos));

  // As missas do catálogo de versículo fixo que a API não trouxe (alguém as escreve no Montar).
  const comVersiculo = new Set(versiculos.map((v) => v.chave));
  const avisos = lidas.filter((l) => l.aviso).map((l) => `${l.data} ${l.celebracao}: ${l.aviso}`);
  const relatorio = [
    `# Versículos da Aclamação: ${de} a ${ate}`,
    "",
    `- Dias lidos: ${todos.length - semResposta.length} de ${todos.length}${semResposta.length ? ` (sem resposta: ${semResposta.join(", ")})` : ""}`,
    `- Celebrações lidas: ${lidas.length}; com aclamação: ${lidas.filter((l) => l.texto).length}`,
    `- Versículos de missa no SQL: ${versiculos.length}, em ${comVersiculo.size} missas`,
    "",
    "## Para conferir",
    ...(conferir.length ? conferir.map((x) => `- ${x}`) : ["- nada"]),
    "",
    "## Nomes que não casaram (sem missa)",
    ...(avisos.length ? avisos.map((x) => `- ${x}`) : ["- nenhum"]),
    "",
    "## Memórias em que o versículo muda (ficam sem o da missa)",
    ...(mudam.length ? mudam.map((x) => `- ${x}`) : ["- nenhuma"]),
    "",
  ].join("\n");
  writeFileSync(join(SAIDA, "relatorio.md"), relatorio);
  console.log(`\n${versiculos.length} versículos em ${comVersiculo.size} missas; ${conferir.length} para conferir; ${avisos.length} nomes sem missa.`);
  console.log(`SQL: ${join(SAIDA, "versiculos.sql")}\nRelatório: ${join(SAIDA, "relatorio.md")}`);
}

principal().catch((e) => {
  console.error(e);
  process.exit(1);
});
