CREATE TABLE "content_versions" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "content_versions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"key" text NOT NULL,
	"version" integer NOT NULL,
	"action" text NOT NULL,
	"body" text,
	"object_key" text,
	"content_type" text NOT NULL,
	"bytes" integer DEFAULT 0 NOT NULL,
	"sha256" text,
	"width" integer,
	"height" integer,
	"revert_of" integer,
	"author_id" text,
	"author" text,
	"reason" text NOT NULL,
	"created_at" bigint NOT NULL,
	CONSTRAINT "content_versions_key_version_unique" UNIQUE("key","version")
);
--> statement-breakpoint
ALTER TABLE "content_versions" ENABLE ROW LEVEL SECURITY;