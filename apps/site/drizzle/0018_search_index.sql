-- Search: trigram indexes make typo-tolerant name matching fast ("colosium" → Colosseum); a full-text index covers
-- the open-data facts (neighborhoods, aliases, categories). All inside Postgres, no extra search service.
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "venues_name_trgm" ON "venues" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lists_name_trgm" ON "lists" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_name_trgm" ON "user" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_handle_trgm" ON "user" USING gin ("handle" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sites_name_trgm" ON "sites" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "place_facts_fts" ON "place_facts" USING gin (to_tsvector('simple', coalesce("search_text", '')));
