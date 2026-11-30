import { PDFDocument } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";

vi.mock("tesseract.js", () => ({
  createWorker: vi.fn(async () => ({
    recognize: vi.fn(async () => ({ data: { text: "  Offer Letter from Acme Corp  " } })),
    terminate: vi.fn(async () => {}),
  })),
}));

import { ocrPdfBytes } from "../../src/server/integrations/ocr";

describe("ocrPdfBytes", () => {
  it("returns trimmed OCR text from worker", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const out = await ocrPdfBytes(await pdf.save());
    expect(out).toBe("Offer Letter from Acme Corp");
  });
});
