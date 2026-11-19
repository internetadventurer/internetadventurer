CREATE TABLE "checkin_tags" (
	"id" text PRIMARY KEY NOT NULL,
	"checkin_id" text NOT NULL,
	"owner_id" text NOT NULL,
	"member_id" text,
	"name" text,
	"state" text NOT NULL,
	"auto" boolean DEFAULT false NOT NULL,
	"created_at" bigint NOT NULL,
	"decided_at" bigint,
	"copy_id" text
);
--> statement-breakpoint
ALTER TABLE "checkin_tags" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "circles" ADD COLUMN "tag_approval" text DEFAULT 'default' NOT NULL;--> statement-breakpoint
ALTER TABLE "shared_checkins" ADD COLUMN "with_names" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "tag_approval" text DEFAULT 'ask' NOT NULL;--> statement-breakpoint
ALTER TABLE "checkin_tags" ADD CONSTRAINT "checkin_tags_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkin_tags" ADD CONSTRAINT "checkin_tags_member_id_user_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "checkin_tags_owner_id_checkin_id_index" ON "checkin_tags" USING btree ("owner_id","checkin_id");--> statement-breakpoint
CREATE INDEX "checkin_tags_member_id_state_index" ON "checkin_tags" USING btree ("member_id","state");