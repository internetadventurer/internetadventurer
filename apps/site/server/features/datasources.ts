/**
 * Freshness of the free, open data the app builds on, and a way to force a refresh (Admin › Operations › Places).
 *
 *   - Wikidata collections (UNESCO, parks, wonders, museums…): rebuilt 90 days after a good build, or an hour after a
 *     failed one, by whichever member syncs next. Forcing marks a source stale now.
 *   - Curated collections: bundled with the app (server/data/collections.json), versioned with each deploy.
 *   - Open place facts: OpenStreetMap Nominatim (neighborhoods), Overture Maps and Foursquare Open Source Places
 *     (localities, categories, aliases), filled in by the operations repository's enrichment job (ia-places): monthly (the 7th) or a
 *     run on the Mac. Each run takes the latest Overture / FSQ OS release and re-covers places older than 180 days;
 *     forcing marks every place stale for that source, so the next run refreshes all of them.
 * Nothing here costs money; paid and commercial data are in features/paidplaces.ts.
 */
import { sql } from "drizzle-orm";
import { db, queryRows } from "../db/client.js";

const WIKIDATA_REFRESH_DAYS = 90, OPEN_PLACES_REFRESH_DAYS = 180;
export type OpenProvider = "wikidata" | "nominatim" | "open";

const one = async (q: ReturnType<typeof sql>) => ((await db().execute(q)).rows[0] as any) ?? {};

export async function overview() {
  const sources = await queryRows<any>(db(), sql`select source, status, at, count, detail from site_sources order by source`);
  const facts = await one(sql`select count(*)::int places,
      count(nominatim_at)::int nominatim, min(nominatim_at) nominatim_oldest, max(nominatim_at) nominatim_newest,
      count(open_at)::int open, min(open_at) open_oldest, max(open_at) open_newest,
      count(*) filter (where 'overture' = any(sources))::int overture, count(*) filter (where 'fsq_os' = any(sources))::int fsq_os,
      count(*) filter (where 'mapbox' = any(sources))::int mapbox from place_facts`);
  const num = (x: unknown) => (x == null ? null : Number(x));
  return {
    wikidata: { refresh_days: WIKIDATA_REFRESH_DAYS,
      sources: sources.filter((s) => s.source !== "curated").map((s) => ({ ...s, at: num(s.at), count: num(s.count) })) },
    curated: sources.find((s) => s.source === "curated") ?? null,
    open_places: { refresh_days: OPEN_PLACES_REFRESH_DAYS, places: facts.places ?? 0,
      runner: "the ia-places workflow in internetadventurer-operations on the 7th of each month (or Refresh here, or run it by hand), or ia/jobs/places/enrich.py on the Mac",
      nominatim: { covered: facts.nominatim ?? 0, oldest: num(facts.nominatim_oldest), newest: num(facts.nominatim_newest) },
      open: { covered: facts.open ?? 0, oldest: num(facts.open_oldest), newest: num(facts.open_newest),
        overture: facts.overture ?? 0, fsq_os: facts.fsq_os ?? 0 },
      mapbox: facts.mapbox ?? 0 },
  };
}

/** Mark a provider's data stale so it's fetched again from the latest release: free, and picked up by the next run. */
export async function forceRefresh(provider: OpenProvider, source?: string) {
  if (provider === "wikidata") {
    const r = source ? await db().execute(sql`update site_sources set at = 0 where source = ${source} and source <> 'curated'`)
      : await db().execute(sql`update site_sources set at = 0 where source <> 'curated'`);
    return { marked: r.rowCount ?? 0, when: "the next member sync rebuilds them" };
  }
  const r = provider === "nominatim" ? await db().execute(sql`update place_facts set nominatim_at = 0 where nominatim_at is not null`)
    : await db().execute(sql`update place_facts set open_at = 0 where open_at is not null`);
  return { marked: r.rowCount ?? 0, when: "the next enrichment run (the 7th, or run the GitHub Action by hand)" };
}
