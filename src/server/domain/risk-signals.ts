// Deterministic Risk_Analyzer (Requirements 17, 22.4). Pure: no I/O, no clock, no randomness.
import { PAYMENT_REQUEST_PATTERNS, URGENCY_PATTERNS, type RiskPattern } from "./risk-patterns";

export type RiskCode =
  | "ISSUER_RECORD_MISMATCH"
  | "DUPLICATE_OF_OTHER_CANDIDATE"
  | "BLACKLISTED_ISSUER"
  | "UPFRONT_PAYMENT_REQUEST"
  | "DOMAIN_MISMATCH"
  | "FREE_EMAIL_SENDER"
  | "METADATA_TAMPERING"
  | "WHITEOUT_DETECTED"
  | "EML_DOMAIN_MISMATCH"
  | "COMPENSATION_MISMATCH"
  | "URGENCY_PRESSURE"
  | "MISSING_FIELDS";
export type RiskSeverity = "CRITICAL" | "HIGH" | "MEDIUM";
export type RiskSignal = { code: RiskCode; severity: RiskSeverity; explanation: string };

/** Requirement 17.1. Object key order is also the output order of analyzeRisk. */
export const RISK_SEVERITY: Record<RiskCode, RiskSeverity> = {
  ISSUER_RECORD_MISMATCH: "CRITICAL",
  DUPLICATE_OF_OTHER_CANDIDATE: "CRITICAL",
  BLACKLISTED_ISSUER: "CRITICAL",
  UPFRONT_PAYMENT_REQUEST: "HIGH",
  DOMAIN_MISMATCH: "HIGH",
  FREE_EMAIL_SENDER: "HIGH",
  METADATA_TAMPERING: "HIGH",
  WHITEOUT_DETECTED: "HIGH",
  EML_DOMAIN_MISMATCH: "HIGH",
  COMPENSATION_MISMATCH: "MEDIUM",
  URGENCY_PRESSURE: "MEDIUM",
  MISSING_FIELDS: "MEDIUM",
};

/** Builds a signal with the canonical severity. The two hash/code-lookup CRITICAL codes come from the verification engine, not from analyzeRisk. */
export const makeRiskSignal = (code: RiskCode, explanation: string): RiskSignal => ({
  code,
  severity: RISK_SEVERITY[code],
  explanation,
});

// Structural subset of the Extraction_Result that the analyzer reads.
export type RiskExtraction = {
  companyName?: string | null;
  issuerEmails?: readonly string[] | null;
  roleTitle?: string | null;
  ctc?: number | null;
  fixed?: number | null;
  variable?: number | null;
  joiningDate?: string | null;
};

export type AnalyzeRiskInput = {
  letterText: string;
  extraction: RiskExtraction;
  uploaderEmail: string;
  matchedOrg?: { emailDomain: string; legalName: string };
  blacklistedOrgIdentifiers: { domains: string[]; names: string[] };
  freeEmailDomains: string[];
};

const EMAIL_RE = /[a-z0-9._%+-]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi;
const LEGAL_SUFFIX = /\b(?:private|pvt|limited|ltd|llp|inc|corp|corporation|co|company)\b/g;

const normalizeName = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(LEGAL_SUFFIX, " ")
    .replace(/\s+/g, " ")
    .trim();

const domainOf = (email: string): string =>
  email
    .slice(email.lastIndexOf("@") + 1)
    .trim()
    .toLowerCase();

const isDomainOrSubdomain = (domain: string, parent: string): boolean => {
  const d = domain.toLowerCase();
  const p = parent.trim().toLowerCase();
  return p !== "" && (d === p || d.endsWith(`.${p}`));
};

const unique = (xs: string[]): string[] => [...new Set(xs)].sort();

const firstMatch = (patterns: readonly RiskPattern[], text: string): string[] =>
  unique(patterns.flatMap((pt) => pt.re.exec(text)?.[0].toLowerCase() ?? []));

const quoteList = (xs: string[]): string => xs.map((x) => `"${x}"`).join(", ");

