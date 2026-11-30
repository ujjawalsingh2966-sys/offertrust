import { sql } from "drizzle-orm";
import { index, pgEnum, pgTable, timestamp, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { users } from "./identity";
import { organizations } from "./organizations";

export const consentRequestStatus = pgEnum("consent_request_status", [
  "PENDING",
  "APPROVED",
  "DENIED",
  "EXPIRED",
]);
export const consentGrantStatus = pgEnum("consent_grant_status", ["ACTIVE", "REVOKED"]);
export const consentAccessOutcome = pgEnum("consent_access_outcome", ["GRANTED", "DENIED"]);

export const consentRequests = pgTable(
  "consent_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    hrUserId: uuid("hr_user_id")
      .notNull()
      .references(() => users.id),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    candidateId: uuid("candidate_id")
      .notNull()
      .references(() => users.id),
    requestedFields: text("requested_fields").array().notNull(),
    purpose: text("purpose").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    status: consentRequestStatus("status").notNull().default("PENDING"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
  },
  (t) => [
    // Req 25.4: one pending request per (org, candidate).
    uniqueIndex("consent_requests_one_pending_idx")
      .on(t.orgId, t.candidateId)
      .where(sql`${t.status} = 'PENDING'`),
    index("consent_requests_candidate_status_idx").on(t.candidateId, t.status),
  ],
);

export const consentGrants = pgTable(
  "consent_grants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    consentRequestId: uuid("consent_request_id")
      .notNull()
      .unique()
      .references(() => consentRequests.id),
    hrUserId: uuid("hr_user_id")
      .notNull()
      .references(() => users.id),
    candidateId: uuid("candidate_id")
      .notNull()
      .references(() => users.id),
    grantedFields: text("granted_fields").array().notNull(),
    grantedOfferIds: uuid("granted_offer_ids").array().notNull(),
    status: consentGrantStatus("status").notNull().default("ACTIVE"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("consent_grants_hr_candidate_status_idx").on(t.hrUserId, t.candidateId, t.status)],
);

export const consentAccessLogs = pgTable(
  "consent_access_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    hrUserId: uuid("hr_user_id")
      .notNull()
      .references(() => users.id),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    candidateId: uuid("candidate_id")
      .notNull()
      .references(() => users.id),
    consentGrantId: uuid("consent_grant_id").references(() => consentGrants.id),
    outcome: consentAccessOutcome("outcome").notNull(),
    returnedFields: text("returned_fields")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("consent_access_logs_candidate_created_idx").on(t.candidateId, t.createdAt.desc())],
);
