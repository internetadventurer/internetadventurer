CREATE TABLE "kpi_audits" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "kpi_audits_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"item" text NOT NULL,
	"correct" boolean NOT NULL,
	"at" bigint NOT NULL,
	"by" text,
	CONSTRAINT "kpi_audits_kind_item_unique" UNIQUE("kind","item")
);
--> statement-breakpoint
ALTER TABLE "kpi_audits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "privacy_incidents" (
	"id" text PRIMARY KEY NOT NULL,
	"at" bigint NOT NULL,
	"what" text NOT NULL,
	"affected" integer,
	"cause" text,
	"fixed_at" bigint,
	"created_by" text
);
--> statement-breakpoint
ALTER TABLE "privacy_incidents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "kpi_audits_kind_at_index" ON "kpi_audits" USING btree ("kind","at");