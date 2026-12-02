// Cria no Storage do banco local de testes os PDFs que o seed (supabase/seed.sql) cita.
//
//   node supabase/teste/enviar-pdfs.mjs
//
// Lê as músicas com cifra/partitura em PDF e, para cada endereço, gera um PDF com o título da música
// e o envia ao bucket. O tamanho vem do nome do arquivo, para testar a normalização para A4 do merge:
// "-carta" = Carta, "-paisagem" = A4 deitado, "-2paginas" = duas páginas; os demais, A4. O arquivo
// com "nao-existe" no nome fica de fora de propósito (testa o erro do PDF unificado).
//
// Só para o Supabase local (`supabase start`): a chave padrão é a de serviço de demonstração que
// todo Supabase local usa; para outra, passe SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.
import { PDFDocument, StandardFonts, rgb, PageSizes } from "pdf-lib";

const API = process.env.SUPABASE_URL ?? "http://127.0.0.1:55421";
const CHAVE =
  process.env.SUPABASE_SERVICE_ROLE_KEY ??
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";

const { hostname } = new URL(API);
if (hostname !== "127.0.0.1" && hostname !== "localhost") {
  console.error(`Só para o Supabase local; ${API} não é local.`);
  process.exit(1);
}

const cabecalhos = { apikey: CHAVE, Authorization: `Bearer ${CHAVE}` };
const PUBLICO = `${API}/storage/v1/object/public/`;

const resposta = await fetch(
  `${API}/rest/v1/musicas?select=titulo,cifra_pdf_url,partitura_pdf_url&or=(cifra_pdf_url.not.is.null,partitura_pdf_url.not.is.null)`,
  { headers: cabecalhos },
);
if (!resposta.ok) throw new Error(`Músicas: ${resposta.status} ${await resposta.text()}`);
const musicas = await resposta.json();

async function gerarPdf(titulo, tipo, arquivo) {
  const doc = await PDFDocument.create();
  const fonte = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);
  const tamanho = arquivo.includes("-carta")
    ? PageSizes.Letter
    : arquivo.includes("-paisagem")
      ? [PageSizes.A4[1], PageSizes.A4[0]]
      : PageSizes.A4;
  const paginas = arquivo.includes("-2paginas") ? 2 : 1;
  const formato = arquivo.includes("-carta") ? "Carta" : arquivo.includes("-paisagem") ? "A4 deitado" : "A4";

  for (let p = 1; p <= paginas; p++) {
    const pagina = doc.addPage(tamanho);
    const { width, height } = pagina.getSize();
    // Moldura: mostra se o merge encolheu/centralizou a página ao passar para A4.
    pagina.drawRectangle({
      x: 20, y: 20, width: width - 40, height: height - 40,
      borderColor: tipo === "cifra" ? rgb(0.15, 0.35, 0.75) : rgb(0.6, 0.2, 0.2), borderWidth: 2,
    });
    pagina.drawText(titulo, { x: 50, y: height - 80, size: 20, font: negrito, maxWidth: width - 100 });
    pagina.drawText(
      `${tipo === "cifra" ? "Cifra" : "Partitura"} em PDF (arquivo de teste) · ${formato} · página ${p} de ${paginas}`,
      { x: 50, y: height - 105, size: 10, font: fonte, color: rgb(0.4, 0.4, 0.4) },
    );
    let y = height - 160;
    if (tipo === "partitura") {
      // Pautas de cinco linhas.
      while (y > 80) {
        for (let l = 0; l < 5; l++)
          pagina.drawLine({ start: { x: 50, y: y - l * 7 }, end: { x: width - 50, y: y - l * 7 }, thickness: 0.7 });
        y -= 75;
      }
    } else {
      const acordes = ["C", "G", "Am", "F", "Dm", "G7", "Em", "A7"];
      for (let i = 0; y > 80; i++, y -= 44) {
        pagina.drawText(`${acordes[i % 8]}            ${acordes[(i + 3) % 8]}            ${acordes[(i + 5) % 8]}`, {
          x: 50, y, size: 12, font: negrito, color: rgb(0.15, 0.35, 0.75),
        });
        pagina.drawText(`Linha ${i + 1} da letra de "${titulo}"`, { x: 50, y: y - 16, size: 12, font: fonte, maxWidth: width - 100 });
      }
    }
  }
  return doc.save();
}

let enviados = 0;
for (const m of musicas) {
  for (const [tipo, url] of [["cifra", m.cifra_pdf_url], ["partitura", m.partitura_pdf_url]]) {
    if (!url) continue;
    if (!url.startsWith(PUBLICO)) {
      console.warn(`Fora do Storage local, ignorado: ${url}`);
      continue;
    }
    const caminho = url.slice(PUBLICO.length); // "cifras/teste/x.pdf"
    if (caminho.includes("nao-existe")) {
      console.log(`(de propósito, sem arquivo) ${caminho}`);
      continue;
    }
    const pdf = await gerarPdf(m.titulo, tipo, caminho);
    const envio = await fetch(`${API}/storage/v1/object/${caminho}`, {
      method: "POST",
      headers: { ...cabecalhos, "Content-Type": "application/pdf", "x-upsert": "true" },
      body: pdf,
    });
    if (!envio.ok) throw new Error(`${caminho}: ${envio.status} ${await envio.text()}`);
    console.log(`ok ${caminho}`);
    enviados++;
  }
}
console.log(`${enviados} PDFs enviados.`);
