import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { suppressSmallGroups } from "../../src/server/domain/k-anonymity";

const L = 100_000;

describe("suppressSmallGroups", () => {
  it("suppresses at k-1 and publishes at exactly k", () => {
    const r = suppressSmallGroups(
      {
        a: { ctcs: [1, 2, 3, 4].map((n) => n * L) },
        b: { ctcs: [1, 2, 3, 4, 5].map((n) => n * L) },
      },
      5,
    );
    expect(r.a).toBe("NOT_ENOUGH_DATA");
    expect(r.b).not.toBe("NOT_ENOUGH_DATA");
  });

  it("works at the minimum k of 3 and rejects k below 3", () => {
    expect(suppressSmallGroups({ a: { ctcs: [L, L] } }, 3).a).toBe("NOT_ENOUGH_DATA");
    expect(suppressSmallGroups({ a: { ctcs: [L, L, L] } }, 3).a).not.toBe("NOT_ENOUGH_DATA");
    expect(() => suppressSmallGroups({ a: { ctcs: [] } }, 2)).toThrow(RangeError);
  });

  it("computes median (odd and even, unsorted input) without mutating input", () => {
    const odd = [9 * L, 3 * L, 6 * L];
    const r = suppressSmallGroups(
      { odd: { ctcs: odd }, even: { ctcs: [4 * L, 1 * L, 2 * L, 3 * L] } },
      3,
    );
    expect((r.odd as { median: number }).median).toBe(6 * L);
    expect((r.even as { median: number }).median).toBe(2.5 * L);
    expect(odd).toEqual([9 * L, 3 * L, 6 * L]);
  });

  it("places band boundaries: 5L, 10L and 20L start the upper band", () => {
    const ctcs = [5 * L - 1, 5 * L, 10 * L - 1, 10 * L, 20 * L - 1, 20 * L];
    const r = suppressSmallGroups({ g: { ctcs } }, 3).g;
    expect(r).toMatchObject({ bands: { below5L: 1, "5to10L": 2, "10to20L": 2, "20LPlus": 1 } });
  });

  it("returns an empty result for no groups", () => {
    expect(suppressSmallGroups({}, 5)).toEqual({});
  });
});

it("property: all populations below k suppress salaries, independent of their amounts", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 3, max: 30 }),
      fc.array(fc.integer({ min: 1, max: 2_000_000_000 }), { maxLength: 40 }),
      (k, ctcs) => {
        const before = [...ctcs];
        const result = suppressSmallGroups({ group: { ctcs } }, k).group;
        expect(ctcs).toEqual(before);
        if (ctcs.length < k) expect(result).toBe("NOT_ENOUGH_DATA");
        else {
          expect(result).not.toBe("NOT_ENOUGH_DATA");
          if (result !== "NOT_ENOUGH_DATA") {
            expect(Object.values(result.bands).reduce((a, b) => a + b, 0)).toBe(ctcs.length);
            expect(result.median).toBeGreaterThanOrEqual(Math.min(...ctcs));
            expect(result.median).toBeLessThanOrEqual(Math.max(...ctcs));
          }
        }
      },
    ),
    { numRuns: 200 },
  );
});
