import { sql } from "drizzle-orm";
import { index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { users } from "./identity";
import { documents } from "./documents";

export const fraudSubjectType = pgEnum("fraud_subject_type", [
  "OFFER",
  "ORGANIZATION",
  "HR_USER",
  "CANDIDATE_USER",
]);
export const fraudCategory = pgEnum("fraud_category", [
  "FAKE_OFFER",
  "MISLEADING_INFORMATION",
  "IMPERSONATION",
  "PAYMENT_REQUEST",
  "OTHER",
]);
export const fraudReportStatus = pgEnum("fraud_report_status", [
  "OPEN",
  "UNDER_INVESTIGATION",
  "SUBSTANTIATED",
  "DISMISSED",
]);
export const blacklistSubjectType = pgEnum("blacklist_subject_type", [
  "ORGANIZATION",
  "HR_USER",
  "CANDIDATE_USER",
]);
export const blacklistStatus = pgEnum("blacklist_status", ["ACTIVE", "UNDER_APPEAL", "OVERTURNED"]);
export const appealStatus = pgEnum("appeal_status", ["OPEN", "UPHELD", "OVERTURNED"]);

export const fraudReports = pgTable(
  "fraud_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => users.id),
    subjectType: fraudSubjectType("subject_type").notNull(),
    subjectRef: text("subject_ref").notNull(),
    category: fraudCategory("category").notNull(),
    description: text("description").notNull(),
    evidenceDocumentId: uuid("evidence_document_id").references(() => documents.id),
    status: fraudReportStatus("status").notNull().default("OPEN"),
    assignedAdminId: uuid("assigned_admin_id").references(() => users.id),
    decidedBy: uuid("decided_by").references(() => users.id),
    decisionReason: text("decision_reason"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Req 30.7: no duplicate open report by the same reporter on the same subject.
    uniqueIndex("fraud_reports_one_open_idx")
      .on(t.reporterId, t.subjectType, t.subjectRef)
      .where(sql`${t.status} IN ('OPEN','UNDER_INVESTIGATION')`),
    index("fraud_reports_status_idx").on(t.status),
    index("fraud_reports_assigned_admin_idx").on(t.assignedAdminId),
  ],
);

export const investigationNotes = pgTable(
  "investigation_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fraudReportId: uuid("fraud_report_id")
      .notNull()
      .references(() => fraudReports.id),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id),
    note: text("note").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("investigation_notes_report_created_idx").on(t.fraudReportId, t.createdAt)],
);

export const blacklistEntries = pgTable(
  "blacklist_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fraudReportId: uuid("fraud_report_id")
      .notNull()
      .unique()
      .references(() => fraudReports.id),
    subjectType: blacklistSubjectType("subject_type").notNull(),
    subjectId: uuid("subject_id").notNull(),
    reason: text("reason").notNull(),
    status: blacklistStatus("status").notNull().default("ACTIVE"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Req 32.4: at most one enforced entry per subject.
    uniqueIndex("blacklist_entries_one_enforced_idx")
      .on(t.subjectType, t.subjectId)
      .where(sql`${t.status} IN ('ACTIVE','UNDER_APPEAL')`),
    index("blacklist_entries_subject_status_idx").on(t.subjectType, t.subjectId, t.status),
  ],
);

export const appeals = pgTable("appeals", {
  id: uuid("id").primaryKey().defaultRandom(),
  // unique: one appeal per entry (Req 33.3)
  blacklistEntryId: uuid("blacklist_entry_id")
    .notNull()
    .unique()
    .references(() => blacklistEntries.id),
  filedBy: uuid("filed_by")
    .notNull()
    .references(() => users.id),
  explanation: text("explanation").notNull(),
  evidenceDocumentId: uuid("evidence_document_id").references(() => documents.id),
  status: appealStatus("status").notNull().default("OPEN"),
  resolvedBy: uuid("resolved_by").references(() => users.id),
  resolutionReason: text("resolution_reason"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
