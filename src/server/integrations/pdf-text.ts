// PDF text extraction for uploaded offer letters (Requirement 15, 20). Server-only.
import { getDocumentProxy } from "unpdf";

export const PDF_MAX_BYTES = 4 * 1024 * 1024;
export const PDF_MAX_PAGES = 5;

/** Message is generic on purpose: parser internals never reach the client (Requirement 47). */
export class PdfTextError extends Error {
  constructor() {
    super("The file could not be read as a PDF.");
    this.name = "PdfTextError";
  }
}

const hasPdfMagic = (b: Uint8Array): boolean =>
  b.length >= 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46; // "%PDF"

/** Text of the first `maxPages` pages, joined by newlines. Throws PdfTextError for non-PDF, oversized or unparsable input. */
export async function extractPdfPages(
  bytes: Uint8Array,
  maxPages = PDF_MAX_PAGES,
): Promise<string[]> {
  if (bytes.length > PDF_MAX_BYTES || !hasPdfMagic(bytes)) throw new PdfTextError();
  try {
    // unpdf transfers the buffer to its worker, so hand it a copy.
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    try {
      if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > PDF_MAX_PAGES)
        throw new PdfTextError();
      const pages: string[] = [];
      for (let n = 1; n <= Math.min(pdf.numPages, maxPages); n++) {
        const page = await pdf.getPage(n);
        const content = await page.getTextContent();
        pages.push(
          content.items
            .map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : " ") : ""))
            .join(" ")
            .slice(0, 100_000),
        );
        page.cleanup();
      }
      return pages;
    } finally {
      await pdf.loadingTask.destroy();
    }
  } catch {
    throw new PdfTextError();
  }
}

export async function extractPdfText(bytes: Uint8Array, maxPages = PDF_MAX_PAGES): Promise<string> {
  return (await extractPdfPages(bytes, maxPages)).join("\n");
}
