import { createHash } from "node:crypto";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { extractByRules } from "../../src/server/domain/rule-extractor";
import { generateOfferCode } from "../../src/server/domain/offer-code";
import { generateOfficialLetter, type LetterInput } from "../../src/server/integrations/letter-pdf";
import { extractPdfText } from "../../src/server/integrations/pdf-text";

const BASE: LetterInput = {
  offerCode: "OT-2025-ABCD-EF12",
  organizationName: "Acme Technologies Private Limited",
  organizationDomain: "acme.example",
  hrName: "Rita Menon",
  hrEmail: "rita.menon@acme.example",
  candidateName: "Priya Sharma",
  candidateEmail: "priya@example.com",
  roleTitle: "Software Engineer",
  ctcTotal: 1250000,
  ctcFixed: 900000,
  ctcVariable: 350000,
  joiningDate: "2025-07-01",
  validUntil: "2025-06-30",
  workLocation: "Bengaluru",
  issueDate: "2025-06-02",
  verifyUrl: "https://offertrust.example/verify/OT-2025-ABCD-EF12",
};

const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

async function roundTrip(input: LetterInput) {
  return extractByRules(await extractPdfText(await generateOfficialLetter(input)));
}

describe("generateOfficialLetter", () => {
  it("is deterministic and sensitive to a one-character change", async () => {
    const a = await generateOfficialLetter(BASE);
    const b = await generateOfficialLetter({ ...BASE });
    expect(sha(a)).toBe(sha(b));
    const c = await generateOfficialLetter({ ...BASE, roleTitle: "Software Engineen" });
    expect(sha(c)).not.toBe(sha(a));
  });

  it("round-trips the base letter", async () => {
    const x = await roundTrip(BASE);
    expect(x).toMatchObject({
      offerCode: BASE.offerCode,
      roleTitle: BASE.roleTitle,
      ctc: 1250000,
      fixed: 900000,
      variable: 350000,
      joiningDate: "2025-07-01",
      companyName: BASE.organizationName,
      candidateName: BASE.candidateName,
    });
    expect(x.issuerEmails).toContain(BASE.hrEmail);
  });

  // Property 7: letter generate -> parse round trip
  // **Validates: Requirements 21.3, 21.4**
  it("round-trips 20 generated letters", async () => {
    const word = fc.stringMatching(/^[A-Z][a-z]{2,9}$/);
    const arb = fc.record({
      company: fc.array(word, { minLength: 1, maxLength: 3 }).map((w) => `${w.join(" ")} Pvt Ltd`),
      role: fc.array(word, { minLength: 1, maxLength: 4 }).map((w) => w.join(" ")),
      hr: fc.stringMatching(/^[a-z]{3,10}\.[a-z]{3,10}$/),
      domain: fc.stringMatching(/^[a-z]{3,12}$/),
      fixed: fc.integer({ min: 1000, max: 90_000_000 }),
      variable: fc.integer({ min: 1000, max: 90_000_000 }),
      day: fc.integer({ min: 0, max: 700 }),
      loc: fc.option(word, { nil: undefined }),
      year: fc.integer({ min: 2024, max: 2035 }),
    });
    await fc.assert(
      fc.asyncProperty(arb, async (g) => {
        const iso = (d: number) => new Date(Date.UTC(2025, 0, 1 + d)).toISOString().slice(0, 10);
        const code = generateOfferCode(g.year);
        const input: LetterInput = {
          ...BASE,
          offerCode: code,
          organizationName: g.company,
          organizationDomain: `${g.domain}.com`,
          hrEmail: `${g.hr}@${g.domain}.com`,
          roleTitle: g.role,
          ctcFixed: g.fixed,
          ctcVariable: g.variable,
          ctcTotal: g.fixed + g.variable,
          joiningDate: iso(g.day + 30),
          validUntil: iso(g.day + 20),
          issueDate: iso(g.day),
          workLocation: g.loc,
          verifyUrl: `https://offertrust.example/verify/${code}`,
        };
        const x = await roundTrip(input);
        expect(x.offerCode).toBe(code);
        expect(x.roleTitle).toBe(input.roleTitle);
        expect(x.ctc).toBe(input.ctcTotal);
        expect(x.fixed).toBe(input.ctcFixed);
        expect(x.variable).toBe(input.ctcVariable);
        expect(x.joiningDate).toBe(input.joiningDate);
        expect(x.companyName).toBe(input.organizationName);
        expect(x.issuerEmails).toContain(input.hrEmail);
      }),
      { numRuns: 20 },
    );
  }, 60_000);

  it("wraps very long values onto extra lines without throwing", async () => {
    const bytes = await generateOfficialLetter({
      ...BASE,
      workLocation: "x".repeat(400),
      verifyUrl: `https://offertrust.example/${"a".repeat(300)}`,
    });
    expect((await extractPdfText(bytes)).length).toBeGreaterThan(700);
  });
});
