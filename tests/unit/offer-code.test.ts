import { describe, expect, it } from "vitest";
import { generateOfferCode, OFFER_CODE_PATTERN } from "../../src/server/domain/offer-code";

describe("generateOfferCode", () => {
  it("matches OT-YYYY-XXXX-XXXX with the Crockford alphabet", () => {
    for (let i = 0; i < 200; i++) {
      const code = generateOfferCode(2026);
      expect(code).toMatch(OFFER_CODE_PATTERN);
      expect(code.startsWith("OT-2026-")).toBe(true);
      expect(code.slice(8)).not.toMatch(/[ILOU]/);
    }
  });

  it("is unique over many draws", () => {
    const codes = new Set(Array.from({ length: 5000 }, () => generateOfferCode(2026)));
    expect(codes.size).toBe(5000);
  });

  it("rejects a year that is not four digits", () => {
    expect(() => generateOfferCode(26)).toThrow(RangeError);
    expect(() => generateOfferCode(2026.5)).toThrow(RangeError);
  });
});
