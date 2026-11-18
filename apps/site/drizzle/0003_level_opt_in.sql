ALTER TABLE "user" ALTER COLUMN "is_public" SET DEFAULT false;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "show_level" boolean DEFAULT false NOT NULL;