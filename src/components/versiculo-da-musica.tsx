"use client";

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Check, ChevronRight, Loader2, Scissors, Undo2 } from "lucide-react";
import { createSupabaseBrowser } from "@/lib/supabase-browser";
import { cifraParaEditar, TelaDosAcordes } from "@/components/editor-cifra";
import { SeletorDeMissa } from "@/components/seletor-de-missa";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ANOS_LITURGICOS, ehAnoLiturgico, leiturasMudamComOAno, type AnoLiturgico } from "@/lib/ano-liturgico";
import { paraChordPro } from "@/lib/cifras";
import type { MissaDoCadastro } from "@/lib/missas";
import { cn } from "@/lib/utils";
import {
  acordesValem,
  anoDoVersiculo,
  chaveDoTexto,
  rotuloDoVersiculo,
  separarDaLetra,
  textoSemAcordes,
  tipoDoVersiculo,
} from "@/lib/versiculos";

/** O que o formulário pede ao salvar a música (a ordem evita perder o versículo, se algo falhar no meio). */
export type AcoesDoVersiculoDaMusica = {
  /**
   * Antes de gravar a música: o versículo novo (o separado da letra, que a base ainda não tinha) e, na música que
   * já existe, os acordes. Com erro, a música não é gravada (a letra ainda tem o versículo). Devolve o erro.
   */
  antesDeSalvar: () => Promise<string | null>;
  /** Depois de gravar a música nova (o id só existe agora): os acordes do versículo separado. */
  depoisDeSalvar: (musicaId: string) => Promise<string | null>;
};

/** Um versículo da base, com o nome da missa. */
type VersiculoDaBase = {
  id: string;
  missa_id: string;
  ano_liturgico: AnoLiturgico | null;
  texto: string;
  referencia: string | null;
  missa: string;
};

const COLUNAS = "id, missa_id, ano_liturgico, texto, referencia, missas(nome)";

function daBase(linha: unknown): VersiculoDaBase {
  const l = linha as Omit<VersiculoDaBase, "missa"> & { missas: unknown };
  const missa = (l.missas as { nome: string } | null)?.nome ?? "";
  return {
    id: l.id,
    missa_id: l.missa_id,
    ano_liturgico: ehAnoLiturgico(l.ano_liturgico) ? l.ano_liturgico : null,
    texto: l.texto,
    referencia: l.referencia,
    missa,
  };
}

const ondeE = (v: Pick<VersiculoDaBase, "missa" | "ano_liturgico">) =>
  v.ano_liturgico ? `${v.missa} · Ano ${v.ano_liturgico}` : v.missa;

/** O versículo separado da letra, que vai para a base ao salvar. */
type Separacao = {
  /** A letra de antes (para "Desfazer"), como o formulário a mostra (acordes em cima). */
  textoAntes: string;
  /** O versículo com os acordes desta música (ChordPro). */
  acordes: string;
  texto: string;
  /** Os versículos da base com o mesmo texto, ou o novo (a missa escolhida). */
  destino:
    | { tipo: "base"; versiculos: VersiculoDaBase[] }
    | { tipo: "novo"; missa: MissaDoCadastro; ano: AnoLiturgico | null; referencia: string | null };
};

/**
 * O versículo da Aclamação no formulário da música (migração 020; docs/proposta-versiculo-da-aclamacao.html), no
 * bloco "Letra ou cifra". Só aparece quando alguma indicação tem a Aclamação:
 * - "O versículo muda com a missa" (na música nova, já marcado): a letra fica só com o refrão, e cada missa traz o
 *   seu versículo;
 * - a letra com um versículo depois do refrão: o app procura o texto na base ("É o da Imaculada Conceição") ou
 *   pergunta de que missa ele é, e "Separar" o tira da letra e o guarda como os acordes desta música nele;
 * - na música que já existe, os versículos que já têm os acordes dela, para corrigir (o editor dos acordes).
 * Nada vai para o banco antes do "Salvar", como no resto do formulário (`ref`: `antesDeSalvar`, `depoisDeSalvar`).
 */
