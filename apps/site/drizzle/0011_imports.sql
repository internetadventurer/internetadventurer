CREATE TABLE "imports" (
	"user_id" text DEFAULT current_setting('app.user_id', true) NOT NULL,
	"rid" bigint GENERATED ALWAYS AS IDENTITY (sequence name "imports_rid_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"id" text NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"bytes" bigint,
	"state" text DEFAULT 'running' NOT NULL,
	"total" integer,
	"received" integer DEFAULT 0 NOT NULL,
	"added" integer DEFAULT 0 NOT NULL,
	"cursor" integer DEFAULT -1 NOT NULL,
	"first_t" bigint,
	"last_t" bigint,
	"created_at" bigint NOT NULL,
	"finished_at" bigint,
	"error" text,
	CONSTRAINT "imports_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
ALTER TABLE "imports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "imports" ADD CONSTRAINT "imports_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "member_rows" ON "imports" AS PERMISSIVE FOR ALL TO "ia_member" USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));--> statement-breakpoint
ALTER TABLE ONLY "imports" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "imports" TO ia_member;
