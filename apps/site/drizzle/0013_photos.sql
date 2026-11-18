CREATE TABLE "photo_sources" (
	"user_id" text DEFAULT current_setting('app.user_id', true) NOT NULL,
	"rid" bigint GENERATED ALWAYS AS IDENTITY (sequence name "photo_sources_rid_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"id" text NOT NULL,
	"kind" text NOT NULL,
	"base_url" text NOT NULL,
	"secret" text NOT NULL,
	"state" text DEFAULT 'ok' NOT NULL,
	"error" text,
	"items" integer DEFAULT 0 NOT NULL,
	"cursor" text,
	"created_at" bigint NOT NULL,
	"synced_at" bigint,
	CONSTRAINT "photo_sources_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
ALTER TABLE "photo_sources" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "photos" (
	"user_id" text DEFAULT current_setting('app.user_id', true) NOT NULL,
	"rid" bigint GENERATED ALWAYS AS IDENTITY (sequence name "photos_rid_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"source_id" text NOT NULL,
	"remote_id" text NOT NULL,
	"taken_at" bigint NOT NULL,
	"lat" double precision,
	"lng" double precision,
	"city" text,
	"cc" text,
	"thumb_key" text,
	"open_url" text,
	CONSTRAINT "photos_user_id_source_id_remote_id_pk" PRIMARY KEY("user_id","source_id","remote_id")
);
--> statement-breakpoint
ALTER TABLE "photos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "photo_sources" ADD CONSTRAINT "photo_sources_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "photos_user_id_taken_at_index" ON "photos" USING btree ("user_id","taken_at");--> statement-breakpoint
CREATE POLICY "member_rows" ON "photo_sources" AS PERMISSIVE FOR ALL TO "ia_member" USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));--> statement-breakpoint
CREATE POLICY "member_rows" ON "photos" AS PERMISSIVE FOR ALL TO "ia_member" USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));--> statement-breakpoint
ALTER TABLE ONLY "photo_sources" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE ONLY "photos" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "photo_sources", "photos" TO ia_member;
