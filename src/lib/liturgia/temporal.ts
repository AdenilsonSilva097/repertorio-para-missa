/**
 * Próprio do Tempo: o que cada dia é pelo tempo litúrgico, antes de olhar os santos.
 * Nomes como no Diretório da Liturgia da CNBB; precedência pela Tabela dos dias litúrgicos (NALC 59).
 */
import {
  anoCivil,
  batismoDoSenhor,
  dia,
  diaDaPascoa,
  diaDaSemana,
  domingoEmOuAntes,
  domingoEmOuDepois,
  epifania,
  mesDia,
  primeiroDomingoDoAdvento,
} from "./datas";
import type { CorLiturgica, Grau, TempoLiturgico } from "./tipos";

export type DiaDoTempo = {
  nome: string;
  tempo: TempoLiturgico;
  grau: Grau;
  precedencia: number;
  cor: CorLiturgica;
  outraCor?: CorLiturgica | "preto";
  /** Chave no catálogo das músicas (domingos, solenidades, festas e os dias próprios: Cinzas, Tríduo). */
  chave?: string;
  semana: number | null;
  salterio: 1 | 2 | 3 | 4;
  preceito?: boolean;
  /** Dia de semana do Tempo Comum (Santa Maria no Sábado; missas votivas). */
  diaComum?: boolean;
  oitavaPascal?: boolean;
  oitavaNatal?: boolean;
};

const DIAS = ["Domingo", "2ª-feira", "3ª-feira", "4ª-feira", "5ª-feira", "6ª-feira", "Sábado"];

const salterioDa = (semana: number) => (((((semana - 1) % 4) + 4) % 4) + 1) as 1 | 2 | 3 | 4;

export function temporal(n: number): DiaDoTempo {
  const ano = anoCivil(n);
  const pascoa = diaDaPascoa(ano);
  const cinzas = pascoa - 46;
  const advento = primeiroDomingoDoAdvento(ano);
  const natal = dia(ano, 12, 25);

  if (n >= natal || n <= batismoDoSenhor(ano)) return tempoDoNatal(n);
  if (n >= advento) return tempoDoAdvento(n, advento);
  if (n >= cinzas && n < pascoa) return quaresmaESemanaSanta(n, cinzas, pascoa);
  if (n >= pascoa && n <= pascoa + 49) return tempoPascal(n, pascoa);
  return tempoComum(n, ano, pascoa, advento);
}

function tempoDoNatal(n: number): DiaDoTempo {
  const ano = anoCivil(n);
  const anoDoNatal = n >= dia(ano, 12, 25) ? ano : ano - 1;
  const natal = dia(anoDoNatal, 12, 25);
  const domingoDoNatal = diaDaSemana(natal) === 0;
  const sagradaFamilia = domingoDoNatal ? dia(anoDoNatal, 12, 30) : domingoEmOuDepois(natal + 1);
  const ep = epifania(anoDoNatal + 1);
  const batismo = batismoDoSenhor(anoDoNatal + 1);
  // Saltério: a semana do domingo depois do Natal é a I; antes dele, segue a 4ª semana do Advento.
  const primeiroDomingo = domingoDoNatal ? natal : domingoEmOuDepois(natal + 1);
  const salterio = n < primeiroDomingo ? 4 : salterioDa(Math.floor((n - primeiroDomingo) / 7) + 1);
  const base = { tempo: "natal" as const, cor: "branco" as const, semana: null, salterio };
  const dow = diaDaSemana(n);

  if (n === natal)
    return {
      ...base,
      nome: "Natal de Nosso Senhor Jesus Cristo",
      grau: "solenidade",
      precedencia: 2,
      chave: "tempo:natal",
      preceito: true,
    };
  if (n === sagradaFamilia)
    return {
      ...base,
      nome: "Sagrada Família, Jesus, Maria e José",
      grau: "festa",
      precedencia: 5,
      chave: "tempo:sagrada-familia",
    };
  if (n <= natal + 6)
    return {
      ...base,
      nome: `${n - natal + 1}º Dia na Oitava do Natal`,
      grau: "dia_de_semana",
      precedencia: 9,
      oitavaNatal: true,
    };
  if (n === natal + 7)
    return {
      ...base,
      nome: "Santa Maria, Mãe de Deus",
      grau: "solenidade",
      precedencia: 3,
      chave: "tempo:mae-de-deus",
      preceito: true,
    };
  if (n === ep)
    return {
      ...base,
      nome: "Epifania do Senhor",
      grau: "solenidade",
      precedencia: 2,
      chave: "tempo:epifania",
    };
  // O Batismo abre a 1ª semana do Tempo Comum (Saltério I).
  if (n === batismo)
    return {
      ...base,
      nome: "Batismo do Senhor",
      grau: "festa",
      precedencia: 5,
      salterio: 1,
      chave: "tempo:batismo",
    };
  return {
    ...base,
    nome: `${DIAS[dow]} do Tempo do Natal ${n < ep ? "antes" : "depois"} da Epifania`,
    grau: "dia_de_semana",
    precedencia: 13,
  };
}

