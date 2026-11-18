CREATE TABLE "claims" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "claims_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"place_id" text NOT NULL,
	"property" text NOT NULL,
	"value" jsonb NOT NULL,
	"unit" text,
	"as_of" text,
	"source_id" text NOT NULL,
	"source_ref" text,
	"revision" text,
	"retrieved_at" bigint NOT NULL,
	"license" text,
	"rank" text DEFAULT 'normal' NOT NULL,
	"status" text DEFAULT 'live' NOT NULL,
	"qualifiers" jsonb,
	"contributor" text,
	"superseded_at" bigint
);
--> statement-breakpoint
CREATE TABLE "contributor_stats" (
	"user_id" text NOT NULL,
	"provider" text NOT NULL,
	"username" text NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	"baseline" integer DEFAULT 0 NOT NULL,
	"linked_at" bigint NOT NULL,
	"checked_at" bigint,
	CONSTRAINT "contributor_stats_user_id_provider_pk" PRIMARY KEY("user_id","provider")
);
--> statement-breakpoint
CREATE TABLE "link_checks" (
	"url" text PRIMARY KEY NOT NULL,
	"source_id" text NOT NULL,
	"status" integer,
	"final_url" text,
	"checked_at" bigint
);
--> statement-breakpoint
CREATE TABLE "place_ids" (
	"place_id" text NOT NULL,
	"scheme" text NOT NULL,
	"value" text NOT NULL,
	"source_id" text NOT NULL,
	"first_seen" bigint NOT NULL,
	"last_seen" bigint NOT NULL,
	CONSTRAINT "place_ids_place_id_scheme_value_pk" PRIMARY KEY("place_id","scheme","value")
);
--> statement-breakpoint
CREATE TABLE "places" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"parent_id" text,
	"cc" text,
	"code" text,
	"lat" double precision,
	"lng" double precision,
	"population" bigint,
	"updated_at" bigint NOT NULL,
	CONSTRAINT "places_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "source_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "source_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"source_id" text NOT NULL,
	"action" text NOT NULL,
	"level" text,
	"by" text,
	"reason" text,
	"at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contributor_stats" ADD CONSTRAINT "contributor_stats_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "claims_place_id_property_index" ON "claims" USING btree ("place_id","property");--> statement-breakpoint
CREATE INDEX "claims_source_id_index" ON "claims" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX "claims_status_index" ON "claims" USING btree ("status");--> statement-breakpoint
CREATE INDEX "link_checks_source_id_index" ON "link_checks" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX "link_checks_checked_at_index" ON "link_checks" USING btree ("checked_at");--> statement-breakpoint
CREATE INDEX "place_ids_scheme_value_index" ON "place_ids" USING btree ("scheme","value");--> statement-breakpoint
CREATE INDEX "places_kind_cc_index" ON "places" USING btree ("kind","cc");--> statement-breakpoint
CREATE INDEX "places_parent_id_index" ON "places" USING btree ("parent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "claims_current" ON "claims" ("place_id", "property", "source_id", coalesce("source_ref", '')) WHERE "superseded_at" IS NULL AND "status" <> 'rejected';--> statement-breakpoint
GRANT SELECT ON TABLE "places", "place_ids", "claims" TO ia_member;
