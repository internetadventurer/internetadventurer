CREATE TABLE "app_state" (
	"k" text PRIMARY KEY NOT NULL,
	"v" jsonb,
	"at" bigint
);
--> statement-breakpoint
GRANT DELETE ON stickers TO ia_member;