function tempoDoAdvento(n: number, advento: number): DiaDoTempo {
  const semana = Math.floor((n - advento) / 7) + 1;
  const base = {
    tempo: "advento" as const,
    cor: "roxo" as const,
    semana,
    salterio: salterioDa(semana),
  };
  if (diaDaSemana(n) === 0)
    return {
      ...base,
      nome: `${semana}º Domingo do Advento`,
      grau: "domingo",
      precedencia: 2,
      chave: `tempo:advento-${semana}`,
      preceito: true,
      // 3º domingo (Gaudete): "roxo ou róseo".
      ...(semana === 3 ? { cor: "rosa" as const, outraCor: "roxo" as const } : {}),
    };
  return {
    ...base,
    nome: `${DIAS[diaDaSemana(n)]} da ${semana}ª Semana do Advento`,
    grau: "dia_de_semana",
    // De 17 a 24 de dezembro, dias de semana privilegiados.
    precedencia: mesDia(n) >= "12-17" ? 9 : 13,
  };
}

function quaresmaESemanaSanta(n: number, cinzas: number, pascoa: number): DiaDoTempo {
  const ramos = pascoa - 7;
  const dow = diaDaSemana(n);
  const roxo = { cor: "roxo" as const };

  if (n === cinzas)
    return {
      ...roxo,
      tempo: "quaresma",
      nome: "Quarta-feira de Cinzas",
      grau: "dia_de_semana",
      precedencia: 2,
      chave: "tempo:cinzas",
      semana: null,
      salterio: 4,
    };
  if (n < cinzas + 4)
    return {
      ...roxo,
      tempo: "quaresma",
      nome: `${DIAS[dow]} depois das Cinzas`,
      grau: "dia_de_semana",
      precedencia: 9,
      semana: null,
      salterio: 4,
    };

  if (n >= ramos) {
    const santa = { tempo: "semana_santa" as const, semana: 6, salterio: 2 as const };
    if (n === ramos)
      return {
        ...santa,
        nome: "Domingo de Ramos e da Paixão do Senhor",
        grau: "domingo",
        precedencia: 2,
        cor: "vermelho",
        chave: "tempo:ramos",
        preceito: true,
      };
    if (n === pascoa - 3)
      return {
        ...santa,
        nome: "Quinta-feira Santa",
        grau: "dia_de_semana",
        precedencia: 1,
        cor: "branco",
        chave: "tempo:quinta-santa",
      };
    if (n === pascoa - 2)
      return {
        ...santa,
        nome: "Sexta-feira da Paixão do Senhor",
        grau: "dia_de_semana",
        precedencia: 1,
        cor: "vermelho",
        chave: "tempo:sexta-paixao",
      };
    // Sábado Santo: sem missa durante o dia; "roxo (no Ofício)".
    if (n === pascoa - 1)
      return { ...santa, ...roxo, nome: "Sábado Santo", grau: "dia_de_semana", precedencia: 1 };
    return {
      ...santa,
      ...roxo,
      nome: `${DIAS[dow]} da Semana Santa`,
      grau: "dia_de_semana",
      precedencia: 2,
    };
  }

  const semana = Math.floor((n - (cinzas + 4)) / 7) + 1;
  const base = { ...roxo, tempo: "quaresma" as const, semana, salterio: salterioDa(semana) };
  if (dow === 0)
    return {
      ...base,
      nome: `${semana}º Domingo da Quaresma`,
      grau: "domingo",
      precedencia: 2,
      chave: `tempo:quaresma-${semana}`,
      preceito: true,
      // 4º domingo (Laetare): "roxo ou róseo".
      ...(semana === 4 ? { cor: "rosa" as const, outraCor: "roxo" as const } : {}),
    };
  return {
    ...base,
    nome: `${DIAS[dow]} da ${semana}ª Semana da Quaresma`,
    grau: "dia_de_semana",
    precedencia: 9,
  };
}

