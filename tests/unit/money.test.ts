import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatIndianRupees, parseIndianRupees } from "../../src/server/domain/money";

describe("formatIndianRupees", () => {
  it.each([
    [0, "₹0"],
    [999, "₹999"],
    [1000, "₹1,000"],
    [99999, "₹99,999"],
    [100000, "₹1,00,000"],
    [1250000, "₹12,50,000"],
    [10000000, "₹1,00,00,000"],
    [123456789, "₹12,34,56,789"],
  ])("formats %i as %s", (amount, expected) => {
    expect(formatIndianRupees(amount)).toBe(expected);
  });

  it.each([-1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])("rejects %s", (amount) => {
    expect(() => formatIndianRupees(amount)).toThrow(RangeError);
  });
});

describe("parseIndianRupees", () => {
  it.each([
    ["₹12,50,000", 1250000],
    ["Rs. 1250000", 1250000],
    ["Rs.1250000", 1250000],
    ["INR 12,50,000", 1250000],
    ["1,250,000", 1250000],
    ["12.5 LPA", 1250000],
    ["12.5LPA", 1250000],
    ["8 lakh", 800000],
    ["8 Lakhs per annum", 800000],
    ["1.25 crore", 12500000],
    ["2 Cr", 20000000],
    ["0", 0],
    ["  ₹ 0.1 LPA ", 10000],
  ])("parses %j as %i", (text, expected) => {
    expect(parseIndianRupees(text)).toBe(expected);
  });

  it.each([
    "",
    "abc",
    "₹",
    "12.5",
    "1250000.5",
    "12.123456 LPA",
    "-5 LPA",
    "1,,000",
    ",100",
    "12 LPA extra",
    "9007199254740992",
    "90071992547.40993 crore",
  ])("returns null for %j", (text) => {
    expect(parseIndianRupees(text)).toBeNull();
  });

  it("accepts the largest safe integer", () => {
    expect(parseIndianRupees(String(Number.MAX_SAFE_INTEGER))).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("round-trips formatted amounts", () => {
    for (const amount of [0, 1, 999, 1000, 12345, 100000, 1250000, 99999999, 1234567890123]) {
      expect(parseIndianRupees(formatIndianRupees(amount))).toBe(amount);
    }
    expect(parseIndianRupees(formatIndianRupees(Number.MAX_SAFE_INTEGER))).toBe(
      Number.MAX_SAFE_INTEGER,
    );
  });

  // Property 5: Indian rupee amount round trip
  it("property: round-trips arbitrary non-negative safe integers with Indian grouping", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }), (amount) => {
        const formatted = formatIndianRupees(amount);
        expect(formatted).toMatch(/^₹(\d{1,2},)*\d{1,3}$/);
        expect(formatted).toMatch(/^₹(?:\d{1,3}|\d{1,2},(?:\d{2},)*\d{3})$/);
        expect(parseIndianRupees(formatted)).toBe(amount);
      }),
      { numRuns: 200 },
    );
  });
});
