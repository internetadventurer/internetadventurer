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

/** Which source a venue fact prefers when several state it (lists are the union of all sources). */
const VENUE_ORDER: Record<string, string[]> = {
  neighborhood: ["nominatim", "mapbox", "overture", "fsq_os"], locality: ["nominatim", "overture", "fsq_os", "mapbox"],
  region: ["nominatim", "overture", "fsq_os"], country: ["nominatim", "overture", "fsq_os"],
  landmark: ["overture", "fsq_os", "nominatim"], website: ["overture", "fsq_os"], closed: ["overture", "fsq_os"],
};
const FIELDS = ["neighborhood", "locality", "region", "country", "landmark", "aliases", "categories", "website", "closed"] as const;

/**
 * Record each source's facts as claims (one per venue, field and source, with when we got it and under which licence),
 * then rebuild the venues' rows in place_facts, the display view search and labels read: one value per field by source
 * order, lists merged. Nothing a source said is lost when another disagrees.
 */
export async function save(facts: Fact[]) {
  const now = Math.floor(Date.now() / 1000);
  const claims: any[] = [], venues = new Map<string, Set<string>>();
  for (const f of facts.slice(0, 2000)) {
    const id = clean(f?.venue_id, 64);
    if (!id || !/^[A-Za-z0-9_-]+$/.test(id) || !["nominatim", "overture", "fsq_os", "mapbox"].includes(f.source)) continue;
    const row: Record<string, unknown> = { neighborhood: clean(f.neighborhood), locality: clean(f.locality), region: clean(f.region), country: clean(f.country),
      landmark: clean(f.landmark, 80), aliases: list(f.aliases), categories: list(f.categories), website: clean(f.website, 500), closed: clean(f.closed, 20) };
    for (const k of FIELDS) if (row[k] != null) claims.push({ placeId: `fsq:${id}`, property: k, value: row[k], sourceId: f.source, sourceRef: id });
    (venues.get(id) ?? venues.set(id, new Set()).get(id)!).add(f.source);
    if (f.source === "mapbox") costs.count("mapbox_permanent");   // Mapbox Permanent Geocoding, $5 per 1,000
  }
  const { assertMany } = await import("./reference.js");
  await assertMany(claims);
  if (!venues.size) return 0;
  const ids = [...venues.keys()];
  const rows = await queryRows<{ place_id: string; property: string; value: any; source_id: string }>(db(), sql`select place_id, property, value, source_id from claims
    where place_id = any(${sql.param(ids.map((v) => `fsq:${v}`))}) and superseded_at is null and status = 'live'`);
  const prev = new Map((await queryRows<any>(db(), sql`select venue_id, nominatim_at, open_at, sources from place_facts where venue_id = any(${sql.param(ids)})`)).map((r) => [r.venue_id, r]));
  for (const id of ids) {
    const mine = rows.filter((r) => r.place_id === `fsq:${id}`);
    const pick = (k: string) => { const order = VENUE_ORDER[k] ?? []; const c = mine.filter((r) => r.property === k).sort((a, b) => order.indexOf(a.source_id) - order.indexOf(b.source_id))[0]; return c ? c.value : null; };
    const union = (k: string) => { const all = [...new Set(mine.filter((r) => r.property === k).flatMap((r) => r.value as string[]))]; return all.length ? all.slice(0, 20) : null; };
    const got = venues.get(id)!, was = prev.get(id);
    const sources = [...new Set([...(was?.sources ?? []), ...got, ...mine.map((r) => r.source_id)])];
    const v = { neighborhood: pick("neighborhood"), locality: pick("locality"), region: pick("region"), country: pick("country"), landmark: pick("landmark"),
      aliases: union("aliases"), categories: union("categories"), website: pick("website"), closed: pick("closed") };
    await db().insert(placeFacts).values({ venueId: id, ...v, sources, at: now,
      nominatimAt: got.has("nominatim") ? now : was?.nominatim_at ?? null, openAt: got.has("overture") || got.has("fsq_os") ? now : was?.open_at ?? null,
      searchText: [v.neighborhood, v.locality, v.landmark, ...(v.aliases ?? []), ...(v.categories ?? [])].filter(Boolean).join(" ") })
      .onConflictDoUpdate({ target: placeFacts.venueId, set: { ...v, sources, at: now,
        nominatimAt: got.has("nominatim") ? now : sql`${placeFacts.nominatimAt}`, openAt: got.has("overture") || got.has("fsq_os") ? now : sql`${placeFacts.openAt}`,
        searchText: [v.neighborhood, v.locality, v.landmark, ...(v.aliases ?? []), ...(v.categories ?? [])].filter(Boolean).join(" ") } });
  }
  return ids.length;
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
