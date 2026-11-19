CREATE TABLE "editors" (
	"user_id" text PRIMARY KEY NOT NULL,
	"added_at" bigint NOT NULL,
	"added_by" text
);
--> statement-breakpoint
ALTER TABLE "editors" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "publication_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "publication_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"publication_id" text NOT NULL,
	"at" bigint NOT NULL,
	"actor_id" text,
	"action" text NOT NULL,
	"note" text
);
--> statement-breakpoint
ALTER TABLE "publication_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "publication_reports" (
	"id" text PRIMARY KEY NOT NULL,
	"publication_id" text NOT NULL,
	"at" bigint NOT NULL,
	"text" text NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"closed_at" bigint,
	"closed_by" text,
	"note" text
);
--> statement-breakpoint
ALTER TABLE "publication_reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "publications" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"trip_id" text NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"summary" text,
	"body" text,
	"options" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"snapshot" jsonb,
	"ai" jsonb,
	"state" text DEFAULT 'draft' NOT NULL,
	"note" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"submitted_at" bigint,
	"published_at" bigint,
	"unpublished_at" bigint,
	"corrected_at" bigint,
	"correction" text,
	CONSTRAINT "publications_slug_unique" UNIQUE("slug"),
	CONSTRAINT "publications_ownerId_tripId_unique" UNIQUE("owner_id","trip_id")
);
--> statement-breakpoint
ALTER TABLE "publications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "editors" ADD CONSTRAINT "editors_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publication_events" ADD CONSTRAINT "publication_events_publication_id_publications_id_fk" FOREIGN KEY ("publication_id") REFERENCES "public"."publications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publication_reports" ADD CONSTRAINT "publication_reports_publication_id_publications_id_fk" FOREIGN KEY ("publication_id") REFERENCES "public"."publications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publications" ADD CONSTRAINT "publications_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "publication_events_publication_id_index" ON "publication_events" USING btree ("publication_id");--> statement-breakpoint
CREATE INDEX "publication_events_at_index" ON "publication_events" USING btree ("at");--> statement-breakpoint
CREATE INDEX "publication_reports_publication_id_index" ON "publication_reports" USING btree ("publication_id");--> statement-breakpoint
CREATE INDEX "publication_reports_state_index" ON "publication_reports" USING btree ("state");--> statement-breakpoint
CREATE INDEX "publications_owner_id_index" ON "publications" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "publications_state_index" ON "publications" USING btree ("state");