function tempoPascal(n: number, pascoa: number): DiaDoTempo {
  const semana = Math.floor((n - pascoa) / 7) + 1;
  const dow = diaDaSemana(n);
  const base = {
    tempo: "pascoa" as const,
    cor: "branco" as const,
    semana,
    salterio: salterioDa(semana),
  };

  if (n === pascoa)
    return {
      ...base,
      nome: "Domingo da Páscoa na Ressurreição do Senhor",
      grau: "solenidade",
      precedencia: 1,
      chave: "tempo:pascoa",
      preceito: true,
    };
  // A oitava da Páscoa é celebrada como solenidade do Senhor (NALC 24).
  if (n < pascoa + 7)
    return {
      ...base,
      nome: `${DIAS[dow]} na Oitava da Páscoa`,
      grau: "solenidade",
      precedencia: 2,
      oitavaPascal: true,
    };
  // No Brasil, a Ascensão é no 7º domingo da Páscoa.
  if (n === pascoa + 42)
    return {
      ...base,
      nome: "Ascensão do Senhor",
      grau: "solenidade",
      precedencia: 2,
      chave: "tempo:ascensao",
      preceito: true,
    };
  if (n === pascoa + 49)
    return {
      ...base,
      nome: "Domingo de Pentecostes",
      grau: "solenidade",
      precedencia: 2,
      cor: "vermelho",
      chave: "tempo:pentecostes",
      preceito: true,
    };
  if (dow === 0)
    return {
      ...base,
      nome: `${semana}º Domingo da Páscoa`,
      grau: "domingo",
      precedencia: 2,
      chave: `tempo:pascoa-${semana}`,
      preceito: true,
    };
  return {
    ...base,
    nome: `${DIAS[dow]} da ${semana}ª Semana da Páscoa`,
    grau: "dia_de_semana",
    precedencia: 13,
  };
}

function tempoComum(n: number, ano: number, pascoa: number, advento: number): DiaDoTempo {
  let semana: number;
  if (n < pascoa) {
    // Antes da Quaresma: a semana do Batismo é a 1ª (se o Batismo cai na segunda, conta do domingo da Epifania).
    const batismo = batismoDoSenhor(ano);
    semana = Math.floor((n - domingoEmOuAntes(batismo)) / 7) + 1;
  } else {
    // Depois de Pentecostes: conta de trás para a frente, com Cristo Rei no 34º domingo.
    semana = 34 - Math.floor((advento - 7 - domingoEmOuAntes(n)) / 7);
  }
  const base = {
    tempo: "tempo_comum" as const,
    cor: "verde" as const,
    semana,
    salterio: salterioDa(semana),
  };
  const dow = diaDaSemana(n);
  if (dow === 0)
    return {
      ...base,
      nome: `${semana}º Domingo do Tempo Comum`,
      grau: "domingo",
      precedencia: 6,
      chave: `tempo:comum-${semana}`,
      preceito: true,
    };
  return {
    ...base,
    nome: `${DIAS[dow]} da ${semana}ª Semana do Tempo Comum`,
    grau: "dia_de_semana",
    precedencia: 13,
    diaComum: true,
  };
}
