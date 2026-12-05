-- @purpose The archive of designations that ended: delisted World Heritage, sites off the List in Danger, withdrawn
--          Biosphere Reserves, Geoparks and Tentative List entries, with why where Wikidata says.
-- @why History is part of a place's story, and kept apart from designations so visit counts never see it.
CREATE TABLE "designation_history" (
	"kind" text NOT NULL,
	"place_id" text NOT NULL,
	"ended" text NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"cc" text,
	"lat" double precision,
	"lng" double precision,
	"started" integer,
	"cause" text,
	"cause_id" text,
	"how" text NOT NULL,
	"current" boolean DEFAULT false NOT NULL,
	"updated_at" bigint NOT NULL,
	CONSTRAINT "designation_history_kind_place_id_ended_pk" PRIMARY KEY("kind","place_id","ended")
);
--> statement-breakpoint
ALTER TABLE "designation_history" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "designation_history_kind_index" ON "designation_history" USING btree ("kind");--> statement-breakpoint
CREATE INDEX "designation_history_cc_index" ON "designation_history" USING btree ("cc");