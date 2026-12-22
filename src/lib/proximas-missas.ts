/**
 * "Qual é a missa?": as próximas celebrações, calculadas pelo motor litúrgico (lib/liturgia). O app é sem datas
 * (o repertório é da missa, para qualquer ano): a data só aparece na lista, como informação (`quando`), e não
 * sai dela — escolher na lista é escolher a missa (e o tempo em que ela cai), como na janela das missas.
 */
import type { AnoLiturgico } from "./ano-liturgico";
import { maeDa, missasDa } from "./catalogo";
import { corDaMissa, type MissaDoCadastro } from "./missas";
import { diaLiturgico, diasLiturgicos, type CorLiturgica, type DiaLiturgico } from "./liturgia";
import { deTexto, dia, diaDaSemana, paraTexto } from "./liturgia/datas";
import { ehTempoInteiro, nomeDoTempoInteiro } from "./repertorio-do-tempo";

export type ProximaMissa = {
  /** Quando, só para informar: "Hoje à tarde", "Hoje · Dom 6/12", "Ter 8/12". */
  quando: string;
  /** O que a celebração é: "Solenidade · dia santo de guarda", "Gaudete", "Tríduo Pascal". */
  detalhe: string | null;
  missa: MissaDoCadastro;
  /** O tempo do app em que a missa cai nesse dia (vai junto com a missa, como a ficha da janela). */
  tempo: string | null;
  cor: CorLiturgica | null;
};

const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** "AAAA-MM-DD" → "Dom 6/12". */
function diaCurto(data: string): string {
  const [, m, d] = data.split("-").map(Number);
  return `${SEMANA[diaDaSemana(deTexto(data))]} ${d}/${m}`;
}

/** A data do aparelho, "AAAA-MM-DD" (a do relógio, não a de Greenwich). */
const dataDeHoje = (agora: Date) =>
  paraTexto(dia(agora.getFullYear(), agora.getMonth() + 1, agora.getDate()));

/** O tempo do motor (`advento`, `semana_santa`...) como o app o chama (`TEMPOS_DAS_MISSAS`). */
export function tempoDoApp(d: DiaLiturgico, chave: string | null = d.chave): string {
  if (chave === "tempo:vigilia-pascal") return "Tríduo Pascal";
  switch (d.tempo) {
    case "advento":
      return "Advento";
    case "natal":
      return "Tempo do Natal";
    case "quaresma":
      return "Quaresma";
    case "semana_santa":
      return d.precedencia === 1 ? "Tríduo Pascal" : "Quaresma";
    case "pascoa":
      return "Tempo Pascal";
    case "tempo_comum":
      return "Tempo Comum";
  }
}

function detalheDo(d: DiaLiturgico, chave: string): string | null {
  if (chave === "tempo:vigilia-pascal") return "Tríduo Pascal · à noite";
  if (chave === "tempo:quinta-santa") return "Tríduo Pascal · Missa da Ceia do Senhor";
  if (d.precedencia === 1 && d.tempo === "semana_santa") return "Tríduo Pascal";
  const partes: string[] = [];
  if (d.grau === "solenidade") partes.push("Solenidade");
  else if (d.grau === "festa") partes.push("Festa");
  if (d.outraCor === "rosa") partes.push(d.tempo === "advento" ? "Gaudete" : "Laetare");
  if (d.preceito && diaDaSemana(deTexto(d.data)) !== 0) partes.push("dia santo de guarda");
  return partes.join(" · ") || null;
}

/**
 * As missas de hoje até o segundo domingo: os domingos, as solenidades, as festas, a Quarta-feira de Cinzas,
 * Finados e o Tríduo (precedência até 8, com chave no catálogo). As memórias e os dias de semana ficam na janela.
 *
 * A celebração com mais de uma missa (`missasDa`) traz as dela, cada uma no seu dia: a da vigília na véspera, à
 * tarde (antes da celebração); no Natal, também a da noite de 24 e, no dia 25, a da aurora e a do dia, no lugar
 * do "Natal do Senhor". A da véspera que já passou fica de fora.
 *
 * A missa da tarde segue o motor (`diaLiturgico`): no sábado a partir das 16h, já é a do domingo; na véspera de
 * uma vigília, a da vigília (que vem com a celebração); no Sábado Santo, a Vigília Pascal. O Sábado Santo da lista
 * também vira a Vigília Pascal. Uma missa aparece uma vez só; a que não está em `missas` (pela chave) fica de fora.
 */
