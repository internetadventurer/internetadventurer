-- @purpose Clear the "needs mapping" rows for optional overrides (display names, ranking ids and aliases).
-- @why A miss there is not something to fill in: the loader keeps Wikidata's own label or id. Only unfilled rows the
--      loader noted go; anything an administrator set stays.
DELETE FROM "value_map" WHERE "origin" = 'seen' AND "canonical" IS NULL AND "domain" IN ('display_name', 'place_id', 'name_alias');
