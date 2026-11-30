import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
vi.hoisted(() => {
  process.env.APP_URL = "http://localhost:3000";
});
import { eq } from "drizzle-orm";
import { GET } from "../../src/app/api/cron/maintenance/route";
import { schema } from "../../src/server/db/client";
import { resetTestDeps, setTestDeps } from "../../src/server/http/deps";
import { runMaintenance } from "../../src/server/services/maintenance";
import { createTestDb, makeUser } from "../helpers/test-db";
let t: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(() => t.close());
afterEach(() => {
  resetTestDeps();
  vi.unstubAllEnvs();
});

it("requires the cron bearer secret even when a browser has an admin session", async () => {
  vi.stubEnv("CRON_SECRET", "maintenance-test-secret-only");
  const admin = await makeUser(t.db, { role: "PLATFORM_ADMIN" });
  setTestDeps({ db: t.db, getSessionUser: async () => admin });
  const attempts: Record<string, string>[] = [
    {},
    { cookie: "session=admin" },
    { authorization: "Bearer incorrect" },
  ];
  for (const headers of attempts) {
    expect(
      (await GET(new Request("http://localhost:3000/api/cron/maintenance", { headers }))).status,
    ).toBe(401);
  }
  expect(
    (
      await GET(
        new Request("http://localhost:3000/api/cron/maintenance", {
          headers: { authorization: "Bearer maintenance-test-secret-only" },
        }),
      )
    ).status,
  ).toBe(200);
  vi.stubEnv("CRON_SECRET", "");
  expect(
    (
      await GET(
        new Request("http://localhost:3000/api/cron/maintenance", {
          headers: { authorization: "Bearer " },
        }),
      )
    ).status,
  ).toBe(401);
});
it("purges only expired operational data and preserves active sessions and counters", async () => {
  const now = new Date("2035-01-10T00:00:00Z");
  const user = await makeUser(t.db);
  await t.db.insert(schema.sessions).values([
    { userId: user.id, tokenHash: "old-test-token-hash", expiresAt: new Date("2035-01-09") },
    { userId: user.id, tokenHash: "active-test-token-hash", expiresAt: new Date("2035-01-11") },
  ]);
  await t.db.insert(schema.rateLimits).values([
    { key: "expired-counter", windowStart: new Date("2035-01-01"), count: 99 },
    { key: "active-counter", windowStart: new Date("2035-01-09"), count: 99 },
  ]);
  await t.db.insert(schema.extractionCache).values([
    { key: "expired-extraction", createdAt: new Date("2035-01-08"), result: {} },
    { key: "active-extraction", createdAt: new Date("2035-01-09T12:00:00Z"), result: {} },
  ]);
  expect(await runMaintenance(t.db, now)).toEqual({
    expiredOffers: 0,
    deletedRateCounters: 1,
    deletedSessions: 1,
    deletedExtractions: 1,
  });
  expect((await t.db.select().from(schema.sessions)).map((row) => row.tokenHash)).toEqual([
    "active-test-token-hash",
  ]);
  expect((await t.db.select().from(schema.rateLimits)).map((row) => row.key)).toEqual([
    "active-counter",
  ]);
  const [event] = await t.db
    .select()
    .from(schema.auditEvents)
    .where(eq(schema.auditEvents.action, "MAINTENANCE_COMPLETED"));
  expect(JSON.stringify(event!.metadata)).not.toMatch(
    /old-test-token-hash|active-test-token-hash|expired-counter|active-counter/,
  );
});
