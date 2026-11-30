import { asc, desc, eq, sql } from "drizzle-orm";
import { auditEvents, auditHead } from "../db/schema/audit";
import type { Db, Tx } from "../db/client";
import { AppError } from "../http/errors";
import type { SessionUser } from "./session";
import {
  GENESIS_HASH,
  computeEventHash,
  verifyChain,
  type AuditEventFields,
  type ChainResult,
} from "../domain/audit-chain";

// Arbitrary constant; every appender must take this same lock (Requirement 40.4).
const AUDIT_LOCK_KEY = 4_090_001;

export type AuditInput = {
  actorId?: string | null;
  actorRole?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  /**
   * Stored verbatim in an append-only table and impossible to erase. It must NEVER contain
   * passwords, tokens, keys, document contents or individual compensation. Callers are
   * responsible; nothing is redacted here.
   */
  metadata?: Record<string, unknown>;
};

/**
 * Appends one event inside the caller's transaction, so it commits or rolls back with the business
 * write (40.1, 40.6). Passing a plain Db opens its own transaction. The advisory lock serializes
 * the read-head-then-insert step so the chain cannot fork (40.4).
 */
export async function appendAudit(tx: Tx | Db, e: AuditInput): Promise<void> {
  if (!("rollback" in tx)) return tx.transaction((inner) => appendAudit(inner, e));
  const fields: AuditEventFields = {
    actorId: e.actorId ?? null,
    actorRole: e.actorRole ?? null,
    action: e.action,
    targetType: e.targetType,
    targetId: e.targetId ?? null,
    // JSON round trip so the hashed value equals what jsonb returns (Dates become strings).
    metadata: JSON.parse(JSON.stringify(e.metadata ?? {})) as Record<string, unknown>,
  };
  await tx.execute(sql`select pg_advisory_xact_lock(${AUDIT_LOCK_KEY})`);
  const [head] = await tx
    .select({ hash: auditEvents.hash })
    .from(auditEvents)
    .orderBy(desc(auditEvents.seq))
    .limit(1);
  const prevHash = head?.hash ?? GENESIS_HASH;
  const [inserted] = await tx
    .insert(auditEvents)
    .values({
      ...fields,
      prevHash,
      hash: computeEventHash(prevHash, fields),
    })
    .returning({ seq: auditEvents.seq, hash: auditEvents.hash });
  if (!inserted) throw new Error("Failed to insert audit event");
  const updatedAt = new Date();
  await tx
    .insert(auditHead)
    .values({
      id: 1,
      lastSeq: inserted.seq,
      headHash: inserted.hash,
      eventCount: 1,
      updatedAt,
    })
    .onConflictDoUpdate({
      target: auditHead.id,
      set: {
        lastSeq: inserted.seq,
        headHash: inserted.hash,
        eventCount: sql`${auditHead.eventCount} + 1`,
        updatedAt,
      },
    });
}

export async function verifyAuditChain(db: Db): Promise<ChainResult> {
  return db.transaction(async (tx) => {
    // Serialize verification against concurrent appends so rows and audit_head are read consistently.
    await tx.execute(sql`select pg_advisory_xact_lock(${AUDIT_LOCK_KEY})`);
    const rows = await tx.select().from(auditEvents).orderBy(asc(auditEvents.seq));
    const result = verifyChain(
      rows.map((r) => ({
        seq: r.seq,
        prevHash: r.prevHash,
        hash: r.hash,
        fields: {
          actorId: r.actorId,
          actorRole: r.actorRole,
          action: r.action,
          targetType: r.targetType,
          targetId: r.targetId,
          metadata: r.metadata,
        },
      })),
    );
    if (!result.ok) return result;

    const [head] = await tx.select().from(auditHead).where(eq(auditHead.id, 1));
    if (
      rows.length === 0 &&
      (!head || (head.eventCount === 0 && head.lastSeq === 0 && head.headHash === GENESIS_HASH))
    ) {
      return { ok: true, count: 0, headHash: GENESIS_HASH };
    }
    if (rows.length > 0 && !head) {
      return { ok: false, brokenSeq: rows[rows.length - 1]!.seq };
    }
    if (head) {
      const actualLastSeq = rows.at(-1)?.seq ?? 0;
      const actualHeadHash = rows.at(-1)?.hash ?? GENESIS_HASH;
      const actualCount = rows.length;
      if (
        head.lastSeq !== actualLastSeq ||
        head.headHash !== actualHeadHash ||
        head.eventCount !== actualCount
      ) {
        return { ok: false, brokenSeq: Math.max(head.lastSeq, actualLastSeq, 1) };
      }
    }
    return result;
  });
}

/** Bounded admin-only audit listing, excluding arbitrary event metadata and private business data. */
export async function listAuditEvents(
  db: Db,
  actor: SessionUser,
  page: { limit: number; offset: number },
) {
  if (actor.role !== "PLATFORM_ADMIN") throw new AppError("FORBIDDEN", "Not permitted");
  return db
    .select({
      seq: auditEvents.seq,
      action: auditEvents.action,
      actorRole: auditEvents.actorRole,
      targetType: auditEvents.targetType,
      createdAt: auditEvents.createdAt,
    })
    .from(auditEvents)
    .orderBy(desc(auditEvents.seq))
    .limit(Math.min(Math.max(page.limit, 1), 51))
    .offset(Math.max(page.offset, 0));
}
