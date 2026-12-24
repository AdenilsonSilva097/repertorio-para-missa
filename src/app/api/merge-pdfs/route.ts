import { NextRequest, NextResponse } from "next/server";
import { PDFDocument } from "pdf-lib";
import { createSupabaseServer } from "@/lib/supabase-server";
import { desenharCifra, type CifraParaPdf } from "@/lib/cifra-pdf";
import {
  anexarComoA4,
  CORES_DO_PDF,
  desenharRepertorio,
  type CantoDoPdf,
  type CorDoPdf,
  type OpcoesDoPdf,
} from "@/lib/folheto-pdf";
import { LIMITE_DA_ANOTACAO } from "@/lib/anotacao";
import { BANCO_LOCAL } from "@/lib/banco-local";
import { TAMANHO_DA_LETRA, tamanhoDaLetraValido } from "@/lib/folha-pdf";

/** O que o PDF com as opções da folha mostra de cada canto (opcional no pedido de antes). */
type Dados = {
  momento: string;
  titulo: string;
  autores: string | null;
  youtube: string | null;
  anotacao: string | null;
  formato: "cifra" | "partitura";
};

// Um item já validado: PDF a baixar (allowlist), cifra (ou letra) digitada a desenhar ou só o título.
type Item = ({ url: string } | { cifra: CifraParaPdf } | { soTitulo: true }) & { dados: Dados };

const MAX_CHORDPRO = 50_000;
const TOM = /^[A-G][#b]?m?$/;

// Valida a cifra digitada que veio do navegador (só texto: não há download).
function lerCifra(valor: unknown): CifraParaPdf | null {
  if (!valor || typeof valor !== "object") return null;
  const { titulo, autores, chordpro, tomOriginal, tom, modo } = valor as Record<string, unknown>;
  const textoOpcional = (v: unknown, max: number) =>
    v == null || (typeof v === "string" && v.length <= max);
  const tomOpcional = (v: unknown) => v == null || v === "" || (typeof v === "string" && TOM.test(v));
  if (typeof titulo !== "string" || !titulo.trim() || titulo.length > 300) return null;
  if (typeof chordpro !== "string" || !chordpro.trim() || chordpro.length > MAX_CHORDPRO) return null;
  if (!textoOpcional(autores, 500) || !tomOpcional(tomOriginal) || !tomOpcional(tom)) return null;
  if (modo != null && modo !== "cifra" && modo !== "letra") return null;
  return {
    modo: modo === "letra" ? "letra" : "cifra",
    titulo,
    autores: (autores as string | null | undefined) ?? null,
    chordpro,
    tomOriginal: (tomOriginal as string | null | undefined) || null,
    tom: (tom as string | null | undefined) || null,
  };
}

const texto = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.trim() && v.length <= max ? v : null;

/** Só links do YouTube (o PDF não abre outros: o "Ouvir" é para o vídeo da música). */
function youtube(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 300) return null;
  try {
    const u = new URL(v);
    const host = u.hostname.replace(/^(www|m|music)\./, "");
    return u.protocol === "https:" && (host === "youtube.com" || host === "youtu.be") ? u.toString() : null;
  } catch {
    return null;
  }
}

function lerDados(item: Record<string, unknown>, titulo: string | null, autores: string | null): Dados {
  return {
    momento: texto(item.momento, 120) ?? "",
    titulo: titulo ?? texto(item.titulo, 300) ?? "",
    autores: autores ?? texto(item.autores, 500),
    youtube: youtube(item.youtube),
    anotacao: texto(item.anotacao, LIMITE_DA_ANOTACAO),
    formato: item.formato === "cifra" ? "cifra" : "partitura",
  };
}

/** As opções da folha "Gerar PDF"; sem elas, o PDF de antes (A4, uma por folha, sem rodapé). */
function lerOpcoes(v: unknown): OpcoesDoPdf | null | "invalidas" {
  if (v == null) return null;
  if (typeof v !== "object") return "invalidas";
  const o = v as Record<string, unknown>;
  if (o.papel !== "a4" && o.papel !== "celular") return "invalidas";
  if (o.jeito !== "folheto" && o.jeito !== "uma") return "invalidas";
  if (typeof o.cor !== "string" || !(o.cor in CORES_DO_PDF)) return "invalidas";
  const curto = (x: unknown, max: number) => (typeof x === "string" ? x.slice(0, max) : "");
  return {
    papel: o.papel,
    jeito: o.jeito,
    numerar: o.numerar === true,
    ouvir: o.ouvir === true,
    tamanhoLetra: tamanhoDaLetraValido(o.tamanhoLetra) ?? TAMANHO_DA_LETRA.padrao,
    titulo: curto(o.titulo, 120),
    subtitulo: curto(o.subtitulo, 160),
    chamada: curto(o.chamada, 60),
    cor: o.cor as CorDoPdf,
  };
}

