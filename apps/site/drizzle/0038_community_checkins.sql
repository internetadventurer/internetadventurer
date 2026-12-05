-- The map home: community activity, one row per counted check-in (docs/prd/map-home.md). Not a member table: read only
-- as counts by distinct people at or above a threshold; members who are public or opted in; deleted after 400 days.
CREATE TABLE "community_checkins" (
	"user_id" text NOT NULL,
	"checkin_id" text NOT NULL,
	"venue_id" text,
	"t" bigint NOT NULL,
	"name" text,
	"category" text,
	"city" text,
	"cc" text,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	CONSTRAINT "community_checkins_user_id_checkin_id_pk" PRIMARY KEY("user_id","checkin_id")
);
--> statement-breakpoint
ALTER TABLE "community_checkins" ADD CONSTRAINT "community_checkins_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "community_checkins_t_index" ON "community_checkins" USING btree ("t");--> statement-breakpoint
CREATE INDEX "community_checkins_venue_id_t_index" ON "community_checkins" USING btree ("venue_id","t");--> statement-breakpoint
CREATE INDEX "community_checkins_lat_lng_index" ON "community_checkins" USING btree ("lat","lng");