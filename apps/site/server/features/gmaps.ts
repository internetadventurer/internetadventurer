/**
 * Google Maps links for places. With GOOGLE_PLACES_API_KEY, a venue is resolved once to its exact Google place ID with
 * Places API (New) Text Search, asking only for IDs (the "Essentials IDs Only" SKU, billed at no charge) and restricted
 * to a small box around the venue; the ID is stored. Without a key, or until resolved, links search by name near the
 * venue's coordinates, which usually opens the same place.
 */
import { effectsNow } from "./costs.js";
import { setting } from "../config.js";
import { sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { nowInt } from "../db/kv.js";
import { env, key } from "../env.js";

const API = () => env("GOOGLE_PLACES_URL") ?? "https://places.googleapis.com";
const KEY = () => key("GOOGLE_PLACES_API_KEY");
const DAILY_CAP = () => setting<number>("limits.google_places_daily");
const RETRY_NOT_FOUND = 30 * 86400;

export const enabled = () => Boolean(KEY());

/** A Google Maps link: the exact place when its ID is known, otherwise a search by name near the coordinates. */
export function mapsUrl(name: string, lat?: number | null, lng?: number | null, placeId?: string | null): string {
  const u = new URL("https://www.google.com/maps/search/");
  u.searchParams.set("api", "1");
  u.searchParams.set("query", lat != null && lng != null && !placeId ? `${name} ${lat.toFixed(6)},${lng.toFixed(6)}` : name);
  if (placeId) u.searchParams.set("query_place_id", placeId);
  return u.toString();
}

/** Known place IDs for many venues at once (exports). */
export async function knownIds(venueIds: string[]): Promise<Map<string, string>> {
  if (!venueIds.length) return new Map();
  const rows = (await db().execute(sql`select venue_id, place_id from gmaps_places where place_id <> ''
    and venue_id = any(${sql.param(venueIds)})`)).rows as any[];
  return new Map(rows.map((r) => [r.venue_id, r.place_id]));
}

async function underCap(): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  const r = (await db().execute(sql`insert into service_quota(name, period, used) values ('gmaps', ${day}, 1)
    on conflict (name, period) do update set used = service_quota.used + 1 returning used`)).rows[0] as any;
  return r.used <= DAILY_CAP();
}

/** The Google place ID for a venue: stored, or looked up now (IDs only, no charge). null when unknown or not configured. */
export async function placeId(v: { id: string; name: string; lat: number; lng: number; city?: string | null }): Promise<string | null> {
  const hit = (await db().execute(sql`select place_id, at from gmaps_places where venue_id = ${v.id}`)).rows[0] as any;
  if (hit && (hit.place_id || nowInt() - hit.at < RETRY_NOT_FOUND)) return hit.place_id || null;
  if (!KEY() || !effectsNow().paidExtras || !(await underCap())) return null;
  const d = 0.01;   // ~1 km box: the answer has to be this venue, not a namesake elsewhere
  let id = "";
  try {
    const r = await fetch(`${API()}/v1/places:searchText`, { method: "POST", signal: AbortSignal.timeout(8000),
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": KEY()!, "X-Goog-FieldMask": "places.id" },
      body: JSON.stringify({ textQuery: [v.name, v.city].filter(Boolean).join(", "), pageSize: 1,
        locationRestriction: { rectangle: { low: { latitude: v.lat - d, longitude: v.lng - d }, high: { latitude: v.lat + d, longitude: v.lng + d } } } }) });
    if (!r.ok) return null;   // a key or quota problem: don't remember a miss
    id = ((await r.json()) as any)?.places?.[0]?.id ?? "";
  } catch { return null; }
  await db().execute(sql`insert into gmaps_places(venue_id, place_id, at) values (${v.id}, ${id}, ${nowInt()})
    on conflict (venue_id) do update set place_id = excluded.place_id, at = excluded.at`);
  return id || null;
}
