CREATE TABLE "handle_redirects" (
	"handle" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "handle_redirects" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "profile_blocks" (
	"user_id" text NOT NULL,
	"block" text NOT NULL,
	"audience" text NOT NULL,
	"circle_ids" text[],
	"updated_at" bigint NOT NULL,
	CONSTRAINT "profile_blocks_user_id_block_pk" PRIMARY KEY("user_id","block")
);
--> statement-breakpoint
ALTER TABLE "profile_blocks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "bio" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "links" jsonb;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "handle_changed_at" bigint;--> statement-breakpoint
ALTER TABLE "handle_redirects" ADD CONSTRAINT "handle_redirects_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile_blocks" ADD CONSTRAINT "profile_blocks_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "handle_redirects_user_id_index" ON "handle_redirects" USING btree ("user_id");--> statement-breakpoint
-- members who were already public keep exactly what their public profile showed: name and photo, home city, totals and the countries globe (and badges if they showed their level)
INSERT INTO "profile_blocks" ("user_id", "block", "audience", "circle_ids", "updated_at")
SELECT u."id", b."block", 'public', NULL, extract(epoch from now())::int
FROM "user" u CROSS JOIN (VALUES ('identity'), ('home_city'), ('stats'), ('countries')) AS b("block")
WHERE u."is_public" = true
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "profile_blocks" ("user_id", "block", "audience", "circle_ids", "updated_at")
SELECT u."id", 'badges', 'public', NULL, extract(epoch from now())::int FROM "user" u WHERE u."is_public" = true AND u."show_level" = true
ON CONFLICT DO NOTHING;