export function VersiculoDaMusica({
  ref,
  musicaId,
  titulo,
  missas,
  ligado,
  aoLigar,
  textoDaLetra,
  aoMudarTextoDaLetra,
}: {
  ref?: Ref<AcoesDoVersiculoDaMusica>;
  /** Null na música nova. */
  musicaId: string | null;
  titulo: string;
  missas: MissaDoCadastro[];
  ligado: boolean;
  aoLigar: (ligado: boolean) => void;
  /** A letra ou cifra do formulário (acordes em cima, como na caixa). */
  textoDaLetra: string;
  aoMudarTextoDaLetra: (texto: string) => void;
}) {
  const [supabase] = useState(() => createSupabaseBrowser());
  const [separacao, setSeparacao] = useState<Separacao | null>(null);
  // O versículo depois do refrão, procurado na base pelo texto: os achados (null enquanto procura).
  const [achados, setAchados] = useState<{ chave: string; versiculos: VersiculoDaBase[] } | null>(null);
  // Sem ele na base: a missa, o ano e a referência que quem cadastra escolhe.
  const [missaId, setMissaId] = useState("");
  const [ano, setAno] = useState<AnoLiturgico | null>(null);
  const [referencia, setReferencia] = useState("");
  // Os versículos com os acordes desta música (os gravados) e o que mudou neles (null = tirar os acordes).
  const [comAcordes, setComAcordes] = useState<{ versiculo: VersiculoDaBase; cifra: string }[]>([]);
  const [mudancas, setMudancas] = useState<Map<string, string | null>>(new Map());
  // Aberto na tela dos acordes: os que valem (`cifra`) ou, postos antes da correção do texto, os de antes (`antigos`).
  const [editando, setEditando] = useState<{
    versiculo: VersiculoDaBase;
    cifra: string | null;
    antigos: string | null;
  } | null>(null);

  const chordpro = paraChordPro(textoDaLetra);
  const separado = ligado && !separacao ? separarDaLetra(chordpro) : null;
  const texto = separado ? textoSemAcordes(separado.versiculo) : "";
  const chave = texto ? chaveDoTexto(texto) : "";

  /* Os versículos que já têm os acordes desta música (só na que já existe). */
  useEffect(() => {
    if (!musicaId) return;
    let valendo = true;
    supabase
      .from("cifras_do_versiculo")
      .select(`cifra, versiculos(${COLUNAS})`)
      .eq("musica_id", musicaId)
      .then(({ data, error }) => {
        if (!valendo || error) return;
        type Linha = { cifra: string; versiculos: unknown };
        setComAcordes(
          ((data ?? []) as Linha[])
            .filter((l) => l.versiculos)
            .map((l) => ({ versiculo: daBase(l.versiculos), cifra: l.cifra }))
            .sort((a, b) => a.versiculo.missa.localeCompare(b.versiculo.missa, "pt-BR"))
        );
      });
    return () => {
      valendo = false;
    };
  }, [supabase, musicaId]);

  /* O versículo depois do refrão, na base: pela palavra mais longa sem acento (o banco tem os acentos) e, dos que a
     têm, os de texto igual (sem acento, pontuação nem maiúsculas). Espera parar de digitar. */
  useEffect(() => {
    if (!chave || achados?.chave === chave) return;
    let valendo = true;
    const palavra = (texto.match(/[A-Za-z]{4,}/g) ?? []).sort((a, b) => b.length - a.length)[0];
    const espera = setTimeout(async () => {
      const { data, error } = palavra
        ? await supabase.from("versiculos").select(COLUNAS).ilike("texto", `%${palavra}%`).limit(200)
        : { data: [], error: null };
      if (!valendo) return;
      const versiculos = error ? [] : (data ?? []).map(daBase).filter((v) => chaveDoTexto(v.texto) === chave);
      setAchados({ chave, versiculos });
    }, 400);
    return () => {
      valendo = false;
      clearTimeout(espera);
    };
  }, [supabase, chave, texto, achados?.chave]);

  const achadosAgora = achados?.chave === chave ? achados.versiculos : null;
  const missa = missas.find((m) => m.id === missaId) ?? null;
  const pedeAno = Boolean(missa && leiturasMudamComOAno(missa.chave));

  function separar() {
    if (!separado || !achadosAgora) return;
    const destino: Separacao["destino"] =
      achadosAgora.length > 0
        ? { tipo: "base", versiculos: achadosAgora }
        : {
            tipo: "novo",
            missa: missa!,
            ano: pedeAno ? ano : null,
            referencia: referencia.replace(/\s+/g, " ").trim() || null,
          };
    setSeparacao({ textoAntes: textoDaLetra, acordes: separado.versiculo, texto, destino });
    aoMudarTextoDaLetra(cifraParaEditar(separado.refrao));
  }

  function desfazer() {
    if (!separacao) return;
    aoMudarTextoDaLetra(separacao.textoAntes);
    setSeparacao(null);
  }

  /* Os acordes da música num versículo: o upsert (ou, sem eles, tirar). */
  async function gravarAcordes(musica: string, versiculoId: string, cifra: string | null) {
    const chave = { musica_id: musica, versiculo_id: versiculoId };
    const { error } =
      cifra === null
        ? await supabase.from("cifras_do_versiculo").delete().match(chave)
        : await supabase
            .from("cifras_do_versiculo")
            .upsert({ ...chave, cifra }, { onConflict: "musica_id,versiculo_id" });
    return error ? `Erro ao guardar os acordes do versículo: ${error.message}` : null;
  }

  /* O versículo novo na base (o que ela ainda não tinha); o id, ou o erro. Na missa em que o versículo é sempre o
     mesmo, ele fica sendo o da missa (no ano, se as leituras mudam com ele); se ela já tem outro, não grava. */
  async function versiculoNovo(
    d: Extract<Separacao["destino"], { tipo: "novo" }>,
    textoNovo: string
  ): Promise<{ id: string } | { erro: string }> {
    const fixo = tipoDoVersiculo(d.missa, []) === "fixo";
    const { data, error } = await supabase
      .from("versiculos")
      .insert({
        missa_id: d.missa.id,
        ano_liturgico: fixo ? anoDoVersiculo(d.missa.chave, d.ano) : null,
        texto: textoNovo,
        referencia: d.referencia,
        da_missa: fixo,
      })
      .select("id")
      .single();
    if (!error && data) return { id: (data as { id: string }).id };
    if (error?.code === "23505")
      return {
        erro: `${d.missa.nome}${d.ano ? ` (Ano ${d.ano})` : ""} já tem outro versículo. Confira a missa: o versículo não foi separado.`,
      };
    return { erro: `Erro ao guardar o versículo: ${error?.message ?? "sem resposta"}` };
  }

  // Os destinos dos acordes do versículo separado (os da base, ou o novo, depois de gravado): do "antes" para o
  // "depois" do salvar, e para não gravar o novo duas vezes se o salvar falhar e for de novo.
  const idsDoSeparado = useRef<{ de: Separacao; ids: string[] } | null>(null);
  const fecharEdicao = useCallback(() => setEditando(null), []);

  useImperativeHandle(ref, () => ({
    async antesDeSalvar() {
      let ids: string[] = [];
      if (separacao) {
        if (separacao.destino.tipo === "base") ids = separacao.destino.versiculos.map((v) => v.id);
        else if (idsDoSeparado.current?.de === separacao) ids = idsDoSeparado.current.ids;
        else {
          const r = await versiculoNovo(separacao.destino, separacao.texto);
          if ("erro" in r) return r.erro;
          ids = [r.id];
        }
        idsDoSeparado.current = { de: separacao, ids };
      }
      if (!musicaId) return null;
      for (const id of ids) {
        const erro = await gravarAcordes(musicaId, id, separacao!.acordes);
        if (erro) return erro;
      }
      for (const [id, cifra] of mudancas) {
        const erro = await gravarAcordes(musicaId, id, cifra);
        if (erro) return erro;
      }
      return null;
    },
    async depoisDeSalvar(novaId) {
      if (musicaId || !separacao) return null;
      const ids = idsDoSeparado.current?.de === separacao ? idsDoSeparado.current.ids : [];
      for (const id of ids) {
        const erro = await gravarAcordes(novaId, id, separacao.acordes);
        if (erro) return `A música foi cadastrada, mas os acordes do versículo não: ${erro}`;
      }
      return null;
    },
  }));

  /* A lista dos versículos com os acordes: os gravados (com o que mudou) e os do versículo separado. */
  const lista = [
    ...(separacao?.destino.tipo === "base"
      ? separacao.destino.versiculos.map((v) => ({ versiculo: v, cifra: separacao.acordes, aSalvar: true }))
      : separacao
        ? [
            {
              versiculo: {
                id: "",
                missa_id: separacao.destino.missa.id,
                ano_liturgico: separacao.destino.ano,
                texto: separacao.texto,
                referencia: separacao.destino.referencia,
                missa: separacao.destino.missa.nome,
              },
              cifra: separacao.acordes,
              aSalvar: true,
            },
          ]
        : []),
    ...comAcordes
      .filter((c) => !(separacao?.destino.tipo === "base" && separacao.destino.versiculos.some((v) => v.id === c.versiculo.id)))
      .map((c) => {
        const mudou = mudancas.has(c.versiculo.id);
        return { versiculo: c.versiculo, cifra: mudou ? mudancas.get(c.versiculo.id)! : c.cifra, aSalvar: mudou };
      }),
  ];

  return (
    <div className="space-y-3 border-t pt-3">
      <label className="flex min-h-11 cursor-pointer items-start gap-3">
        <Checkbox checked={ligado} onCheckedChange={(v) => aoLigar(v === true)} className="mt-0.5" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">O versículo muda com a missa</span>
          <span className="block text-xs text-muted-foreground">
            A letra fica só com o refrão. Cada missa traz o seu versículo, e os acordes se põem uma vez em cada um.
          </span>
        </span>
      </label>

      {/* A letra ainda tem um versículo depois do refrão: separar */}
      {separado && (
        <div className="space-y-3 rounded-xl bg-amber-50 px-3.5 py-3 text-sm dark:bg-amber-950/40">
          <p>
            Depois do refrão há um <strong>versículo</strong>: “{texto.length > 90 ? `${texto.slice(0, 90)}...` : texto}”.{" "}
            {achadosAgora === null ? (
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Procurando nas missas...
              </span>
            ) : achadosAgora.length === 1 ? (
              <>
                É o da <strong>{ondeE(achadosAgora[0])}</strong>
                {achadosAgora[0].referencia && ` (${achadosAgora[0].referencia})`}.
              </>
            ) : achadosAgora.length > 1 ? (
              <>
                Está em {achadosAgora.length} missas: {achadosAgora.map(ondeE).join(", ")}.
              </>
            ) : (
              "Ele ainda não está em nenhuma missa. De que missa ele é?"
            )}
          </p>
          {achadosAgora?.length === 0 && (
            <div className="space-y-3">
              <SeletorDeMissa
                missas={missas}
                valor={missaId}
                aoEscolher={(id) => {
                  setMissaId(id);
                  setAno(null);
                }}
                placeholder="Escolha a missa..."
                className="h-11 bg-background"
              />
              {pedeAno && (
                <div role="radiogroup" aria-label="Ano" className="grid grid-cols-3 gap-2">
                  {ANOS_LITURGICOS.map((a) => (
                    <button
                      key={a}
                      type="button"
                      role="radio"
                      aria-checked={ano === a}
                      onClick={() => setAno(a)}
                      className={cn(
                        "h-11 rounded-lg border text-sm font-semibold transition-colors",
                        ano === a ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent"
                      )}
                    >
                      Ano {a}
                    </button>
                  ))}
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="referencia-do-versiculo">Referência (se tiver)</Label>
                <Input
                  id="referencia-do-versiculo"
                  maxLength={60}
                  placeholder="Ex.: Lc 1,28"
                  value={referencia}
                  onChange={(e) => setReferencia(e.target.value)}
                  className="bg-background"
                />
              </div>
            </div>
          )}
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full bg-background"
            disabled={achadosAgora === null || (achadosAgora.length === 0 && (!missa || (pedeAno && !ano)))}
            onClick={separar}
          >
            <Scissors />
            Separar
          </Button>
          <p className="text-xs text-muted-foreground">
            O versículo sai da letra e fica com os acordes desta música
            {achadosAgora && achadosAgora.length > 1 ? " em cada uma dessas missas" : " na missa dele"}. Nada se perde.
          </p>
        </div>
      )}

      {separacao && (
        <div className="flex items-start gap-2 rounded-xl bg-green-50 px-3.5 py-2.5 text-sm text-green-800 dark:bg-green-950/40 dark:text-green-300">
          <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1">O versículo saiu da letra. Ele fica guardado ao salvar.</p>
          <Button type="button" variant="ghost" className="-my-1.5 h-11 shrink-0 px-3" onClick={desfazer}>
            <Undo2 />
            Desfazer
          </Button>
        </div>
      )}

      {ligado && lista.length > 0 && (
        <section aria-labelledby="versiculos-com-acordes" className="space-y-2">
          <h3 id="versiculos-com-acordes" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Versículos com os acordes desta música
          </h3>
          <ul className="divide-y overflow-hidden rounded-xl border">
            {lista.map(({ versiculo: v, cifra, aSalvar }) => {
              // Os acordes postos antes da correção do texto do versículo: não saem, até alguém mudá-los.
              const antigos = cifra !== null && !acordesValem(cifra, v.texto);
              return (
                <li key={v.id || "novo"}>
                  <button
                    type="button"
                    // O do versículo novo (ainda sem id) só se corrige depois de salvar.
                    disabled={!v.id}
                    onClick={() =>
                      setEditando({ versiculo: v, cifra: antigos ? null : cifra, antigos: antigos ? cifra : null })
                    }
                    className="flex min-h-14 w-full items-center gap-3 px-3.5 py-2 text-left transition-colors hover:bg-accent/50 disabled:cursor-default disabled:hover:bg-transparent"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">{ondeE(v)}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[
                          v.referencia,
                          cifra === null ? "sem os acordes" : antigos ? "acordes do texto antigo" : null,
                          aSalvar ? "ao salvar" : null,
                        ]
                          .filter(Boolean)
                          .join(" · ") || v.texto}
                      </span>
                    </span>
                    {v.id && <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />}
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-muted-foreground">
            Os outros ganham os acordes no Montar, quando alguém usar esta música.
          </p>
        </section>
      )}

      {editando && (
        <TelaDosAcordes
          musica={titulo || "Esta música"}
          referencia={editando.versiculo.referencia}
          rotulo={rotuloDoVersiculo(editando.versiculo.referencia)}
          texto={editando.versiculo.texto}
          refrao={chordpro}
          cifra={editando.cifra}
          molde={editando.antigos ? { titulo: "Como estava antes da correção", cifra: editando.antigos } : null}
          aoConcluir={(cifra) => {
            // Sem acordes antes e sem acordes agora: nada muda (os de antes da correção ficam como estavam).
            if (cifra === null && editando.cifra === null) return;
            const id = editando.versiculo.id;
            if (separacao?.destino.tipo === "base" && separacao.destino.versiculos.some((v) => v.id === id) && cifra)
              setSeparacao({ ...separacao, acordes: cifra });
            else setMudancas((atual) => new Map(atual).set(id, cifra));
          }}
          aoFechar={fecharEdicao}
        />
      )}
    </div>
  );
}
