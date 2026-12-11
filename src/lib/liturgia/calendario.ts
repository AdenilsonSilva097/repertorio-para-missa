/**
 * O calendário de um ano: junta o Próprio do Tempo e o Próprio dos Santos e decide cada dia pela
 * Tabela dos dias litúrgicos (NALC 59-61), com as regras do Brasil confirmadas nos Diretórios da CNBB.
 */
import {
  anoLiturgico,
  dia,
  diaDaPascoa,
  diaDaSemana,
  domingoEmOuDepois,
  paraTexto,
  primeiroDomingoDoAdvento,
} from "./datas";
import { SANTORAL, type EntradaDoSantoral, type Transferencia } from "./santoral";
import { temporal, type DiaDoTempo } from "./temporal";
import type { CorLiturgica, DiaLiturgico, Grau, Opcao, Votiva } from "./tipos";

/** Chave de "Santa Maria no Sábado" no catálogo das músicas. */
export const SANTA_MARIA_NO_SABADO = "tempo:santa-maria-sabado";

type Candidato = {
  nome: string;
  grau: Grau;
  precedencia: number;
  /** Desempate na mesma precedência: o Senhor, depois Nossa Senhora, depois os santos. */
  ordem: number;
  cor: CorLiturgica;
  outraCor?: CorLiturgica | "preto";
  chave?: string;
  preceito?: boolean;
  vigilia?: string;
  /** Data original "MM-DD" (para as transferências especiais). */
  origem?: string;
  venceDomingoDoAdvento?: boolean;
};

type Resolvido = { tempo: DiaDoTempo; principal: Candidato; doTempo: boolean; opcoes: Opcao[] };

const GRAUS: Record<Exclude<EntradaDoSantoral["grau"], "Finados">, Grau> = {
  S: "solenidade",
  F: "festa",
  M: "memoria",
  m: "memoria_facultativa",
};

function precedencia(e: EntradaDoSantoral): number {
  switch (e.grau) {
    case "S":
      return e.brasil ? 4 : 3;
    case "Finados":
      return 3;
    case "F":
      return e.senhor ? 5 : e.brasil ? 8 : 7;
    case "M":
      return e.brasil ? 11 : 10;
    case "m":
      return 12;
  }
}

function doSantoral(e: EntradaDoSantoral): Candidato {
  return {
    nome: e.nome,
    grau: e.grau === "Finados" ? "comemoracao" : GRAUS[e.grau],
    precedencia: precedencia(e),
    ordem: e.senhor ? 0 : e.maria ? 1 : 2,
    cor: e.cor,
    outraCor: e.outraCor,
    chave: e.chave,
    preceito: e.preceito,
    vigilia: e.vigilia,
    origem: e.data,
    venceDomingoDoAdvento: e.venceDomingoDoAdvento,
  };
}

function doTempo(t: DiaDoTempo): Candidato {
  return {
    nome: t.nome,
    grau: t.grau,
    precedencia: t.precedencia,
    ordem: 0,
    cor: t.cor,
    outraCor: t.outraCor,
    chave: t.chave,
    preceito: t.preceito,
  };
}

/** Solenidades que o Brasil leva para o domingo. */
function dataNoBrasil(regra: Transferencia, original: number): number {
  switch (regra) {
    case "domingo_entre_28_6_e_4_7":
      return domingoEmOuDepois(original - 1);
    case "domingo_seguinte":
      return domingoEmOuDepois(original);
    case "todos_os_santos": {
      const domingo = domingoEmOuDepois(original);
      // Se o domingo seguinte for 2/11, Finados fica nele e Todos os Santos fica no dia 1º (Diretório 2025).
      return domingo === original + 1 ? original : domingo;
    }
  }
}

