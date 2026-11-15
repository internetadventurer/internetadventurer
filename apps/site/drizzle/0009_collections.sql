CREATE TABLE "site_sources" (
	"source" text PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"at" bigint NOT NULL,
	"count" integer,
	"detail" text
);
--> statement-breakpoint
CREATE TABLE "sites" (
	"collection" text NOT NULL,
	"id" text NOT NULL,
	"source" text NOT NULL,
	"name" text NOT NULL,
	"cc" text,
	"state" text,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"r" double precision NOT NULL,
	"points" jsonb,
	"meta" jsonb,
	CONSTRAINT "sites_collection_id_pk" PRIMARY KEY("collection","id")
);
--> statement-breakpoint
CREATE TABLE "user_sites" (
	"user_id" text NOT NULL,
	"collection" text NOT NULL,
	"site_id" text NOT NULL,
	CONSTRAINT "user_sites_user_id_collection_site_id_pk" PRIMARY KEY("user_id","collection","site_id")
);
--> statement-breakpoint
ALTER TABLE "user_stats" ADD COLUMN "us_parks" integer;--> statement-breakpoint
ALTER TABLE "user_stats" ADD COLUMN "state_parks" integer;--> statement-breakpoint
ALTER TABLE "user_stats" ADD COLUMN "world_parks" integer;--> statement-breakpoint
ALTER TABLE "user_stats" ADD COLUMN "unesco" integer;--> statement-breakpoint
ALTER TABLE "user_stats" ADD COLUMN "wonders" integer;--> statement-breakpoint
ALTER TABLE "user_sites" ADD CONSTRAINT "user_sites_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sites_source_index" ON "sites" USING btree ("source");--> statement-breakpoint
CREATE INDEX "sites_collection_cc_state_index" ON "sites" USING btree ("collection","cc","state");--> statement-breakpoint
CREATE INDEX "user_sites_collection_site_id_index" ON "user_sites" USING btree ("collection","site_id");--> statement-breakpoint
-- members load the curated collections and build open-data sources for everyone (like boundaries)
GRANT SELECT, INSERT, UPDATE, DELETE ON sites, site_sources TO ia_member;