// Host permitido para download (Storage público do Supabase). Evita SSRF:
// a rota só baixa PDFs do próprio projeto, nunca de hosts arbitrários.
const SUPABASE_HOST = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).host;
  } catch {
    return "";
  }
})();

// Quantos PDFs baixar simultaneamente. Mantém o paralelismo (rápido) sem
// segurar todos os arquivos na memória ao mesmo tempo — importante com o
// limite de 50 PDFs e/ou arquivos grandes (escaneados).
const DOWNLOAD_CONCURRENCY = 6;

export async function POST(request: NextRequest) {
  // 1. Exige sessão autenticada — a rota fica fora do middleware (matcher
  //    exclui `api/`), então a checagem precisa ser feita aqui.
  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Corpo da requisição inválido." },
      { status: 400 }
    );
  }

  // `itens`: [{ url } | { cifra }] na ordem do repertório. `urls` (só PDFs)
  // continua aceito, para versões antigas do app ainda abertas no navegador.
  const { itens: itensBrutos, urls, opcoes: opcoesBrutas } = body as {
    itens?: unknown;
    urls?: unknown;
    opcoes?: unknown;
  };
  const opcoes = lerOpcoes(opcoesBrutas);
  if (opcoes === "invalidas") {
    return NextResponse.json({ error: "Opções do PDF inválidas." }, { status: 400 });
  }
  const brutos: unknown[] | null = Array.isArray(itensBrutos)
    ? itensBrutos
    : Array.isArray(urls)
      ? urls.map((url) => ({ url }))
      : null;

  if (!brutos || brutos.length === 0) {
    return NextResponse.json(
      { error: "Envie um array 'itens' com pelo menos um PDF ou cifra." },
      { status: 400 }
    );
  }

  // Limite máximo de itens por requisição (o repertório de um tempo inteiro tem mais cantos que o de uma missa).
  const MAX_ITENS = 100;
  if (brutos.length > MAX_ITENS) {
    return NextResponse.json(
      { error: `Máximo de ${MAX_ITENS} cantos por PDF.` },
      { status: 400 }
    );
  }

  // Valida cada item. URLs: strings HTTPS que apontam para o Storage do
  // Supabase deste projeto (allowlist anti-SSRF). Cifras: só texto, com limites.
  const validos: Item[] = [];
  for (const bruto of brutos) {
    const item = (bruto ?? {}) as Record<string, unknown>;
    if ("cifra" in item) {
      const cifra = lerCifra(item.cifra);
      if (!cifra) {
        return NextResponse.json({ error: "Cifra inválida no repertório." }, { status: 400 });
      }
      validos.push({ cifra, dados: lerDados(item, cifra.titulo, cifra.autores ?? null) });
      continue;
    }
    // Só o título: a música sem nada no formato pedido (só no PDF com as opções da folha).
    if (!("url" in item)) {
      const titulo = texto(item.titulo, 300);
      if (!titulo) {
        return NextResponse.json({ error: "Canto sem título no repertório." }, { status: 400 });
      }
      validos.push({ soTitulo: true, dados: lerDados(item, titulo, null) });
      continue;
    }

    const url = item.url;
    if (typeof url !== "string") {
      return NextResponse.json(
        { error: `URL inválida: ${String(url)}` },
        { status: 400 }
      );
    }

    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return NextResponse.json({ error: `URL inválida: ${url}` }, { status: 400 });
    }

    // https sempre; http só no banco local de testes (o Storage do `supabase start` não tem TLS).
    const protocoloOk = parsed.protocol === "https:" || (BANCO_LOCAL && parsed.protocol === "http:");
    if (!protocoloOk || parsed.host !== SUPABASE_HOST) {
      return NextResponse.json(
        { error: `URL não permitida: ${url}` },
        { status: 400 }
      );
    }
    validos.push({ url, dados: lerDados(item, null, null) });
  }

  const total = validos.length;
  const encoder = new TextEncoder();

  // Resposta em streaming (NDJSON): emite eventos de progresso conforme os
  // PDFs são baixados/mesclados e, no fim, o PDF final em base64. A validação
  // acima (auth/body/urls) continua respondendo com status HTTP normais.
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: unknown) =>
        controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));

      try {
        const erros: string[] = [];
        // Mantém cada PDF na sua posição (índice) para preservar a ordem final
        // mesmo baixando em paralelo.
        const buffers: (ArrayBuffer | null)[] = new Array(total).fill(null);
        let baixados = 0;
        send({ type: "progress", fase: "download", baixados, total });

        // Downloads em paralelo com teto de concorrência. Cada worker pega o
        // próximo índice disponível; falhas individuais não abortam o resto.
        // Só os itens de URL são baixados; as cifras digitadas não precisam.
        const aBaixar = validos.flatMap((item, i) => ("url" in item ? [i] : []));
        baixados = total - aBaixar.length;
        if (baixados > 0) send({ type: "progress", fase: "download", baixados, total });
        let cursor = 0;
        const baixarProximos = async (): Promise<void> => {
          for (;;) {
            const proximo = cursor++;
            if (proximo >= aBaixar.length) return;
            const i = aBaixar[proximo];
            const url = (validos[i] as { url: string }).url;
            try {
              const response = await fetch(url);
              if (!response.ok) {
                erros.push(`Falha ao baixar ${url} (HTTP ${response.status})`);
              } else {
                buffers[i] = await response.arrayBuffer();
              }
            } catch (err) {
              const message = err instanceof Error ? err.message : String(err);
              erros.push(`Erro ao baixar ${url}: ${message}`);
            } finally {
              baixados++;
              send({ type: "progress", fase: "download", baixados, total });
            }
          }
        };
        await Promise.all(
          Array.from({ length: Math.min(DOWNLOAD_CONCURRENCY, aBaixar.length) }, () =>
            baixarProximos()
          )
        );

        // Mescla na ordem original dos índices.
        send({ type: "progress", fase: "merge", baixados: total, total });
        const mergedPdf = await PDFDocument.create();
        // O título (o da missa ou do tempo) no lugar do endereço: a aba do "Abrir o PDF" e os leitores o mostram.
        if (opcoes) mergedPdf.setTitle(opcoes.titulo.trim() || "Repertório", { showInWindowTitleBar: true });

        // Com as opções da folha: o repertório inteiro desenhado de uma vez (folheto, celular...).
        if (opcoes) {
          const cantos: CantoDoPdf[] = [];
          for (let i = 0; i < total; i++) {
            const item = validos[i];
            const { momento, titulo, autores, youtube: video, anotacao, formato } = item.dados;
            const base = { momento, titulo, autores, youtube: video, anotacao };
            if ("cifra" in item) {
              const c = item.cifra;
              cantos.push({
                ...base,
                conteudo: {
                  tipo: "texto",
                  modo: c.modo ?? "cifra",
                  chordpro: c.chordpro,
                  tomOriginal: c.tomOriginal ?? null,
                  tom: c.tom ?? null,
                },
              });
            } else if ("url" in item) {
              let fonte: PDFDocument | null = null;
              const bytes = buffers[i];
              if (bytes) {
                try {
                  fonte = await PDFDocument.load(bytes, { ignoreEncryption: true });
                } catch (err) {
                  const message = err instanceof Error ? err.message : String(err);
                  erros.push(`Erro ao processar ${item.url}: ${message}`);
                }
              }
              cantos.push({ ...base, conteudo: { tipo: "pdf", formato, fonte } });
            } else {
              cantos.push({ ...base, conteudo: { tipo: "nada" } });
            }
          }
          await desenharRepertorio(mergedPdf, cantos, opcoes);
        }

        for (let i = 0; i < (opcoes ? 0 : total); i++) {
          const item = validos[i];
          if ("cifra" in item) {
            try {
              await desenharCifra(mergedPdf, item.cifra);
            } catch (err) {
              const message = err instanceof Error ? err.message : String(err);
              erros.push(`Erro ao desenhar a cifra de "${item.cifra.titulo}": ${message}`);
            }
            continue;
          }
          if (!("url" in item)) continue; // só o título: o PDF de antes não o mostra
          const bytes = buffers[i];
          if (!bytes) continue; // download falhou — já registrado em `erros`
          try {
            const sourcePdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
            await anexarComoA4(mergedPdf, sourcePdf);
          } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            erros.push(`Erro ao processar ${item.url}: ${message}`);
          }
        }

        if (mergedPdf.getPageCount() === 0) {
          send({
            type: "error",
            error: "Nenhum PDF pôde ser processado.",
            detalhes: erros,
          });
          controller.close();
          return;
        }

        const mergedBytes = await mergedPdf.save();
        send({
          type: "done",
          pdfBase64: Buffer.from(mergedBytes).toString("base64"),
          avisos: erros,
        });
        controller.close();
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        send({ type: "error", error: `Erro ao gerar PDF: ${message}` });
        controller.close();
      }
    },
  });

  return new NextResponse(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
