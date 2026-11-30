import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { createTestDb } from "../helpers/test-db";
import { migrate } from "drizzle-orm/pglite/migrator";

let t: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(() => t.close());

async function sqlState(p: Promise<unknown>) {
  const e = (await p.then(
    () => null,
    (x: unknown) => x,
  )) as { cause?: { code?: string; message?: string } } | null;
  expect(e).not.toBeNull();
  return e!.cause!;
}

describe("migrations from empty to latest on PGlite", () => {
  it("create every schema table", async () => {
    const r = await t.client.query<{ t: string }>(
      `select table_name t from information_schema.tables where table_schema = 'public'`,
    );
    const names = r.rows.map((x) => x.t);
    for (const name of ["users", "organizations", "offers", "audit_events", "rate_limits"]) {
      expect(names).toContain(name);
    }
  });

  it("make audit_events reject UPDATE, DELETE and TRUNCATE", async () => {
    await t.client.exec(
      `insert into audit_events (action, prev_hash, hash)
       values ('T', repeat('0', 64), repeat('1', 64))`,
    );
    for (const stmt of [
      sql`update audit_events set action = 'X'`,
      sql`delete from audit_events`,
      sql`truncate audit_events`,
    ]) {
      const cause = await sqlState(t.db.execute(stmt));
      expect(cause.code).toBe("42501");
    }
    const r = await t.client.query<{ c: number }>(`select count(*)::int c from audit_events`);
    expect(r.rows[0].c).toBe(1);
  });

  it("are idempotent when re-run on a migrated database", async () => {
    await migrate(t.db as never, { migrationsFolder: "drizzle" });
  });
});
