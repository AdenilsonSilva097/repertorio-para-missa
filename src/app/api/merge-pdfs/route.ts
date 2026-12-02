import { NextRequest, NextResponse } from "next/server";
import { PDFDocument, PageSizes, PDFEmbeddedPage } from "pdf-lib";
import { createSupabaseServer } from "@/lib/supabase-server";
import { desenharCifra, type CifraParaPdf } from "@/lib/cifra-pdf";
import { BANCO_LOCAL } from "@/lib/banco-local";

// Um item já validado: PDF a baixar (allowlist) ou cifra digitada a desenhar.
type Item = { url: string } | { cifra: CifraParaPdf };

const MAX_CHORDPRO = 50_000;
const TOM = /^[A-G][#b]?m?$/;

// Valida a cifra digitada que veio do navegador (só texto: não há download).
function lerCifra(valor: unknown): CifraParaPdf | null {
  if (!valor || typeof valor !== "object") return null;
  const { titulo, autores, chordpro, tomOriginal, tom } = valor as Record<string, unknown>;
  const textoOpcional = (v: unknown, max: number) =>
    v == null || (typeof v === "string" && v.length <= max);
  const tomOpcional = (v: unknown) => v == null || v === "" || (typeof v === "string" && TOM.test(v));
  if (typeof titulo !== "string" || !titulo.trim() || titulo.length > 300) return null;
  if (typeof chordpro !== "string" || !chordpro.trim() || chordpro.length > MAX_CHORDPRO) return null;
  if (!textoOpcional(autores, 500) || !tomOpcional(tomOriginal) || !tomOpcional(tom)) return null;
  return {
    titulo,
    autores: (autores as string | null | undefined) ?? null,
    chordpro,
    tomOriginal: (tomOriginal as string | null | undefined) || null,
    tom: (tom as string | null | undefined) || null,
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

const [A4_WIDTH, A4_HEIGHT] = PageSizes.A4;

// Desenha uma página já embutida, escalada e centralizada para caber em A4.
function desenharA4(mergedPdf: PDFDocument, embeddedPage: PDFEmbeddedPage) {
  const { width: srcW, height: srcH } = embeddedPage.size();
  const newPage = mergedPdf.addPage([A4_WIDTH, A4_HEIGHT]);

  const scale = Math.min(A4_WIDTH / srcW, A4_HEIGHT / srcH);
  const scaledW = srcW * scale;
  const scaledH = srcH * scale;

  newPage.drawPage(embeddedPage, {
    x: (A4_WIDTH - scaledW) / 2,
    y: (A4_HEIGHT - scaledH) / 2,
    width: scaledW,
    height: scaledH,
  });
}

// Acrescenta todas as páginas de um PDF de origem ao merged, normalizadas A4.
// Tenta embutir o documento inteiro de uma só vez (mais rápido); se isso
// falhar (ex.: página problemática), cai no caminho página-a-página com o
// mesmo fallback de copyPages de antes — preservando a resiliência original.
async function anexarComoA4(mergedPdf: PDFDocument, sourcePdf: PDFDocument) {
  const sourcePages = sourcePdf.getPages();

  let embeddedPages: PDFEmbeddedPage[] | null = null;
  try {
    embeddedPages = await mergedPdf.embedPages(sourcePages);
  } catch {
    embeddedPages = null;
  }

  if (embeddedPages) {
    for (const embeddedPage of embeddedPages) {
      desenharA4(mergedPdf, embeddedPage);
    }
    return;
  }

  // Fallback página a página (comportamento original).
  for (const idx of sourcePdf.getPageIndices()) {
    try {
      const [embeddedPage] = await mergedPdf.embedPages([sourcePages[idx]]);
      desenharA4(mergedPdf, embeddedPage);
    } catch {
      const [copiedPage] = await mergedPdf.copyPages(sourcePdf, [idx]);
      const { width: srcW, height: srcH } = copiedPage.getSize();

      if (Math.abs(srcW - A4_WIDTH) > 1 || Math.abs(srcH - A4_HEIGHT) > 1) {
        const scale = Math.min(A4_WIDTH / srcW, A4_HEIGHT / srcH);
        copiedPage.setSize(A4_WIDTH, A4_HEIGHT);
        copiedPage.scaleContent(scale, scale);
        copiedPage.translateContent(
          (A4_WIDTH - srcW * scale) / 2,
          (A4_HEIGHT - srcH * scale) / 2
        );
      }

      mergedPdf.addPage(copiedPage);
    }
  }
}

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
  const { itens: itensBrutos, urls } = body as { itens?: unknown; urls?: unknown };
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

  // Limite máximo de itens por requisição
  const MAX_PDFS = 50;
  if (brutos.length > MAX_PDFS) {
    return NextResponse.json(
      { error: `Máximo de ${MAX_PDFS} PDFs por requisição.` },
      { status: 400 }
    );
  }

  // Valida cada item. URLs: strings HTTPS que apontam para o Storage do
  // Supabase deste projeto (allowlist anti-SSRF). Cifras: só texto, com limites.
  const validos: Item[] = [];
  for (const bruto of brutos) {
    const item = (bruto ?? {}) as { url?: unknown; cifra?: unknown };
    if ("cifra" in item) {
      const cifra = lerCifra(item.cifra);
      if (!cifra) {
        return NextResponse.json({ error: "Cifra inválida no repertório." }, { status: 400 });
      }
      validos.push({ cifra });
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
    validos.push({ url });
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

        for (let i = 0; i < total; i++) {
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
