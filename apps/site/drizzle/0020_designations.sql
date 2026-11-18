CREATE TABLE "designations" (
	"kind" text NOT NULL,
	"place_id" text NOT NULL,
	"category" text,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"cc" text,
	"ccs" text[],
	"lat" double precision,
	"lng" double precision,
	"r" double precision NOT NULL,
	"points" jsonb,
	"ref" text,
	"year" integer,
	"danger" boolean DEFAULT false NOT NULL,
	"notability" integer,
	"meta" jsonb,
	"updated_at" bigint NOT NULL,
	CONSTRAINT "designations_kind_place_id_pk" PRIMARY KEY("kind","place_id")
);
--> statement-breakpoint
ALTER TABLE "designations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "designations_kind_category_index" ON "designations" USING btree ("kind","category");--> statement-breakpoint
CREATE INDEX "designations_cc_index" ON "designations" USING btree ("cc");