ALTER TABLE "users" ALTER COLUMN "privacy_discoverable" SET DEFAULT false;
--> statement-breakpoint
-- Prior true values came from an implicit default, not an affirmative choice.
UPDATE "users" SET "privacy_discoverable" = false WHERE "privacy_discoverable" = true;
