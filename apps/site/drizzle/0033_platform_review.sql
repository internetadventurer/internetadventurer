CREATE TABLE "api_idempotency" (
	"credential_id" text NOT NULL,
	"key" text NOT NULL,
	"status" integer NOT NULL,
	"body" jsonb NOT NULL,
	"fingerprint" text NOT NULL,
	"created_at" bigint NOT NULL,
	CONSTRAINT "api_idempotency_credential_id_key_pk" PRIMARY KEY("credential_id","key")
);
--> statement-breakpoint
ALTER TABLE "api_idempotency" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "privacy_url" text;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "terms_url" text;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "guidelines_accepted_at" bigint;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "guidelines_version" text;--> statement-breakpoint
CREATE INDEX "api_idempotency_created_at_index" ON "api_idempotency" USING btree ("created_at");--> statement-breakpoint
-- client ids made from the app's row id (0030) or shorter than 128 bits are replaced with random ones, so a client id can't be guessed
UPDATE "apps" SET "client_id" = 'ia_app_' || replace(gen_random_uuid()::text, '-', '') WHERE "client_id" = 'ia_app_' || "id" OR length("client_id") < 39;
