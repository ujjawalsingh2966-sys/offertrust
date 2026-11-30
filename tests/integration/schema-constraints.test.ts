import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { schema } from "../../src/server/db/client";
import { createTestDb, makeOrg } from "../helpers/test-db";

// Same constraints as schema-a, but against the production migrations (Req 9.4, 9.7, 13.4, 51.3).
let t: Awaited<ReturnType<typeof createTestDb>>;
let orgId: string;
let n = 0;
const offer = (o: Record<string, unknown> = {}) => ({
  publicCode: `OT-2025-${++n}`,
  verificationStatus: "VERIFIED" as const,
  source: "ISSUED" as const,
  ctcTotal: 1000,
  ctcFixed: 700,
  ctcVariable: 300,
  ...o,
});
const insert = (o?: Record<string, unknown>) =>
  t.db.insert(schema.offers).values(offer(o) as typeof schema.offers.$inferInsert);

async function sqlState(p: Promise<unknown>) {
  const e = (await p.then(
    () => null,
    (x: unknown) => x,
  )) as { cause?: { code?: string } } | null;
  expect(e).not.toBeNull();
  return e!.cause!.code;
}

beforeAll(async () => {
  t = await createTestDb();
  orgId = (await makeOrg(t.db)).id;
});
afterAll(() => t.close());

describe("schema constraints on migrated database", () => {
  it("rejects compensation where fixed + variable exceeds total", async () => {
    await insert();
    expect(await sqlState(insert({ ctcFixed: 800, ctcVariable: 300 }))).toBe("23514");
  });

  it("rejects a duplicate terms fingerprint within one organization", async () => {
    await insert({ orgId, termsFingerprint: "fp" });
    expect(await sqlState(insert({ orgId, termsFingerprint: "fp" }))).toBe("23505");
  });

  it("rejects a duplicate public code", async () => {
    await insert({ publicCode: "DUP" });
    expect(await sqlState(insert({ publicCode: "DUP" }))).toBe("23505");
  });

  it("rejects a verification status outside the enum", async () => {
    expect(await sqlState(insert({ verificationStatus: "MOSTLY_VERIFIED" }))).toBe("22P02");
    expect(await sqlState(t.db.execute(sql`update offers set verification_status = 'NOPE'`))).toBe(
      "22P02",
    );
  });
});
