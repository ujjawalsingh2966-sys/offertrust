import { bigint, check, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// Append-only hash chain; immutability is enforced by the trigger in ../sql/audit-immutable.sql.ts.
export const auditEvents = pgTable("audit_events", {
  // mode "number": seq stays far below 2^53; the chain verifier orders by it.
  seq: bigint("seq", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  actorId: uuid("actor_id"),
  actorRole: text("actor_role"),
  action: text("action").notNull(),
  targetType: text("target_type"),
  targetId: text("target_id"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  prevHash: text("prev_hash").notNull(),
  hash: text("hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Single-row head checkpoint updated atomically with each append under the audit advisory lock,
// so suffix deletion or table truncation is detected even if audit_events triggers were disabled.
export const auditHead = pgTable(
  "audit_head",
  {
    id: integer("id").primaryKey(),
    lastSeq: bigint("last_seq", { mode: "number" }).notNull().default(0),
    headHash: text("head_hash").notNull(),
    eventCount: bigint("event_count", { mode: "number" }).notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("audit_head_singleton_chk", sql`${t.id} = 1`)],
);
