import { PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";
import {
  PDF_MAX_BYTES,
  PdfTextError,
  extractPdfText,
} from "../../src/server/integrations/pdf-text";

async function buildPdf(pages: string[][]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const lines of pages) {
    const page = doc.addPage();
    lines.forEach((line, i) => page.drawText(line, { x: 50, y: 750 - i * 20, size: 12, font }));
  }
  return doc.save();
}

describe("extractPdfText", () => {
  it("round-trips text and keeps lines separate", async () => {
    const bytes = await buildPdf([["Designation: Software Engineer", "CTC: Rs. 1250000"]]);
    const text = await extractPdfText(bytes);
    expect(text).toContain("Designation: Software Engineer");
    expect(text).toContain("CTC: Rs. 1250000");
    expect(text).toMatch(/Engineer\s*\n\s*CTC/);
  });

  it("reads only the first 5 pages", async () => {
    const bytes = await buildPdf(Array.from({ length: 7 }, (_, i) => [`PageMarker${i + 1}`]));
    const text = await extractPdfText(bytes);
    expect(text).toContain("PageMarker5");
    expect(text).not.toContain("PageMarker6");
  });

  it("rejects non-PDF bytes and oversized files with a generic error", async () => {
    await expect(extractPdfText(new TextEncoder().encode("<html>hi</html>"))).rejects.toThrow(
      PdfTextError,
    );
    await expect(extractPdfText(new Uint8Array(PDF_MAX_BYTES + 1))).rejects.toThrow(PdfTextError);
  });

  it("gives a generic error for a corrupt PDF", async () => {
    const bad = new TextEncoder().encode("%PDF-1.7\nnot really a pdf");
    await expect(extractPdfText(bad)).rejects.toThrow("The file could not be read as a PDF.");
  });
});
