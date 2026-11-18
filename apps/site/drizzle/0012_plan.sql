CREATE TABLE "planned_trips" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"title" text NOT NULL,
	"destination" text,
	"place_id" text,
	"start_date" text,
	"end_date" text,
	"days" integer NOT NULL,
	"origin" jsonb,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "planned_trips" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tour_progress" (
	"user_id" text DEFAULT current_setting('app.user_id', true) NOT NULL,
	"rid" bigint GENERATED ALWAYS AS IDENTITY (sequence name "tour_progress_rid_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"tour_id" text NOT NULL,
	"started_at" bigint NOT NULL,
	"finished_at" bigint,
	CONSTRAINT "tour_progress_user_id_tour_id_pk" PRIMARY KEY("user_id","tour_id")
);
--> statement-breakpoint
ALTER TABLE "tour_progress" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tour_stops" (
	"tour_id" text NOT NULL,
	"id" text NOT NULL,
	"ord" integer DEFAULT 0 NOT NULL,
	"name" text NOT NULL,
	"cc" text,
	"state" text,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"r" double precision DEFAULT 1 NOT NULL,
	"ref" text,
	"note" text,
	"meta" jsonb,
	CONSTRAINT "tour_stops_tour_id_id_pk" PRIMARY KEY("tour_id","id")
);
--> statement-breakpoint
ALTER TABLE "tour_stops" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tour_ticks" (
	"user_id" text DEFAULT current_setting('app.user_id', true) NOT NULL,
	"rid" bigint GENERATED ALWAYS AS IDENTITY (sequence name "tour_ticks_rid_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"tour_id" text NOT NULL,
	"stop_id" text NOT NULL,
	"at" bigint NOT NULL,
	CONSTRAINT "tour_ticks_user_id_tour_id_stop_id_pk" PRIMARY KEY("user_id","tour_id","stop_id")
);
--> statement-breakpoint
ALTER TABLE "tour_ticks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tours" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"title" text NOT NULL,
	"blurb" text,
	"ordered" boolean DEFAULT false NOT NULL,
	"is_public" boolean DEFAULT false NOT NULL,
	"forked_from" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tours" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "trip_checks" (
	"id" text PRIMARY KEY NOT NULL,
	"trip_id" text NOT NULL,
	"list" text DEFAULT 'todo' NOT NULL,
	"text" text NOT NULL,
	"done" boolean DEFAULT false NOT NULL,
	"done_by" text,
	"done_at" bigint,
	"position" integer DEFAULT 0 NOT NULL,
	"added_by" text,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "trip_checks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "trip_items" (
	"id" text PRIMARY KEY NOT NULL,
	"trip_id" text NOT NULL,
	"day" integer DEFAULT 0 NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"kind" text DEFAULT 'stop' NOT NULL,
	"name" text NOT NULL,
	"lat" double precision,
	"lng" double precision,
	"time" text,
	"note" text,
	"ref" text,
	"votes" text[] DEFAULT '{}'::text[] NOT NULL,
	"added_by" text,
	"updated_by" text,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "trip_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "trip_members" (
	"trip_id" text NOT NULL,
	"member_id" text NOT NULL,
	"role" text DEFAULT 'editor' NOT NULL,
	"added_by" text,
	"added_at" bigint NOT NULL,
	CONSTRAINT "trip_members_trip_id_member_id_pk" PRIMARY KEY("trip_id","member_id")
);
--> statement-breakpoint
ALTER TABLE "trip_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "user_city_months" (
	"user_id" text NOT NULL,
	"cc" text NOT NULL,
	"city" text NOT NULL,
	"months" integer[] NOT NULL,
	CONSTRAINT "user_city_months_user_id_cc_city_pk" PRIMARY KEY("user_id","cc","city")
);
--> statement-breakpoint
ALTER TABLE "planned_trips" ADD CONSTRAINT "planned_trips_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tour_progress" ADD CONSTRAINT "tour_progress_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tour_ticks" ADD CONSTRAINT "tour_ticks_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tours" ADD CONSTRAINT "tours_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_checks" ADD CONSTRAINT "trip_checks_trip_id_planned_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."planned_trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_items" ADD CONSTRAINT "trip_items_trip_id_planned_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."planned_trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_members" ADD CONSTRAINT "trip_members_trip_id_planned_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."planned_trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_members" ADD CONSTRAINT "trip_members_member_id_user_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_city_months" ADD CONSTRAINT "user_city_months_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "planned_trips_owner_id_index" ON "planned_trips" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "tours_owner_id_index" ON "tours" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "tours_is_public_index" ON "tours" USING btree ("is_public");--> statement-breakpoint
CREATE INDEX "trip_checks_trip_id_list_position_index" ON "trip_checks" USING btree ("trip_id","list","position");--> statement-breakpoint
CREATE INDEX "trip_items_trip_id_day_position_index" ON "trip_items" USING btree ("trip_id","day","position");--> statement-breakpoint
CREATE INDEX "trip_members_member_id_index" ON "trip_members" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "user_city_months_cc_city_index" ON "user_city_months" USING btree ("cc","city");--> statement-breakpoint
CREATE POLICY "member_rows" ON "tour_progress" AS PERMISSIVE FOR ALL TO "ia_member" USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));--> statement-breakpoint
CREATE POLICY "member_rows" ON "tour_ticks" AS PERMISSIVE FOR ALL TO "ia_member" USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));--> statement-breakpoint
ALTER TABLE ONLY "tour_progress" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE ONLY "tour_ticks" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "tour_progress", "tour_ticks" TO ia_member;
