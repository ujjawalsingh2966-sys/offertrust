import { index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { dnsCheckResultEnum, membershipStatusEnum, orgStatusEnum } from "./enums";
import { users } from "./identity";

export const organizations = pgTable(
  "organizations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    legalName: text("legal_name").notNull(),
    emailDomain: text("email_domain").notNull().unique(),
    website: text("website"),
    status: orgStatusEnum("status").notNull().default("PENDING"),
    dnsToken: text("dns_token").notNull(),
    dnsCheckResult: dnsCheckResultEnum("dns_check_result"),
    dnsCheckAt: timestamp("dns_check_at", { withTimezone: true }),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    rejectionReason: text("rejection_reason"),
    adminUserId: uuid("admin_user_id").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("organizations_status_idx").on(t.status)],
);

export const orgMemberships = pgTable(
  "org_memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    status: membershipStatusEnum("status").notNull().default("PENDING"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("org_memberships_org_user_uq").on(t.orgId, t.userId),
    index("org_memberships_user_idx").on(t.userId),
    index("org_memberships_org_status_idx").on(t.orgId, t.status),
  ],
);
