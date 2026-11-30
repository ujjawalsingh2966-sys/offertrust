import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, makeUser } from "../helpers/test-db";
import { appendAudit, verifyAuditChain, listAuditEvents } from "../../src/server/services/audit";
import { schema, type Db } from "../../src/server/db/client";

let t: Awaited<ReturnType<typeof createTestDb>>;
let db: Db;
const ev = (i: number) => ({ action: `test.${i}`, targetType: "test", targetId: String(i) });

async function seqs(): Promise<number[]> {
  const r = await t.client.query<{ seq: number }>("select seq from audit_events order by seq");
  return r.rows.map((x) => Number(x.seq));
}

beforeAll(async () => {
  t = await createTestDb();
  db = t.db;
});
afterAll(() => t.close());

describe("audit chain (PGlite)", () => {
  it("empty chain is OK", async () => {
    expect(await verifyAuditChain(db)).toMatchObject({ ok: true, count: 0 });
  });

  it("appended events verify, including Date and nested metadata", async () => {
    for (let i = 1; i <= 5; i++) {
      await appendAudit(db, { ...ev(i), metadata: { z: 1, a: { at: new Date(0), n: [i] } } });
    }
    expect(await verifyAuditChain(db)).toMatchObject({ ok: true, count: 5 });
  });

  // PGlite has one connection, so this serializes by itself; it checks the lock path runs and the
  // chain stays linear, not real cross-connection contention.
  it("20 concurrent appends keep a valid chain with unique seq", async () => {
    await Promise.all(Array.from({ length: 20 }, (_, i) => appendAudit(db, ev(100 + i))));
    const s = await seqs();
    expect(new Set(s).size).toBe(s.length);
    expect(await verifyAuditChain(db)).toMatchObject({ ok: true, count: 25 });
    const { rows } = await t.client.query<{ n: number }>(
      "select count(distinct prev_hash)::int as n from audit_events",
    );
    expect(rows[0]!.n).toBe(25);
  });

  it("a rolled-back business transaction leaves no audit row", async () => {
    await expect(
      db.transaction(async (tx) => {
        await tx.insert(schema.institutions).values({ name: "Rollback Institute" });
        await appendAudit(tx, ev(900));
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(await seqs()).toHaveLength(25);
    expect(await verifyAuditChain(db)).toMatchObject({ ok: true, count: 25 });
  });

  it("UPDATE, DELETE and TRUNCATE are rejected by the trigger", async () => {
    for (const q of [
      "update audit_events set action = 'x'",
      "delete from audit_events",
      "truncate audit_events",
    ]) {
      await expect(t.client.query(q)).rejects.toThrow(/append-only/);
    }
    expect(await seqs()).toHaveLength(25);
  });

  it("reports the exact first broken seq after tampering, and after deleting a middle row", async () => {
    const all = await seqs();
    const [mid, later] = [all[10]!, all[15]!];
    await t.client.exec("alter table audit_events disable trigger user");
    await t.client.query("update audit_events set action = 'tampered' where seq = $1", [later]);
    await t.client.query("update audit_events set target_id = 'evil' where seq = $1", [mid]);
    await t.client.exec("alter table audit_events enable trigger user");
    expect(await verifyAuditChain(db)).toEqual({ ok: false, brokenSeq: mid });

    // Restore both rows by deleting the earlier tampered one: its successor now has a bad prev_hash.
    await t.client.exec("alter table audit_events disable trigger user");
    await t.client.query("delete from audit_events where seq = $1", [mid]);
    await t.client.exec("alter table audit_events enable trigger user");
    expect(await verifyAuditChain(db)).toEqual({ ok: false, brokenSeq: all[11] });
  });
});

it("audit listing is admin-only, paginated, newest-first and excludes metadata and identities", async () => {
  const admin = await makeUser(db, { role: "PLATFORM_ADMIN" });
  const candidate = await makeUser(db);
  await expect(listAuditEvents(db, candidate, { limit: 25, offset: 0 })).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  const first = await listAuditEvents(db, admin, { limit: 2, offset: 0 });
  const second = await listAuditEvents(db, admin, { limit: 2, offset: 2 });
  expect(first).toHaveLength(2);
  expect(second).toHaveLength(2);
  expect(first[0].seq).toBeGreaterThan(first[1].seq);
  expect(first[1].seq).toBeGreaterThan(second[0].seq);
  expect(Object.keys(first[0]).sort()).toEqual([
    "action",
    "actorRole",
    "createdAt",
    "seq",
    "targetType",
  ]);
});

describe("audit_head checkpoint and tail tampering (PGlite)", () => {
  let h: Awaited<ReturnType<typeof createTestDb>>;

  beforeEach(async () => {
    h = await createTestDb();
  });

  afterEach(() => h.close());

  async function seedEvents(count: number) {
    await Promise.all(Array.from({ length: count }, (_, i) => appendAudit(h.db, ev(i + 1))));
    const { rows } = await h.client.query<{ seq: number; hash: string }>(
      "select seq::int as seq, hash from audit_events order by seq desc limit 1",
    );
    return { tailSeq: rows[0]!.seq, tailHash: rows[0]!.hash };
  }

  it("tracks lastSeq, headHash, and eventCount across concurrent appends and ignores rollbacks", async () => {
    const { tailSeq, tailHash } = await seedEvents(10);
    const [headAfterSeed] = await h.db
      .select()
      .from(schema.auditHead)
      .where(eq(schema.auditHead.id, 1));
    expect(headAfterSeed).toMatchObject({
      id: 1,
      lastSeq: tailSeq,
      headHash: tailHash,
      eventCount: 10,
    });
    expect(await verifyAuditChain(h.db)).toEqual({
      ok: true,
      count: 10,
      headHash: tailHash,
    });

    await expect(
      h.db.transaction(async (tx) => {
        await tx.insert(schema.institutions).values({ name: "Rollback Head Check" });
        await appendAudit(tx, ev(999));
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");

    const [headAfterRollback] = await h.db
      .select()
      .from(schema.auditHead)
      .where(eq(schema.auditHead.id, 1));
    expect(headAfterRollback).toMatchObject({
      id: 1,
      lastSeq: tailSeq,
      headHash: tailHash,
      eventCount: 10,
    });
    expect(await verifyAuditChain(h.db)).toEqual({
      ok: true,
      count: 10,
      headHash: tailHash,
    });
  });

  it("detects deletion of the final (tail) row when audit_events triggers are disabled", async () => {
    const { tailSeq } = await seedEvents(5);
    await h.client.exec("alter table audit_events disable trigger user");
    try {
      await h.client.query("delete from audit_events where seq = $1", [tailSeq]);
    } finally {
      await h.client.exec("alter table audit_events enable trigger user");
    }
    expect(await verifyAuditChain(h.db)).toEqual({ ok: false, brokenSeq: tailSeq });
  });

  it("detects truncation of audit_events when audit_events triggers are disabled", async () => {
    const { tailSeq } = await seedEvents(5);
    await h.client.exec("alter table audit_events disable trigger user");
    try {
      await h.client.exec("truncate audit_events");
    } finally {
      await h.client.exec("alter table audit_events enable trigger user");
    }
    expect(await verifyAuditChain(h.db)).toEqual({ ok: false, brokenSeq: tailSeq });
  });

  it("rejects DELETE and TRUNCATE on audit_head with SQLSTATE 42501", async () => {
    await seedEvents(2);
    for (const q of ["delete from audit_head", "truncate audit_head"]) {
      const err = (await h.client.query(q).then(
        () => null,
        (e: unknown) => e,
      )) as { code?: string; message?: string } | null;
      expect(err).not.toBeNull();
      expect(err!.code).toBe("42501");
      expect(err!.message).toMatch(/audit_head cannot be deleted or truncated/);
    }
    const { rows } = await h.client.query<{ n: number }>(
      "select count(*)::int as n from audit_head",
    );
    expect(rows[0]!.n).toBe(1);
  });
});
