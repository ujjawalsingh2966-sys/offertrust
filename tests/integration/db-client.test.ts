import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { runMigrations } from "../../src/server/db/migrate";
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

it("creates missing persistent parent directories on a clean checkout and preserves writes after reopening", async () => {
  const root = await mkdtemp(join(tmpdir(), "offertrust-db-client-"));
  try {
    await runMigrations(`pglite://${join(root, "cli", "nested", "db")}`);
    vi.stubEnv("DATABASE_URL", `pglite://${join(root, "runtime", "nested", "db")}`);
    await dbReady();
    await getDb().execute(sql`create table persistence_probe (value text)`);
    await getDb().execute(sql`insert into persistence_probe values ('saved')`);
    await closeDb();
    await dbReady();
    const result = await getDb()
      .select({ value: sql<string>`value` })
      .from(sql`persistence_probe`);
    expect(result).toEqual([{ value: "saved" }]);
  } finally {
    await closeDb();
    const target = resolve(root);
    if (
      dirname(target) !== resolve(tmpdir()) ||
      !basename(target).startsWith("offertrust-db-client-")
    ) {
      throw new Error("Refusing cleanup outside the disposable test directory");
    }
    await rm(target, { recursive: true, force: true });
  }
}, 120_000);
