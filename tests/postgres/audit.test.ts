import { afterAll, beforeAll, expect, it } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { runMigrations } from "../../src/server/db/migrate";
import { schema, type Db } from "../../src/server/db/client";
import { appendAudit, verifyAuditChain } from "../../src/server/services/audit";

// Never run this suite against a deployment or a user-supplied production database.
const raw = process.env.POSTGRES_TEST_DATABASE_URL;
if (!raw)
  throw new Error("POSTGRES_TEST_DATABASE_URL is required for the isolated PostgreSQL suite");
const url = new URL(raw);
if (
  !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
  url.pathname !== "/offertrust_ci"
) {
  throw new Error("PostgreSQL tests require a local disposable offertrust_ci database");
}
const pool = new Pool({ connectionString: raw, max: 8 });
const db: Db = drizzle({ client: pool, schema });
beforeAll(async () => {
  await runMigrations(raw);
  const { rows } = await pool.query("select count(*)::int as n from audit_events");
  if (rows[0].n !== 0) throw new Error("PostgreSQL tests require a fresh empty database");
});
afterAll(() => pool.end());

it("serializes audit appends across distinct PostgreSQL connections without a fork", async () => {
  const connections = await Promise.all(Array.from({ length: 8 }, () => pool.connect()));
  try {
    const pids = await Promise.all(
      connections.map((c) => c.query("select pg_backend_pid() as pid")),
    );
    expect(new Set(pids.map((r) => r.rows[0].pid)).size).toBe(8);
    await Promise.all(
      connections.map(async (client, i) => {
        const connectionDb: Db = drizzle({ client, schema });
        await connectionDb.transaction(async (tx) => {
          await tx.insert(schema.institutions).values({ name: `Concurrent institute ${i}` });
          await appendAudit(tx, {
            action: "CONCURRENT_WRITE",
            targetType: "test",
            metadata: { i },
          });
        });
      }),
    );
  } finally {
    connections.forEach((c) => c.release());
  }
  expect(await verifyAuditChain(db)).toMatchObject({ ok: true, count: 8 });
  const { rows } = await pool.query("select count(distinct prev_hash)::int as n from audit_events");
  expect(rows[0].n).toBe(8);
});

it("rolls back the business write and audit together", async () => {
  await expect(
    db.transaction(async (tx) => {
      await tx.insert(schema.institutions).values({ name: "Must roll back" });
      await appendAudit(tx, { action: "ROLLBACK", targetType: "test" });
      throw new Error("abort business write");
    }),
  ).rejects.toThrow("abort business write");
  expect(await verifyAuditChain(db)).toMatchObject({ ok: true, count: 8 });
  expect(
    (await pool.query("select count(*)::int as n from institutions where name = 'Must roll back'"))
      .rows[0].n,
  ).toBe(0);
});

it("database triggers reject UPDATE, DELETE and TRUNCATE", async () => {
  for (const query of [
    "update audit_events set action = 'changed'",
    "delete from audit_events",
    "truncate audit_events",
  ])
    await expect(pool.query(query)).rejects.toThrow(/append-only/);
  expect(await verifyAuditChain(db)).toMatchObject({ ok: true, count: 8 });
});
