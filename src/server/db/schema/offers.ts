import type { DocumentAnalysis } from "../../domain/document-analysis";
import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { documents } from "./documents";
import {
  extractionMethodEnum,
  lifecycleStatusEnum,
  offerSourceEnum,
  verificationStatusEnum,
} from "./enums";
import { users } from "./identity";
import { organizations } from "./organizations";

export type RiskSignalRecord = {
  code: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM";
  explanation: string;
};

// Compensation columns are nullable because Uploaded_Offers may lack extracted fields
// (MISSING_FIELDS); the CHECK passes on NULL and the services enforce them for Issued_Offers.
export const offers = pgTable(
  "offers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    publicCode: text("public_code").notNull().unique(),
    orgId: uuid("org_id").references(() => organizations.id),
    candidateId: uuid("candidate_id").references(() => users.id),
    candidateEmail: text("candidate_email"),
    roleTitle: text("role_title"),
    normalizedRole: text("normalized_role"),
    ctcTotal: integer("ctc_total"),
    ctcFixed: integer("ctc_fixed"),
    ctcVariable: integer("ctc_variable"),
    joiningDate: date("joining_date", { mode: "string" }),
    validUntil: date("valid_until", { mode: "string" }),
    workLocation: text("work_location"),
    lifecycleStatus: lifecycleStatusEnum("lifecycle_status").notNull().default("OFFERED"),
    verificationStatus: verificationStatusEnum("verification_status").notNull(),
    source: offerSourceEnum("source").notNull(),
    issuerUserId: uuid("issuer_user_id").references(() => users.id),
    termsFingerprint: text("terms_fingerprint"),
    documentId: uuid("document_id").references(() => documents.id),
    letterHash: text("letter_hash"),
    signature: text("signature"),
    signingKeyId: text("signing_key_id"),
    signatureVersion: integer("signature_version").notNull().default(1),
    extractionMethod: extractionMethodEnum("extraction_method"),
    extractionModel: text("extraction_model"),
    analysisReport: jsonb("analysis_report").$type<DocumentAnalysis>(),
    riskSignals: jsonb("risk_signals").$type<RiskSignalRecord[]>(),
    referencedCode: text("referenced_code"),
    rejectionReason: text("rejection_reason"),
    reviewedBy: uuid("reviewed_by").references(() => users.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "offers_compensation_chk",
      sql`${t.ctcFixed} > 0 AND ${t.ctcTotal} > 0 AND ${t.ctcVariable} >= 0 AND ${t.ctcFixed} + ${t.ctcVariable} <= ${t.ctcTotal}`,
    ),
    uniqueIndex("offers_org_fingerprint_uq")
      .on(t.orgId, t.termsFingerprint)
      .where(sql`${t.orgId} IS NOT NULL`),
    index("offers_candidate_idx").on(t.candidateId),
    index("offers_org_status_idx").on(t.orgId, t.lifecycleStatus, t.verificationStatus),
    index("offers_letter_hash_idx").on(t.letterHash),
    index("offers_terms_fingerprint_idx").on(t.termsFingerprint),
  ],
);

// Statuses are text: history records both lifecycle and verification (EXPIRED) changes (13.2).
export const offerStatusHistory = pgTable(
  "offer_status_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    offerId: uuid("offer_id")
      .notNull()
      .references(() => offers.id),
    previousStatus: text("previous_status"),
    newStatus: text("new_status").notNull(),
    actorUserId: uuid("actor_user_id").references(() => users.id),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("offer_status_history_offer_idx").on(t.offerId, t.createdAt)],
);
