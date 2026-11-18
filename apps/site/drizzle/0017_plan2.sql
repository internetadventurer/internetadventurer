CREATE TABLE "member_holidays" (
	"user_id" text DEFAULT current_setting('app.user_id', true) NOT NULL,
	"rid" bigint GENERATED ALWAYS AS IDENTITY (sequence name "member_holidays_rid_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"id" text NOT NULL,
	"start_date" text NOT NULL,
	"end_date" text NOT NULL,
	"label" text,
	"created_at" bigint NOT NULL,
	CONSTRAINT "member_holidays_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
ALTER TABLE "member_holidays" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "trip_links" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"trip_id" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" bigint NOT NULL,
	"revoked_at" bigint
);
--> statement-breakpoint
ALTER TABLE "trip_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "trip_prefs" (
	"trip_id" text NOT NULL,
	"member_id" text NOT NULL,
	"available" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"share_ticks" boolean DEFAULT true NOT NULL,
	"updated_at" bigint NOT NULL,
	CONSTRAINT "trip_prefs_trip_id_member_id_pk" PRIMARY KEY("trip_id","member_id")
);
--> statement-breakpoint
ALTER TABLE "trip_prefs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "member_holidays" ADD CONSTRAINT "member_holidays_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_links" ADD CONSTRAINT "trip_links_trip_id_planned_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."planned_trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_links" ADD CONSTRAINT "trip_links_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_prefs" ADD CONSTRAINT "trip_prefs_trip_id_planned_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."planned_trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_prefs" ADD CONSTRAINT "trip_prefs_member_id_user_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trip_links_trip_id_index" ON "trip_links" USING btree ("trip_id");--> statement-breakpoint
CREATE POLICY "member_rows" ON "member_holidays" AS PERMISSIVE FOR ALL TO "ia_member" USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));--> statement-breakpoint
ALTER TABLE ONLY "member_holidays" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "member_holidays" TO ia_member;--> statement-breakpoint
DELETE FROM "tour_stops" s WHERE s."tour_id" LIKE 't-%' AND NOT EXISTS (SELECT 1 FROM "tours" t WHERE t."id" = s."tour_id");
