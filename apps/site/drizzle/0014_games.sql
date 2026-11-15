CREATE TABLE "game_challenge_plays" (
	"id" text NOT NULL,
	"user_id" text NOT NULL,
	"score" integer NOT NULL,
	"detail" jsonb,
	"at" bigint NOT NULL,
	CONSTRAINT "game_challenge_plays_id_user_id_pk" PRIMARY KEY("id","user_id")
);
--> statement-breakpoint
CREATE TABLE "game_challenges" (
	"id" text PRIMARY KEY NOT NULL,
	"from_id" text NOT NULL,
	"game" text NOT NULL,
	"rounds" jsonb NOT NULL,
	"score" integer NOT NULL,
	"detail" jsonb,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "game_days" (
	"day" text NOT NULL,
	"game" text NOT NULL,
	"rounds" jsonb NOT NULL,
	CONSTRAINT "game_days_day_game_pk" PRIMARY KEY("day","game")
);
--> statement-breakpoint
CREATE TABLE "game_invites" (
	"code" text NOT NULL,
	"to_id" text NOT NULL,
	"from_id" text NOT NULL,
	"at" bigint NOT NULL,
	CONSTRAINT "game_invites_code_to_id_pk" PRIMARY KEY("code","to_id")
);
--> statement-breakpoint
CREATE TABLE "game_players" (
	"code" text NOT NULL,
	"user_id" text NOT NULL,
	"score" integer DEFAULT 0 NOT NULL,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"joined_at" bigint NOT NULL,
	"seen_at" bigint NOT NULL,
	CONSTRAINT "game_players_code_user_id_pk" PRIMARY KEY("code","user_id")
);
--> statement-breakpoint
CREATE TABLE "game_presence" (
	"user_id" text PRIMARY KEY NOT NULL,
	"at" bigint NOT NULL,
	"room" text
);
--> statement-breakpoint
CREATE TABLE "game_rooms" (
	"code" text PRIMARY KEY NOT NULL,
	"host_id" text NOT NULL,
	"game" text NOT NULL,
	"rounds" jsonb NOT NULL,
	"state" text NOT NULL,
	"round" integer DEFAULT 0 NOT NULL,
	"round_at" bigint,
	"round_ms" integer NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "game_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"game" text NOT NULL,
	"state" jsonb NOT NULL,
	"at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "game_scores" (
	"user_id" text NOT NULL,
	"game" text NOT NULL,
	"day" text NOT NULL,
	"score" integer NOT NULL,
	"detail" jsonb,
	"at" bigint NOT NULL,
	CONSTRAINT "game_scores_user_id_game_day_pk" PRIMARY KEY("user_id","game","day")
);
--> statement-breakpoint
CREATE TABLE "site_images" (
	"qid" text PRIMARY KEY NOT NULL,
	"url" text NOT NULL,
	"at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "game_challenge_plays" ADD CONSTRAINT "game_challenge_plays_id_game_challenges_id_fk" FOREIGN KEY ("id") REFERENCES "public"."game_challenges"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_challenge_plays" ADD CONSTRAINT "game_challenge_plays_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_challenges" ADD CONSTRAINT "game_challenges_from_id_user_id_fk" FOREIGN KEY ("from_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_invites" ADD CONSTRAINT "game_invites_code_game_rooms_code_fk" FOREIGN KEY ("code") REFERENCES "public"."game_rooms"("code") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_invites" ADD CONSTRAINT "game_invites_to_id_user_id_fk" FOREIGN KEY ("to_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_invites" ADD CONSTRAINT "game_invites_from_id_user_id_fk" FOREIGN KEY ("from_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_players" ADD CONSTRAINT "game_players_code_game_rooms_code_fk" FOREIGN KEY ("code") REFERENCES "public"."game_rooms"("code") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_players" ADD CONSTRAINT "game_players_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_presence" ADD CONSTRAINT "game_presence_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_rooms" ADD CONSTRAINT "game_rooms_host_id_user_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_runs" ADD CONSTRAINT "game_runs_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_scores" ADD CONSTRAINT "game_scores_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "game_rooms_created_at_index" ON "game_rooms" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "game_runs_at_index" ON "game_runs" USING btree ("at");--> statement-breakpoint
CREATE INDEX "game_scores_game_day_score_index" ON "game_scores" USING btree ("game","day","score");