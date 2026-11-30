import { PDFArray, PDFDocument, PDFName, PDFNumber } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { detectMetadataTampering, detectWhiteout } from "../../src/server/domain/pdf-forensics";

describe("pdf-forensics", () => {
  it("returns false for a clean pdf-lib document", async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    const bytes = await doc.save();
    expect(await detectMetadataTampering(bytes)).toBe(false);
    expect(await detectWhiteout(bytes)).toBe(false);
  });

  it("detects metadata tampering when modDate > createDate by > 24h or author is Unknown", async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    doc.setCreationDate(new Date("2026-01-01T00:00:00Z"));
    doc.setModificationDate(new Date("2026-01-03T00:00:00Z"));
    expect(await detectMetadataTampering(await doc.save())).toBe(true);

    const doc2 = await PDFDocument.create();
    doc2.addPage();
    doc2.setAuthor("Unknown");
    expect(await detectMetadataTampering(await doc2.save())).toBe(true);
  });

  it("detects white-filled Square annotations", async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage();
    const white = PDFArray.withContext(doc.context);
    white.push(PDFNumber.of(1));
    white.push(PDFNumber.of(1));
    white.push(PDFNumber.of(1));

    const annot = doc.context.obj({
      Type: "Annot",
      Subtype: "Square",
      Rect: [10, 10, 100, 30],
      IC: white,
    });
    const ref = doc.context.register(annot);
    page.node.set(PDFName.of("Annots"), doc.context.obj([ref]));

    expect(await detectWhiteout(await doc.save())).toBe(true);
  });

  it("fails closed to false on corrupt bytes", async () => {
    const bad = new Uint8Array([0, 1, 2, 3]);
    expect(await detectMetadataTampering(bad)).toBe(false);
    expect(await detectWhiteout(bad)).toBe(false);
  });
});
