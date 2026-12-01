// Bounded server-side PDF rasterization followed by Tesseract image recognition.
import { tmpdir } from "node:os";
import { createWorker } from "tesseract.js";
import { getDocumentProxy, renderPageAsImage } from "unpdf";
import { PDF_MAX_BYTES, PDF_MAX_PAGES } from "./pdf-text";
let active = 0;
export async function ocrPdfBytes(pdfBytes: Uint8Array): Promise<string> {
  if (
    active >= 2 ||
    pdfBytes.length > PDF_MAX_BYTES ||
    Buffer.from(pdfBytes.subarray(0, 5)).toString() !== "%PDF-"
  )
    return "";
  active++;
  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>> | null = null;
  let expired = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const work = async () => {
    try {
      pdf = await getDocumentProxy(new Uint8Array(pdfBytes));
      if (expired || pdf.numPages > PDF_MAX_PAGES) return "";
      worker = await createWorker("eng", undefined, { cachePath: tmpdir() });
      if (expired) {
        await worker.terminate();
        return "";
      }
      const text: string[] = [];
      for (let n = 1; n <= pdf.numPages && !expired; n++) {
        const page = await pdf.getPage(n);
        const viewport = page.getViewport({ scale: 1.5 });
        if (viewport.width * viewport.height > 4_000_000) return "";
        const image = await renderPageAsImage(pdf, n, {
          scale: 1.5,
          canvasImport: () => import("@napi-rs/canvas"),
        });
        if (expired) return "";
        const result = await worker.recognize(Buffer.from(image));
        text.push(result.data.text.slice(0, 100_000));
      }
      return text.join("\n").trim();
    } finally {
      if (worker) await worker.terminate().catch(() => {});
      if (pdf) await pdf.loadingTask.destroy().catch(() => {});
      active--;
    }
  };
  try {
    return await Promise.race([
      work(),
      new Promise<string>((resolve) => {
        timer = setTimeout(() => {
          expired = true;
          // Interrupt recognition; late worker initialization also observes expired.
          const current = worker as Awaited<ReturnType<typeof createWorker>> | null;
          if (current) void current.terminate().catch(() => {});
          resolve("");
        }, 20_000);
      }),
    ]);
  } catch {
    return "";
  } finally {
    expired = true;
    clearTimeout(timer);
  }
}
