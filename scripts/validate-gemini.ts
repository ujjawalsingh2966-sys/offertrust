// Explicit operator-only provider probe with a generated fictional PDF. No DB or live user data.
import { PDFDocument, StandardFonts } from "pdf-lib";
import {
  extractWithGemini,
  DEFAULT_GEMINI_MODEL,
} from "../src/server/integrations/gemini-extractor";
const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.log(
    JSON.stringify({ passed: false, reason: "GEMINI_API_KEY not available to this process" }),
  );
  process.exit(1);
}
const pdf = await PDFDocument.create();
const font = await pdf.embedFont(StandardFonts.Helvetica);
const page = pdf.addPage();
[
  "FICTIONAL PROVIDER VALIDATION - NOT AN EMPLOYMENT OFFER",
  "Company: Sample Labs",
  "Role: Engineer",
  "Annual CTC: INR 1200000",
  "Fixed pay: INR 1000000 per annum",
  "Variable pay: INR 200000 per annum",
  "Joining date: 2028-01-15",
  "Issuer email: hr@sample.example",
].forEach((line, i) => page.drawText(line, { x: 30, y: 760 - i * 30, size: 10, font }));
let failure: string | null = null;
const result = await extractWithGemini(await pdf.save(), {
  apiKey,
  model: process.env.GEMINI_MODEL,
  onFailure: (reason) => {
    failure = reason;
  },
});
const passed = result?.extraction.ctc === 1200000 && result.extraction.roleTitle === "Engineer";
console.log(
  JSON.stringify({
    passed,
    model: process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
    failure,
    source: result?.method ?? "RULES_FALLBACK",
  }),
);
if (!passed) process.exitCode = 1;