export function proximasMissas(agora: Date, missas: MissaDoCadastro[]): ProximaMissa[] {
  const porChave = new Map(missas.flatMap((m) => (m.chave ? [[m.chave, m] as const] : [])));
  const lista: ProximaMissa[] = [];
  const incluir = (d: DiaLiturgico, chave: string, quando: string, detalhe: string | null) => {
    const missa = porChave.get(chave);
    if (!missa || lista.some((p) => p.missa.id === missa.id)) return;
    const doDia = tempoDoApp(d, chave);
    const tempo = missa.tempos.includes(doDia) ? doDia : null;
    lista.push({ quando, detalhe, missa, tempo, cor: corDaMissa(missa, tempo) });
  };

  const hoje = dataDeHoje(agora);
  const nHoje = deTexto(hoje);
  let inicio = nHoje;

  /** "Hoje · Dom 6/12", "Amanhã · Seg 7/12", "Ter 8/12"; com a hora, "Hoje à tarde", "Amanhã à noite · Qui 24/12". */
  const rotulo = (n: number, hora?: "à tarde" | "à noite") => {
    const data = diaCurto(paraTexto(n));
    const dias = n - nHoje;
    if (!hora) return dias === 0 ? `Hoje · ${data}` : dias === 1 ? `Amanhã · ${data}` : data;
    return dias === 0 ? `Hoje ${hora}` : dias === 1 ? `Amanhã ${hora} · ${data}` : `${data} ${hora}`;
  };

  // A missa da tarde que já é a do dia seguinte. A da vigília vem com a celebração, no laço abaixo.
  const daTarde = diaLiturgico(agora);
  const vigiliaNoLaco = daTarde.vigilia && daTarde.chave !== null && missasDa(daTarde.chave).length > 0;
  if (daTarde.data !== hoje && daTarde.chave && !vigiliaNoLaco) {
    const pascal = daTarde.chave === "tempo:vigilia-pascal";
    const domingo = !daTarde.vigilia;
    const [, m, d] = daTarde.data.split("-").map(Number);
    incluir(
      daTarde,
      daTarde.chave,
      domingo ? "Hoje à tarde" : "Hoje à noite",
      pascal
        ? "Tríduo Pascal"
        : domingo
          ? `A missa da tarde já é a do domingo, ${d}/${m}`
          : "A missa da vigília",
    );
  }
  if (daTarde.data !== hoje) inicio = deTexto(daTarde.data);

  // Até o segundo domingo (o primeiro é o próprio dia, se for domingo).
  const fim = inicio + ((7 - diaDaSemana(inicio)) % 7) + 7;
  for (const d of diasLiturgicos(paraTexto(inicio), paraTexto(fim))) {
    const sabadoSanto = d.precedencia === 1 && d.tempo === "semana_santa" && !d.chave;
    const chave = sabadoSanto ? "tempo:vigilia-pascal" : d.chave;
    if (!chave || d.precedencia > 8) continue;
    const n = deTexto(d.data);
    const missasDela = missasDa(chave);
    for (const m of missasDela) {
      const naVespera = m.qual === "vigilia" || m.qual === "noite";
      if (naVespera && n - 1 < nHoje) continue;
      const vigilia = m.qual === "vigilia";
      const hora = vigilia ? "à tarde" : m.qual === "noite" ? "à noite" : undefined;
      incluir(d, m.chave, rotulo(naVespera ? n - 1 : n, hora), vigilia ? "A missa da vigília" : detalheDo(d, chave));
    }
    // A celebração também, menos a que tem a missa do dia entre as suas (o Natal: as quatro no lugar dela).
    if (!missasDela.some((m) => m.qual === "dia")) incluir(d, chave, rotulo(n), detalheDo(d, chave));
  }
  return lista;
}

// ------------------------------------------------------------------------------------------------
// O ano litúrgico sugerido (lib/ano-liturgico.ts)
// ------------------------------------------------------------------------------------------------

