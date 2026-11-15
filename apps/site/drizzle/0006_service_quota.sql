CREATE TABLE "service_quota" (
	"name" text NOT NULL,
	"period" text NOT NULL,
	"used" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "service_quota_name_period_pk" PRIMARY KEY("name","period")
);
--> statement-breakpoint
-- members plan discovery from the community's favourite cities and share the Places search budget
GRANT SELECT ON community_votes TO ia_member;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON service_quota TO ia_member;
