// Official offer letter PDF (Requirements 9-10, 21.3-21.4). Pure and deterministic: same input, same bytes.
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { formatIndianRupees } from "../domain/money";

export type LetterInput = {
  offerCode: string;
  organizationName: string;
  organizationDomain: string;
  hrName: string;
  hrEmail: string;
  candidateName: string;
  candidateEmail: string;
  roleTitle: string;
  ctcTotal: number;
  ctcFixed: number;
  ctcVariable: number;
  joiningDate: string; // ISO YYYY-MM-DD
  validUntil: string; // ISO YYYY-MM-DD
  workLocation?: string;
  issueDate: string; // ISO YYYY-MM-DD
  verifyUrl: string;
  notice?: string; // extra paragraph; used only by the sample scam letter
};

const PAGE = { w: 595, h: 842 };
const MARGIN = 56;
const MAX_W = PAGE.w - 2 * MARGIN;

// Standard fonts cannot draw "₹" (or anything outside Latin-1), so print "Rs. " and replace the rest.
const rs = (n: number) => formatIndianRupees(n).replace("₹", "Rs. ");
const safe = (s: string) => s.replace(/[^\x20-\x7e\xa0-\xff]/g, "?");

// Greedy word wrap; a single word wider than the line is split by character.
function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  const fits = (s: string) => font.widthOfTextAtSize(s, size) <= width;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (fits(next)) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const ch of word) {
      if (line && !fits(line + ch)) {
        lines.push(line);
        line = "";
      }
      line += ch;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

export async function generateOfficialLetter(input: LetterInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create({ updateMetadata: false });
  const date = new Date(`${input.issueDate}T00:00:00Z`);
  doc.setCreationDate(date);
  doc.setModificationDate(date);
  doc.setProducer("OfferTrust");
  doc.setCreator("OfferTrust");
  doc.setTitle(safe(`Offer Letter ${input.offerCode}`));

  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  let page = doc.addPage([PAGE.w, PAGE.h]);
  let y = PAGE.h - MARGIN;

  const line = (text: string, o: { size?: number; bold?: boolean; gap?: number } = {}) => {
    const size = o.size ?? 10.5;
    const font = o.bold ? bold : regular;
    for (const l of wrap(safe(text), font, size, MAX_W)) {
      if (y < MARGIN) {
        page = doc.addPage([PAGE.w, PAGE.h]);
        y = PAGE.h - MARGIN;
      }
      page.drawText(l, { x: MARGIN, y, size, font, color: rgb(0.1, 0.1, 0.1) });
      y -= size * 1.5;
    }
    y -= o.gap ?? 0;
  };
  const rule = () => {
    page.drawLine({
      start: { x: MARGIN, y },
      end: { x: PAGE.w - MARGIN, y },
      thickness: 0.8,
      color: rgb(0.6, 0.6, 0.6),
    });
    y -= 16;
  };

  // Letterhead
  line(input.organizationName, { size: 18, bold: true });
  line(`${input.organizationDomain}  |  HR: ${input.hrName}, ${input.hrEmail}`, { size: 9 });
  rule();

  line(`Offer Code: ${input.offerCode}`, { bold: true });
  line(`Date of Issue: ${input.issueDate}`, { gap: 10 });
  line(`Company: ${input.organizationName}`);
  line(`Designation: ${input.roleTitle}`);
  if (input.workLocation) line(`Work Location: ${input.workLocation}`);
  line("", { gap: 4 });

  line(`Dear ${input.candidateName},`, { gap: 6 });
  line(
    `We are pleased to offer you employment with ${input.organizationName} on the terms below. This letter is addressed to ${input.candidateEmail}.`,
    { gap: 10 },
  );

  line("Compensation (per annum)", { bold: true, size: 12, gap: 2 });
  line(`Fixed: ${rs(input.ctcFixed)}`);
  line(`Variable: ${rs(input.ctcVariable)}`);
  line(`Total CTC: ${rs(input.ctcTotal)} per annum`, { bold: true, gap: 10 });

  line(`Date of Joining: ${input.joiningDate}`);
  line(`Offer valid until: ${input.validUntil}`, { gap: 14 });

  line(
    "This offer is subject to the verification of your documents. Please confirm it before the validity date.",
    { gap: 14 },
  );
  if (input.notice) line(input.notice, { gap: 14 });
  line(`Sincerely, ${input.hrName}`, { gap: 14 });

  rule();
  line(`Verify at: ${input.verifyUrl}`, { size: 9 });
  line(`Offer Code: ${input.offerCode}`, { size: 9 });

  return doc.save({ useObjectStreams: false, addDefaultPage: false });
}