/**
 * O ano sugerido para a missa e por quê: `data` é a da próxima vez em que ela acontece (contando hoje), só para
 * explicar a sugestão (não vai para a montagem nem para o salvo); null nas missas sem data (os Comuns, os
 * sacramentos, as criadas à mão), que ficam com o ano de agora. No repertório do tempo, `inicioDoTempo`: a data é a
 * do próximo começo do tempo.
 */
export type SugestaoDoAno = { ano: AnoLiturgico; data: string | null; hoje: boolean; inicioDoTempo: string | null };

/** As missas que o motor não dá pela chave: a Vigília Pascal é a da Páscoa; a Missa do Crisma, a da Quinta-feira Santa. */
const MESMO_DIA_QUE: Record<string, string> = {
  "tempo:vigilia-pascal": "tempo:pascoa",
  "tempo:missa-crisma": "tempo:quinta-santa",
};

/** Até onde procurar a próxima vez: três anos (a memória de um santo que cai no domingo pula o ano). */
const LIMITE_EM_DIAS = 3 * 366;

/**
 * O ano da próxima vez em que a missa acontece, contando hoje: hoje, 22/12/2026, o 2º Domingo do Advento é em
 * 5/12/2027, no Ano C; a Sagrada Família é em 27/12/2026, no Ano B. As missas de uma celebração (as do Natal, as
 * vigílias) vão pela celebração. O dia de semana de um tempo: o próximo dia dele. O repertório do tempo: o próximo
 * começo do tempo (o Advento de 28/11/2027). Os Comuns, os sacramentos e as missas criadas à mão: o ano de agora.
 */
export function anoSugerido(missa: Pick<MissaDoCadastro, "chave" | "tempo">, agora: Date): SugestaoDoAno {
  const nHoje = dia(agora.getFullYear(), agora.getMonth() + 1, agora.getDate());
  const doDia = (n: number) => diaLiturgico(paraTexto(n));
  const deAgora: SugestaoDoAno = { ano: doDia(nHoje).ano, data: null, hoje: false, inicioDoTempo: null };
  const procurar = (vale: (n: number) => boolean, inicioDoTempo: string | null = null): SugestaoDoAno => {
    for (let n = nHoje; n <= nHoje + LIMITE_EM_DIAS; n++)
      if (vale(n)) return { ano: doDia(n).ano, data: paraTexto(n), hoje: n === nHoje, inicioDoTempo };
    return deAgora;
  };

  const chave = missa.chave ?? "";
  const noTempo = (n: number) => tempoDoApp(doDia(n)) === missa.tempo;
  if (ehTempoInteiro(chave) && missa.tempo) return procurar((n) => noTempo(n) && !noTempo(n - 1), missa.tempo);
  if (chave.startsWith("semana:")) return missa.tempo ? procurar(noTempo) : deAgora;
  if (!chave || chave.startsWith("comum:") || chave.startsWith("sacramento:")) return deAgora;
  const celebracao = maeDa(chave) ?? chave;
  const alvo = MESMO_DIA_QUE[celebracao] ?? celebracao;
  return procurar((n) => {
    const d = doDia(n);
    return d.chave === alvo || d.opcoes.some((o) => o.chave === alvo);
  });
}

/** "5/12/2027". */
const dataCurta = (data: string) => {
  const [a, m, d] = data.split("-").map(Number);
  return `${d}/${m}/${a}`;
};

/**
 * Por que o ano sugerido: "A próxima vez desta missa é em 5/12/2027, no Ano C."; "Esta missa é hoje, no Ano B.";
 * "O próximo Tempo do Advento começa em 28/11/2027, no Ano C."; sem data, "Estamos no Ano B.".
 */
export function porQueOAno(s: SugestaoDoAno): string {
  if (!s.data) return `Estamos no Ano ${s.ano}.`;
  if (s.inicioDoTempo)
    return s.hoje
      ? `O ${nomeDoTempoInteiro(s.inicioDoTempo)} começa hoje, no Ano ${s.ano}.`
      : `O próximo ${nomeDoTempoInteiro(s.inicioDoTempo)} começa em ${dataCurta(s.data)}, no Ano ${s.ano}.`;
  return s.hoje
    ? `Esta missa é hoje, no Ano ${s.ano}.`
    : `A próxima vez desta missa é em ${dataCurta(s.data)}, no Ano ${s.ano}.`;
}
