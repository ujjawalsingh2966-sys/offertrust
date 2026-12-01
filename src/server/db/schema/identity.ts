import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  boolean,
} from "drizzle-orm/pg-core";
import { userRoleEnum, userStatusEnum } from "./enums";

export const institutions = pgTable("institutions", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
});

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    role: userRoleEnum("role").notNull(),
    fullName: text("full_name").notNull(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    institutionId: uuid("institution_id").references(() => institutions.id),
    academicProgram: text("academic_program"),
    graduationYear: integer("graduation_year"),
    status: userStatusEnum("status").notNull().default("ACTIVE"),
    suspendedReason: text("suspended_reason"),
    firebaseUid: text("firebase_uid").unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    privacyDiscoverable: boolean("privacy_discoverable").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("users_email_lower_uq").on(sql`lower(${t.email})`),
    index("users_institution_idx").on(t.institutionId),
    check(
      "users_institution_required_chk",
      sql`${t.role} NOT IN ('CANDIDATE', 'PLACEMENT_COORDINATOR') OR ${t.institutionId} IS NOT NULL`,
    ),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);
