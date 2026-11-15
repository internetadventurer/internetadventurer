CREATE TABLE "checkin_stickers" (
	"user_id" text DEFAULT current_setting('app.user_id', true) NOT NULL,
	"rid" bigint GENERATED ALWAYS AS IDENTITY (sequence name "checkin_stickers_rid_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"checkin_id" text NOT NULL,
	"sticker_id" text NOT NULL,
	"created_at" bigint,
	CONSTRAINT "checkin_stickers_user_id_checkin_id_pk" PRIMARY KEY("user_id","checkin_id")
);
--> statement-breakpoint
ALTER TABLE "checkin_stickers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "stickers" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text,
	"image" text,
	"type" text,
	"grp" text,
	"unlock" text,
	"tease" text,
	"bonus" text,
	"seen_at" bigint
);
--> statement-breakpoint
CREATE TABLE "user_stickers" (
	"user_id" text NOT NULL,
	"sticker_id" text NOT NULL,
	"uses" integer NOT NULL,
	"first_at" bigint,
	"last_at" bigint,
	CONSTRAINT "user_stickers_user_id_sticker_id_pk" PRIMARY KEY("user_id","sticker_id")
);
--> statement-breakpoint
ALTER TABLE "user_stats" ADD COLUMN "stickers" integer;--> statement-breakpoint
ALTER TABLE "checkin_stickers" ADD CONSTRAINT "checkin_stickers_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_stickers" ADD CONSTRAINT "user_stickers_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "checkin_stickers_user_id_sticker_id_index" ON "checkin_stickers" USING btree ("user_id","sticker_id");--> statement-breakpoint
CREATE INDEX "user_stickers_sticker_id_index" ON "user_stickers" USING btree ("sticker_id");--> statement-breakpoint
CREATE POLICY "member_rows" ON "checkin_stickers" AS PERMISSIVE FOR ALL TO "ia_member" USING (user_id = current_setting('app.user_id', true)) WITH CHECK (user_id = current_setting('app.user_id', true));--> statement-breakpoint
ALTER TABLE checkin_stickers FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON checkin_stickers TO ia_member;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON stickers TO ia_member;
