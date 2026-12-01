import { parseIndianRupees } from "./money";

export type PayComponent = {
  amount: number | null;
  annual: number | null;
  period: "MONTHLY" | "ANNUAL" | "MULTI_YEAR" | "ONE_TIME" | "UNKNOWN";
  page: number | null;
  quote: string | null;
};
const amountRe =
  /(?:₹|rs\.?|inr)?\s*\d+(?:,\d+)*(?:\.\d+)?(?:\s*(?:lpa|lakhs?|lacs?|crores?|cr)\b)?/i;
export function reconcileCompensation(pages: string[]) {
  const lines = pages.flatMap((text, i) =>
    text.split(/\r?\n/).map((quote) => ({ page: i + 1, quote: quote.trim().slice(0, 500) })),
  );
  const find = (label: RegExp, kind?: "ONE_TIME" | "EQUITY"): PayComponent => {
    const hit = lines.find((line) => label.test(line.quote));
    if (!hit) return { amount: null, annual: null, period: "UNKNOWN", page: null, quote: null };
    const labelMatch = label.exec(hit.quote)!;
    const tail = hit.quote.slice(labelMatch[0].length + labelMatch.index);
    const amountMatch = amountRe.exec(tail);
    const raw = amountMatch?.[0];
    const percent =
      amountMatch && /^\s*%/.test(tail.slice(amountMatch.index + amountMatch[0].length));
    const negative = /[-−]\s*(?:₹|rs\.?|inr)?\s*\d/i.test(tail);
    const amount = raw && !percent && !negative ? parseIndianRupees(raw) : null;
    const years = /(?:over|vest(?:ing|s)?(?: over)?)\s*(\d+(?:\.\d+)?)\s*years?/i.exec(tail);
    const period =
      kind === "ONE_TIME"
        ? "ONE_TIME"
        : years && kind === "EQUITY"
          ? "MULTI_YEAR"
          : /per\s+month|monthly|\/\s*month|\bp\.?m\.?\b/i.test(tail)
            ? "MONTHLY"
            : /annual|per\s+annum|\/\s*year|\blpa\b|\bp\.?a\.?\b/i.test(hit.quote)
              ? "ANNUAL"
              : "UNKNOWN";
    let annual =
      amount === null
        ? null
        : period === "MONTHLY"
          ? amount * 12
          : period === "ANNUAL"
            ? amount
            : period === "MULTI_YEAR" && Number(years![1]) > 0
              ? Math.round(amount / Number(years![1]))
              : null;
    if (annual !== null && (!Number.isSafeInteger(annual) || annual > 2_147_483_647)) annual = null;
    return { amount, annual, period, page: hit.page, quote: hit.quote };
  };
  const total = find(
    /\b(?:total\s+ctc|annual\s+(?:ctc|compensation|package)|^ctc|cost to company)\b/i,
  );
  const fixed = find(/\bfixed(?:\s+(?:pay|salary|compensation))?\b/i);
  const variable = find(/\bvariable(?:\s+(?:pay|compensation))?\b/i);
  const equity = find(/\b(?:equity(?:\s+grant)?|rsu(?:s|\s+grant)?)\b/i, "EQUITY");
  const joiningBonus = find(/\b(?:joining|sign[ -]?on)\s+bonus\b/i, "ONE_TIME");
  const complete =
    fixed.annual !== null &&
    variable.annual !== null &&
    (equity.quote === null || equity.annual !== null);
  const recurringAnnual = complete ? fixed.annual! + variable.annual! + (equity.annual ?? 0) : null;
  const difference =
    total.annual !== null && recurringAnnual !== null ? total.annual - recurringAnnual : null;
  const notes = [
    "Joining bonus is one-time and excluded from recurring annual compensation.",
    "Unknown pay periods remain unknown; this report cannot establish authenticity.",
  ];
  if (difference !== null && Math.abs(difference) > Math.max(1, total.annual! * 0.01))
    notes.push(
      "Stated annual CTC and recurring components differ; ask the issuer to clarify inclusions.",
    );
  return { total, fixed, variable, equity, joiningBonus, recurringAnnual, difference, notes };
}
