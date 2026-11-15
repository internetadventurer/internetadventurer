CREATE TABLE "media_archive" (
	"key" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"kind" text NOT NULL,
	"ref" text NOT NULL,
	"bytes" integer,
	"type" text,
	"at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_hits" (
	"k" text NOT NULL,
	"win" bigint NOT NULL,
	"n" integer NOT NULL,
	CONSTRAINT "rate_hits_k_win_pk" PRIMARY KEY("k","win")
);
--> statement-breakpoint
CREATE TABLE "security_blocks" (
	"kind" text NOT NULL,
	"value" text NOT NULL,
	"until" bigint,
	"reason" text NOT NULL,
	"auto" boolean DEFAULT true NOT NULL,
	"created_at" bigint NOT NULL,
	"by" text,
	CONSTRAINT "security_blocks_kind_value_pk" PRIMARY KEY("kind","value")
);
--> statement-breakpoint
CREATE TABLE "security_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "security_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"at" bigint NOT NULL,
	"kind" text NOT NULL,
	"ip" text,
	"user_id" text,
	"path" text,
	"detail" text
);
--> statement-breakpoint
CREATE INDEX "media_archive_kind_ref_index" ON "media_archive" USING btree ("kind","ref");--> statement-breakpoint
CREATE INDEX "rate_hits_win_index" ON "rate_hits" USING btree ("win");--> statement-breakpoint
CREATE INDEX "security_events_at_index" ON "security_events" USING btree ("at");--> statement-breakpoint
CREATE INDEX "security_events_ip_at_index" ON "security_events" USING btree ("ip","at");