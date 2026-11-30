// Deterministic Rule_Extractor (Requirements 21.1-21.2). Pure: letter text in, fields out; null when a field is not found.
import { parseIndianRupees } from "./money";
import { OFFER_CODE_PATTERN } from "./offer-code";
import type { RiskExtraction } from "./risk-signals";

export type RuleExtraction = RiskExtraction & {
  companyName: string | null;
  issuerEmails: string[];
  roleTitle: string | null;
  ctc: number | null;
  fixed: number | null;
  variable: number | null;
  joiningDate: string | null;
  candidateName: string | null;
  offerCode: string | null;
};

const OFFER_CODE_RE = new RegExp(`\\b${OFFER_CODE_PATTERN.source.slice(1, -1)}\\b`, "i");
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi;
const LEGAL = String.raw`(?:Private Limited|Pvt\.?\s*Ltd\.?|Limited|Ltd\.?|LLP|Inc\.?)`;

// Amount: optional ₹/Rs./INR, Indian or plain digits, optional lakh/LPA/crore unit.
const AMOUNT = String.raw`((?:₹|rs\.?|inr)?\s*\d+(?:,\d+)*(?:\.\d+)?(?:\s*(?:lpa|lakhs?|lacs?|crores?|cr)\b)?)`;
const GAP = String.raw`[^\d\n]{0,40}?`;
const MIN_AMOUNT = 1000; // skips "up to 20%" style numbers after a label

const clean = (s: string | undefined): string | null => {
  const v = s?.trim().replace(/[\s.,;:]+$/, "");
  return v ? v : null;
};

const labelled = (text: string, labels: string): string | null =>
  clean(new RegExp(String.raw`^[ \t]*(?:${labels})[ \t]*[:\-][ \t]*(.+)$`, "im").exec(text)?.[1]);

function amountAfter(text: string, label: string): number | null {
  for (const m of text.matchAll(new RegExp(String.raw`\b(?:${label})\b${GAP}${AMOUNT}`, "gi"))) {
    const v = parseIndianRupees(m[1]);
    if (v !== null && v >= MIN_AMOUNT) return v;
  }
  return null;
}

const MONTH = String.raw`(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?`;
const DATE = String.raw`(\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}(?:st|nd|rd|th)?\s+${MONTH},?\s+\d{4}|${MONTH}\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4})`;

export function extractByRules(rawText: string): RuleExtraction {
  const text = rawText.replace(/\r\n?/g, "\n");

  const companyName =
    labelled(text, "company(?: name)?|organi[sz]ation|employer") ??
    clean(
      new RegExp(String.raw`^[ \t]*([A-Z][^\n]{1,80}?\b${LEGAL})[ \t]*$`, "m").exec(text)?.[1],
    ) ??
    clean(
      new RegExp(String.raw`\b(?:at|with|join)\s+([A-Z][\w&'-]*(?: [\w&'-]+){0,6}? ${LEGAL})`).exec(
        text,
      )?.[1],
    );

  const roleTitle =
    labelled(text, "designation|job title|role|position|post") ??
    clean(
      /\b(?:[Pp]osition|[Rr]ole|[Pp]ost) of (?:an? |the )?([A-Z][^\n,.;]*?)(?= (?:at|in|with|for|on|from)\b|[,.;\n]|$)/.exec(
        text,
      )?.[1],
    );

  const dear = clean(/^[ \t]*Dear[ \t]+(?:(?:Mr|Ms|Mrs|Dr)\.?[ \t]+)?([^\n,:]+)/im.exec(text)?.[1]);
  const candidateName =
    labelled(text, "candidate(?: name)?|name") ??
    (dear?.toLowerCase() === "candidate" ? null : dear);

  const joiningDate = clean(
    new RegExp(
      String.raw`(?:date of joining|joining date|date of commencement|start date|report(?:ing)? date|join(?:ing)? on)\b[^\d\n]{0,25}?${DATE}`,
      "i",
    ).exec(text)?.[1],
  );

  const issuerEmails = [...new Set((text.match(EMAIL_RE) ?? []).map((e) => e.toLowerCase()))];
  const offerCode = OFFER_CODE_RE.exec(text)?.[0].toUpperCase() ?? null;

  return {
    companyName,
    issuerEmails,
    roleTitle,
    ctc: amountAfter(text, "total ctc|ctc|cost to company|annual (?:compensation|package)"),
    fixed: amountAfter(text, "fixed(?: (?:pay|salary|component|compensation))?"),
    variable: amountAfter(text, "variable(?: (?:pay|component|compensation))?"),
    joiningDate,
    candidateName,
    offerCode,
  };
}
