CREATE TABLE "expertise" (
	"user_id" text PRIMARY KEY NOT NULL,
	"roles" text[] NOT NULL,
	"regions" text[] NOT NULL,
	"note" text,
	"link" text,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "expertise" ADD CONSTRAINT "expertise_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;