import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { FREE_EMAIL_DOMAINS } from "../../src/server/domain/risk-patterns";
import {
  analyzeRisk,
  makeRiskSignal,
  RISK_SEVERITY,
  type AnalyzeRiskInput,
} from "../../src/server/domain/risk-signals";

const GENUINE_TEXT = `Dear Asha Rao, we are pleased to offer you the role of Software Engineer at Acme Pvt Ltd.
Your CTC is Rs. 12,00,000 with a joining date of 01 July 2026. Contact hr@acme.com.`;

const base = (over: Partial<AnalyzeRiskInput> = {}): AnalyzeRiskInput => ({
  letterText: GENUINE_TEXT,
  extraction: {
    companyName: "Acme Pvt Ltd",
    issuerEmails: ["hr@acme.com"],
    roleTitle: "Software Engineer",
    ctc: 1200000,
    fixed: 1000000,
    variable: 200000,
    joiningDate: "2026-07-01",
  },
  uploaderEmail: "asha@gmail.com",
  matchedOrg: { emailDomain: "acme.com", legalName: "Acme Pvt Ltd" },
  blacklistedOrgIdentifiers: { domains: [], names: [] },
  freeEmailDomains: [...FREE_EMAIL_DOMAINS],
  ...over,
});

const codes = (i: AnalyzeRiskInput) => analyzeRisk(i).map((s) => s.code);

