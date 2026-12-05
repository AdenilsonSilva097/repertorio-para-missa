"use client";

import { useState } from "react";
import { ExternalLink, Send } from "lucide-react";
import { Aviso } from "@/components/aviso";
import { Button } from "@/components/ui/button";
import { abrirPdf, baixarPdf, PDF_NAO_ABRIU } from "@/lib/folha-pdf";

/** O PDF feito na hora: o arquivo e o nome dele ("Eis que de longe vem o Senhor - Em.pdf"). */
export type PdfFeito = { pdf: Blob; arquivo: string };

type Estado =
  | { tipo: "fazendo" }
  /** O navegador não abriu o compartilhar depois da espera (o Safari): o arquivo está pronto, o 2º toque manda. */
  | { tipo: "pronto"; chave: string; arquivo: File }
  /** Sem o compartilhar de arquivos (Firefox, Linux): baixou. */
  | { tipo: "baixado"; chave: string; feito: PdfFeito }
  | { tipo: "erro"; texto: string }
  | null;

const ehErro = (e: unknown, nome: string) => e instanceof DOMException && e.name === nome;

/**
 * "Compartilhar" um PDF feito só no toque (nada se prepara antes: quem não compartilha não paga nada). No toque,
 * `fazer` faz o PDF e o compartilhar do aparelho (o do celular; no computador, o do Windows ou do Mac) abre com o
 * arquivo. O navegador só abre o compartilhar perto do toque: o Chrome espera uns 5 segundos, e abre direto; o
 * Safari pode recusar por causa da espera, e aí o arquivo fica pronto e o aviso oferece "Mandar o PDF" (um toque
 * novo, que abre na hora). Sem o compartilhar de arquivos, o PDF baixa e o aviso oferece "Abrir o PDF".
 *
 * `chave` diz de qual PDF se trata (o tom e cifra/letra): mudou, o pronto ou o baixado de antes some.
 */
export function useCompartilharPdf(chave: string, titulo: string, fazer: () => Promise<PdfFeito>) {
  const [guardado, setEstado] = useState<Estado>(null);
  // O pronto ou o baixado de outro tom (ou da letra, sendo agora a cifra) não vale mais.
  const estado = guardado && "chave" in guardado && guardado.chave !== chave ? null : guardado;

  async function mandar(arquivo: File, depoisDeEsperar: boolean) {
    try {
      await navigator.share({ files: [arquivo], title: titulo });
      setEstado(null);
    } catch (e) {
      if (ehErro(e, "AbortError")) setEstado(null);
      else if (depoisDeEsperar && ehErro(e, "NotAllowedError")) setEstado({ tipo: "pronto", chave, arquivo });
      else setEstado({ tipo: "erro", texto: "Não foi possível compartilhar o PDF." });
    }
  }

  async function compartilhar() {
    if (estado?.tipo === "fazendo") return;
    // O 2º toque: o arquivo já está pronto, o compartilhar abre sem espera.
    if (estado?.tipo === "pronto") return mandar(estado.arquivo, false);
    setEstado({ tipo: "fazendo" });
    let feito: PdfFeito;
    try {
      feito = await fazer();
    } catch {
      setEstado({ tipo: "erro", texto: "Não foi possível fazer o PDF." });
      return;
    }
    const arquivo = new File([feito.pdf], feito.arquivo, { type: "application/pdf" });
    let podeMandar = false;
    try {
      podeMandar = typeof navigator.canShare === "function" && navigator.canShare({ files: [arquivo] });
    } catch {
      // sem o compartilhar de arquivos
    }
    if (!podeMandar) {
      baixarPdf(feito.pdf, feito.arquivo);
      setEstado({ tipo: "baixado", chave, feito });
      return;
    }
    await mandar(arquivo, true);
  }

  function abrir(feito: PdfFeito) {
    if (!abrirPdf(feito.pdf)) setEstado({ tipo: "erro", texto: PDF_NAO_ABRIU });
  }

  return {
    fazendo: estado?.tipo === "fazendo",
    compartilhar,
    /** O aviso depois do toque (o pronto para mandar, o baixado, o erro); null sem nada a dizer. */
    aviso: estado && estado.tipo !== "fazendo" && (
      <AvisoDoPdf
        estado={estado}
        aoMandar={() => void compartilhar()}
        aoAbrir={abrir}
        aoFechar={() => setEstado(null)}
      />
    ),
  };
}

function AvisoDoPdf({
  estado,
  aoMandar,
  aoAbrir,
  aoFechar,
}: {
  estado: Exclude<Estado, null | { tipo: "fazendo" }>;
  aoMandar: () => void;
  aoAbrir: (feito: PdfFeito) => void;
  aoFechar: () => void;
}) {
  if (estado.tipo === "erro") return <Aviso mensagem={{ tipo: "erro", texto: estado.texto }} aoFechar={aoFechar} />;
  const pronto = estado.tipo === "pronto";
  return (
    <Aviso
      mensagem={{
        tipo: "sucesso",
        texto: pronto ? "O PDF está pronto." : `PDF baixado: ${estado.feito.arquivo}`,
      }}
      aoFechar={aoFechar}
    >
      {pronto ? (
        // Chamado direto do toque: o compartilhar abre sem espera.
        <Button type="button" className="mt-2.5 flex h-11 w-full" onClick={aoMandar}>
          <Send />
          Mandar o PDF
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="mt-2.5 flex h-11 w-full bg-background text-foreground"
          onClick={() => aoAbrir(estado.feito)}
        >
          <ExternalLink />
          Abrir o PDF
        </Button>
      )}
    </Aviso>
  );
}
