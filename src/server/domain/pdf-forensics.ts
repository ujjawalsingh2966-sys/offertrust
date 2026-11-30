// PDF structural & metadata forensics using pdf-lib. Pure over bytes, fails closed to false.
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber } from "pdf-lib";

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const SUSPICIOUS_AUTHORS = new Set(["unknown", "n/a", "none", "anonymous"]);

/** Returns true if creation/modification dates diverge by > 24h or author is suspiciously generic. */
export async function detectMetadataTampering(pdfBytes: Uint8Array): Promise<boolean> {
  try {
    const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true, updateMetadata: false });
    const created = doc.getCreationDate();
    const modified = doc.getModificationDate();
    if (created && modified && modified.getTime() - created.getTime() > ONE_DAY_MS) {
      return true;
    }
    const author = doc.getAuthor()?.trim().toLowerCase();
    if (author && SUSPICIOUS_AUTHORS.has(author)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function isWhiteColorArray(val: unknown): boolean {
  if (!(val instanceof PDFArray) || val.size() !== 3) return false;
  const rgb = [val.get(0), val.get(1), val.get(2)];
  return rgb.every((n) => n instanceof PDFNumber && n.asNumber() >= 0.98);
}

/** Returns true if any page contains white-filled rectangular annotations used to mask text. */
export async function detectWhiteout(pdfBytes: Uint8Array): Promise<boolean> {
  try {
    const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true, updateMetadata: false });
    for (const page of doc.getPages()) {
      const annots = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
      if (!annots) continue;
      for (let i = 0; i < annots.size(); i++) {
        const annot = doc.context.lookupMaybe(annots.get(i), PDFDict);
        if (!annot) continue;
        const subtype = annot.lookupMaybe(PDFName.of("Subtype"), PDFName)?.decodeText();
        if (subtype !== "Square" && subtype !== "FreeText" && subtype !== "Widget") continue;
        if (
          isWhiteColorArray(annot.lookup(PDFName.of("C"))) ||
          isWhiteColorArray(annot.lookup(PDFName.of("IC")))
        ) {
          return true;
        }
      }
    }
    return false;
  } catch {
    return false;
  }
}
