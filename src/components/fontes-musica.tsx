"use client";

import { useState, type KeyboardEvent } from "react";
import { BookMarked, Plus, X } from "lucide-react";
import { ItensDasMissas } from "@/components/itens-missas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { MissaDoCadastro } from "@/lib/calendario-missas";
import {
  LIVROS,
  missasPorGrupo,
  rotuloDaFonte,
  textoDasSemanas,
  type Fonte,
  type Livro,
} from "@/lib/fontes";

const MISSAS_DO_GRADUAL = missasPorGrupo();
const vazia = (livro: Livro): Fonte => ({ livro, parte: null, nome_livro: null, volume: null });

/**
 * "De onde vem" no cadastro da música: Gradual Simples, Gradual Romano, Hinário da CNBB, antífona do
 * Missal Romano ou outro livro, quantos forem. Escolhe o livro e a missa (ou a celebração) e pronto.
 */
export function FontesDaMusica({
  fontes,
  missas,
  aoAdicionar,
  aoRemover,
}: {
  fontes: Fonte[];
  /** As missas cadastradas (para escolher a celebração do Gradual Romano e do Missal). */
  missas: MissaDoCadastro[];
  aoAdicionar: (fonte: Fonte) => void;
  aoRemover: (indice: number) => void;
}) {
  const [editando, setEditando] = useState(false);
  return (
    <div className="space-y-2">
      <Label>
        De onde vem <span className="font-normal text-muted-foreground">(opcional)</span>
      </Label>
      {fontes.length > 0 && (
        <ul aria-label="Fontes da música" className="space-y-1.5">
          {fontes.map((f, i) => (
            <li key={i} className="flex items-center gap-2 rounded-md border py-1.5 pl-3 pr-1.5 text-sm">
              <BookMarked className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">{rotuloDaFonte(f)}</span>
              <button
                type="button"
                aria-label={`Tirar ${rotuloDaFonte(f)}`}
                title="Tirar"
                className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                onClick={() => aoRemover(i)}
              >
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {editando ? (
        <NovaFonte
          missas={missas}
          aoAdicionar={(f) => {
            aoAdicionar(f);
            setEditando(false);
          }}
          aoCancelar={() => setEditando(false)}
        />
      ) : (
        <Button type="button" variant="outline" className="w-full" onClick={() => setEditando(true)}>
          <Plus />
          Adicionar fonte
        </Button>
      )}
      <p className="text-xs text-muted-foreground">
        Escolher a missa do Gradual Simples (ou a celebração) já preenche a abrangência, se ela ainda
        não foi escolhida.
      </p>
    </div>
  );
}

/**
 * Uma fonte nova. Gradual Simples: escolheu a missa, entrou. Gradual Romano e Missal: escolheu a
 * celebração, entrou. Hinário (volume) e outro livro (nome) têm um campo e o botão de adicionar.
 */
function NovaFonte({
  missas,
  aoAdicionar,
  aoCancelar,
}: {
  missas: MissaDoCadastro[];
  aoAdicionar: (f: Fonte) => void;
  aoCancelar: () => void;
}) {
  const [livro, setLivro] = useState<Livro>("gradual_simples");
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const comCelebracao = livro === "gradual_romano" || livro === "missal_romano";
  // Celebrações do calendário (sem os "Dias de semana", que não são celebrações dos livros).
  const celebracoes = missas.filter((m) => m.chave && !m.chave.startsWith("semana:"));

  function adicionarTexto() {
    if (livro === "outro" && !texto.trim()) {
      setErro("Informe o nome do livro.");
      return;
    }
    aoAdicionar({
      ...vazia(livro),
      ...(livro === "outro" ? { nome_livro: texto.trim() } : { volume: texto.trim() || null }),
    });
  }
  // Enter no campo adiciona a fonte (e não envia o formulário da música).
  function aoTeclar(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    adicionarTexto();
  }

  return (
    <div role="group" aria-label="Nova fonte" className="space-y-3 rounded-md border bg-muted/30 p-3">
      <div className="space-y-2">
        <Label htmlFor="fonte-livro">Livro</Label>
        <Select
          value={livro}
          onValueChange={(v) => {
            setLivro(v as Livro);
            setTexto("");
            setErro(null);
          }}
        >
          <SelectTrigger id="fonte-livro">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LIVROS.map((l) => (
              <SelectItem key={l.valor} value={l.valor}>
                {l.rotulo}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {livro === "gradual_simples" && (
        <div className="space-y-2">
          <Label htmlFor="fonte-missa-gs">Missa do Gradual Simples</Label>
          <Select value="" onValueChange={(v) => aoAdicionar({ ...vazia(livro), parte: v })}>
            <SelectTrigger id="fonte-missa-gs">
              <SelectValue placeholder="Escolha a missa..." />
            </SelectTrigger>
            <SelectContent>
              {MISSAS_DO_GRADUAL.map((g) => (
                <SelectGroup key={g.grupo}>
                  <SelectLabel>{g.grupo}</SelectLabel>
                  {g.missas.map((m) => (
                    <SelectItem key={m.chave} value={m.chave}>
                      {m.nome}
                      {m.tempo
                        ? ` (${textoDasSemanas(m.tempo.valor, m.tempo.semanas[0], m.tempo.semanas[1])})`
                        : ""}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {comCelebracao && (
        <div className="space-y-2">
          <Label htmlFor="fonte-celebracao">
            {livro === "missal_romano" ? "Celebração da antífona" : "Celebração do Gradual Romano"}
          </Label>
          <Select value="" onValueChange={(v) => aoAdicionar({ ...vazia(livro), parte: v })}>
            <SelectTrigger id="fonte-celebracao">
              <SelectValue placeholder="Escolha a celebração..." />
            </SelectTrigger>
            <SelectContent>
              <ItensDasMissas missas={celebracoes} valor="chave" />
            </SelectContent>
          </Select>
        </div>
      )}

      {(livro === "hinario_cnbb" || livro === "outro") && (
        <div className="space-y-2">
          <Label htmlFor="fonte-texto">
            {livro === "outro" ? "Nome do livro" : "Volume"}
            {livro === "hinario_cnbb" && (
              <span className="font-normal text-muted-foreground"> (opcional)</span>
            )}
          </Label>
          <div className="flex gap-2">
            <Input
              id="fonte-texto"
              maxLength={livro === "outro" ? 80 : 10}
              placeholder={livro === "outro" ? "Ex: Ofício Divino das Comunidades" : "Ex: III"}
              value={texto}
              onChange={(e) => {
                setTexto(e.target.value);
                setErro(null);
              }}
              onKeyDown={aoTeclar}
            />
            <Button type="button" onClick={adicionarTexto}>
              Adicionar
            </Button>
          </div>
          {erro && <p className="text-xs text-red-600 dark:text-red-400">{erro}</p>}
        </div>
      )}

      {livro === "antifonario_missal" && (
        <Button type="button" className="w-full" onClick={() => aoAdicionar(vazia(livro))}>
          Adicionar o Antifonário do Missal Romano
        </Button>
      )}

      <Button type="button" variant="ghost" className="w-full" onClick={aoCancelar}>
        Cancelar
      </Button>
    </div>
  );
}
