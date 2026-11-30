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

it("suppresses compensation when many offers belong to fewer than k distinct candidates", async () => {
  const { schema } = await import("../../src/server/db/client");
  const { getTransparency, getCompare } = await import("../../src/server/services/transparency");
  await f.db.insert(schema.offers).values(
    Array.from({ length: 6 }, (_, i) => ({
      publicCode: `PRIVACY-REPEAT-${i}`,
      orgId: f.alphaOffers[0]!.orgId,
      candidateId: f.c[0]!.id,
      candidateEmail: f.c[0]!.email,
      roleTitle: "private-specialty",
      normalizedRole: "private-specialty",
      ctcTotal: 9_876_543,
      ctcFixed: 9_000_000,
      ctcVariable: 876_543,
      verificationStatus: "VERIFIED" as const,
      source: "ISSUED" as const,
    })),
  );
  const group = (await getTransparency(f.db)).byCompanyRole.find(
    (g) => g.role === "private-specialty",
  );
  expect(group).toMatchObject({ verifiedOffers: 6, stats: "NOT_ENOUGH_DATA" });
  const compared = (await getCompare(f.db, f.c[0]!)).offers.filter(
    (o) => o.role === "private-specialty",
  );
  expect(compared).toHaveLength(6);
  expect(compared.every((o) => o.roleMedian === "NOT_ENOUGH_DATA")).toBe(true);
  expect(JSON.stringify(group)).not.toContain("9876543");
});

it("uses one latest verified offer per distinct contributor for transparency and compare stats", async () => {
  const { schema } = await import("../../src/server/db/client");
  const { getTransparency, getCompare } = await import("../../src/server/services/transparency");
  const gamma = await f.makeOrg(f.db, { status: "VERIFIED", legalName: "Gamma Works" });
  const candidates = await Promise.all(Array.from({ length: 5 }, () => f.makeUser(f.db)));
  const latestCtcs = [400_000, 600_000, 800_000, 1_100_000, 1_300_000];

  await f.db.insert(schema.offers).values([
    ...candidates.map((cand, i) => ({
      publicCode: `LATEST-BASE-${i}`,
      orgId: gamma.id,
      candidateId: cand.id,
      candidateEmail: cand.email,
      roleTitle: "staff-engineer",
      normalizedRole: "staff-engineer",
      ctcTotal: latestCtcs[i]!,
      ctcFixed: Math.round(latestCtcs[i]! * 0.8),
      ctcVariable: latestCtcs[i]! - Math.round(latestCtcs[i]! * 0.8),
      verificationStatus: "VERIFIED" as const,
      source: "ISSUED" as const,
      createdAt: new Date("2026-06-10T00:00:00Z"),
    })),
    ...Array.from({ length: 5 }, (_, i) => ({
      publicCode: `LATEST-EXTRA-${i}`,
      orgId: gamma.id,
      candidateId: candidates[0]!.id,
      candidateEmail: candidates[0]!.email,
      roleTitle: "staff-engineer",
      normalizedRole: "staff-engineer",
      ctcTotal: 50_000_000 + i * 1_000_000,
      ctcFixed: 40_000_000,
      ctcVariable: 10_000_000 + i * 1_000_000,
      verificationStatus: "VERIFIED" as const,
      source: "ISSUED" as const,
      createdAt: new Date(`2026-06-0${i + 1}T00:00:00Z`),
    })),
  ]);

  const group = (await getTransparency(f.db)).byCompanyRole.find(
    (g) => g.company === "Gamma Works" && g.role === "staff-engineer",
  );
  expect(group).toEqual({
    company: "Gamma Works",
    role: "staff-engineer",
    verifiedOffers: 10,
    stats: {
      median: 800_000,
      bands: { below5L: 1, "5to10L": 2, "10to20L": 2, "20LPlus": 0 },
    },
  });

  const compared = (await getCompare(f.db, f.login(candidates[0]!))).offers.filter(
    (o) => o.role === "staff-engineer",
  );
  expect(compared).toHaveLength(6);
  expect(compared.every((o) => o.roleMedian === 800_000)).toBe(true);
});
