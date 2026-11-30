CREATE TYPE "public"."dns_check_result" AS ENUM('FOUND', 'NOT_FOUND', 'ERROR');--> statement-breakpoint
CREATE TYPE "public"."document_kind" AS ENUM('OFFER_LETTER', 'EVIDENCE');--> statement-breakpoint
CREATE TYPE "public"."extraction_method" AS ENUM('AI', 'RULES');--> statement-breakpoint
CREATE TYPE "public"."lifecycle_status" AS ENUM('OFFERED', 'ACCEPTED', 'DECLINED', 'WITHDRAWN', 'JOINED');--> statement-breakpoint
CREATE TYPE "public"."membership_status" AS ENUM('PENDING', 'APPROVED', 'REVOKED');--> statement-breakpoint
CREATE TYPE "public"."offer_source" AS ENUM('ISSUED', 'UPLOADED');--> statement-breakpoint
CREATE TYPE "public"."org_status" AS ENUM('PENDING', 'VERIFIED', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('CANDIDATE', 'COMPANY_ADMIN', 'HR', 'PLACEMENT_COORDINATOR', 'PLATFORM_ADMIN');--> statement-breakpoint
CREATE TYPE "public"."user_status" AS ENUM('ACTIVE', 'SUSPENDED');--> statement-breakpoint
CREATE TYPE "public"."verification_status" AS ENUM('VERIFIED', 'PENDING_VERIFICATION', 'REJECTED', 'EXPIRED');--> statement-breakpoint
CREATE TYPE "public"."consent_access_outcome" AS ENUM('GRANTED', 'DENIED');--> statement-breakpoint
CREATE TYPE "public"."consent_grant_status" AS ENUM('ACTIVE', 'REVOKED');--> statement-breakpoint
CREATE TYPE "public"."consent_request_status" AS ENUM('PENDING', 'APPROVED', 'DENIED', 'EXPIRED');--> statement-breakpoint
CREATE TYPE "public"."appeal_status" AS ENUM('OPEN', 'UPHELD', 'OVERTURNED');--> statement-breakpoint
CREATE TYPE "public"."blacklist_status" AS ENUM('ACTIVE', 'UNDER_APPEAL', 'OVERTURNED');--> statement-breakpoint
CREATE TYPE "public"."blacklist_subject_type" AS ENUM('ORGANIZATION', 'HR_USER', 'CANDIDATE_USER');--> statement-breakpoint
CREATE TYPE "public"."fraud_category" AS ENUM('FAKE_OFFER', 'MISLEADING_INFORMATION', 'IMPERSONATION', 'PAYMENT_REQUEST', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."fraud_report_status" AS ENUM('OPEN', 'UNDER_INVESTIGATION', 'SUBSTANTIATED', 'DISMISSED');--> statement-breakpoint
CREATE TYPE "public"."fraud_subject_type" AS ENUM('OFFER', 'ORGANIZATION', 'HR_USER', 'CANDIDATE_USER');--> statement-breakpoint
CREATE TABLE "institutions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "institutions_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"role" "user_role" NOT NULL,
	"full_name" text NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"institution_id" uuid,
	"academic_program" text,
	"graduation_year" integer,
	"status" "user_status" DEFAULT 'ACTIVE' NOT NULL,
	"suspended_reason" text,
	"privacy_discoverable" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_institution_required_chk" CHECK ("users"."role" NOT IN ('CANDIDATE', 'PLACEMENT_COORDINATOR') OR "users"."institution_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "org_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"status" "membership_status" DEFAULT 'PENDING' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "org_memberships_org_user_uq" UNIQUE("org_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"legal_name" text NOT NULL,
	"email_domain" text NOT NULL,
	"website" text,
	"status" "org_status" DEFAULT 'PENDING' NOT NULL,
	"dns_token" text NOT NULL,
	"dns_check_result" "dns_check_result",
	"dns_check_at" timestamp with time zone,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"rejection_reason" text,
	"admin_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizations_email_domain_unique" UNIQUE("email_domain")
);
--> statement-breakpoint
CREATE TABLE "offer_status_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"offer_id" uuid NOT NULL,
	"previous_status" text,
	"new_status" text NOT NULL,
	"actor_user_id" uuid,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"public_code" text NOT NULL,
	"org_id" uuid,
	"candidate_id" uuid,
	"candidate_email" text,
	"role_title" text,
	"normalized_role" text,
	"ctc_total" integer,
	"ctc_fixed" integer,
	"ctc_variable" integer,
	"joining_date" date,
	"valid_until" date,
	"work_location" text,
	"lifecycle_status" "lifecycle_status" DEFAULT 'OFFERED' NOT NULL,
	"verification_status" "verification_status" NOT NULL,
	"source" "offer_source" NOT NULL,
	"issuer_user_id" uuid,
	"terms_fingerprint" text,
	"document_id" uuid,
	"letter_hash" text,
	"signature" text,
	"extraction_method" "extraction_method",
	"extraction_model" text,
	"risk_signals" jsonb,
	"referenced_code" text,
	"rejection_reason" text,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "offers_public_code_unique" UNIQUE("public_code"),
	CONSTRAINT "offers_compensation_chk" CHECK ("offers"."ctc_fixed" > 0 AND "offers"."ctc_total" > 0 AND "offers"."ctc_variable" >= 0 AND "offers"."ctc_fixed" + "offers"."ctc_variable" <= "offers"."ctc_total")
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ciphertext" "bytea" NOT NULL,
	"iv" "bytea" NOT NULL,
	"tag" "bytea" NOT NULL,
	"sha256" text NOT NULL,
	"size" integer NOT NULL,
	"mime" text NOT NULL,
	"kind" "document_kind" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consent_access_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hr_user_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"consent_grant_id" uuid,
	"outcome" "consent_access_outcome" NOT NULL,
	"returned_fields" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consent_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"consent_request_id" uuid NOT NULL,
	"hr_user_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"granted_fields" text[] NOT NULL,
	"granted_offer_ids" uuid[] NOT NULL,
	"status" "consent_grant_status" DEFAULT 'ACTIVE' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consent_grants_consent_request_id_unique" UNIQUE("consent_request_id")
);
--> statement-breakpoint
CREATE TABLE "consent_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hr_user_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"requested_fields" text[] NOT NULL,
	"purpose" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"status" "consent_request_status" DEFAULT 'PENDING' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"read" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "appeals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"blacklist_entry_id" uuid NOT NULL,
	"filed_by" uuid NOT NULL,
	"explanation" text NOT NULL,
	"evidence_document_id" uuid,
	"status" "appeal_status" DEFAULT 'OPEN' NOT NULL,
	"resolved_by" uuid,
	"resolution_reason" text,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "appeals_blacklist_entry_id_unique" UNIQUE("blacklist_entry_id")
);
--> statement-breakpoint
CREATE TABLE "blacklist_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fraud_report_id" uuid NOT NULL,
	"subject_type" "blacklist_subject_type" NOT NULL,
	"subject_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"status" "blacklist_status" DEFAULT 'ACTIVE' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "blacklist_entries_fraud_report_id_unique" UNIQUE("fraud_report_id")
);
--> statement-breakpoint
CREATE TABLE "fraud_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reporter_id" uuid NOT NULL,
	"subject_type" "fraud_subject_type" NOT NULL,
	"subject_ref" text NOT NULL,
	"category" "fraud_category" NOT NULL,
	"description" text NOT NULL,
	"evidence_document_id" uuid,
	"status" "fraud_report_status" DEFAULT 'OPEN' NOT NULL,
	"assigned_admin_id" uuid,
	"decided_by" uuid,
	"decision_reason" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "investigation_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fraud_report_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"note" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_events" (
	"seq" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_events_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"actor_id" uuid,
	"actor_role" text,
	"action" text NOT NULL,
	"target_type" text,
	"target_id" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"prev_hash" text NOT NULL,
	"hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "extraction_cache" (
	"key" text PRIMARY KEY NOT NULL,
	"result" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "rate_limits_key_window_start_pk" PRIMARY KEY("key","window_start")
);
--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_memberships" ADD CONSTRAINT "org_memberships_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_memberships" ADD CONSTRAINT "org_memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_admin_user_id_users_id_fk" FOREIGN KEY ("admin_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offer_status_history" ADD CONSTRAINT "offer_status_history_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offer_status_history" ADD CONSTRAINT "offer_status_history_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_candidate_id_users_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_issuer_user_id_users_id_fk" FOREIGN KEY ("issuer_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_access_logs" ADD CONSTRAINT "consent_access_logs_hr_user_id_users_id_fk" FOREIGN KEY ("hr_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_access_logs" ADD CONSTRAINT "consent_access_logs_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_access_logs" ADD CONSTRAINT "consent_access_logs_candidate_id_users_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_access_logs" ADD CONSTRAINT "consent_access_logs_consent_grant_id_consent_grants_id_fk" FOREIGN KEY ("consent_grant_id") REFERENCES "public"."consent_grants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_grants" ADD CONSTRAINT "consent_grants_consent_request_id_consent_requests_id_fk" FOREIGN KEY ("consent_request_id") REFERENCES "public"."consent_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_grants" ADD CONSTRAINT "consent_grants_hr_user_id_users_id_fk" FOREIGN KEY ("hr_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_grants" ADD CONSTRAINT "consent_grants_candidate_id_users_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_requests" ADD CONSTRAINT "consent_requests_hr_user_id_users_id_fk" FOREIGN KEY ("hr_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_requests" ADD CONSTRAINT "consent_requests_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_requests" ADD CONSTRAINT "consent_requests_candidate_id_users_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_blacklist_entry_id_blacklist_entries_id_fk" FOREIGN KEY ("blacklist_entry_id") REFERENCES "public"."blacklist_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_filed_by_users_id_fk" FOREIGN KEY ("filed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_evidence_document_id_documents_id_fk" FOREIGN KEY ("evidence_document_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blacklist_entries" ADD CONSTRAINT "blacklist_entries_fraud_report_id_fraud_reports_id_fk" FOREIGN KEY ("fraud_report_id") REFERENCES "public"."fraud_reports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blacklist_entries" ADD CONSTRAINT "blacklist_entries_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_reports" ADD CONSTRAINT "fraud_reports_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_reports" ADD CONSTRAINT "fraud_reports_evidence_document_id_documents_id_fk" FOREIGN KEY ("evidence_document_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_reports" ADD CONSTRAINT "fraud_reports_assigned_admin_id_users_id_fk" FOREIGN KEY ("assigned_admin_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_reports" ADD CONSTRAINT "fraud_reports_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investigation_notes" ADD CONSTRAINT "investigation_notes_fraud_report_id_fraud_reports_id_fk" FOREIGN KEY ("fraud_report_id") REFERENCES "public"."fraud_reports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investigation_notes" ADD CONSTRAINT "investigation_notes_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_lower_uq" ON "users" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "users_institution_idx" ON "users" USING btree ("institution_id");--> statement-breakpoint
CREATE INDEX "org_memberships_user_idx" ON "org_memberships" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "org_memberships_org_status_idx" ON "org_memberships" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "organizations_status_idx" ON "organizations" USING btree ("status");--> statement-breakpoint
CREATE INDEX "offer_status_history_offer_idx" ON "offer_status_history" USING btree ("offer_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "offers_org_fingerprint_uq" ON "offers" USING btree ("org_id","terms_fingerprint") WHERE "offers"."org_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "offers_candidate_idx" ON "offers" USING btree ("candidate_id");--> statement-breakpoint
CREATE INDEX "offers_org_status_idx" ON "offers" USING btree ("org_id","lifecycle_status","verification_status");--> statement-breakpoint
CREATE INDEX "offers_letter_hash_idx" ON "offers" USING btree ("letter_hash");--> statement-breakpoint
CREATE INDEX "offers_terms_fingerprint_idx" ON "offers" USING btree ("terms_fingerprint");--> statement-breakpoint
CREATE INDEX "documents_sha256_idx" ON "documents" USING btree ("sha256");--> statement-breakpoint
CREATE INDEX "consent_access_logs_candidate_created_idx" ON "consent_access_logs" USING btree ("candidate_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "consent_grants_hr_candidate_status_idx" ON "consent_grants" USING btree ("hr_user_id","candidate_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "consent_requests_one_pending_idx" ON "consent_requests" USING btree ("org_id","candidate_id") WHERE "consent_requests"."status" = 'PENDING';--> statement-breakpoint
CREATE INDEX "consent_requests_candidate_status_idx" ON "consent_requests" USING btree ("candidate_id","status");--> statement-breakpoint
CREATE INDEX "notifications_user_read_created_idx" ON "notifications" USING btree ("user_id","read","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "blacklist_entries_one_enforced_idx" ON "blacklist_entries" USING btree ("subject_type","subject_id") WHERE "blacklist_entries"."status" IN ('ACTIVE','UNDER_APPEAL');--> statement-breakpoint
CREATE INDEX "blacklist_entries_subject_status_idx" ON "blacklist_entries" USING btree ("subject_type","subject_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "fraud_reports_one_open_idx" ON "fraud_reports" USING btree ("reporter_id","subject_type","subject_ref") WHERE "fraud_reports"."status" IN ('OPEN','UNDER_INVESTIGATION');--> statement-breakpoint
CREATE INDEX "fraud_reports_status_idx" ON "fraud_reports" USING btree ("status");--> statement-breakpoint
CREATE INDEX "fraud_reports_assigned_admin_idx" ON "fraud_reports" USING btree ("assigned_admin_id");--> statement-breakpoint
CREATE INDEX "investigation_notes_report_created_idx" ON "investigation_notes" USING btree ("fraud_report_id","created_at");