/** Celebrações móveis do Tempo Comum, que dependem da Páscoa e do Advento. */
function moveis(ano: number): [number, Candidato][] {
  const pascoa = diaDaPascoa(ano);
  const cristoRei = primeiroDomingoDoAdvento(ano) - 7;
  const branco = "branco" as const;
  return [
    [
      pascoa + 50,
      {
        nome: "Bem-aventurada Virgem Maria, Mãe da Igreja",
        grau: "memoria",
        precedencia: 10,
        ordem: 1,
        cor: branco,
        chave: "tempo:mae-da-igreja",
      },
    ],
    [
      pascoa + 56,
      {
        nome: "Santíssima Trindade",
        grau: "solenidade",
        precedencia: 3,
        ordem: 0,
        cor: branco,
        chave: "tempo:trindade",
      },
    ],
    [
      pascoa + 60,
      {
        nome: "Santíssimo Corpo e Sangue de Cristo",
        grau: "solenidade",
        precedencia: 3,
        ordem: 0,
        cor: branco,
        chave: "tempo:corpus",
        preceito: true,
      },
    ],
    [
      pascoa + 68,
      {
        nome: "Sagrado Coração de Jesus",
        grau: "solenidade",
        precedencia: 3,
        ordem: 0,
        cor: branco,
        chave: "tempo:sagrado-coracao",
      },
    ],
    [
      pascoa + 69,
      {
        nome: "Imaculado Coração da Bem-aventurada Virgem Maria",
        grau: "memoria",
        precedencia: 10,
        ordem: 1,
        cor: branco,
        chave: "tempo:imaculado-coracao",
      },
    ],
    [
      cristoRei,
      {
        nome: "Nosso Senhor Jesus Cristo, Rei do Universo",
        grau: "solenidade",
        precedencia: 3,
        ordem: 0,
        cor: branco,
        chave: "tempo:cristo-rei",
      },
    ],
  ];
}

const ehMemoria = (c: Candidato) => c.grau === "memoria" || c.grau === "memoria_facultativa";

/**
 * O Imaculado Coração com outra memória obrigatória no mesmo dia: naquele ano as duas são facultativas
 * (notificação da Congregação para o Culto Divino, 1998). Em 13/6/2026, Santo Antônio; em 5/6/2027, São Bonifácio.
 */
function coracaoComOutraMemoria(candidatos: Candidato[]): Candidato[] {
  const coracao = candidatos.find((c) => c.chave === "tempo:imaculado-coracao");
  if (!coracao || !candidatos.some((c) => c !== coracao && c.grau === "memoria")) return candidatos;
  return candidatos.map((c) =>
    c.grau === "memoria" ? { ...c, grau: "memoria_facultativa" as const, precedencia: 12 } : c,
  );
}

function resolver(
  t: DiaDoTempo,
  doDia: Candidato[],
  sabado: boolean,
): Resolvido & { impedidas: Candidato[] } {
  const proprio = doTempo(t);
  const candidatos = coracaoComOutraMemoria(doDia);
  // Memória facultativa nunca é a celebração do dia: fica à escolha ao lado do dia de semana.
  // Outras duas memórias obrigatórias no mesmo dia: vale a de Nossa Senhora (a Mãe da Igreja, pela
  // notificação de 2018).
  const todos = [proprio, ...candidatos.filter((c) => c.grau !== "memoria_facultativa")].sort(
    (a, b) => a.precedencia - b.precedencia || a.ordem - b.ordem,
  );
  let principal = todos[0];

  // A Imaculada fica no dia 8 mesmo num domingo do Advento (Brasil).
  const imaculada = candidatos.find((c) => c.venceDomingoDoAdvento);
  if (imaculada && t.tempo === "advento" && t.grau === "domingo") principal = imaculada;

  const impedidas = candidatos.filter((c) => c.grau === "solenidade" && c !== principal);
  const opcoes: Opcao[] = [];
  if (principal === proprio) {
    const memorias = candidatos.filter(ehMemoria);
    if (t.precedencia === 9) {
      // Quaresma, 17 a 24 de dezembro e oitava do Natal: as memórias viram comemoração.
      for (const m of memorias)
        opcoes.push({ nome: m.nome, grau: "comemoracao", cor: m.cor, chave: m.chave! });
    } else if (t.precedencia === 13) {
      if (t.diaComum && sabado && !memorias.some((m) => m.grau === "memoria"))
        opcoes.push({
          nome: "Santa Maria no Sábado",
          grau: "memoria_facultativa",
          cor: "branco",
          chave: SANTA_MARIA_NO_SABADO,
        });
      for (const m of memorias)
        opcoes.push({ nome: m.nome, grau: "memoria_facultativa", cor: m.cor, chave: m.chave! });
    }
  }
  return { tempo: t, principal, doTempo: principal === proprio, opcoes, impedidas };
}

/** Para onde vai uma solenidade impedida (NALC 60 e as regras especiais de São José e da Anunciação). */
function destinoEspecial(c: Candidato, n: number, ano: number): number | null {
  const pascoa = diaDaPascoa(ano);
  const ramos = pascoa - 7;
  // São José na Semana Santa: no sábado antes do Domingo de Ramos.
  if (c.origem === "03-19" && n >= ramos && n < pascoa) return ramos - 1;
  // Anunciação na Semana Santa ou na oitava da Páscoa: na segunda-feira depois do 2º domingo da Páscoa.
  if (c.origem === "03-25" && n >= ramos && n <= pascoa + 7) return pascoa + 8;
  return null;
}

