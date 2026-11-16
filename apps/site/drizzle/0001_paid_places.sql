CREATE TABLE "paid_places" (
	"fsq_id" text PRIMARY KEY NOT NULL,
	"data" text NOT NULL,
	"tier" text NOT NULL,
	"fetched_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "paid_searches" (
	"key" text PRIMARY KEY NOT NULL,
	"ids" text NOT NULL,
	"params" text,
	"fetched_at" bigint NOT NULL
);
--> statement-breakpoint
-- member sync steps (run as ia_member) read and add to the shared store
GRANT SELECT, INSERT, UPDATE ON paid_places TO ia_member;--> statement-breakpoint
GRANT SELECT, INSERT ON paid_searches TO ia_member;
