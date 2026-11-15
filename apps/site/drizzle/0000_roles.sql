-- The role every member statement runs as (withMember in server/db/client.ts). It can't bypass row-level
-- security, so member tables only ever show the member named by app.user_id.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'ia_member') THEN
    CREATE ROLE ia_member NOLOGIN NOBYPASSRLS;
  END IF;
END $$;--> statement-breakpoint
GRANT ia_member TO CURRENT_USER;--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO ia_member;--> statement-breakpoint
-- round(x, n) on double precision, used by the stats queries
CREATE OR REPLACE FUNCTION round(double precision, integer) RETURNS double precision
  LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT round($1::numeric, $2)::double precision $$;
