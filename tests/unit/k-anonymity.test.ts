import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  latestOfferPerContributor,
  suppressSmallGroups,
} from "../../src/server/domain/k-anonymity";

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

describe("latestOfferPerContributor", () => {
  it("skips null candidateId or ctcTotal and handles empty input", () => {
    expect(latestOfferPerContributor([])).toEqual([]);
    expect(
      latestOfferPerContributor([
        { candidateId: null, ctcTotal: 1_000_000, createdAt: "2026-01-01T00:00:00Z", id: "1" },
        { candidateId: "c1", ctcTotal: null, createdAt: "2026-01-01T00:00:00Z", id: "2" },
      ]),
    ).toEqual([]);
  });

  it("keeps one latest offer per contributor by (createdAt desc, id desc) across Date and string", () => {
    const rows = [
      {
        candidateId: "c1",
        ctcTotal: 900_000,
        createdAt: new Date("2026-01-01T00:00:00Z"),
        id: "z",
      },
      { candidateId: "c1", ctcTotal: 1_500_000, createdAt: "2026-01-05T00:00:00Z", id: "a" },
      { candidateId: "c2", ctcTotal: 700_000, createdAt: "2026-01-03T00:00:00Z", id: "id-1" },
      {
        candidateId: "c2",
        ctcTotal: 800_000,
        createdAt: new Date("2026-01-03T00:00:00Z"),
        id: "id-9",
      },
      { candidateId: null, ctcTotal: 9_999_999, createdAt: "2026-01-10T00:00:00Z", id: "null" },
    ] as const;
    expect(latestOfferPerContributor(rows)).toEqual([1_500_000, 800_000]);
    expect(latestOfferPerContributor([...rows].reverse())).toEqual([1_500_000, 800_000]);
  });

  it("property: selects exactly one latest eligible offer per contributor regardless of row order", () => {
    const idArb = fc.constantFrom("c1", "c2", "c3", "c4", "c5", "c6");
    const tsArb = fc.integer({ min: 1_700_000_000_000, max: 1_800_000_000_000 });
    const rowArb = fc
      .record({
        candidateId: fc.option(idArb, { nil: null }),
        ctcTotal: fc.option(fc.integer({ min: 1, max: 100_000_000 }), { nil: null }),
        ms: tsArb,
        asIso: fc.boolean(),
        id: fc.uuid(),
      })
      .map(({ candidateId, ctcTotal, ms, asIso, id }) => ({
        candidateId,
        ctcTotal,
        createdAt: asIso ? new Date(ms).toISOString() : new Date(ms),
        id,
      }));

    fc.assert(
      fc.property(fc.array(rowArb, { maxLength: 40 }), (rows) => {
        const snapshot = rows.map((r) => ({ ...r }));
        const out = latestOfferPerContributor(rows);
        expect(rows).toEqual(snapshot);

        const expected = new Map<string, { ms: number; id: string; ctc: number }>();
        for (const r of rows) {
          if (r.candidateId == null || r.ctcTotal == null) continue;
          const ms = r.createdAt instanceof Date ? r.createdAt.getTime() : Date.parse(r.createdAt);
          const cur = expected.get(r.candidateId);
          if (!cur || ms > cur.ms || (ms === cur.ms && r.id > cur.id)) {
            expected.set(r.candidateId, { ms, id: r.id, ctc: r.ctcTotal });
          }
        }
        expect(out).toHaveLength(expected.size);
        expect(latestOfferPerContributor([...rows].reverse())).toEqual(out);
        expect([...out].sort((a, b) => a - b)).toEqual(
          [...expected.values()].map((e) => e.ctc).sort((a, b) => a - b),
        );
      }),
      { numRuns: 200 },
    );
  });
});
