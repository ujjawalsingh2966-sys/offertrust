import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { resetTestDeps, setTestDeps } from "../../src/server/http/deps";
import { schema } from "../../src/server/db/client";
import { hashPassword } from "../../src/server/security/password";
import { bootstrapAdmins } from "../../src/server/services/auth";
import { call, ORIGIN } from "../helpers/http";
import { createTestDb, makeInstitution, makeOrg, makeUser } from "../helpers/test-db";
import { POST as register } from "../../src/app/api/auth/register/route";
import { POST as login } from "../../src/app/api/auth/login/route";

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
const reg = (body: unknown) => call(register, "POST", "/api/auth/register", body);
const userCount = async () => (await t.db.select().from(schema.users)).length;

describe("registration is server-assigned and strict", () => {
  it.each([
    ["role injection on candidate form", { role: "CANDIDATE", status: "SUSPENDED" }],
    ["PLATFORM_ADMIN role", { role: "PLATFORM_ADMIN" }],
    ["PLACEMENT_COORDINATOR role", { role: "PLACEMENT_COORDINATOR" }],
    ["unknown role", { role: "ROOT" }],
    ["short password", { role: "CANDIDATE", password: "short" }],
  ])("%s => 400, no account", async (_n, extra) => {
    const inst = await makeInstitution(t.db);
    const before = await userCount();
    const res = await reg({
      fullName: "X",
      email: "inject@example.com",
      password: PW,
      institutionId: inst.id,
      ...extra,
    });
    expect(res.status).toBe(400);
    expect(await userCount()).toBe(before);
  });

  it("duplicate email (case-insensitive) => 409", async () => {
    const inst = await makeInstitution(t.db);
    const body = { role: "CANDIDATE", fullName: "D", password: PW, institutionId: inst.id };
    expect((await reg({ ...body, email: "dup@example.com" })).status).toBe(201);
    expect((await reg({ ...body, email: "DUP@example.com" })).status).toBe(409);
  });

  it("unknown institution => 400", async () => {
    const res = await reg({
      role: "CANDIDATE",
      fullName: "N",
      email: "ni@example.com",
      password: PW,
      institutionId: crypto.randomUUID(),
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error.details.fields.institutionId).toBeDefined();
  });

  it("HR into a PENDING org is rejected; HR with another domain is rejected", async () => {
    const pending = await makeOrg(t.db, { emailDomain: "pend.test" });
    const verified = await makeOrg(t.db, { status: "VERIFIED", emailDomain: "ver.test" });
    const hr = { role: "HR", fullName: "H", password: PW };
    expect((await reg({ ...hr, email: "h1@pend.test", orgId: pending.id })).status).toBe(400);
    const bad = await reg({ ...hr, email: "h2@other.test", orgId: verified.id });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.details.fields.email).toBeDefined();
  });

  it("company: domain mismatch, free domain and existing domain rejected", async () => {
    const co = { role: "COMPANY_ADMIN", fullName: "C", password: PW, legalName: "Co" };
    expect((await reg({ ...co, email: "c@a.test", emailDomain: "b.test" })).status).toBe(400);
    expect((await reg({ ...co, email: "c@gmail.com", emailDomain: "gmail.com" })).status).toBe(400);
    expect((await reg({ ...co, email: "c@taken.test", emailDomain: "taken.test" })).status).toBe(
      201,
    );
    expect((await reg({ ...co, email: "d@taken.test", emailDomain: "taken.test" })).status).toBe(
      409,
    );
  });

  it("missing or foreign Origin => 403", async () => {
    const mk = (headers: Record<string, string>) =>
      register(new Request(`${ORIGIN}/api/auth/register`, { method: "POST", headers, body: "{}" }));
    expect((await mk({})).status).toBe(403);
    expect((await mk({ origin: "https://evil.example" })).status).toBe(403);
  });
});

describe("login", () => {
  it("wrong password and unknown email are indistinguishable; suspended cannot log in", async () => {
    await makeUser(t.db, { email: "real@example.com", passwordHash: await hashPassword(PW) });
    await makeUser(t.db, {
      email: "susp@example.com",
      passwordHash: await hashPassword(PW),
      status: "SUSPENDED",
    });
    const attempt = (email: string, password: string) =>
      call(login, "POST", "/api/auth/login", { email, password });
    const wrong = await attempt("real@example.com", "not the password");
    const unknown = await attempt("nobody@example.com", "not the password");
    const susp = await attempt("susp@example.com", PW);
    expect(wrong.status).toBe(401);
    for (const r of [unknown, susp]) {
      expect(r.status).toBe(wrong.status);
      expect(r.headers.get("set-cookie")).toBeNull();
    }
    const bodies = await Promise.all([wrong, unknown, susp].map((r) => r.json()));
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[2]).toEqual(bodies[0]);
    expect(bodies[0].error.message).toBe("Invalid email or password");
  });

  it("locks an email after 5 failures even with the right password; successes are not counted", async () => {
    await makeUser(t.db, { email: "lock@example.com", passwordHash: await hashPassword(PW) });
    const attempt = (password: string) =>
      call(login, "POST", "/api/auth/login", { email: "lock@example.com", password });
    for (let i = 0; i < 3; i++) expect((await attempt(PW)).status).toBe(200);
    for (let i = 0; i < 5; i++) expect((await attempt("wrong password!")).status).toBe(401);
    const locked = await attempt(PW);
    expect(locked.status).toBe(429);
    expect(Number(locked.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("sets Secure on the cookie in production with the __Host- name", async () => {
    await makeUser(t.db, {
      email: "prod@example.com",
      emailVerified: true,
      passwordHash: await hashPassword(PW),
    });
    vi.stubEnv("NODE_ENV", "production");
    try {
      const res = await call(login, "POST", "/api/auth/login", {
        email: "prod@example.com",
        password: PW,
      });
      const c = res.headers.get("set-cookie")!;
      expect(c).toMatch(/^__Host-session=/);
      expect(c).toMatch(/; Secure/);
      expect(c).toMatch(/HttpOnly/);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("bootstrapAdmins", () => {
  it("is idempotent and never stores the plain password", async () => {
    expect(await bootstrapAdmins(t.db, ["Boss@Example.com"], "bootstrap-secret-1")).toEqual([
      "boss@example.com",
    ]);
    expect(await bootstrapAdmins(t.db, ["boss@example.com"], "bootstrap-secret-1")).toEqual([]);
    const [u] = await t.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, "boss@example.com"));
    expect(u.role).toBe("PLATFORM_ADMIN");
    expect(u.passwordHash).not.toContain("bootstrap-secret-1");
  });
});
