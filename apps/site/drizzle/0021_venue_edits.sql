CREATE TABLE "venue_edits" (
	"user_id" text DEFAULT current_setting('app.user_id', true) NOT NULL,
	"rid" bigint GENERATED ALWAYS AS IDENTITY (sequence name "venue_edits_rid_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"venue_id" text NOT NULL,
	"name" text,
	"lat" double precision,
	"lng" double precision,
	"address" text,
	"city" text,
	"postal_code" text,
	"cc" text,
	"category" text,
	"category_id" text,
	"url" text,
	"updated_at" bigint NOT NULL,
	CONSTRAINT "venue_edits_user_id_venue_id_pk" PRIMARY KEY("user_id","venue_id")
);
--> statement-breakpoint
ALTER TABLE "venue_edits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "venue_edits" ADD CONSTRAINT "venue_edits_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "member_rows" ON "venue_edits" AS PERMISSIVE FOR ALL TO "ia_member" USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));--> statement-breakpoint
ALTER TABLE ONLY "venue_edits" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "venue_edits" TO ia_member;
