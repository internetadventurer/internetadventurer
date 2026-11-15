CREATE TABLE "community_votes" (
	"user_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"name" text,
	"cc" text,
	"state" text,
	"city" text,
	"category" text,
	"lat" double precision,
	"lng" double precision,
	"score" double precision,
	"saved" integer DEFAULT 0,
	"liked" integer DEFAULT 0,
	"visited" integer DEFAULT 0,
	"endorsements" integer DEFAULT 0,
	CONSTRAINT "community_votes_user_id_venue_id_pk" PRIMARY KEY("user_id","venue_id")
);
--> statement-breakpoint
ALTER TABLE "community_votes" ADD CONSTRAINT "community_votes_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "community_votes_venue_id_index" ON "community_votes" USING btree ("venue_id");--> statement-breakpoint
CREATE INDEX "community_votes_cc_state_index" ON "community_votes" USING btree ("cc","state");