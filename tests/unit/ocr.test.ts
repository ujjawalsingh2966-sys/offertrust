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
    const out = await ocrPdfBytes(new Uint8Array([1, 2, 3]));
    expect(out).toBe("Offer Letter from Acme Corp");
  });
});
