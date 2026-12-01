import { sql } from "drizzle-orm";
import { pgTable, text, timestamp, check } from "drizzle-orm/pg-core";
export type SigningKeyStatus = "ACTIVE" | "RETIRED" | "REVOKED";
export const signingKeys = pgTable(
  "signing_keys",
  {
    id: text("id").primaryKey(),
    publicKeyPem: text("public_key_pem").notNull(),
    status: text("status").$type<SigningKeyStatus>().notNull().default("ACTIVE"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("signing_keys_status_chk", sql`${t.status} in ('ACTIVE','RETIRED','REVOKED')`)],
);
