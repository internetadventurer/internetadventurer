CREATE TABLE "safety_links" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"reason" text NOT NULL,
	"plan_id" text,
	"created_at" bigint NOT NULL,
	"expires_at" bigint NOT NULL,
	"revoked_at" bigint,
	CONSTRAINT "safety_links_tokenHash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "safety_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "safety_plans" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"what" text NOT NULL,
	"place" text,
	"back_by" bigint NOT NULL,
	"grace_min" integer DEFAULT 30 NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"created_at" bigint NOT NULL,
	"closed_at" bigint,
	"alerted_at" bigint
);
--> statement-breakpoint
ALTER TABLE "safety_plans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "safety_reports" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"by_id" text NOT NULL,
	"text" text NOT NULL,
	"seen_at" bigint,
	"lat" double precision,
	"lng" double precision,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "safety_reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "safety_views" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "safety_views_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"owner_id" text NOT NULL,
	"viewer_id" text,
	"link_id" text,
	"at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "safety_views" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "safety_links" ADD CONSTRAINT "safety_links_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "safety_links" ADD CONSTRAINT "safety_links_plan_id_safety_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."safety_plans"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "safety_plans" ADD CONSTRAINT "safety_plans_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "safety_reports" ADD CONSTRAINT "safety_reports_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "safety_reports" ADD CONSTRAINT "safety_reports_by_id_user_id_fk" FOREIGN KEY ("by_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "safety_views" ADD CONSTRAINT "safety_views_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "safety_views" ADD CONSTRAINT "safety_views_viewer_id_user_id_fk" FOREIGN KEY ("viewer_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "safety_links_owner_id_index" ON "safety_links" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "safety_plans_owner_id_index" ON "safety_plans" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "safety_plans_state_back_by_index" ON "safety_plans" USING btree ("state","back_by");--> statement-breakpoint
CREATE INDEX "safety_reports_owner_id_created_at_index" ON "safety_reports" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE INDEX "safety_views_owner_id_at_index" ON "safety_views" USING btree ("owner_id","at");