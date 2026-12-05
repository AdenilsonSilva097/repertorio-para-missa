/**
 * O PDF de uma música (a cifra no tom escolhido ou só a letra), feito no próprio aparelho, sem o servidor: o
 * "Compartilhar" da tela da cifra. O desenho é o do "Uma por folha" do repertório (lib/cifra-pdf.ts: A4, 12 pt e,
 * sem caber, duas colunas).
 *
 * Só se carrega no toque (`import()` na tela): a pdf-lib (uns 200 KB) não pesa em quem só lê a cifra.
 */
import { PDFDocument } from "pdf-lib";
import { desenharCifra, type CifraParaPdf } from "./cifra-pdf";

export async function pdfDaCifra(cifra: Omit<CifraParaPdf, "colunas">): Promise<Blob> {
  const pdf = await PDFDocument.create();
  // O título no lugar do nome do arquivo, nos leitores de PDF.
  pdf.setTitle(cifra.titulo, { showInWindowTitleBar: true });
  await desenharCifra(pdf, { ...cifra, colunas: true });
  // O save() devolve um ArrayBuffer comum (o tipo da pdf-lib diz "ArrayBufferLike", que o Blob não aceita).
  const bytes = (await pdf.save()) as Uint8Array<ArrayBuffer>;
  return new Blob([bytes], { type: "application/pdf" });
}
