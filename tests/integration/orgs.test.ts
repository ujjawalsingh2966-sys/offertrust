import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, makeInstitution, makeOrg, makeUser } from "../helpers/test-db";
import { cookieName, createSession, getSessionUser } from "../../src/server/services/session";
import { getApprovedHrOrgId, getCompanyAdminOrgId } from "../../src/server/services/membership";
import { resetTestDeps, setTestDeps } from "../../src/server/http/deps";
import { schema, type Db } from "../../src/server/db/client";
import { GET as adminOrgs } from "../../src/app/api/admin/orgs/route";
import { POST as verify } from "../../src/app/api/admin/orgs/[id]/verify/route";
import { POST as reject } from "../../src/app/api/admin/orgs/[id]/reject/route";
import { GET as members } from "../../src/app/api/org/members/route";
import { POST as approve } from "../../src/app/api/org/members/[id]/approve/route";
import { POST as revoke } from "../../src/app/api/org/members/[id]/revoke/route";
import { GET as verifiedOrgs } from "../../src/app/api/orgs/verified/route";
import { GET as users } from "../../src/app/api/admin/users/route";
import { POST as suspend } from "../../src/app/api/admin/users/[id]/suspend/route";
import { POST as reactivate } from "../../src/app/api/admin/users/[id]/reactivate/route";
import { POST as coordinators } from "../../src/app/api/admin/coordinators/route";

const ORIGIN = "http://localhost:3000";
const { orgMemberships, auditEvents, notifications } = schema;
let db: Db;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await createTestDb());
}, 60_000);
afterAll(async () => {
  resetTestDeps();
  await close();
});
beforeEach(() => setTestDeps({ db, appOrigin: () => ORIGIN }));

async function headers(userId: string) {
  const { token } = await createSession(db, userId);
  return {
    cookie: `${cookieName(false)}=${token}`,
    origin: ORIGIN,
    "content-type": "application/json",
  };
}
const post = async (
  handler: (r: Request, c?: { params?: Promise<Record<string, string>> }) => Promise<Response>,
  userId: string,
  id?: string,
  body?: unknown,
) =>
  handler(
    new Request(`${ORIGIN}/api/x`, {
      method: "POST",
      headers: await headers(userId),
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: id ?? "" }) },
  );
const actions = async (action: string) =>
  (await db.select().from(auditEvents)).filter((e) => e.action === action);

async function setup() {
  const admin = await makeUser(db, { role: "PLATFORM_ADMIN" });
  const adminA = await makeUser(db, { role: "COMPANY_ADMIN" });
  const adminB = await makeUser(db, { role: "COMPANY_ADMIN" });
  const orgA = await makeOrg(db, { adminUserId: adminA.id });
  const orgB = await makeOrg(db, { adminUserId: adminB.id });
  const hrB = await makeUser(db, { role: "HR" });
  const [m] = await db
    .insert(orgMemberships)
    .values({ orgId: orgB.id, userId: hrB.id })
    .returning();
  return { admin, adminA, adminB, orgA, orgB, hrB, m };
}

describe("organization verification", () => {
  it("verify/reject: role, reason, conflict, notification and audit", async () => {
    const s = await setup();
    expect((await post(verify, s.adminA.id, s.orgA.id)).status).toBe(403);
    expect((await post(reject, s.admin.id, s.orgA.id, {})).status).toBe(400);
    expect((await post(reject, s.admin.id, s.orgA.id, { reason: "short" })).status).toBe(400);

    expect((await post(verify, s.admin.id, s.orgA.id)).status).toBe(200);
    expect((await post(verify, s.admin.id, s.orgA.id)).status).toBe(409);
    expect((await actions("ORG_VERIFIED")).length).toBeGreaterThanOrEqual(1);

    expect(
      (await post(reject, s.admin.id, s.orgB.id, { reason: "Domain does not match" })).status,
    ).toBe(200);
    const [orgB] = await db
      .select()
      .from(schema.organizations)
      .where(eq(schema.organizations.id, s.orgB.id));
    expect(orgB).toMatchObject({ status: "REJECTED", rejectionReason: "Domain does not match" });
    const notes = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, s.adminB.id));
    expect(notes[0].payload).toMatchObject({ body: "Domain does not match" });
    expect((await actions("ORG_REJECTED")).length).toBe(1);

    const verified = await (await verifiedOrgs(new Request(`${ORIGIN}/api/orgs/verified`))).json();
    expect(verified.organizations.map((o: { id: string }) => o.id)).toContain(s.orgA.id);
    expect(verified.organizations.map((o: { id: string }) => o.id)).not.toContain(s.orgB.id);

    const pending = await adminOrgs(
      new Request(`${ORIGIN}/api/admin/orgs?status=REJECTED`, {
        headers: await headers(s.admin.id),
      }),
    );
    expect((await pending.json()).organizations).toHaveLength(1);
  });
});

