CREATE TABLE "instagram_posts" (
	"user_id" text DEFAULT current_setting('app.user_id', true) NOT NULL,
	"rid" bigint GENERATED ALWAYS AS IDENTITY (sequence name "instagram_posts_rid_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"id" text NOT NULL,
	"created_at" bigint NOT NULL,
	"caption" text,
	"media_type" text,
	"permalink" text,
	"media_url" text,
	"lat" double precision,
	"lng" double precision,
	"width" integer,
	"height" integer,
	"source" text NOT NULL,
	"stored" integer DEFAULT 0 NOT NULL,
	"at" bigint,
	CONSTRAINT "instagram_posts_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
ALTER TABLE "instagram_posts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "instagram_posts" ADD CONSTRAINT "instagram_posts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "instagram_posts_user_id_created_at_index" ON "instagram_posts" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE POLICY "member_rows" ON "instagram_posts" AS PERMISSIVE FOR ALL TO "ia_member" USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));--> statement-breakpoint
ALTER TABLE instagram_posts FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON instagram_posts TO ia_member;
