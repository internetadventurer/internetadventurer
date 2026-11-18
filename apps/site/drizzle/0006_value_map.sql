CREATE TABLE "value_map" (
	"domain" text NOT NULL,
	"source_id" text NOT NULL,
	"raw" text NOT NULL,
	"canonical" jsonb,
	"note" text,
	"origin" text DEFAULT 'seed' NOT NULL,
	"updated_by" text,
	"updated_at" bigint NOT NULL,
	"seen" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "value_map_domain_source_id_raw_pk" PRIMARY KEY("domain","source_id","raw")
);
