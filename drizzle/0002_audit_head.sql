CREATE TABLE "audit_head" (
	"id" integer PRIMARY KEY NOT NULL,
	"last_seq" bigint DEFAULT 0 NOT NULL,
	"head_hash" text NOT NULL,
	"event_count" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_head_singleton_chk" CHECK ("audit_head"."id" = 1)
);
--> statement-breakpoint
INSERT INTO "audit_head" ("id", "last_seq", "head_hash", "event_count")
SELECT
  1,
  COALESCE((SELECT max("seq") FROM "audit_events"), 0),
  COALESCE((SELECT "hash" FROM "audit_events" ORDER BY "seq" DESC LIMIT 1), repeat('0', 64)),
  count(*)::bigint
FROM "audit_events"
ON CONFLICT ("id") DO NOTHING;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION audit_head_no_remove() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_head cannot be deleted or truncated' USING ERRCODE = '42501';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER IF EXISTS audit_head_no_delete ON audit_head;
--> statement-breakpoint
CREATE TRIGGER audit_head_no_delete
  BEFORE DELETE ON audit_head
  FOR EACH ROW EXECUTE FUNCTION audit_head_no_remove();
--> statement-breakpoint
DROP TRIGGER IF EXISTS audit_head_no_truncate ON audit_head;
--> statement-breakpoint
CREATE TRIGGER audit_head_no_truncate
  BEFORE TRUNCATE ON audit_head
  FOR EACH STATEMENT EXECUTE FUNCTION audit_head_no_remove();
