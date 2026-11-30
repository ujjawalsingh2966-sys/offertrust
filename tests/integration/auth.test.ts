import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { resetTestDeps, setTestDeps } from "../../src/server/http/deps";
import { schema } from "../../src/server/db/client";
import { hashPassword } from "../../src/server/security/password";
import { verifyAuditChain } from "../../src/server/services/audit";
import { call, ORIGIN } from "../helpers/http";
import { createTestDb, makeInstitution, makeOrg, makeUser } from "../helpers/test-db";
import { POST as register } from "../../src/app/api/auth/register/route";
import { POST as login } from "../../src/app/api/auth/login/route";
import { POST as logout } from "../../src/app/api/auth/logout/route";
import { GET as me } from "../../src/app/api/auth/me/route";
import { GET as institutionsRoute } from "../../src/app/api/institutions/route";
import { GET as health } from "../../src/app/api/health/route";

let t: Awaited<ReturnType<typeof createTestDb>>;

beforeAll(async () => {
  t = await createTestDb();
});
afterAll(() => t.close());
beforeEach(() => {
  resetTestDeps();
  setTestDeps({ db: t.db, appOrigin: () => ORIGIN });
});

const PW = "correct horse battery";
const cookieOf = (res: Response) => res.headers.get("set-cookie")!.split(";")[0];

describe("registration", () => {
  it("registers a candidate and audits it", async () => {
    const inst = await makeInstitution(t.db);
    const res = await call(register, "POST", "/api/auth/register", {
      role: "CANDIDATE",
      fullName: "Asha",
      email: "  Asha@Example.com ",
      password: PW,
      institutionId: inst.id,
    });
    expect(res.status).toBe(201);
    const [u] = await t.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, "asha@example.com"));
    expect(u).toMatchObject({ role: "CANDIDATE", institutionId: inst.id });
    expect(u.passwordHash).not.toContain(PW);
    expect((await verifyAuditChain(t.db)).ok).toBe(true);
  });

  it("registers a company admin with a PENDING organization", async () => {
    const res = await call(register, "POST", "/api/auth/register", {
      role: "COMPANY_ADMIN",
      fullName: "Cara",
      email: "cara@acmecorp.test",
      password: PW,
      legalName: "Acme Corp",
      emailDomain: "AcmeCorp.test",
    });
    expect(res.status).toBe(201);
    const [org] = await t.db
      .select()
      .from(schema.organizations)
      .where(eq(schema.organizations.emailDomain, "acmecorp.test"));
    expect(org.status).toBe("PENDING");
    expect(org.adminUserId).not.toBeNull();
  });

  it("registers HR with a PENDING membership under a verified org and notifies its admin", async () => {
    const admin = await makeUser(t.db, { role: "COMPANY_ADMIN" });
    const org = await makeOrg(t.db, {
      status: "VERIFIED",
      emailDomain: "hrco.test",
      adminUserId: admin.id,
    });
    const res = await call(register, "POST", "/api/auth/register", {
      role: "HR",
      fullName: "Hari",
      email: "hari@hrco.test",
      password: PW,
      orgId: org.id,
    });
    expect(res.status).toBe(201);
    const [m] = await t.db
      .select()
      .from(schema.orgMemberships)
      .where(eq(schema.orgMemberships.orgId, org.id));
    expect(m.status).toBe("PENDING");
    const n = await t.db
      .select()
      .from(schema.notifications)
      .where(eq(schema.notifications.userId, admin.id));
    expect(n).toHaveLength(1);
  });

  it("auto-attaches pre-registration issued offers matching candidate email", async () => {
    const inst = await makeInstitution(t.db);
    const org = await makeOrg(t.db, { status: "VERIFIED" });
    const [issued] = await t.db
      .insert(schema.offers)
      .values({
        publicCode: "OT-2026-PREREG-0001",
        orgId: org.id,
        candidateId: null,
        candidateEmail: "PreReg@Example.com",
        roleTitle: "Engineer",
        ctcTotal: 1000000,
        ctcFixed: 800000,
        ctcVariable: 200000,
        verificationStatus: "VERIFIED",
        source: "ISSUED",
      })
      .returning();
    const res = await call(register, "POST", "/api/auth/register", {
      role: "CANDIDATE",
      fullName: "Pre Reg",
      email: "prereg@example.com",
      password: PW,
      institutionId: inst.id,
    });
    expect(res.status).toBe(201);
    const { userId } = await res.json();
    const [updated] = await t.db
      .select({ candidateId: schema.offers.candidateId })
      .from(schema.offers)
      .where(eq(schema.offers.id, issued.id));
    expect(updated.candidateId).toBeNull();
    // Simulate a successfully validated ownership proof; only then may login claim it.
    await t.db.update(schema.users).set({ emailVerified: true }).where(eq(schema.users.id, userId));
    const signedIn = await call(login, "POST", "/api/auth/login", {
      email: "prereg@example.com",
      password: PW,
    });
    expect(signedIn.status).toBe(200);
    const [claimed] = await t.db
      .select()
      .from(schema.offers)
      .where(eq(schema.offers.id, issued.id));
    expect(claimed.candidateId).toBe(userId);
  });
});

describe("session lifecycle", () => {
  it("login sets an HttpOnly SameSite=Lax cookie; me works; logout invalidates immediately", async () => {
    const u = await makeUser(t.db, {
      email: "login@example.com",
      passwordHash: await hashPassword(PW),
    });
    const res = await call(login, "POST", "/api/auth/login", {
      email: "LOGIN@example.com",
      password: PW,
    });
    expect(res.status).toBe(200);
    const flags = res.headers.get("set-cookie")!;
    expect(flags).toMatch(/HttpOnly/);
    expect(flags).toMatch(/SameSite=Lax/);
    expect(flags).toMatch(/Path=\//);
    const cookie = cookieOf(res);
    expect(cookie).toMatch(/^session=/);

    const who = await call(me, "GET", "/api/auth/me", undefined, { cookie });
    expect((await who.json()).user.id).toBe(u.id);

    const out = await call(logout, "POST", "/api/auth/logout", undefined, { cookie });
    expect(out.status).toBe(200);
    expect(out.headers.get("set-cookie")).toMatch(/Max-Age=0/);
    expect((await call(me, "GET", "/api/auth/me", undefined, { cookie })).status).toBe(401);
  });

  it("unauthenticated me/logout are 401", async () => {
    expect((await call(me, "GET", "/api/auth/me")).status).toBe(401);
    expect((await call(logout, "POST", "/api/auth/logout")).status).toBe(401);
  });
});

describe("public routes", () => {
  it("lists institutions and reports health", async () => {
    await makeInstitution(t.db, { name: "Zeta Institute" });
    const list = await (await call(institutionsRoute, "GET", "/api/institutions")).json();
    expect(list.institutions.map((i: { name: string }) => i.name)).toContain("Zeta Institute");
    const h = await call(health, "GET", "/api/health");
    expect(h.status).toBe(200);
    expect(await h.json()).toEqual({ status: "ok" });
  });
});
