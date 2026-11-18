CREATE TABLE "visits" (
	"user_id" text DEFAULT current_setting('app.user_id', true) NOT NULL,
	"rid" bigint GENERATED ALWAYS AS IDENTITY (sequence name "visits_rid_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"id" text NOT NULL,
	"start_t" bigint NOT NULL,
	"end_t" bigint NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"n" integer DEFAULT 0 NOT NULL,
	"venue_id" text,
	"place_id" text,
	"name" text,
	"city" text,
	"cc" text,
	"confidence" real DEFAULT 0 NOT NULL,
	"reason" text NOT NULL,
	"source" text DEFAULT 'points' NOT NULL,
	"corrected" boolean DEFAULT false NOT NULL,
	"created_at" bigint NOT NULL,
	CONSTRAINT "visits_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
ALTER TABLE "visits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "visits_user_id_start_t_index" ON "visits" USING btree ("user_id","start_t");--> statement-breakpoint
CREATE POLICY "member_rows" ON "visits" AS PERMISSIVE FOR ALL TO "ia_member" USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));--> statement-breakpoint
ALTER TABLE ONLY "visits" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "visits" TO ia_member;
