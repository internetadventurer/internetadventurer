-- Member tables: row-level security also applies to the table owner, and ia_member may read and write them.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['kv','venues','categories','checkins','lists','list_items','managed_lists',
                           'managed_items','venue_areas','writes','tasks','api_calls','rate_state'] LOOP
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO ia_member', t);
  END LOOP;
END $$;--> statement-breakpoint
-- members read the shared boundaries, and the first member in a country builds them for everyone
GRANT SELECT, INSERT, UPDATE, DELETE ON atlas_countries, boundaries, areas TO ia_member;
