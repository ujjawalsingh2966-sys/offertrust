import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { eq, sql, type SQL } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.hoisted(() => {
  process.env.APP_URL = "http://localhost:3000";
  process.env.DOCUMENT_ENCRYPTION_KEY = "NSW9EbgLX75ytTb0ZyTy9/oqc3s2XbXdITIAopt8DNY=";
  process.env.SIGNING_PRIVATE_KEY =
    "MC4CAQAwBQYDK2VwBCIEICfkYEYp2vDCOPBZObyZmxo62rB7vgGuokrA2YK5H555";
});
import { schema, type Db } from "../../src/server/db/client";
import { DEMO_PASSWORD, seedDemo } from "../../src/server/db/seed";
import { login } from "../../src/server/services/auth";
import { verifyAuditChain } from "../../src/server/services/audit";
import { getTransparency } from "../../src/server/services/transparency";
import { publicVerify } from "../../src/server/services/verify";
import { createTestDb } from "../helpers/test-db";

let db: Db;
let close: () => Promise<void>;
// Db.execute is typed per-driver (unknown result); both drivers return { rows }.
const run = async (q: SQL) =>
  ((await db.execute(q)) as unknown as { rows: Record<string, unknown>[] }).rows;
const sha = (f: string) =>
  createHash("sha256")
    .update(readFileSync(`fixtures/${f}`))
    .digest("hex");

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  expect((await seedDemo(db, { password: DEMO_PASSWORD })).seeded).toBe(true);
}, 120_000);
afterAll(() => close());

describe("seedDemo", () => {
  it("is idempotent", async () => {
    const count = async () =>
      (await run(sql`select (select count(*) from users) u, (select count(*) from offers) o`))[0];
    const before = await count();
    expect((await seedDemo(db, { password: DEMO_PASSWORD })).seeded).toBe(false);
    expect(await count()).toEqual(before);
  });

  it("lets every demo account log in", async () => {
    const all = await db.select({ email: schema.users.email }).from(schema.users);
    expect(all.length).toBeGreaterThanOrEqual(16);
    for (const { email } of all) {
      await expect(login(db, { email, password: DEMO_PASSWORD })).resolves.toMatchObject({
        user: { email },
      });
    }
  }, 60_000);

  it("verifies the committed genuine letter and flags the tampered one", async () => {
    const ok = await publicVerify(db, { sha256: sha("genuine.pdf") });
    expect(ok).toMatchObject({ status: "VERIFIED", signatureValid: true });
    expect((await publicVerify(db, { sha256: sha("tampered.pdf") })).status).toBe("NOT_REGISTERED");
  });

  it("has transparency groups both above and below k, a blacklist and queues", async () => {
    const rows = await run(
      sql`select count(*)::int n from offers where verification_status='VERIFIED' group by org_id, normalized_role`,
    );
    const sizes = rows.map((r) => Number(r.n));
    expect(sizes.some((n) => n >= 5)).toBe(true);
    expect(sizes.some((n) => n < 5)).toBe(true);
    const bl = await db.select().from(schema.blacklistEntries);
    expect(bl.map((b) => b.status).sort()).toEqual(["ACTIVE", "ACTIVE", "UNDER_APPEAL"]);
    const pending = await db
      .select({ orgId: schema.offers.orgId })
      .from(schema.offers)
      .where(eq(schema.offers.verificationStatus, "PENDING_VERIFICATION"));
    expect(pending.some((p) => p.orgId) && pending.some((p) => !p.orgId)).toBe(true);
  });

  it("keeps the audit chain valid", async () => {
    expect((await verifyAuditChain(db)).ok).toBe(true);
  });

  it("publishes transparency stats only for groups with >= k distinct registered candidates", async () => {
    const t = await getTransparency(db);
    expect(t.byCompanyRole.some((g) => g.stats !== "NOT_ENOUGH_DATA")).toBe(true);
    expect(t.byCompanyRole.some((g) => g.stats === "NOT_ENOUGH_DATA")).toBe(true);

    const acmeSwe = t.byCompanyRole.find(
      (g) => g.company === "Acme Technologies" && g.role === "software engineer",
    );
    expect(acmeSwe).toBeDefined();
    expect(acmeSwe!.stats).not.toBe("NOT_ENOUGH_DATA");

    const globexSwe = t.byCompanyRole.find(
      (g) => g.company === "Globex Systems" && g.role === "software engineer",
    );
    expect(globexSwe).toBeDefined();
    expect(globexSwe!.stats).not.toBe("NOT_ENOUGH_DATA");

    const acmeAnalyst = t.byCompanyRole.find(
      (g) => g.company === "Acme Technologies" && g.role === "data analyst",
    );
    expect(acmeAnalyst).toEqual({
      company: "Acme Technologies",
      role: "data analyst",
      verifiedOffers: 5,
      stats: "NOT_ENOUGH_DATA",
    });

    const acmePm = t.byCompanyRole.find(
      (g) => g.company === "Acme Technologies" && g.role === "product manager",
    );
    expect(acmePm?.stats).toBe("NOT_ENOUGH_DATA");

    const globexQa = t.byCompanyRole.find(
      (g) => g.company === "Globex Systems" && g.role === "qa engineer",
    );
    expect(globexQa?.stats).toBe("NOT_ENOUGH_DATA");
  });
});

describe("scripts/seed.ts", () => {
  it("refuses to run in production without SEED_PASSWORD", () => {
    const env: NodeJS.ProcessEnv & Record<string, string | undefined> = {
      ...process.env,
      NODE_ENV: "production",
      CRON_SECRET: "x".repeat(16),
      DATABASE_URL: "pglite://memory",
    };
    delete env.SEED_PASSWORD;
    expect(() =>
      execFileSync(process.execPath, ["--import", "tsx", "scripts/seed.ts"], {
        env,
        stdio: "pipe",
      }),
    ).toThrow(/SEED_PASSWORD is required/);
  }, 180_000); // cold tsx subprocess loads the whole DB layer; slow when the full suite runs in parallel
});
