CREATE TABLE "shared_checkins" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"t" bigint NOT NULL,
	"tz" integer,
	"venue_id" text,
	"name" text NOT NULL,
	"lat" double precision,
	"lng" double precision,
	"city" text,
	"cc" text,
	"note" text,
	"circle_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"public" boolean DEFAULT false NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shared_checkins" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "shared_checkins" ADD CONSTRAINT "shared_checkins_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shared_checkins_owner_id_t_index" ON "shared_checkins" USING btree ("owner_id","t");