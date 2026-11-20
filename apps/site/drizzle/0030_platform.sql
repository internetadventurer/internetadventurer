CREATE TABLE "api_requests" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "api_requests_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"app_id" text NOT NULL,
	"key_id" text,
	"at" bigint NOT NULL,
	"method" text NOT NULL,
	"path" text NOT NULL,
	"op" text NOT NULL,
	"status" integer NOT NULL,
	"ms" integer NOT NULL,
	"error" text
);
--> statement-breakpoint
ALTER TABLE "api_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "api_usage" (
	"day" text NOT NULL,
	"app_id" text NOT NULL,
	"op" text NOT NULL,
	"status" integer NOT NULL,
	"n" integer NOT NULL,
	"ms" bigint NOT NULL,
	CONSTRAINT "api_usage_day_app_id_op_status_pk" PRIMARY KEY("day","app_id","op","status")
);
--> statement-breakpoint
ALTER TABLE "api_usage" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "oauth_codes" (
	"hash" text PRIMARY KEY NOT NULL,
	"app_id" text NOT NULL,
	"user_id" text NOT NULL,
	"redirect_uri" text NOT NULL,
	"challenge" text NOT NULL,
	"scopes" text[] NOT NULL,
	"precision" text NOT NULL,
	"expires_at" bigint NOT NULL,
	"used_at" bigint
);
--> statement-breakpoint
ALTER TABLE "oauth_codes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "oauth_grants" (
	"id" text PRIMARY KEY NOT NULL,
	"app_id" text NOT NULL,
	"user_id" text NOT NULL,
	"scopes" text[] NOT NULL,
	"precision" text DEFAULT 'exact' NOT NULL,
	"refresh_hash" text NOT NULL,
	"created_at" bigint NOT NULL,
	"last_used_at" bigint,
	"revoked_at" bigint,
	CONSTRAINT "oauth_grants_refreshHash_unique" UNIQUE("refresh_hash")
);
--> statement-breakpoint
ALTER TABLE "oauth_grants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "oauth_refresh_used" (
	"hash" text PRIMARY KEY NOT NULL,
	"grant_id" text NOT NULL,
	"at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "oauth_refresh_used" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "webhook_deliveries" (
	"id" text PRIMARY KEY NOT NULL,
	"webhook_id" text NOT NULL,
	"app_id" text NOT NULL,
	"user_id" text,
	"event" text NOT NULL,
	"payload" jsonb NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"response_code" integer,
	"response_body" text,
	"ms" integer,
	"next_at" bigint,
	"created_at" bigint NOT NULL,
	"delivered_at" bigint
);
--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "webhooks" (
	"id" text PRIMARY KEY NOT NULL,
	"app_id" text NOT NULL,
	"url" text NOT NULL,
	"secret" text NOT NULL,
	"events" text[] NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" bigint NOT NULL,
	"last_status" integer,
	"last_at" bigint,
	"failures" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "webhooks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "kind" text DEFAULT 'key' NOT NULL;--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "grant_id" text;--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "expires_at" bigint;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "client_id" text;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "secret_hash" text;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "redirect_uris" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "state" text DEFAULT 'development' NOT NULL;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "verified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "gallery" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "tagline" text;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "category" text;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "logo_url" text;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "case_study" text;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "rate_limit" integer;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "review_note" text;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "requested_at" bigint;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "reviewed_at" bigint;--> statement-breakpoint
ALTER TABLE "apps" ADD COLUMN "reviewed_by" text;--> statement-breakpoint
ALTER TABLE "oauth_codes" ADD CONSTRAINT "oauth_codes_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_codes" ADD CONSTRAINT "oauth_codes_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_grants" ADD CONSTRAINT "oauth_grants_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_grants" ADD CONSTRAINT "oauth_grants_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_webhook_id_webhooks_id_fk" FOREIGN KEY ("webhook_id") REFERENCES "public"."webhooks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhooks" ADD CONSTRAINT "webhooks_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "api_requests_app_id_at_index" ON "api_requests" USING btree ("app_id","at");--> statement-breakpoint
CREATE INDEX "oauth_grants_user_id_index" ON "oauth_grants" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "oauth_grants_app_id_index" ON "oauth_grants" USING btree ("app_id");--> statement-breakpoint
CREATE INDEX "webhook_deliveries_state_next_at_index" ON "webhook_deliveries" USING btree ("state","next_at");--> statement-breakpoint
CREATE INDEX "webhook_deliveries_webhook_id_created_at_index" ON "webhook_deliveries" USING btree ("webhook_id","created_at");--> statement-breakpoint
CREATE INDEX "webhooks_app_id_index" ON "webhooks" USING btree ("app_id");--> statement-breakpoint
CREATE INDEX "apps_state_index" ON "apps" USING btree ("state");--> statement-breakpoint
ALTER TABLE "apps" ADD CONSTRAINT "apps_clientId_unique" UNIQUE("client_id");--> statement-breakpoint
-- every app gets a public OAuth client id
UPDATE "apps" SET "client_id" = 'ia_app_' || "id" WHERE "client_id" IS NULL;--> statement-breakpoint
-- the first app: dustinwhittle.com, approved, on the allowlist, in the gallery, with its case study
UPDATE "apps" SET "state" = 'approved', "verified" = true, "gallery" = true, "category" = 'Personal sites',
  "tagline" = 'A personal site whose travel pages, maps and stats run on Internet Adventurer instead of Swarm.',
  "description" = 'Reads check-ins, places and trips, and sends location pings from an iPhone and a Garmin inReach, through the Internet Adventurer API.',
  "redirect_uris" = ARRAY['https://dustinwhittle.com/api/v1/integrations/internetadventurer/callback', 'http://localhost:8000/api/v1/integrations/internetadventurer/callback'],
  "case_study" = 'dustinwhittle-com', "client_id" = 'ia_app_dustinwhittle-com', "reviewed_at" = extract(epoch from now())::bigint
  WHERE "id" = 'dustinwhittle-com';
