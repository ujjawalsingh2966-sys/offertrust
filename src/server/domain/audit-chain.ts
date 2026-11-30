import { createHash } from "node:crypto";

// Requirements 40, 41. Pure: no database access.
export const GENESIS_HASH = "0".repeat(64);

export type AuditEventFields = {
  actorId: string | null;
  actorRole: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown>;
};

export type StoredAuditEvent = {
  seq: number;
  prevHash: string;
  hash: string;
  fields: AuditEventFields;
};

export type ChainResult =
  { ok: true; count: number; headHash: string } | { ok: false; brokenSeq: number };

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>)
        .filter(([, x]) => x !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, x]) => [k, sortKeys(x)]),
    );
  }
  return v;
}

/** Deterministic JSON: object keys sorted recursively, so jsonb key reordering cannot change the hash. */
export function canonicalize(fields: AuditEventFields): string {
  return JSON.stringify(sortKeys(fields));
}

export function computeEventHash(prevHash: string, fields: AuditEventFields): string {
  return createHash("sha256")
    .update(prevHash + canonicalize(fields))
    .digest("hex");
}

/**
 * Events must be ordered by seq. Reports the first event whose prev_hash does not match the
 * previous event's hash (genesis for the first) or whose stored hash does not match its content.
 * A deleted middle row surfaces as a prev_hash mismatch on its successor. Gaps in seq are NOT
 * flagged: identity values are consumed by rolled-back transactions.
 */
export function verifyChain(events: StoredAuditEvent[]): ChainResult {
  let prev = GENESIS_HASH;
  for (const e of events) {
    if (e.prevHash !== prev || e.hash !== computeEventHash(prev, e.fields)) {
      return { ok: false, brokenSeq: e.seq };
    }
    prev = e.hash;
  }
  return { ok: true, count: events.length, headHash: prev };
}
