import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.APP_URL = "http://localhost:3000";
});

import { GET as compare } from "../../src/app/api/compare/route";
import { GET as transparency } from "../../src/app/api/transparency/route";
import { dashFixture, NAMES } from "../helpers/dash-fixture";

let f: Awaited<ReturnType<typeof dashFixture>>;
beforeAll(async () => {
  f = await dashFixture();
});
afterAll(() => f.close());

const get = (h: Parameters<typeof f.call>[0], as: { id: string } | null) =>
  f.call(h, as, { method: "GET" });

describe("GET /api/transparency", () => {
  it("is public, counts VERIFIED offers only and suppresses groups below k", async () => {
    const res = await get(transparency, null);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    const alpha = body.byCompanyRole.find((g: { company: string }) => g.company === "Alpha Corp");
    // PENDING/REJECTED/EXPIRED offers are excluded: 7 verified, not 10.
    expect(alpha).toMatchObject({ role: "sde", verifiedOffers: 7 });
    expect(alpha.stats.median).toBe(1_100_000);
    expect(alpha.stats.bands).toEqual({ below5L: 0, "5to10L": 2, "10to20L": 5, "20LPlus": 0 });
    const beta = body.byCompanyRole.find((g: { company: string }) => g.company === "Beta Labs");
    expect(beta).toEqual({
      company: "Beta Labs",
      role: "analyst",
      verifiedOffers: 2,
      stats: "NOT_ENOUGH_DATA",
    });
    expect(body.totals).toEqual({
      verifiedOffers: 9,
      organizations: 2,
      blacklistedOrgs: 0,
      openReports: 0,
    });
    expect(body.auditHeadHash).toBeNull();
  });

  it("never leaks emails, names or candidate data, nor suppressed compensation", async () => {
    const text = JSON.stringify(await (await get(transparency, null)).json());
    for (const email of f.emails) expect(text).not.toContain(email);
    for (const name of Object.values(NAMES)) expect(text).not.toContain(name);
    expect(text).not.toMatch(/@|email|candidate|1234567|1111111|9999999/i);
  });
});

describe("GET /api/compare", () => {
  it("shows only the caller's own VERIFIED offers, with role median only when >= k", async () => {
    const res = await get(compare, f.c[0]!);
    expect(res.status).toBe(200);
    const { offers } = await res.json();
    expect(offers).toHaveLength(2);
    const sde = offers.find((o: { role: string }) => o.role === "sde");
    expect(sde).toMatchObject({
      company: "Alpha Corp",
      ctcTotal: 800_000,
      fixed: 640_000,
      variable: 160_000,
      fixedPercent: 80,
      roleMedian: 1_100_000,
    });
    const analyst = offers.find((o: { role: string }) => o.role === "analyst");
    expect(analyst.roleMedian).toBe("NOT_ENOUGH_DATA");
  });

  it("does not expose another candidate's offers (pending offers excluded too)", async () => {
    const mine = JSON.stringify(await (await get(compare, f.c[1]!)).json());
    expect(mine).toContain(f.alphaOffers[1]!.id);
    expect(mine).not.toContain(f.alphaOffers[0]!.id);
    expect(mine).not.toContain("9999999");
    expect((await (await get(compare, f.c[1]!)).json()).offers).toHaveLength(1);
  });
});
