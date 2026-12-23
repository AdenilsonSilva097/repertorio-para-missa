"use client";

import { useState } from "react";
import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ANOS_LITURGICOS, type AnoLiturgico } from "@/lib/ano-liturgico";
import { porQueOAno, type SugestaoDoAno } from "@/lib/proximas-missas";
import { cn } from "@/lib/utils";

/** "o próximo", "o de hoje", "o de agora": o ano sugerido, no botão da faixa do salvo de outro ano. */
const qualSugerido = (s: SugestaoDoAno) => (!s.data ? "o de agora" : s.hoje ? "o de hoje" : "o próximo");

/**
 * A confirmação do ano litúrgico, embaixo do cartão da missa (como a faixa do salvo; a opção 1 de
 * docs/proposta-ano-liturgico.html). A montagem já está no ano sugerido enquanto ninguém responde; responder
 * fecha a faixa, e o ano vai para o cartão (`SeletorDoAno`). No Revisar, a mesma faixa lembra (`lembrete`), sem
 * impedir o PDF.
 *
 * O salvo de outro ano (`anoDoSalvo`) pergunta qual vale desta vez: o sugerido ou o do salvo.
 */
export function FaixaDoAno({
  sugestao,
  anoDoSalvo,
  lembrete = false,
  aoEscolher,
  className,
}: {
  sugestao: SugestaoDoAno;
  /** O ano do repertório salvo aberto, quando é outro que o sugerido. */
  anoDoSalvo: AnoLiturgico | null;
  /** No Revisar: "Ainda não foi confirmado." antes do porquê. */
  lembrete?: boolean;
  aoEscolher: (ano: AnoLiturgico) => void;
  className?: string;
}) {
  const [escolhendo, setEscolhendo] = useState(false);
  const porQue = porQueOAno(sugestao);
  const doSalvo = anoDoSalvo !== null && anoDoSalvo !== sugestao.ano ? anoDoSalvo : null;

  let titulo: string;
  let texto: string;
  let botoes: React.ReactNode;
  if (doSalvo) {
    titulo = `Este salvo é do Ano ${doSalvo}`;
    texto = `${porQue} Qual ano vale desta vez?`;
    botoes = (
      <div className="mt-3 grid auto-cols-fr grid-flow-col gap-2">
        <Button type="button" className="h-11 px-3" onClick={() => aoEscolher(sugestao.ano)}>
          Ano {sugestao.ano}, {qualSugerido(sugestao)}
        </Button>
        <Button type="button" variant="outline" className="h-11 px-3" onClick={() => aoEscolher(doSalvo)}>
          Ano {doSalvo}, o do salvo
        </Button>
      </div>
    );
  } else if (escolhendo) {
    titulo = "Qual ano: A, B ou C?";
    texto = porQue;
    botoes = (
      <div role="group" aria-label="Ano" className="mt-3 grid grid-cols-3 gap-2">
        {ANOS_LITURGICOS.map((ano) => (
          <Button
            key={ano}
            type="button"
            variant="outline"
            className={cn("h-11 px-2", ano === sugestao.ano && "border-primary font-semibold")}
            onClick={() => aoEscolher(ano)}
          >
            Ano {ano}
          </Button>
        ))}
      </div>
    );
  } else {
    titulo = `É o Ano ${sugestao.ano}?`;
    texto = lembrete ? `Ainda não foi confirmado. ${porQue}` : porQue;
    botoes = (
      <div className="mt-3 grid auto-cols-fr grid-flow-col gap-2">
        <Button type="button" className="h-11 px-3" onClick={() => aoEscolher(sugestao.ano)}>
          Confirmar Ano {sugestao.ano}
        </Button>
        <Button type="button" variant="outline" className="h-11 px-3" onClick={() => setEscolhendo(true)}>
          Outro ano
        </Button>
      </div>
    );
  }

  return (
    <section
      aria-label="Ano litúrgico"
      className={cn("flex items-start gap-3 rounded-2xl border border-primary/20 bg-secondary px-4 py-3", className)}
    >
      <BookOpen className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{titulo}</p>
        <p className="text-xs text-muted-foreground">{texto}</p>
        {botoes}
      </div>
    </section>
  );
}

/** O ano já confirmado, no cartão da missa, ao lado do tipo de missa: dá para trocar depois. */
export function SeletorDoAno({ ano, aoTrocar }: { ano: AnoLiturgico; aoTrocar: (ano: AnoLiturgico) => void }) {
  return (
    <Select value={ano} onValueChange={(v) => aoTrocar(v as AnoLiturgico)}>
      <SelectTrigger aria-label="Ano litúrgico" className="h-11 w-auto gap-2 rounded-full px-3.5">
        <BookOpen className="h-4 w-4 shrink-0 text-primary" aria-hidden />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {ANOS_LITURGICOS.map((a) => (
          <SelectItem key={a} value={a}>
            Ano {a}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
