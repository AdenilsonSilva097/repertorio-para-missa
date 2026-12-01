"use client";

import { useState, type KeyboardEvent, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  MOMENTOS_DA_MISSA,
  momentoComONome,
  ordenarMomentos,
  rotuloDoMomento,
  valorDaParoquia,
  type MomentoDaParoquia,
} from "@/lib/momentos";

/**
 * Os momentos da música: marca um ou mais (os da missa e os da paróquia). "Outro momento" cria um momento
 * da paróquia, que fica para todas as músicas e para o repertório; se já existe um com o mesmo nome, usa
 * esse.
 */
export function SeletorDeMomentos({
  id,
  rotulo,
  valor,
  aoMudar,
  daParoquia,
  aoCriar,
}: {
  id: string;
  rotulo: ReactNode;
  valor: string[];
  aoMudar: (momentos: string[]) => void;
  daParoquia: MomentoDaParoquia[];
  /** Cria o momento da paróquia (ou acha o que já existe) e devolve o valor para gravar. */
  aoCriar: (nome: string) => Promise<string>;
}) {
  const [criando, setCriando] = useState(false);
  const [nome, setNome] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const opcoes = [
    ...MOMENTOS_DA_MISSA.map((m) => ({ valor: m, rotulo: m })),
    ...daParoquia.map((p) => ({ valor: valorDaParoquia(p.id), rotulo: p.nome })),
  ];
  const alternar = (v: string) =>
    aoMudar(ordenarMomentos(valor.includes(v) ? valor.filter((x) => x !== v) : [...valor, v], daParoquia));
  const parecido = nome.trim() ? momentoComONome(nome, daParoquia) : null;

  async function criar() {
    if (!nome.trim() || salvando) return;
    setSalvando(true);
    setErro(null);
    try {
      const novo = await aoCriar(nome);
      aoMudar(ordenarMomentos([...valor, novo], daParoquia));
      setCriando(false);
      setNome("");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao criar o momento.");
    } finally {
      setSalvando(false);
    }
  }

  // Enter no campo cria o momento (e não envia o formulário da música).
  function aoTeclar(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    criar();
  }

  return (
    <div className="space-y-2">
      <p id={`${id}-rotulo`} className="text-sm font-medium leading-none">
        {rotulo}
      </p>
      <div role="group" aria-labelledby={`${id}-rotulo`} className="flex flex-wrap gap-1.5">
        {opcoes.map((o) => {
          const ativo = valor.includes(o.valor);
          return (
            <button
              key={o.valor}
              type="button"
              aria-pressed={ativo}
              onClick={() => alternar(o.valor)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs transition-colors",
                ativo
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background text-muted-foreground hover:bg-accent hover:text-foreground"
              )}
            >
              {o.rotulo}
            </button>
          );
        })}
        {!criando && (
          <button
            type="button"
            onClick={() => setCriando(true)}
            className="inline-flex items-center gap-1 rounded-full border border-dashed px-3 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Plus className="h-3 w-3" />
            Outro momento
          </button>
        )}
      </div>

      {criando && (
        <div className="space-y-1.5 rounded-md border bg-muted/30 p-3">
          <div className="flex gap-2">
            <Input
              id={`${id}-novo`}
              aria-label="Nome do novo momento"
              value={nome}
              maxLength={60}
              placeholder="Ex.: Homenagem às mães"
              onChange={(e) => setNome(e.target.value)}
              onKeyDown={aoTeclar}
              autoFocus
            />
            <Button type="button" onClick={criar} disabled={!nome.trim() || salvando}>
              {parecido ? "Usar" : "Criar"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setCriando(false);
                setNome("");
                setErro(null);
              }}
            >
              Cancelar
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {parecido
              ? `Já existe o momento "${rotuloDoMomento(parecido, daParoquia)}": ele será marcado.`
              : "O momento novo fica disponível para todas as músicas e no repertório."}
          </p>
        </div>
      )}
      {erro && <p className="text-xs text-red-600 dark:text-red-400">{erro}</p>}
    </div>
  );
}
