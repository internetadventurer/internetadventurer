CREATE TABLE "apps" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"website" text,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "apps" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "app_id" text;--> statement-breakpoint
ALTER TABLE "apps" ADD CONSTRAINT "apps_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "apps_owner_id_index" ON "apps" USING btree ("owner_id");--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- keys made before apps existed each get an app of their own
INSERT INTO "apps" ("id", "owner_id", "name", "created_at") SELECT k."id", k."user_id", k."name", k."created_at" FROM "api_keys" k WHERE k."app_id" IS NULL;--> statement-breakpoint
UPDATE "api_keys" SET "app_id" = "id" WHERE "app_id" IS NULL;--> statement-breakpoint
-- the first app: the administrator's own site, ready for a credential to be made in the developer portal
INSERT INTO "apps" ("id", "owner_id", "name", "description", "website", "created_at")
  SELECT 'dustinwhittle-com', u."id", 'dustinwhittle.com', 'Reads places and check-ins, and checks in, through the external API.', 'https://dustinwhittle.com', extract(epoch from now())::bigint
  FROM "user" u WHERE u."role" = 'admin' ORDER BY u."created_at" LIMIT 1 ON CONFLICT DO NOTHING;
