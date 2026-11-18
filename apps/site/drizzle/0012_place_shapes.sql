CREATE TABLE "place_shapes" (
	"place_id" text PRIMARY KEY NOT NULL,
	"source_id" text NOT NULL,
	"source_ref" text,
	"geometry" jsonb,
	"license" text,
	"note" text,
	"w" double precision,
	"s" double precision,
	"e" double precision,
	"n" double precision,
	"points" integer,
	"retrieved_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "place_shapes" ENABLE ROW LEVEL SECURITY;