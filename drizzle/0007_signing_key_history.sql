CREATE TABLE "signing_keys" (
	"id" text PRIMARY KEY NOT NULL,
	"public_key_pem" text NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "signing_keys_status_chk" CHECK ("signing_keys"."status" in ('ACTIVE','RETIRED','REVOKED'))
);
--> statement-breakpoint
ALTER TABLE "offers" ADD COLUMN "signing_key_id" text;--> statement-breakpoint
ALTER TABLE "offers" ADD COLUMN "signature_version" integer DEFAULT 1 NOT NULL;