-- @purpose Edits we propose to Wikidata, drafted by the audit or entered by an administrator, reviewed one by one.
-- @why Fixing the source fixes it for everyone; a review queue keeps a person in charge of what goes out.
CREATE TABLE "wikidata_edits" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"target" text,
	"title" text NOT NULL,
	"edits" jsonb NOT NULL,
	"why" text NOT NULL,
	"state" text DEFAULT 'draft' NOT NULL,
	"note" text,
	"result" jsonb,
	"created_at" bigint NOT NULL,
	"decided_at" bigint,
	"decided_by" text,
	"done_at" bigint
);
--> statement-breakpoint
ALTER TABLE "wikidata_edits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "wikidata_edits_state_index" ON "wikidata_edits" USING btree ("state");