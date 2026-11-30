import { pgEnum } from "drizzle-orm/pg-core";

// Native Postgres enums double as the database constraints required by 13.4.
export const userRoleEnum = pgEnum("user_role", [
  "CANDIDATE",
  "COMPANY_ADMIN",
  "HR",
  "PLACEMENT_COORDINATOR",
  "PLATFORM_ADMIN",
]);
export const userStatusEnum = pgEnum("user_status", ["ACTIVE", "SUSPENDED"]);
export const orgStatusEnum = pgEnum("org_status", ["PENDING", "VERIFIED", "REJECTED"]);
export const dnsCheckResultEnum = pgEnum("dns_check_result", ["FOUND", "NOT_FOUND", "ERROR"]);
export const membershipStatusEnum = pgEnum("membership_status", ["PENDING", "APPROVED", "REVOKED"]);
export const lifecycleStatusEnum = pgEnum("lifecycle_status", [
  "OFFERED",
  "ACCEPTED",
  "DECLINED",
  "WITHDRAWN",
  "JOINED",
]);
export const verificationStatusEnum = pgEnum("verification_status", [
  "VERIFIED",
  "PENDING_VERIFICATION",
  "REJECTED",
  "EXPIRED",
]);
export const offerSourceEnum = pgEnum("offer_source", ["ISSUED", "UPLOADED"]);
export const extractionMethodEnum = pgEnum("extraction_method", ["AI", "RULES"]);
export const documentKindEnum = pgEnum("document_kind", ["OFFER_LETTER", "EVIDENCE"]);
