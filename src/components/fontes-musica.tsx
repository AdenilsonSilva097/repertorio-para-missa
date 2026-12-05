"use client";

import { useState, type KeyboardEvent } from "react";
import { BookMarked, Bookmark, Disc3, Plus, X } from "lucide-react";
import { SeletorDeMissa } from "@/components/seletor-de-missa";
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
import type { MissaDoCadastro } from "@/lib/missas";
import { cn } from "@/lib/utils";
import {
  ALBUNS_DA_CNBB,
  LIVROS,
  missasPorGrupo,
  rotuloDaFonte,
  textoDasSemanas,
  type Fonte,
  type Livro,
} from "@/lib/fontes";

const MISSAS_DO_GRADUAL = missasPorGrupo();
const vazia = (livro: Livro): Fonte => ({ livro, parte: null, nome_livro: null, volume: null });
/** O item "Outro álbum" da lista dos álbuns da CNBB (abre o campo do nome). */
const OUTRO_ALBUM = "outro-album";

/** O que a fonte faz em "Quando cantar": amplia uma ficha, ou o aviso de que sozinha não muda nada. */
export type NotaDaFonte = { tipo: "amplia" | "alerta"; texto: string };

/**
 * "De onde vem" no cadastro da música: Gradual Simples, Gradual Romano, Hinário da CNBB, álbuns da CNBB
 * ou outra fonte, quantas forem. Escolhe a fonte e a missa (a celebração, o álbum) e pronto. Na tela é
 * "Fonte", não "Livro": nem toda fonte é um livro (os álbuns da CNBB); no código e no banco, `livro`.
 * Embaixo de cada fonte, a nota (`notas`, na mesma ordem) do que ela faz em "Quando cantar".
 */
export function FontesDaMusica({
  fontes,
  notas = [],
  missas,
  aoAdicionar,
  aoRemover,
}: {
  fontes: Fonte[];
  notas?: (NotaDaFonte | null)[];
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
              <IconeDaFonte livro={f.livro} />
              <span className="min-w-0 flex-1">
                {rotuloDaFonte(f)}
                {notas[i] && (
                  <span
                    className={cn(
                      "mt-0.5 block text-xs",
                      notas[i].tipo === "amplia"
                        ? "text-muted-foreground"
                        : "text-amber-700 dark:text-amber-400",
                    )}
                  >
                    {notas[i].texto}
                  </span>
                )}
              </span>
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
        <Button type="button" variant="outline" size="lg" className="w-full px-4" onClick={() => setEditando(true)}>
          <Plus />
          Adicionar fonte
        </Button>
      )}
      <p className="text-xs text-muted-foreground">
        Escolher a missa do Gradual Simples (ou a celebração) preenche &quot;Em quais missas&quot;, se ainda
        não foi escolhido. Com a missa dela já numa indicação, a fonte leva a música também às outras
        celebrações do livro (o Comum dos Santos vale nos Comuns dos Pastores e dos Doutores).
      </p>
    </div>
  );
}

/** O ícone diz o tipo da fonte: o livro, o álbum (um disco) e a outra fonte, que pode não ser um livro. */
function IconeDaFonte({ livro }: { livro: Livro }) {
  const Icone = livro === "albuns_cnbb" ? Disc3 : livro === "outro" ? Bookmark : BookMarked;
  return <Icone aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />;
}

/**
 * Uma fonte nova. Gradual Simples: escolheu a missa, entrou. Gradual Romano: escolheu a celebração,
 * entrou. Álbuns da CNBB: escolheu o álbum da lista, entrou; "Outro álbum" abre o campo do nome. Hinário
 * (volume), outra fonte e outro álbum (nome) têm um campo e o botão de adicionar.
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
  const [outroAlbum, setOutroAlbum] = useState(false);
  // Celebrações do calendário (sem os "Dias de semana", que não são celebrações dos livros).
  const celebracoes = missas.filter((m) => m.chave && !m.chave.startsWith("semana:"));
  // O campo de texto: o nome (outro livro, outro álbum da CNBB) ou o volume do Hinário.
  const comNome = livro === "outro" || (livro === "albuns_cnbb" && outroAlbum);
  const comTexto = comNome || livro === "hinario_cnbb";

  function adicionarTexto() {
    const valor = texto.trim();
    if (comNome && !valor) {
      setErro(livro === "outro" ? "Informe o nome da fonte." : "Informe o nome do álbum.");
      return;
    }
    aoAdicionar({
      ...vazia(livro),
      ...(comNome ? { nome_livro: valor } : { volume: valor || null }),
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
        <Label htmlFor="fonte-livro">Fonte</Label>
        <Select
          value={livro}
          onValueChange={(v) => {
            setLivro(v as Livro);
            setTexto("");
            setErro(null);
            setOutroAlbum(false);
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

      {livro === "gradual_romano" && (
        <div className="space-y-2">
          <Label htmlFor="fonte-celebracao">Celebração do Gradual Romano</Label>
          <SeletorDeMissa
            id="fonte-celebracao"
            missas={celebracoes}
            campo="chave"
            valor=""
            aoEscolher={(v) => aoAdicionar({ ...vazia(livro), parte: v })}
            placeholder="Escolha a celebração..."
          />
        </div>
      )}

      {livro === "albuns_cnbb" && (
        <div className="space-y-2">
          <Label htmlFor="fonte-album">Álbum</Label>
          <Select
            value={outroAlbum ? OUTRO_ALBUM : ""}
            onValueChange={(v) => {
              if (v === OUTRO_ALBUM) setOutroAlbum(true);
              else aoAdicionar({ ...vazia(livro), parte: v });
            }}
          >
            <SelectTrigger id="fonte-album">
              <SelectValue placeholder="Escolha o álbum..." />
            </SelectTrigger>
            <SelectContent>
              {/* O nome longo em duas linhas: o título e, embaixo, o subtítulo. */}
              {ALBUNS_DA_CNBB.map((a) => (
                <SelectItem key={a.chave} value={a.chave} className="py-2">
                  <span className="block">{a.titulo}</span>
                  {a.subtitulo && <span className="block text-xs text-muted-foreground">{a.subtitulo}</span>}
                </SelectItem>
              ))}
              <SelectItem value={OUTRO_ALBUM}>Outro álbum (digitar o nome)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      {comTexto && (
        <div className="space-y-2">
          <Label htmlFor="fonte-texto">
            {livro === "outro" ? "Nome da fonte" : comNome ? "Nome do álbum" : "Volume"}
            {!comNome && <span className="font-normal text-muted-foreground"> (opcional)</span>}
          </Label>
          <div className="flex gap-2">
            <Input
              id="fonte-texto"
              maxLength={livro === "outro" ? 80 : comNome ? 120 : 10}
              placeholder={
                livro === "outro"
                  ? "Ex: Ofício Divino das Comunidades"
                  : comNome
                    ? "Como está na capa"
                    : "Ex: III"
              }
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

      <Button type="button" variant="ghost" className="w-full" onClick={aoCancelar}>
        Cancelar
      </Button>
    </div>
  );
}