const present = (v: string | null | undefined): boolean => (v ?? "").trim() !== "";

export function analyzeRisk(input: AnalyzeRiskInput): RiskSignal[] {
  const { extraction: ex, matchedOrg, blacklistedOrgIdentifiers: bl } = input;
  const text = input.letterText.replace(/\s+/g, " ");
  const uploader = input.uploaderEmail.trim().toLowerCase();

  // Issuer identifiers passed in (rule + AI union); the uploader is never an issuer.
  const issuerEmails = unique(
    (ex.issuerEmails ?? [])
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e.includes("@") && e !== uploader),
  );
  // FREE_EMAIL_SENDER also scans the raw text, independent of AI output (22.4).
  const textEmails = [...text.matchAll(EMAIL_RE)].map((m) => m[0].toLowerCase());
  const freeCandidates = unique([...issuerEmails, ...textEmails]).filter((e) => e !== uploader);

  const found: Partial<Record<RiskCode, string>> = {};

  const blDomains = bl.domains.map((d) => d.toLowerCase());
  const hitDomains = unique(
    issuerEmails.map(domainOf).filter((d) => blDomains.some((b) => isDomainOrSubdomain(d, b))),
  );
  const company = ex.companyName?.trim() ?? "";
  const blNames = bl.names.map(normalizeName).filter(Boolean);
  const nameHit = company !== "" && blNames.includes(normalizeName(company));
  if (hitDomains.length || nameHit) {
    const ev = [
      ...hitDomains.map((d) => `issuer domain ${d}`),
      ...(nameHit ? [`company name "${company}"`] : []),
    ];
    found.BLACKLISTED_ISSUER = `The letter's ${ev.join(" and ")} matches an organization on the platform blacklist.`;
  }

  const pay = firstMatch(PAYMENT_REQUEST_PATTERNS, text);
  if (pay.length)
    found.UPFRONT_PAYMENT_REQUEST = `The letter asks for money before joining: it contains ${quoteList(pay)}.`;

  if (matchedOrg) {
    const bad = unique(
      issuerEmails.map(domainOf).filter((d) => !isDomainOrSubdomain(d, matchedOrg.emailDomain)),
    );
    if (bad.length)
      found.DOMAIN_MISMATCH = `The letter names ${matchedOrg.legalName}, whose email domain is ${matchedOrg.emailDomain}, but issuer emails use ${bad.join(", ")}.`;
  }

  const free = new Set(input.freeEmailDomains.map((d) => d.toLowerCase()));
  const freeHits = freeCandidates.filter((e) => free.has(domainOf(e)));
  if (freeHits.length)
    found.FREE_EMAIL_SENDER = `The letter lists a free public email address as sender: ${freeHits.join(", ")}.`;

  const { ctc, fixed, variable } = ex;
  if (typeof ctc === "number" && (typeof fixed === "number" || typeof variable === "number")) {
    const sum = (fixed ?? 0) + (variable ?? 0);
    if (sum > ctc)
      found.COMPENSATION_MISMATCH = `Fixed ${fixed ?? 0} plus Variable ${variable ?? 0} is ${sum}, which exceeds the stated CTC of ${ctc}.`;
  }

  const urgent = firstMatch(URGENCY_PATTERNS, text);
  if (urgent.length)
    found.URGENCY_PRESSURE = `The letter pressures the reader to act quickly: it contains ${quoteList(urgent)}.`;

  const missing = [
    present(ex.companyName) ? "" : "company name",
    present(ex.roleTitle) ? "" : "role title",
    typeof ctc === "number" && Number.isFinite(ctc) ? "" : "CTC",
    present(ex.joiningDate) ? "" : "joining date",
  ].filter(Boolean);
  if (missing.length) found.MISSING_FIELDS = `Could not find in the letter: ${missing.join(", ")}.`;

  return (Object.keys(RISK_SEVERITY) as RiskCode[]).flatMap((code) => {
    const explanation = found[code];
    return explanation ? [makeRiskSignal(code, explanation)] : [];
  });
}
