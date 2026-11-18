CREATE TABLE "held_out" (
	"user_id" text DEFAULT current_setting('app.user_id', true) NOT NULL,
	"rid" bigint GENERATED ALWAYS AS IDENTITY (sequence name "held_out_rid_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"ref" text NOT NULL,
	"reason" text NOT NULL,
	"n" integer DEFAULT 1 NOT NULL,
	"at" bigint,
	"detail" text,
	"updated_at" bigint NOT NULL,
	CONSTRAINT "held_out_user_id_kind_ref_reason_pk" PRIMARY KEY("user_id","kind","ref","reason")
);
--> statement-breakpoint
ALTER TABLE "held_out" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "location_areas" (
	"user_id" text DEFAULT current_setting('app.user_id', true) NOT NULL,
	"rid" bigint GENERATED ALWAYS AS IDENTITY (sequence name "location_areas_rid_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"id" text NOT NULL,
	"name" text NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"radius_m" integer DEFAULT 250 NOT NULL,
	"created_at" bigint NOT NULL,
	CONSTRAINT "location_areas_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
ALTER TABLE "location_areas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "held_out" ADD CONSTRAINT "held_out_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_areas" ADD CONSTRAINT "location_areas_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "member_rows" ON "held_out" AS PERMISSIVE FOR ALL TO "ia_member" USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));--> statement-breakpoint
CREATE POLICY "member_rows" ON "location_areas" AS PERMISSIVE FOR ALL TO "ia_member" USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));--> statement-breakpoint
ALTER TABLE ONLY "held_out" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE ONLY "location_areas" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "held_out", "location_areas" TO ia_member;
