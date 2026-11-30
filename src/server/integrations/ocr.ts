// OCR fallback for image-only PDFs via Tesseract.js. Server-only.
import { createWorker } from "tesseract.js";

/**
 * Attempts OCR on raw document bytes when PDF text extraction yields < 50 chars.
 * shortcut: passes raw bytes to Tesseract.js and returns empty string if the container
 * cannot be decoded directly; upgrade with a PDF-to-PNG rasterizer for multi-page scans.
 */
export async function ocrPdfBytes(pdfBytes: Uint8Array): Promise<string> {
  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
  try {
    worker = await createWorker("eng");
    const {
      data: { text },
    } = await worker.recognize(Buffer.from(pdfBytes));
    return text.trim();
  } catch {
    return "";
  } finally {
    if (worker) await worker.terminate().catch(() => {});
  }
}
