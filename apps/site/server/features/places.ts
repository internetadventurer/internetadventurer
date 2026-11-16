/**
 * Open places data: what free open datasets know about the venues our explorers have been to.
 *
 * Think of it as a reference librarian working from the back room: the operations repository's enrichment job (DuckDB, run by a
 * monthly GitHub Action or on the Mac) asks us for the venue list, looks each venue up in Overture Maps, Foursquare
 * Open Source Places and OSM Nominatim, and hands the facts back. It never gets database credentials, only the
 * cron secret for these two endpoints. The app then uses the facts to label photos (landmark, neighborhood) and to
 * widen search (a venue is findable by its neighborhood, an alias or what kind of place it is).
 */
import * as costs from "./costs.js";
import { sql } from "drizzle-orm";
import { db, queryRows, withMember } from "../db/client.js";
import { placeFacts } from "../db/schema.js";

export type Fact = {
  venue_id: string; neighborhood?: string | null; locality?: string | null; region?: string | null; country?: string | null;
  landmark?: string | null; aliases?: string[] | null; categories?: string[] | null; website?: string | null; closed?: string | null;
  source: "nominatim" | "overture" | "fsq_os" | "mapbox";
};
export type Venue = { id: string; name: string | null; lat: number; lng: number; cc: string | null; city: string | null };

const clean = (s: unknown, n = 200) => (typeof s === "string" && s.trim() ? s.trim().slice(0, n) : null);
const list = (a: unknown, n = 20) => (Array.isArray(a) ? [...new Set(a.map((x) => clean(x, 120)).filter(Boolean) as string[])].slice(0, n) : null);

/** Every distinct venue with coordinates, across all members (each read under that member's row security). */
export async function allVenues(): Promise<Venue[]> {
  const members = await queryRows<{ id: string }>(db(), sql`select id from "user"`);
  const seen = new Map<string, Venue>();
  for (const m of members) {
    const rows = await withMember(m.id, (tx) => queryRows<Venue>(tx,
      sql`select id, name, lat, lng, cc, city from venues where lat is not null and lng is not null and coalesce(is_private, 0) = 0`));
    for (const v of rows) if (!seen.has(v.id)) seen.set(v.id, v);
  }
  return [...seen.values()];
}

/** Venues a source hasn't covered yet (or covered more than `maxAgeDays` ago), at most `limit`. */
export async function pending(source: "nominatim" | "open" | "mapbox", limit = 5000, maxAgeDays = 180) {
  if (source === "mapbox") {
    // paid and opt-in: only venues the free sources left without a neighborhood, each asked once
    const have = new Set((await queryRows<{ venue_id: string }>(db(), sql`select venue_id from place_facts
      where neighborhood is not null or 'mapbox' = any(sources)`)).map((r) => r.venue_id));
    const all = await allVenues();
    return { total: all.length, venues: all.filter((v) => !have.has(v.id)).slice(0, Math.min(Math.max(1, limit), 20000)) };
  }
  const done = new Map((await queryRows<{ venue_id: string; at: number | null }>(db(),
    source === "nominatim" ? sql`select venue_id, nominatim_at at from place_facts` : sql`select venue_id, open_at at from place_facts`))
    .map((r) => [r.venue_id, r.at ?? 0]));
  const cutoff = Date.now() / 1000 - maxAgeDays * 86400;
  const all = await allVenues();
  return { total: all.length, venues: all.filter((v) => (done.get(v.id) ?? 0) < cutoff).slice(0, Math.min(Math.max(1, limit), 20000)) };
}

/** Merge facts in: later sources fill gaps, they don't blank what another source found. */
export async function save(facts: Fact[]) {
  const now = Math.floor(Date.now() / 1000);
  let n = 0;
  for (const f of facts.slice(0, 2000)) {
    const id = clean(f?.venue_id, 64);
    if (!id || !/^[A-Za-z0-9_-]+$/.test(id) || !["nominatim", "overture", "fsq_os", "mapbox"].includes(f.source)) continue;
    const row = { neighborhood: clean(f.neighborhood), locality: clean(f.locality), region: clean(f.region), country: clean(f.country),
      landmark: clean(f.landmark, 80), aliases: list(f.aliases), categories: list(f.categories), website: clean(f.website, 500), closed: clean(f.closed, 20) };
    const nominatim = f.source === "nominatim";
    await db().insert(placeFacts).values({ venueId: id, ...row, sources: [f.source], at: now,
      nominatimAt: nominatim ? now : null, openAt: nominatim ? null : now })
      .onConflictDoUpdate({ target: placeFacts.venueId, set: {
        neighborhood: sql`coalesce(excluded.neighborhood, ${placeFacts.neighborhood})`,
        locality: sql`coalesce(excluded.locality, ${placeFacts.locality})`,
        region: sql`coalesce(excluded.region, ${placeFacts.region})`,
        country: sql`coalesce(excluded.country, ${placeFacts.country})`,
        landmark: sql`coalesce(excluded.landmark, ${placeFacts.landmark})`,
        aliases: sql`(select array(select distinct unnest(coalesce(${placeFacts.aliases}, '{}') || coalesce(excluded.aliases, '{}'))))`,
        categories: sql`(select array(select distinct unnest(coalesce(${placeFacts.categories}, '{}') || coalesce(excluded.categories, '{}'))))`,
        website: sql`coalesce(excluded.website, ${placeFacts.website})`,
        closed: sql`coalesce(excluded.closed, ${placeFacts.closed})`,
        sources: sql`(select array(select distinct unnest(${placeFacts.sources} || excluded.sources)))`,
        nominatimAt: sql`coalesce(excluded.nominatim_at, ${placeFacts.nominatimAt})`,
        openAt: sql`coalesce(excluded.open_at, ${placeFacts.openAt})`,
        at: now } });
    n++;
    if (f.source === "mapbox") costs.count("mapbox_permanent");   // Mapbox Permanent Geocoding, $5 per 1,000
  }
  // one searchable string per venue, rebuilt for the rows just written
  await db().execute(sql`update place_facts set search_text = concat_ws(' ', neighborhood, locality, landmark,
    array_to_string(aliases, ' '), array_to_string(categories, ' ')) where at = ${now}`);
  return n;
}

/** Facts for a set of venues, for labelling photos and places. */
export async function factsFor(ids: string[]) {
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length) return new Map<string, { neighborhood: string | null; landmark: string | null; locality: string | null }>();
  const rows = await queryRows<any>(db(), sql`select venue_id, neighborhood, landmark, locality from place_facts
    where venue_id in (${sql.join(uniq.map((x) => sql`${x}`), sql`, `)})`);
  return new Map(rows.map((r) => [r.venue_id, { neighborhood: r.neighborhood, landmark: r.landmark, locality: r.locality }]));
}

export async function stats() {
  const [r] = await queryRows<any>(db(), sql`select count(*)::int facts, count(neighborhood)::int neighborhoods,
    count(landmark)::int landmarks, count(*) filter (where 'overture' = any(sources))::int overture,
    count(*) filter (where 'fsq_os' = any(sources))::int fsq_os, count(nominatim_at)::int nominatim, max(at) last from place_facts`);
  return r;
}
