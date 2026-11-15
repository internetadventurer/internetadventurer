CREATE TABLE "site_venues" (
	"collection" text NOT NULL,
	"site_id" text NOT NULL,
	"venue_id" text,
	"at" bigint NOT NULL,
	CONSTRAINT "site_venues_collection_site_id_pk" PRIMARY KEY("collection","site_id")
);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON site_venues TO ia_member;
