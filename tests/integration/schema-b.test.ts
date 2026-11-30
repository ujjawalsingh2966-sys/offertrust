import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { pushSchema } from "drizzle-kit/api";
import { sql } from "drizzle-orm";
import * as schema from "../../src/server/db/schema";
import { AUDIT_IMMUTABLE_SQL } from "../../src/server/db/sql/audit-immutable.sql";

const client = new PGlite();
const db = drizzle({ client, schema });

// Drizzle wraps driver errors; the SQLSTATE and server message live on `cause`.
async function failure(p: Promise<unknown>) {
  const e = (await p.then(
    () => null,
    (x: unknown) => x,
  )) as { cause?: { code?: string; message?: string } } | null;
  expect(e).not.toBeNull();
  return e!.cause!;
}

let n = 0;
async function user(role: "HR" | "CANDIDATE" | "PLATFORM_ADMIN" = "PLATFORM_ADMIN") {
  const [inst] = await db
    .insert(schema.institutions)
    .values({ name: `inst${n++}` })
    .returning();
  const [u] = await db
    .insert(schema.users)
    .values({
      role,
      fullName: "x",
      email: `u${n++}@x.test`,
      passwordHash: "h",
      institutionId: inst!.id,
    })
    .returning();
  return u!.id;
}

let org: string;
let hr: string;
let cand: string;
let admin: string;

beforeAll(async () => {
  const { apply } = await pushSchema(schema, db as never);
  await apply();
  await client.exec(AUDIT_IMMUTABLE_SQL); // multi-statement: needs the simple protocol
  hr = await user("HR");
  cand = await user("CANDIDATE");
  admin = await user();
  const [o] = await db
    .insert(schema.organizations)
    .values({ legalName: "Acme", emailDomain: "acme.test", dnsToken: "t" })
    .returning();
  org = o!.id;
}, 60_000);

function consentReq(status: "PENDING" | "DENIED") {
  return {
    hrUserId: hr,
    orgId: org,
    candidateId: cand,
    requestedFields: ["ctc"],
    purpose: "p",
    expiresAt: new Date(Date.now() + 1e6),
    status,
  };
}

describe("schema part B", () => {
  it("allows only one PENDING consent request per (org, candidate)", async () => {
    await db.insert(schema.consentRequests).values(consentReq("PENDING"));
    const c = await failure(db.insert(schema.consentRequests).values(consentReq("PENDING")));
    expect(c.code).toBe("23505");
    await db.insert(schema.consentRequests).values(consentReq("DENIED"));
  });

  it("allows one open fraud report per reporter+subject, and re-report once closed", async () => {
    const v = {
      reporterId: cand,
      subjectType: "OFFER",
      subjectRef: "OT-1",
      category: "OTHER",
      description: "d",
    } as const;
    await db.insert(schema.fraudReports).values(v);
    expect((await failure(db.insert(schema.fraudReports).values(v))).code).toBe("23505");
    await db.insert(schema.fraudReports).values({ ...v, status: "DISMISSED" });
  });

  it("allows one enforced blacklist entry per subject and one appeal per entry", async () => {
    const mkReport = async (ref: string) =>
      (
        await db
          .insert(schema.fraudReports)
          .values({
            reporterId: cand,
            subjectType: "ORGANIZATION",
            subjectRef: ref,
            category: "FAKE_OFFER",
            description: "d",
          })
          .returning()
      )[0]!.id;
    const entry = async (ref: string, status: "ACTIVE" | "OVERTURNED" | "UNDER_APPEAL") =>
      db
        .insert(schema.blacklistEntries)
        .values({
          fraudReportId: await mkReport(ref),
          subjectType: "ORGANIZATION",
          subjectId: org,
          reason: "r",
          status,
          createdBy: admin,
        })
        .returning();
    const [first] = await entry("a", "ACTIVE");
    expect((await failure(entry("b", "UNDER_APPEAL"))).code).toBe("23505");
    await entry("c", "OVERTURNED"); // non-enforced duplicates are fine

    const appeal = { blacklistEntryId: first!.id, filedBy: hr, explanation: "e" };
    await db.insert(schema.appeals).values(appeal);
    expect((await failure(db.insert(schema.appeals).values(appeal))).code).toBe("23505");
  });

  it("rate_limits has composite pk (key, window_start)", async () => {
    const w = new Date("2025-01-01T00:00:00Z");
    await db.insert(schema.rateLimits).values({ key: "k", windowStart: w, count: 1 });
    await db
      .insert(schema.rateLimits)
      .values({ key: "k", windowStart: new Date(+w + 1), count: 1 });
    await db.insert(schema.rateLimits).values({ key: "k2", windowStart: w, count: 1 });
    const c = await failure(db.insert(schema.rateLimits).values({ key: "k", windowStart: w }));
    expect(c.code).toBe("23505");
  });

  it("audit_events rejects UPDATE, DELETE and TRUNCATE but allows INSERT", async () => {
    const [e] = await db
      .insert(schema.auditEvents)
      .values({ action: "A", prevHash: "0", hash: "1" })
      .returning();
    expect(e!.seq).toBeGreaterThan(0);
    for (const stmt of [
      sql`UPDATE audit_events SET action = 'B'`,
      sql`DELETE FROM audit_events`,
      sql`TRUNCATE audit_events`,
    ]) {
      const c = await failure(db.execute(stmt));
      expect(c.message).toContain("append-only");
    }
    expect(await db.select().from(schema.auditEvents)).toHaveLength(1);
  });
});
