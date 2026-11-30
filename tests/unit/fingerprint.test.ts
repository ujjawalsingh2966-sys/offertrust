import { describe, expect, it } from "vitest";
import { normalizedRole, termsFingerprint } from "../../src/server/domain/fingerprint";

const base = {
  orgId: "org-1",
  candidateEmail: "asha@example.com",
  role: "Software Engineer",
  ctc: 1250000,
  joiningDate: "2026-07-01",
};

describe("normalizedRole", () => {
  it("lower-cases, trims and collapses internal whitespace", () => {
    expect(normalizedRole("  Senior \t Software   Engineer \n")).toBe("senior software engineer");
  });
});

describe("termsFingerprint", () => {
  it("is a sha256 hex digest", () => {
    expect(termsFingerprint(base)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("is stable under case and whitespace differences", () => {
    const variant = {
      ...base,
      candidateEmail: "  ASHA@Example.COM ",
      role: "  software    ENGINEER ",
    };
    expect(termsFingerprint(variant)).toBe(termsFingerprint(base));
  });

  it.each([
    ["orgId", { orgId: "org-2" }],
    ["candidateEmail", { candidateEmail: "ravi@example.com" }],
    ["role", { role: "Data Engineer" }],
    ["ctc", { ctc: 1250001 }],
    ["joiningDate", { joiningDate: "2026-07-02" }],
  ])("changes when %s changes", (_name, change) => {
    expect(termsFingerprint({ ...base, ...change })).not.toBe(termsFingerprint(base));
  });
});
