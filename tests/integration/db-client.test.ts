import { afterEach, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { closeDb, dbReady, getDb } from "../../src/server/db/client";

afterEach(async () => {
  await closeDb();
  vi.unstubAllEnvs();
  vi.resetModules();
});

it("shares one migrated connection across separately loaded server modules", async () => {
  vi.stubEnv("DATABASE_URL", "pglite://memory");
  const first = getDb();
  await dbReady();
  await first.execute(sql`create table connection_probe (value text)`);
  vi.resetModules();
  const otherBundle = await import("../../src/server/db/client");
  expect(otherBundle.getDb()).toBe(first);
  await otherBundle.getDb().execute(sql`insert into connection_probe values ('visible')`);
  const result = await first.select({ value: sql<string>`value` }).from(sql`connection_probe`);
  expect(result).toEqual([{ value: "visible" }]);
  await otherBundle.closeDb();
});