describe("analyzeRisk", () => {
  it("produces no signals for a clean genuine letter", () => {
    expect(analyzeRisk(base())).toEqual([]);
  });

  it("keeps severities exactly as Requirement 17.1", () => {
    expect(RISK_SEVERITY).toEqual({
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
    });
    expect(makeRiskSignal("ISSUER_RECORD_MISMATCH", "x").severity).toBe("CRITICAL");
    expect(makeRiskSignal("DUPLICATE_OF_OTHER_CANDIDATE", "x").severity).toBe("CRITICAL");
  });

  it("BLACKLISTED_ISSUER on issuer domain (incl. subdomain) or normalized company name", () => {
    const byDomain = analyzeRisk(
      base({ blacklistedOrgIdentifiers: { domains: ["acme.com"], names: [] } }),
    );
    expect(byDomain[0]).toMatchObject({ code: "BLACKLISTED_ISSUER", severity: "CRITICAL" });
    expect(byDomain[0]!.explanation).toContain("acme.com");
    expect(
      codes(
        base({
          extraction: { ...base().extraction, issuerEmails: ["hr@mail.acme.com"] },
          blacklistedOrgIdentifiers: { domains: ["acme.com"], names: [] },
        }),
      ),
    ).toContain("BLACKLISTED_ISSUER");
    const byName = analyzeRisk(
      base({ blacklistedOrgIdentifiers: { domains: [], names: ["ACME Private Limited"] } }),
    );
    expect(byName.map((s) => s.code)).toContain("BLACKLISTED_ISSUER");
    expect(byName[0]!.explanation).toContain("Acme Pvt Ltd");
    expect(
      codes(base({ blacklistedOrgIdentifiers: { domains: ["other.com"], names: ["Other Co"] } })),
    ).not.toContain("BLACKLISTED_ISSUER");
  });

  it.each([
    "registration fee",
    "security deposit",
    "training fee",
    "equipment kit",
    "refundable deposit",
  ])('UPFRONT_PAYMENT_REQUEST on "%s"', (phrase) => {
    const s = analyzeRisk(
      base({ letterText: `${GENUINE_TEXT}\nPlease pay the ${phrase.toUpperCase()} of Rs. 5,000.` }),
    );
    const hit = s.find((x) => x.code === "UPFRONT_PAYMENT_REQUEST");
    expect(hit?.severity).toBe("HIGH");
    expect(hit?.explanation).toContain(phrase);
  });

  it("does not flag negated payment phrases", () => {
    expect(
      codes(
        base({ letterText: `${GENUINE_TEXT} There is no registration fee or security deposit.` }),
      ),
    ).not.toContain("UPFRONT_PAYMENT_REQUEST");
  });

  it("DOMAIN_MISMATCH for a different domain, not for exact or subdomain", () => {
    const bad = analyzeRisk(
      base({ extraction: { ...base().extraction, issuerEmails: ["hr@acme-careers.in"] } }),
    );
    const hit = bad.find((x) => x.code === "DOMAIN_MISMATCH");
    expect(hit?.severity).toBe("HIGH");
    expect(hit?.explanation).toContain("acme-careers.in");
    expect(
      codes(base({ extraction: { ...base().extraction, issuerEmails: ["hr@india.acme.com"] } })),
    ).not.toContain("DOMAIN_MISMATCH");
    expect(
      codes(base({ extraction: { ...base().extraction, issuerEmails: ["hr@evilacme.com"] } })),
    ).toContain("DOMAIN_MISMATCH");
    expect(
      codes(
        base({
          matchedOrg: undefined,
          extraction: { ...base().extraction, issuerEmails: ["hr@acme-careers.in"] },
        }),
      ),
    ).not.toContain("DOMAIN_MISMATCH");
  });

  it("FREE_EMAIL_SENDER for a free issuer email, excluding the uploader own email", () => {
    const s = analyzeRisk(
      base({ letterText: `${GENUINE_TEXT} Reply to acme.hr@gmail.com`, matchedOrg: undefined }),
    );
    const hit = s.find((x) => x.code === "FREE_EMAIL_SENDER");
    expect(hit?.severity).toBe("HIGH");
    expect(hit?.explanation).toContain("acme.hr@gmail.com");
    // Uploader's own address (extracted or in text) is not an issuer.
    expect(
      codes(
        base({
          letterText: `${GENUINE_TEXT} Sent to asha@gmail.com`,
          extraction: { ...base().extraction, issuerEmails: ["hr@acme.com", "Asha@Gmail.com"] },
        }),
      ),
    ).not.toContain("FREE_EMAIL_SENDER");
    // Extraction-only free email (not in text) is also caught.
    expect(
      codes(
        base({
          extraction: { ...base().extraction, issuerEmails: ["hr@yahoo.in"] },
          matchedOrg: undefined,
        }),
      ),
    ).toContain("FREE_EMAIL_SENDER");
  });

  it("COMPENSATION_MISMATCH when Fixed + Variable exceeds CTC, not when equal", () => {
    const s = analyzeRisk(
      base({ extraction: { ...base().extraction, fixed: 1100000, variable: 200000 } }),
    );
    const hit = s.find((x) => x.code === "COMPENSATION_MISMATCH");
    expect(hit?.severity).toBe("MEDIUM");
    expect(hit?.explanation).toContain("1300000");
    expect(hit?.explanation).toContain("1200000");
    expect(
      codes(base({ extraction: { ...base().extraction, fixed: 1000000, variable: 200000 } })),
    ).not.toContain("COMPENSATION_MISMATCH");
  });

  it.each(["within 24 hours", "offer will be cancelled", "last chance"])(
    'URGENCY_PRESSURE on "%s"',
    (phrase) => {
      const s = analyzeRisk(base({ letterText: `${GENUINE_TEXT} Respond ${phrase}.` }));
      const hit = s.find((x) => x.code === "URGENCY_PRESSURE");
      expect(hit?.severity).toBe("MEDIUM");
      expect(hit?.explanation).toContain(phrase);
    },
  );

  it("MISSING_FIELDS names each missing field", () => {
    const s = analyzeRisk(
      base({
        extraction: {
          companyName: " ",
          issuerEmails: ["hr@acme.com"],
          roleTitle: "Dev",
          ctc: null,
          joiningDate: undefined,
        },
      }),
    );
    const hit = s.find((x) => x.code === "MISSING_FIELDS");
    expect(hit?.severity).toBe("MEDIUM");
    expect(hit?.explanation).toContain("company name");
    expect(hit?.explanation).toContain("CTC");
    expect(hit?.explanation).toContain("joining date");
    expect(hit?.explanation).not.toContain("role title");
  });

  it("is deterministic with a stable severity-ordered output", () => {
    const input = base({
      letterText: `${GENUINE_TEXT} Pay registration fee within 24 hours. Mail acme@gmail.com`,
      extraction: { ...base().extraction, issuerEmails: ["x@evil.com"], fixed: 2000000 },
      blacklistedOrgIdentifiers: { domains: ["evil.com"], names: [] },
    });
    const a = analyzeRisk(input);
    expect(analyzeRisk(structuredClone(input))).toEqual(a);
    expect(a.map((s) => s.code)).toEqual([
      "BLACKLISTED_ISSUER",
      "UPFRONT_PAYMENT_REQUEST",
      "DOMAIN_MISMATCH",
      "FREE_EMAIL_SENDER",
      "COMPENSATION_MISMATCH",
      "URGENCY_PRESSURE",
    ]);
    expect(a.every((s) => s.explanation.length > 0)).toBe(true);
  });

  // Property 3: Risk analysis is deterministic
  it("property: risk analysis is deterministic for arbitrary inputs", () => {
    const optStr = fc.option(fc.string({ maxLength: 40 }), { nil: null });
    const optNum = fc.option(fc.integer({ min: 0, max: 50_000_000 }), { nil: null });
    const domainArb = fc.stringMatching(/^[a-z]{3,10}\.(?:com|in|example)$/);
    const inputArb: fc.Arbitrary<AnalyzeRiskInput> = fc.record({
      letterText: fc.string({ maxLength: 300 }),
      extraction: fc.record({
        companyName: optStr,
        issuerEmails: fc.option(
          fc.array(fc.oneof(fc.emailAddress(), fc.string()), { maxLength: 5 }),
          {
            nil: null,
          },
        ),
        roleTitle: optStr,
        ctc: optNum,
        fixed: optNum,
        variable: optNum,
        joiningDate: optStr,
      }),
      uploaderEmail: fc.emailAddress(),
      matchedOrg: fc.option(
        fc.record({
          emailDomain: domainArb,
          legalName: fc.string({ minLength: 1, maxLength: 30 }),
        }),
        { nil: undefined },
      ),
      blacklistedOrgIdentifiers: fc.record({
        domains: fc.array(domainArb, { maxLength: 3 }),
        names: fc.array(fc.string({ maxLength: 30 }), { maxLength: 3 }),
      }),
      freeEmailDomains: fc.constant([...FREE_EMAIL_DOMAINS]),
    });

    fc.assert(
      fc.property(inputArb, (input) => {
        const snapshot = structuredClone(input);
        const first = analyzeRisk(input);
        const second = analyzeRisk(structuredClone(input));
        expect(first).toEqual(second);
        expect(input).toEqual(snapshot);
        expect(
          first.every((s) => s.severity === RISK_SEVERITY[s.code] && s.explanation.length > 0),
        ).toBe(true);
      }),
      { numRuns: 100 },
    );
  });

  // Property 6: AI extraction fields never suppress text-based or blacklisted-domain signals
  it("property: AI extraction fields never remove payment/urgency signals or blacklisted domain", () => {
    const payPhrases = [
      "registration fee",
      "security deposit",
      "refundable deposit",
      "training fee",
      "equipment kit",
      "processing fee",
      "pay Rs. 5,000 before joining",
    ] as const;
    const urgencyPhrases = [
      "within 24 hours",
      "offer will be cancelled",
      "offer will lapse today",
      "accept immediately",
      "last chance",
      "limited slots left",
      "act now",
    ] as const;
    const optStr = fc.option(fc.string({ maxLength: 40 }), { nil: null });
    const optNum = fc.option(fc.integer({ min: 0, max: 50_000_000 }), { nil: null });
    const blDomainArb = fc
      .stringMatching(/^[a-z]{3,10}\.(?:com|in|example)$/)
      .filter((d) => d !== "gmail.com");

    fc.assert(
      fc.property(
        fc.constantFrom(...payPhrases),
        fc.constantFrom(...urgencyPhrases),
        blDomainArb,
        fc.record({
          companyName: optStr,
          roleTitle: optStr,
          ctc: optNum,
          fixed: optNum,
          variable: optNum,
          joiningDate: optStr,
          extraEmails: fc.array(fc.emailAddress(), { maxLength: 4 }),
        }),
        (payPhrase, urgencyPhrase, blDomain, ai) => {
          const aiFields = {
            companyName: ai.companyName,
            roleTitle: ai.roleTitle,
            ctc: ai.ctc,
            fixed: ai.fixed,
            variable: ai.variable,
            joiningDate: ai.joiningDate,
          };

          const textSignals = codes(
            base({
              letterText: `${GENUINE_TEXT} Submit ${payPhrase} and respond ${urgencyPhrase}.`,
              extraction: { ...aiFields, issuerEmails: ["hr@acme.com", ...ai.extraEmails] },
            }),
          );
          expect(textSignals).toContain("UPFRONT_PAYMENT_REQUEST");
          expect(textSignals).toContain("URGENCY_PRESSURE");

          const blSignals = codes(
            base({
              extraction: { ...aiFields, issuerEmails: [`hr@${blDomain}`, ...ai.extraEmails] },
              blacklistedOrgIdentifiers: { domains: [blDomain], names: [] },
            }),
          );
          expect(blSignals).toContain("BLACKLISTED_ISSUER");
          expect(blSignals.length).toBeGreaterThan(0);
        },
      ),
      { numRuns: 100 },
    );
  });
});
