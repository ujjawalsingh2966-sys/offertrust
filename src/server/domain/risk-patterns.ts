// Documented pattern lists for the Risk_Analyzer (Requirement 17.3, 17.5, 17.7, 22.4).
// Matched against whitespace-collapsed raw letter text, case-insensitive. Keep this list
// reviewable: each entry is a label (shown as evidence) and a regex.

export type RiskPattern = { label: string; re: RegExp };

// A fee mention is not a request when negated ("no registration fee", "without any deposit").
const NOT_NEGATED = String.raw`(?<!\b(?:no|not|nor|without|zero|never)\s+(?:any\s+)?(?:(?:\w+\s+){0,3}(?:or|and)\s+)?)`;

const p = (label: string, source: string): RiskPattern => ({
  label,
  re: new RegExp(`${NOT_NEGATED}\\b${source}`, "i"),
});

/** Upfront-payment phrases, including Indian-context scam wording (Requirement 17.3). */
export const PAYMENT_REQUEST_PATTERNS: readonly RiskPattern[] = [
  p("registration fee", String.raw`registration\s+(?:fee|charges?|amount)\b`),
  p("security deposit", String.raw`security\s+deposit\b`),
  p("refundable deposit", String.raw`refundable\s+(?:security\s+)?(?:deposit|amount)\b`),
  p("training fee", String.raw`training\s+(?:fee|charges?|cost)\b`),
  p("equipment kit", String.raw`(?:equipment|laptop|uniform|id\s+card|joining|welcome)\s+kit\b`),
  p(
    "processing fee",
    String.raw`(?:processing|onboarding|joining|verification|documentation)\s+(?:fee|charges?)\b`,
  ),
  p(
    "pay before joining",
    String.raw`pay(?:ment)?\s+(?:of\s+)?(?:rs\.?|inr|₹)\s*[\d,]+\s+(?:before|prior\s+to|to\s+confirm)\b`,
  ),
];

/** Pressure-tactic phrases (Requirement 17.7). */
export const URGENCY_PATTERNS: readonly RiskPattern[] = [
  p("within 24 hours", String.raw`within\s+(?:24|48|12|6)\s*(?:hours|hrs)\b`),
  p(
    "offer will be cancelled",
    String.raw`offer\s+(?:will|shall)\s+be\s+(?:cancell?ed|withdrawn|revoked|forfeited)\b`,
  ),
  p(
    "offer will lapse",
    String.raw`offer\s+(?:will|shall)\s+(?:lapse|expire)\s+(?:today|tomorrow|immediately|in\s+\d+\s+hours)\b`,
  ),
  p(
    "accept immediately",
    String.raw`(?:accept|reply|respond|confirm)\s+(?:immediately|right\s+now|today\s+itself)\b`,
  ),
  p("last chance", String.raw`last\s+chance\b`),
  p(
    "limited slots",
    String.raw`(?:only\s+)?(?:few|limited)\s+(?:slots|seats|vacancies)\s+(?:left|remaining|available)\b`,
  ),
  p("act now", String.raw`act\s+now\b`),
];

/** Public email providers (Free_Email_Domain_List, Requirement 17.5). Lower-case. */
export const FREE_EMAIL_DOMAINS: readonly string[] = [
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.in",
  "yahoo.co.in",
  "ymail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "rediffmail.com",
  "aol.com",
  "icloud.com",
  "me.com",
  "proton.me",
  "protonmail.com",
  "mail.com",
  "gmx.com",
];
