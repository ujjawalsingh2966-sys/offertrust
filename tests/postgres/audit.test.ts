import { afterAll, beforeAll, expect, it } from "vitest";
import { Pool } from "pg";
import { readFileSync } from "node:fs";
import { processUpload } from "../../src/server/services/upload";
import { makeUser } from "../helpers/test-db";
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

async function assertAuditHeadMatches(expectedCount: number) {
  const { rows: eventStats } = await pool.query<{
    max_seq: number;
    latest_hash: string;
    total: number;
  }>(
    `select
       max(seq)::int as max_seq,
       (select hash from audit_events order by seq desc limit 1) as latest_hash,
       count(*)::int as total
     from audit_events`,
  );
  const { rows: headRows } = await pool.query<{
    last_seq: number;
    head_hash: string;
    event_count: number;
  }>(
    "select last_seq::int as last_seq, head_hash, event_count::int as event_count from audit_head where id = 1",
  );
  expect(headRows).toHaveLength(1);
  expect(headRows[0]).toEqual({
    last_seq: eventStats[0]!.max_seq,
    head_hash: eventStats[0]!.latest_hash,
    event_count: expectedCount,
  });
  expect(eventStats[0]!.total).toBe(expectedCount);
}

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
  await assertAuditHeadMatches(8);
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
  await assertAuditHeadMatches(8);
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
  for (const query of ["delete from audit_head", "truncate audit_head"])
    await expect(pool.query(query)).rejects.toThrow(/audit_head cannot be deleted or truncated/);
  expect(await verifyAuditChain(db)).toMatchObject({ ok: true, count: 8 });
  await assertAuditHeadMatches(8);
});

it("serializes identical uploads on separate PostgreSQL connections and stores one document", async () => {
  const actor = await makeUser(db);
  const bytes = readFileSync("fixtures/genuine.pdf");
  const connections = await Promise.all([pool.connect(), pool.connect()]);
  try {
    const outcomes = await Promise.all(
      connections.map((client) => processUpload(drizzle({ client, schema }), actor, bytes)),
    );
    expect(new Set(outcomes.map((x) => x.id)).size).toBe(1);
    expect(outcomes.filter((x) => x.created)).toHaveLength(1);
    expect((await pool.query("select count(*)::int as n from documents")).rows[0].n).toBe(1);
    expect(await verifyAuditChain(db)).toMatchObject({ ok: true, count: 9 });
  } finally {
    connections.forEach((c) => c.release());
  }
});

it("detects tail-row deletion when audit_events triggers are disabled", async () => {
  const { rows } = await pool.query<{ seq: number }>(
    "select seq::int as seq from audit_events order by seq desc limit 1",
  );
  const tailSeq = rows[0]!.seq;
  await pool.query("alter table audit_events disable trigger user");
  try {
    await pool.query("delete from audit_events where seq = $1", [tailSeq]);
  } finally {
    await pool.query("alter table audit_events enable trigger user");
  }
  expect(await verifyAuditChain(db)).toEqual({ ok: false, brokenSeq: tailSeq });
});