describe("membership", () => {
  it("is tenant-scoped, and only APPROVED in a VERIFIED org counts", async () => {
    const s = await setup();
    expect(await getCompanyAdminOrgId(db, s.adminA.id)).toBe(s.orgA.id);
    // Org A's admin cannot touch org B's HR.
    expect((await post(approve, s.adminA.id, s.m.id)).status).toBe(404);
    expect((await post(revoke, s.adminA.id, s.m.id)).status).toBe(404);

    expect(await getApprovedHrOrgId(db, s.hrB.id)).toBeNull(); // PENDING
    expect((await post(approve, s.adminB.id, s.m.id)).status).toBe(200);
    expect(await getApprovedHrOrgId(db, s.hrB.id)).toBeNull(); // org still PENDING
    await db
      .update(schema.organizations)
      .set({ status: "VERIFIED" })
      .where(eq(schema.organizations.id, s.orgB.id));
    expect(await getApprovedHrOrgId(db, s.hrB.id)).toBe(s.orgB.id);
    expect((await post(approve, s.adminB.id, s.m.id)).status).toBe(409);

    const list = await members(
      new Request(`${ORIGIN}/api/org/members`, { headers: await headers(s.adminB.id) }),
    );
    expect((await list.json()).members).toHaveLength(1);

    expect((await post(revoke, s.adminB.id, s.m.id)).status).toBe(200);
    expect(await getApprovedHrOrgId(db, s.hrB.id)).toBeNull();
    expect((await actions("MEMBERSHIP_REVOKED")).length).toBe(1);
    const n = await db.select().from(notifications).where(eq(notifications.userId, s.hrB.id));
    expect(n.map((x) => x.type)).toEqual(
      expect.arrayContaining(["MEMBERSHIP_APPROVED", "MEMBERSHIP_REVOKED"]),
    );
    expect((await post(approve, s.hrB.id, s.m.id)).status).toBe(403);
  });
});

describe("user administration", () => {
  it("suspend kills sessions, self-suspend is forbidden, reactivate works, all audited", async () => {
    const admin = await makeUser(db, { role: "PLATFORM_ADMIN" });
    const victim = await makeUser(db);
    const { token } = await createSession(db, victim.id);
    expect(await getSessionUser(db, token)).not.toBeNull();

    expect((await post(suspend, admin.id, victim.id, { reason: "short" })).status).toBe(400);
    expect(
      (await post(suspend, victim.id, admin.id, { reason: "long enough reason" })).status,
    ).toBe(403);
    expect((await post(suspend, admin.id, admin.id, { reason: "long enough reason" })).status).toBe(
      403,
    );
    expect(
      (await post(suspend, admin.id, victim.id, { reason: "Repeated fraud reports" })).status,
    ).toBe(200);
    expect(await getSessionUser(db, token)).toBeNull();
    const sessionRows = await db
      .select()
      .from(schema.sessions)
      .where(eq(schema.sessions.userId, victim.id));
    expect(sessionRows).toHaveLength(0);
    expect((await actions("USER_SUSPENDED")).length).toBe(1);

    expect((await post(reactivate, admin.id, victim.id)).status).toBe(200);
    const [row] = await db.select().from(schema.users).where(eq(schema.users.id, victim.id));
    expect(row).toMatchObject({ status: "ACTIVE", suspendedReason: null });
    expect((await actions("USER_REACTIVATED")).length).toBe(1);
    expect(
      (
        await post(suspend, admin.id, "00000000-0000-4000-8000-000000000000", {
          reason: "long enough reason",
        })
      ).status,
    ).toBe(404);
  });

  it("creates a coordinator scoped to one institution; search paginates", async () => {
    const admin = await makeUser(db, { role: "PLATFORM_ADMIN" });
    const inst = await makeInstitution(db);
    const body = {
      fullName: "Coord One",
      email: "Coord@Example.test",
      password: "a-long-password-1",
      institutionId: inst.id,
    };
    expect(
      (await post(coordinators, admin.id, undefined, { ...body, role: "PLATFORM_ADMIN" })).status,
    ).toBe(400);
    const res = await post(coordinators, admin.id, undefined, body);
    expect(res.status).toBe(201);
    const [c] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, (await res.json()).id));
    expect(c).toMatchObject({
      role: "PLACEMENT_COORDINATOR",
      institutionId: inst.id,
      email: "coord@example.test",
    });
    expect((await post(coordinators, admin.id, undefined, body)).status).toBe(409);
    expect(
      (
        await post(coordinators, admin.id, undefined, {
          ...body,
          email: "z@example.test",
          password: "short",
        })
      ).status,
    ).toBe(400);
    const audit = await actions("COORDINATOR_CREATED");
    expect(JSON.stringify(audit)).not.toContain("a-long-password-1");

    const h = await headers(admin.id);
    const found = await users(
      new Request(`${ORIGIN}/api/admin/users?q=coord&role=PLACEMENT_COORDINATOR&limit=50`, {
        headers: h,
      }),
    );
    expect((await found.json()).users).toHaveLength(1);
    expect(
      (await users(new Request(`${ORIGIN}/api/admin/users?limit=51`, { headers: h }))).status,
    ).toBe(400);
    const page = await users(
      new Request(`${ORIGIN}/api/admin/users?limit=1&offset=1`, { headers: h }),
    );
    expect((await page.json()).users).toHaveLength(1);
    const cand = await makeUser(db);
    expect(
      (await users(new Request(`${ORIGIN}/api/admin/users`, { headers: await headers(cand.id) })))
        .status,
    ).toBe(403);
  });
});
