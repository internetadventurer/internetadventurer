CREATE TABLE "photo_labels" (
	"user_id" text DEFAULT current_setting('app.user_id', true) NOT NULL,
	"rid" bigint GENERATED ALWAYS AS IDENTITY (sequence name "photo_labels_rid_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"photo_key" text NOT NULL,
	"kind" text NOT NULL,
	"method" text NOT NULL,
	"updated_at" bigint NOT NULL,
	CONSTRAINT "photo_labels_user_id_photo_key_pk" PRIMARY KEY("user_id","photo_key")
);
--> statement-breakpoint
ALTER TABLE "photo_labels" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "photo_labels" ADD CONSTRAINT "photo_labels_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "member_rows" ON "photo_labels" AS PERMISSIVE FOR ALL TO "ia_member" USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));--> statement-breakpoint
ALTER TABLE ONLY "photo_labels" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "photo_labels" TO ia_member;
