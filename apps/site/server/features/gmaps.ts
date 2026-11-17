/**
 * Google Maps links for places. With GOOGLE_PLACES_API_KEY, a venue is resolved once to its exact Google place ID with
 * Places API (New) Text Search, asking only for IDs (the "Essentials IDs Only" SKU, billed at no charge) and restricted
 * to a small box around the venue; the ID is stored. Without a key, or until resolved, links search by name near the
 * venue's coordinates, which usually opens the same place.
 *
 * Free lookups run in every cost mode, limited only by the daily request count. Paid Google calls (none are made today)
 * must pass reservePaid(): the admin's "Allow paid Google Places calls" switch (off by default), the cost mode, and a
 * monthly dollar cap, like the Foursquare Places API (paidplaces.ts). Both live in Admin › Data › Paid APIs.
 */
import { effectsNow } from "./costs.js";
import { stateGet, stateSet } from "./settings.js";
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
  if (!KEY() || !(await underCap())) return null;   // free (IDs only): any cost mode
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

// ── paid calls: off by default, within a monthly cap ──────────────────────────────────────────────────────────────

export type PaidGoogle = { enabled: boolean; cap_usd: number };
const PAID_KEY = "paid_google", PAID_DEFAULTS: PaidGoogle = { enabled: false, cap_usd: 10 };
const month = () => new Date().toISOString().slice(0, 7);

export async function paidSettings(): Promise<PaidGoogle> {
  return { ...PAID_DEFAULTS, ...(await stateGet<Partial<PaidGoogle>>(PAID_KEY, {}).catch(() => ({}))) };
}

export async function savePaidSettings(b: { enabled?: unknown; cap_usd?: unknown }): Promise<PaidGoogle> {
  const s = await paidSettings();
  if (typeof b.enabled === "boolean") s.enabled = b.enabled;
  if (b.cap_usd != null) {
    const cap = Number(b.cap_usd);
    if (!Number.isFinite(cap) || cap < 0 || cap > 10_000) throw Object.assign(new Error("The monthly cap must be between $0 and $10,000."), { status: 400 });
    s.cap_usd = Math.round(cap * 100) / 100;
  }
  await stateSet(PAID_KEY, s);
  return s;
}

/** Why a paid Google call can't be made right now (null = it can, within the cap). */
export async function paidBlocked(): Promise<string | null> {
  if (!KEY()) return "no Google Places API key";
  if (!(await paidSettings()).enabled) return "paid calls are off";
  if (!effectsNow().paidExtras) return "cost mode is low-cost or minimal";
  return null;
}

/** This month's paid Google spend, in cents, as recorded by reservePaid(). */
async function spentCents(): Promise<number> {
  const r = (await db().execute(sql`select used from service_quota where name = 'gmaps_paid_cents' and period = ${month()}`)).rows[0] as any;
  return Number(r?.used ?? 0);
}

/**
 * Take `usd` for one paid call out of this month's budget, atomically across all servers; false when paid calls are
 * off, the cost mode forbids them, or it would pass the cap. Every paid Google call goes through here first.
 */
export async function reservePaid(usd: number): Promise<boolean> {
  if (await paidBlocked()) return false;
  const cap = Math.round((await paidSettings()).cap_usd * 100), cents = Math.max(1, Math.round(usd * 100)), m = month();
  const r = (await db().execute(sql`insert into service_quota(name, period, used) values ('gmaps_paid_cents', ${m}, ${cents})
    on conflict (name, period) do update set used = service_quota.used + ${cents} where service_quota.used + ${cents} <= ${cap}
    returning used`)).rows[0] as any;
  if (!r) return false;
  if (Number(r.used) > cap) {   // a first call of the month bigger than the cap: give it back
    await db().execute(sql`update service_quota set used = used - ${cents} where name = 'gmaps_paid_cents' and period = ${m}`);
    return false;
  }
  return true;
}

/** For Admin › Data › Paid APIs: the switch, the cap, this month's paid spend, and today's free lookups. */
export async function overview() {
  const day = new Date().toISOString().slice(0, 10);
  const free = (await db().execute(sql`select used from service_quota where name = 'gmaps' and period = ${day}`)).rows[0] as any;
  return { settings: await paidSettings(), key: enabled(), blocked: await paidBlocked(),
    spend: { month: month(), usd: (await spentCents()) / 100 },
    free: { today: Math.min(Number(free?.used ?? 0), DAILY_CAP()), daily_cap: DAILY_CAP(), stored: Number(((await db().execute(sql`select count(*) n from gmaps_places where place_id <> ''`)).rows[0] as any).n) } };
}
