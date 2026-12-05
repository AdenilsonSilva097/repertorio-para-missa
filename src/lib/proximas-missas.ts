/**
 * "Qual é a missa?": as próximas celebrações, calculadas pelo motor litúrgico (lib/liturgia). O app é sem datas
 * (o repertório é da missa, para qualquer ano): a data só aparece na lista, como informação (`quando`), e não
 * sai dela — escolher na lista é escolher a missa (e o tempo em que ela cai), como na janela das missas.
 */
import { corDaMissa, type MissaDoCadastro } from "./missas";
import { diaLiturgico, diasLiturgicos, type CorLiturgica, type DiaLiturgico } from "./liturgia";
import { deTexto, dia, diaDaSemana, paraTexto } from "./liturgia/datas";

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
function tempoDoApp(d: DiaLiturgico, chave: string): string {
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
  // O catálogo tem uma missa só para o Natal: a da noite de 24 e as do dia 25.
  if (chave === "tempo:natal") return "Solenidade · também a missa da noite de 24";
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
 * A missa da tarde segue o motor (`diaLiturgico`): no sábado a partir das 16h, já é a do domingo; na véspera do
 * Natal (e das outras vigílias), a da vigília; no Sábado Santo, a Vigília Pascal. O Sábado Santo da lista também
 * vira a Vigília Pascal. Uma missa aparece uma vez só; a que não está em `missas` (pela chave) fica de fora.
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
  let inicio = deTexto(hoje);

  // A missa da tarde que já é a do dia seguinte.
  const daTarde = diaLiturgico(agora);
  if (daTarde.data !== hoje && daTarde.chave) {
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
    inicio = deTexto(daTarde.data);
  }

  // Até o segundo domingo (o primeiro é o próprio dia, se for domingo).
  const fim = inicio + ((7 - diaDaSemana(inicio)) % 7) + 7;
  for (const d of diasLiturgicos(paraTexto(inicio), paraTexto(fim))) {
    const sabadoSanto = d.precedencia === 1 && d.tempo === "semana_santa" && !d.chave;
    const chave = sabadoSanto ? "tempo:vigilia-pascal" : d.chave;
    if (!chave || d.precedencia > 8) continue;
    const n = deTexto(d.data) - deTexto(hoje);
    const quando = n === 0 ? `Hoje · ${diaCurto(d.data)}` : n === 1 ? `Amanhã · ${diaCurto(d.data)}` : diaCurto(d.data);
    incluir(d, chave, quando, detalheDo(d, chave));
  }
  return lista;
}
