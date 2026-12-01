import { createHash } from "node:crypto";
import type { RuleExtraction } from "./rule-extractor";
import { reconcileCompensation } from "./compensation-report";
export type ExtractionProvenance = {
  method: "AI" | "RULES" | "NOT_NEEDED";
  model: string | null;
  cacheHit: boolean;
  failure: "NOT_CONFIGURED" | "TIMEOUT" | "INVALID_OUTPUT" | "PROVIDER_ERROR" | null;
};
export type TextIdentity = { digest: string; shingles: string[] };
export function textIdentity(text: string): TextIdentity {
  const normalized = text
    .slice(0, 100_000)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  const words = normalized.split(/\s+/).slice(0, 10_000);
  const hash = (s: string) => createHash("sha256").update(s).digest("hex");
  const shingles = new Set<string>();
  for (let i = 0; i + 4 <= words.length && shingles.size < 512; i++)
    shingles.add(hash(words.slice(i, i + 4).join(" ")).slice(0, 24));
  return { digest: hash(normalized), shingles: [...shingles] };
}
export function similarity(a: TextIdentity, b: TextIdentity): number {
  // Short/common lines are not useful near-duplicate evidence.
  if (a.shingles.length < 8 || b.shingles.length < 8) return 0;
  const other = new Set(b.shingles);
  const intersection = a.shingles.filter((s) => other.has(s)).length;
  return intersection / (a.shingles.length + other.size - intersection);
}
export function buildDocumentAnalysis(
  pages: string[],
  fields: RuleExtraction,
  source: "PDF_TEXT" | "OCR",
  provenance: ExtractionProvenance = {
    method: "RULES",
    model: null,
    cacheHit: false,
    failure: null,
  },
) {
  const evidence = (
    ["companyName", "roleTitle", "ctc", "fixed", "variable", "joiningDate"] as const
  ).map((field) => {
    const value = fields[field];
    let match: { page: number | null; quote: string | null } = { page: null, quote: null };
    if (value !== null) {
      for (let p = 0; p < pages.length && !match.quote; p++) {
        const quote = pages[p]
          .split(/\r?\n/)
          .find(
            (line) => typeof value === "string" && line.toLowerCase().includes(value.toLowerCase()),
          );
        if (quote)
          match = {
            page: source === "PDF_TEXT" ? p + 1 : null,
            quote: quote
              .trim()
              .slice(
                Math.max(0, quote.trim().toLowerCase().indexOf(String(value).toLowerCase()) - 80),
                Math.max(0, quote.trim().toLowerCase().indexOf(String(value).toLowerCase()) - 80) +
                  500,
              ),
          };
      }
    }
    return { field, value, ...match, located: match.quote !== null };
  });
  const compensation = reconcileCompensation(pages);
  for (const item of evidence) {
    if (item.field !== "ctc" && item.field !== "fixed" && item.field !== "variable") continue;
    const pay = compensation[item.field === "ctc" ? "total" : item.field];
    // Match only actual amounts; a label near an invented AI value is not evidence.
    if (item.value !== null && (pay.amount === item.value || pay.annual === item.value)) {
      item.quote = pay.quote;
      item.page = source === "PDF_TEXT" ? pay.page : null;
      item.located = pay.quote !== null;
    }
  }
  return {
    version: 1 as const,
    provenance,
    issuerComparison: {
      status: "NOT_COMPARED" as
        "NOT_COMPARED" | "NO_REFERENCE" | "UNAVAILABLE" | "REGISTERED_RECORD",
      differences: [] as Array<{
        field: string;
        registered: string | number | null;
        submitted: string | number | null;
      }>,
    },
    source,
    evidence,
    compensation,
    identity: textIdentity(pages.join("\n")),
    nearDuplicate: false,
    scope: "candidate_history" as const,
  };
}
export type DocumentAnalysis = ReturnType<typeof buildDocumentAnalysis>;
