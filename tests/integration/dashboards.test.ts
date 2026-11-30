import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.APP_URL = "http://localhost:3000";
});

import { POST as auditVerify } from "../../src/app/api/admin/audit/verify/route";
import { GET as adminDash } from "../../src/app/api/admin/dashboard/route";
import { GET as compare } from "../../src/app/api/compare/route";
import { GET as coordDash } from "../../src/app/api/coordinator/dashboard/route";
import { GET as transparency } from "../../src/app/api/transparency/route";
import { appendAudit } from "../../src/server/services/audit";
import { getCoordinatorDashboard } from "../../src/server/services/dashboards";
import { cases } from "../security/matrix/dash";
import { dashFixture, NAMES } from "../helpers/dash-fixture";
import { makeInstitution } from "../helpers/test-db";

let f: Awaited<ReturnType<typeof dashFixture>>;
beforeAll(async () => {
  f = await dashFixture();
});
afterAll(() => f.close());

const get = (h: Parameters<typeof f.call>[0], as: { id: string } | null) =>
  f.call(h, as, { method: "GET" });

describe("coordinator dashboard", () => {
  it("is scoped to the coordinator's own institution and has no individual compensation", async () => {
    const coord1 = f.login(
      await f.makeUser(f.db, { role: "PLACEMENT_COORDINATOR", institutionId: f.inst1.id }),
    );
    const coord2 = f.login(
      await f.makeUser(f.db, { role: "PLACEMENT_COORDINATOR", institutionId: f.inst2.id }),
    );
    const res = await get(coordDash, coord1);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.lifecycleFunnel).toEqual({ ACCEPTED: 2, OFFERED: 4 });
    expect(body.verificationFunnel).toEqual({
      VERIFIED: 6,
      PENDING_VERIFICATION: 1,
      REJECTED: 1,
      EXPIRED: 1,
    });
    expect(body.offers).toHaveLength(9);
    expect(body.compensation).toEqual([
      expect.objectContaining({ company: "Alpha Corp", role: "sde", verifiedOffers: 5 }),
      expect.objectContaining({ company: "Beta Labs", stats: "NOT_ENOUGH_DATA" }),
    ]);
    expect(body.compensation[0].stats.median).toBe(1_000_000);
    const text = JSON.stringify(body);
    expect(text).not.toMatch(/ctc|fixed|variable|email|fullName|@|9999999|1234567/i);
    expect(text).not.toContain(NAMES.d);
    for (const name of [NAMES.c]) expect(text).not.toContain(name);

    // Institution 2 sees only its own two students' offers, all below k.
    const other = await (await get(coordDash, coord2)).json();
    expect(other.verificationFunnel).toEqual({ VERIFIED: 3 });
    expect(other.offers).toHaveLength(3);
    expect(other.compensation.every((g: { stats: unknown }) => g.stats === "NOT_ENOUGH_DATA")).toBe(
      true,
    );
  });
});

describe("admin dashboard and audit verify", () => {
  it("reports queue sizes, role counts and the last 10 audit events", async () => {
    const admin = f.login(await f.makeUser(f.db, { role: "PLATFORM_ADMIN" }));
    await f.makeOrg(f.db, { status: "PENDING" });
    const stray = f.login(await f.makeUser(f.db));
    await f.offer(f.db, {
      org: null,
      cand: stray,
      role: "sde",
      status: "PENDING_VERIFICATION",
      ctc: 500_000,
      source: "UPLOADED",
    });
    for (let i = 0; i < 12; i++) await appendAudit(f.db, { action: `seed.${i}`, targetType: "t" });
    const body = await (await get(adminDash, admin)).json();
    expect(body.queues).toEqual({
      pendingOrgs: 1,
      pendingUploads: 1,
      openReports: 0,
      openAppeals: 0,
    });
    expect(body.usersByRole).toMatchObject({ PLATFORM_ADMIN: 1, PLACEMENT_COORDINATOR: 2 });
    expect(body.offersByVerificationStatus).toMatchObject({ VERIFIED: 9, EXPIRED: 1 });
    expect(body.recentAudit).toHaveLength(10);
    expect(body.recentAudit[0]).toEqual({ action: "seed.11", createdAt: expect.any(String) });
  });

  it("verifies the chain, records the run, and reports the exact broken seq after tampering", async () => {
    const admin = f.login(await f.makeUser(f.db, { role: "PLATFORM_ADMIN" }));
    const ok = await f.call(auditVerify, admin);
    expect(await ok.json()).toMatchObject({ ok: true, count: 12 });
    const ran = await f.client.query<{ n: number }>(
      "select count(*)::int as n from audit_events where action = 'audit.verify_run'",
    );
    expect(ran.rows[0]!.n).toBe(1);

    const { rows } = await f.client.query<{ seq: number }>(
      "select seq from audit_events order by seq limit 1 offset 5",
    );
    const seq = Number(rows[0]!.seq);
    await f.client.exec("alter table audit_events disable trigger user");
    await f.client.query("update audit_events set target_id = 'evil' where seq = $1", [seq]);
    await f.client.exec("alter table audit_events enable trigger user");
    const bad = await f.call(auditVerify, admin);
    expect(await bad.json()).toEqual({ ok: false, brokenSeq: seq });
  });
});

describe("role checks", () => {
  const handlers = {
    "/api/transparency": transparency,
    "/api/compare": compare,
    "/api/coordinator/dashboard": coordDash,
    "/api/admin/dashboard": adminDash,
    "/api/admin/audit/verify": auditVerify,
  } as const;

  it.each(cases)("$method $path enforces $roles", async ({ method, path, roles }) => {
    const h = handlers[path as keyof typeof handlers];
    const call = (as: { id: string } | null) => f.call(h, as, { method });
    if (roles === "PUBLIC") return expect((await call(null)).status).toBe(200);
    expect((await call(null)).status).toBe(401);
    for (const role of [
      "CANDIDATE",
      "HR",
      "COMPANY_ADMIN",
      "PLACEMENT_COORDINATOR",
      "PLATFORM_ADMIN",
    ] as const) {
      const u = f.login(await f.makeUser(f.db, { role }));
      const status = (await call(u)).status;
      if (Array.isArray(roles) && roles.includes(role)) expect(status).toBe(200);
      else expect(status).toBe(403);
    }
  });
});

describe("coordinator dashboard distinct-candidate suppression", () => {
  it("suppresses a group when 1 student holds k verified offers at the same company and role", async () => {
    const inst = await makeInstitution(f.db);
    const coord = f.login(
      await f.makeUser(f.db, { role: "PLACEMENT_COORDINATOR", institutionId: inst.id }),
    );
    const stud = await f.makeUser(f.db, { institutionId: inst.id });
    for (let i = 0; i < 5; i++) {
      await f.offer(f.db, {
        org: f.alpha,
        cand: stud,
        role: "repeat-role",
        status: "VERIFIED",
        ctc: 7_654_321 + i * 1000,
      });
    }
    const dash = await getCoordinatorDashboard(f.db, coord, 5);
    expect(dash.compensation).toEqual([
      {
        company: "Alpha Corp",
        role: "repeat-role",
        verifiedOffers: 5,
        stats: "NOT_ENOUGH_DATA",
      },
    ]);
    expect(JSON.stringify(dash)).not.toContain("7654321");
  });
});