const cache = new Map<number, Map<string, DiaLiturgico>>();
const vigilias = new Map<string, string>();

/** Todos os dias do ano civil, já decididos. */
export function calendarioDoAno(ano: number): Map<string, DiaLiturgico> {
  const pronto = cache.get(ano);
  if (pronto) return pronto;

  const inicio = dia(ano, 1, 1);
  const fim = dia(ano, 12, 31);
  const candidatos = new Map<number, Candidato[]>();
  for (let n = inicio; n <= fim; n++) candidatos.set(n, []);
  const incluir = (n: number, c: Candidato) => candidatos.get(n)?.push(c);

  for (const e of SANTORAL) {
    const [mes, d] = e.data.split("-").map(Number);
    const original = dia(ano, mes, d);
    incluir(e.transferencia ? dataNoBrasil(e.transferencia, original) : original, doSantoral(e));
  }
  for (const [n, c] of moveis(ano)) incluir(n, c);

  const decidir = (n: number) => resolver(temporal(n), candidatos.get(n)!, diaDaSemana(n) === 6);
  const resolvidos = new Map<number, ReturnType<typeof decidir>>();
  for (let n = inicio; n <= fim; n++) resolvidos.set(n, decidir(n));

  // Solenidades impedidas vão para o próximo dia livre (sem celebração de precedência 1 a 8).
  for (let n = inicio; n <= fim; n++) {
    for (const c of resolvidos.get(n)!.impedidas) {
      let alvo = destinoEspecial(c, n, ano) ?? n + 1;
      while (alvo <= fim && resolvidos.get(alvo)!.principal.precedencia <= 8) alvo++;
      if (alvo > fim) continue;
      incluir(alvo, c);
      resolvidos.set(alvo, decidir(alvo));
    }
  }

  const dias = new Map<string, DiaLiturgico>();
  for (let n = inicio; n <= fim; n++) {
    const r = resolvidos.get(n)!;
    const data = paraTexto(n);
    dias.set(data, montar(n, r));
    if (r.principal.vigilia) vigilias.set(data, r.principal.vigilia);
  }
  cache.set(ano, dias);
  return dias;
}

/** Nome da missa vespertina da vigília do dia (a celebrar na tarde do dia anterior), se houver. */
export function vigiliaDe(data: string): string | null {
  calendarioDoAno(Number(data.slice(0, 4)));
  const especiais: Record<string, string> = {
    "Natal de Nosso Senhor Jesus Cristo": "Vigília do Natal",
    "Epifania do Senhor": "Vigília da Epifania",
    "Ascensão do Senhor": "Vigília da Ascensão",
    "Domingo de Pentecostes": "Vigília de Pentecostes",
  };
  const doDia = cache.get(Number(data.slice(0, 4)))!.get(data)!;
  return vigilias.get(data) ?? especiais[doDia.nome] ?? null;
}

function montar(n: number, r: Resolvido): DiaLiturgico {
  const { tempo: t, principal: p } = r;
  const domingo = diaDaSemana(n) === 0;
  const termina = anoLiturgico(n);
  const solene = p.grau === "solenidade" || p.grau === "festa";
  const penitencial = ["advento", "quaresma", "semana_santa"].includes(t.tempo);
  // Finados: a missa dos fiéis defuntos não tem Glória, nem no domingo (o Creio fica, Diretório 2025).
  const defuntos = p.grau === "comemoracao";

  let votiva: Votiva;
  if (solene || domingo || p.precedencia <= 9 || t.precedencia <= 9) votiva = "proibida";
  else if (p.grau === "memoria" || t.tempo !== "tempo_comum") votiva = "necessidade";
  else votiva = "permitida";

  return {
    data: paraTexto(n),
    tempo: t.tempo,
    nome: p.nome,
    grau: p.grau,
    precedencia: p.precedencia,
    chave: p.chave ?? null,
    cor: p.cor,
    outraCor: p.outraCor ?? null,
    ano: (["C", "A", "B"] as const)[termina % 3],
    anoPar: termina % 2 === 0 ? "II" : "I",
    semana: t.semana,
    salterio: t.salterio,
    preceito: domingo || Boolean(p.preceito),
    gloria:
      !defuntos &&
      (solene ||
        (domingo && !penitencial) ||
        Boolean(t.oitavaNatal) ||
        p.chave === "tempo:quinta-santa"),
    creio: domingo || (p.grau === "solenidade" && !t.oitavaPascal),
    votiva,
    opcoes: r.opcoes,
    vigilia: false,
  };
}
