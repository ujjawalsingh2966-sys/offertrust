import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
