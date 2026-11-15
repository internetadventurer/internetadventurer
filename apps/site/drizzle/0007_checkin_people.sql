CREATE TABLE "checkin_people" (
	"user_id" text DEFAULT current_setting('app.user_id', true) NOT NULL,
	"rid" bigint GENERATED ALWAYS AS IDENTITY (sequence name "checkin_people_rid_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"checkin_id" text NOT NULL,
	"kind" text NOT NULL,
	"person_id" text NOT NULL,
	"first" text,
	"last" text,
	"created_at" bigint,
	"n" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "checkin_people_user_id_checkin_id_kind_person_id_pk" PRIMARY KEY("user_id","checkin_id","kind","person_id")
);
--> statement-breakpoint
ALTER TABLE "checkin_people" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "checkin_people" ADD CONSTRAINT "checkin_people_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "checkin_people_user_id_kind_person_id_index" ON "checkin_people" USING btree ("user_id","kind","person_id");--> statement-breakpoint
CREATE POLICY "member_rows" ON "checkin_people" AS PERMISSIVE FOR ALL TO "ia_member" USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));--> statement-breakpoint
ALTER TABLE checkin_people FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON checkin_people TO ia_member;
