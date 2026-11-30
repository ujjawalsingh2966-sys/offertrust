import { describe, expect, it } from "vitest";
import { extractByRules } from "../../src/server/domain/rule-extractor";
import { analyzeRisk } from "../../src/server/domain/risk-signals";

const GENUINE = `Acme Technologies Private Limited
Registered Office: Bengaluru
Date: 02 June 2025

Dear Priya Sharma,

We are pleased to offer you the position of Software Engineer at Acme Technologies Private Limited.

Designation: Software Engineer
Total CTC: ₹12,50,000 per annum
Fixed Pay: ₹9,00,000
Variable Pay: ₹3,50,000
Date of Joining: 1 July 2025

Offer Code: OT-2025-7K3M-Q9XD
Verify at https://offertrust.example/verify/OT-2025-7K3M-Q9XD
Contact: hr@acme.example
`;

// Same letter with the fixed pay inflated past the CTC.
const TAMPERED = GENUINE.replace("₹9,00,000", "₹14,00,000");

const SCAM = `Dear Candidate,

Congratulations! You are selected for the role of Data Entry Executive at Global Jobs LLP.
CTC: Rs. 1250000
Fixed: 12.5 LPA
Joining Date: 15/07/2025

Pay a refundable security deposit of Rs. 15,000 within 24 hours or the offer will be cancelled.
Send to recruiter.globaljobs@gmail.com
`;

describe("extractByRules", () => {
  it("extracts every field from a genuine letter", () => {
    expect(extractByRules(GENUINE)).toEqual({
      companyName: "Acme Technologies Private Limited",
      issuerEmails: ["hr@acme.example"],
      roleTitle: "Software Engineer",
      ctc: 1_250_000,
      fixed: 900_000,
      variable: 350_000,
      joiningDate: "1 July 2025",
      candidateName: "Priya Sharma",
      offerCode: "OT-2025-7K3M-Q9XD",
    });
  });

  it("extracts tampered numbers as printed, so the analyzer flags the mismatch", () => {
    const ex = extractByRules(TAMPERED);
    expect(ex.fixed).toBe(1_400_000);
    const codes = analyzeRisk({
      letterText: TAMPERED,
      extraction: ex,
      uploaderEmail: "priya@example.com",
      blacklistedOrgIdentifiers: { domains: [], names: [] },
      freeEmailDomains: [],
    }).map((s) => s.code);
    expect(codes).toContain("COMPENSATION_MISMATCH");
  });

  it("handles Rs., LPA and a scam letter with missing fields", () => {
    const ex = extractByRules(SCAM);
    expect(ex).toMatchObject({
      companyName: "Global Jobs LLP",
      roleTitle: "Data Entry Executive",
      ctc: 1_250_000,
      fixed: 1_250_000,
      variable: null,
      joiningDate: "15/07/2025",
      candidateName: null,
      offerCode: null,
      issuerEmails: ["recruiter.globaljobs@gmail.com"],
    });
  });

  it("leaves fields empty when nothing matches and ignores percentages", () => {
    expect(extractByRules("Variable pay up to 20% of fixed.")).toEqual({
      companyName: null,
      issuerEmails: [],
      roleTitle: null,
      ctc: null,
      fixed: null,
      variable: null,
      joiningDate: null,
      candidateName: null,
      offerCode: null,
    });
  });
});
