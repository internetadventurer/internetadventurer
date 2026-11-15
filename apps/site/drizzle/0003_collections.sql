CREATE TABLE "fsq_items" (
	"user_id" text DEFAULT current_setting('app.user_id', true) NOT NULL,
	"rid" bigint GENERATED ALWAYS AS IDENTITY (sequence name "fsq_items_rid_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"id" text NOT NULL,
	"created_at" bigint,
	"venue_id" text,
	"raw" text,
	CONSTRAINT "fsq_items_user_id_kind_id_pk" PRIMARY KEY("user_id","kind","id")
);
--> statement-breakpoint
ALTER TABLE "fsq_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_stats" ADD COLUMN "checkins_year" integer;--> statement-breakpoint
ALTER TABLE "user_stats" ADD COLUMN "new_places_month" integer;--> statement-breakpoint
ALTER TABLE "user_stats" ADD COLUMN "category_count" integer;--> statement-breakpoint
ALTER TABLE "fsq_items" ADD CONSTRAINT "fsq_items_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fsq_items_user_id_kind_created_at_index" ON "fsq_items" USING btree ("user_id","kind","created_at");--> statement-breakpoint
CREATE POLICY "member_rows" ON "fsq_items" AS PERMISSIVE FOR ALL TO "ia_member" USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));