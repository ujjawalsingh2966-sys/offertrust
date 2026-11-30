import { bigint, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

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
