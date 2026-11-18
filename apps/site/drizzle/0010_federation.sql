CREATE TABLE "circle_remote_members" (
	"circle_id" text NOT NULL,
	"actor_id" text NOT NULL,
	"owner_id" text NOT NULL,
	"added_at" bigint NOT NULL,
	CONSTRAINT "circle_remote_members_circle_id_actor_id_pk" PRIMARY KEY("circle_id","actor_id")
);
--> statement-breakpoint
ALTER TABLE "circle_remote_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "fed_accounts" (
	"user_id" text PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"keys" text,
	"created_at" bigint NOT NULL,
	"enabled_at" bigint
);
--> statement-breakpoint
ALTER TABLE "fed_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "fed_follows" (
	"id" text PRIMARY KEY NOT NULL,
	"local_id" text NOT NULL,
	"remote_id" text NOT NULL,
	"direction" text NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"activity_id" text,
	"created_at" bigint NOT NULL,
	"decided_at" bigint,
	CONSTRAINT "fed_follows_localId_remoteId_direction_unique" UNIQUE("local_id","remote_id","direction")
);
--> statement-breakpoint
ALTER TABLE "fed_follows" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "fed_kv" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb,
	"expires_at" bigint
);
--> statement-breakpoint
ALTER TABLE "fed_kv" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "fed_posts" (
	"id" text PRIMARY KEY NOT NULL,
	"actor_id" text NOT NULL,
	"published" bigint NOT NULL,
	"text" text NOT NULL,
	"url" text,
	"place_name" text,
	"lat" double precision,
	"lng" double precision,
	"is_public" boolean DEFAULT false NOT NULL,
	"recipients" text[] DEFAULT '{}'::text[] NOT NULL,
	"received_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fed_posts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "remote_actors" (
	"id" text PRIMARY KEY NOT NULL,
	"handle" text,
	"name" text,
	"icon" text,
	"url" text,
	"summary" text,
	"inbox" text,
	"shared_inbox" text,
	"fetched_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "remote_actors" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "shared_checkins" ADD COLUMN "ap_id" text;--> statement-breakpoint
ALTER TABLE "circle_remote_members" ADD CONSTRAINT "circle_remote_members_circle_id_circles_id_fk" FOREIGN KEY ("circle_id") REFERENCES "public"."circles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "circle_remote_members" ADD CONSTRAINT "circle_remote_members_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fed_accounts" ADD CONSTRAINT "fed_accounts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fed_follows" ADD CONSTRAINT "fed_follows_local_id_user_id_fk" FOREIGN KEY ("local_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "circle_remote_members_owner_id_index" ON "circle_remote_members" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "fed_follows_remote_id_index" ON "fed_follows" USING btree ("remote_id");--> statement-breakpoint
CREATE INDEX "fed_posts_actor_id_published_index" ON "fed_posts" USING btree ("actor_id","published");