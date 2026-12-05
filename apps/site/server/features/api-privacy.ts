/**
 * @purpose What apps see of a member's places, check-ins and stats near home, as the member chose in their profile:
 *   the privacy zones left out (the default), a wider area around them left out too, or nothing left out; and whether an
 *   app may ask for the raw, unfiltered view.
 * @why A check-in history draws a map of where someone lives, works and walks the dog. Apps get the filtered view unless
 *   the member allows raw; the member's own pages can show either. Stats and haunts are computed from the same filtered
 *   check-ins, so a "most visited park" never points at the park next to home. See docs/prd/map-home.md (P1–P5).
 */
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { queryRows, withMember, type Tx } from "../db/client.js";
import { kvGet, kvSet } from "../db/kv.js";
import { km } from "../geo/taxonomy.js";

type Filter = "zones" | "area" | "none";
export type Settings = { filter: Filter; area_km: number; allow_raw: boolean };
const DEFAULTS: Settings = { filter: "zones", area_km: 5, allow_raw: false };
type Zone = { lat: number; lng: number; radius_m: number };

export async function settings(uid: string): Promise<Settings> {
  return withMember(uid, async (tx) => ({ ...DEFAULTS, ...((await kvGet<Partial<Settings>>(tx, "api_privacy")) ?? {}) }));
}

export async function save(uid: string, b: Partial<Settings>): Promise<Settings> {
  const cur = await settings(uid);
  const next: Settings = {
    filter: b.filter && ["zones", "area", "none"].includes(b.filter) ? b.filter : cur.filter,
    area_km: b.area_km != null && Number.isFinite(Number(b.area_km)) ? Math.max(1, Math.min(50, Math.round(Number(b.area_km)))) : cur.area_km,
    allow_raw: typeof b.allow_raw === "boolean" ? b.allow_raw : cur.allow_raw,
  };
  await withMember(uid, (tx) => kvSet(tx, "api_privacy", next));
  return next;
}

/** The view a request gets: an app asks with privacy=raw (only if allowed) or gets the member's filter; the member's own
 * session may always ask for raw. */
export type View = { raw: boolean; filter: Filter; area_km: number; zones: Zone[] };
export async function viewFor(uid: string, asked: string | undefined, self: boolean): Promise<View> {
  const s = await settings(uid);
  if (asked && !["raw", "filtered"].includes(asked)) throw new HTTPException(400, { message: "privacy is raw or filtered." });
  if (asked === "raw" && !self && !s.allow_raw)
    throw new HTTPException(403, { message: "This member hasn't allowed apps to read the unfiltered view. They can turn it on in Privacy Center." });
  const zones = await withMember(uid, (tx) => queryRows<Zone>(tx, sql`select lat, lng, radius_m from privacy_zones where user_id = ${uid}`));
  return { raw: asked === "raw", filter: asked === "raw" ? "none" : s.filter, area_km: s.area_km, zones };
}

/** Whether a place is shown in this view. Homes (Foursquare's private category) are never shown to apps. */
export function keeps(v: View, p: { lat: number | null; lng: number | null; category?: string | null }) {
  if (v.raw) return true;
  if (p.category === "Home (private)") return false;
  if (v.filter === "none") return true;
  // a place with no position can't be checked against a zone, so it's only shown when there are none
  if (p.lat == null || p.lng == null) return !v.zones.length;
  return v.zones.every((z) => km(p.lat!, p.lng!, z.lat, z.lng) * 1000 > z.radius_m + (v.filter === "area" ? v.area_km * 1000 : 0));
}

/** An SQL condition with the same meaning (alias v = venues), for stats over many rows. */
export function sqlKeeps(v: View) {
  if (v.raw) return sql`true`;
  const home = sql`coalesce(v.category, '') <> 'Home (private)'`;
  if (v.filter === "none") return home;
  if (!v.zones.length) return home;
  const extra = v.filter === "area" ? v.area_km * 1000 : 0;
  const outside = v.zones.map((z) => sql`(v.lat is not null and 2 * 6371000 * asin(sqrt(power(sin(radians(v.lat - ${z.lat}) / 2), 2)
    + cos(radians(${z.lat})) * cos(radians(v.lat)) * power(sin(radians(v.lng - ${z.lng}) / 2), 2))) > ${z.radius_m + extra})`);
  return sql`${home} and ${sql.join(outside, sql` and `)}`;
}

/** What a response says about the filter it used. */
export const describe = (v: View) => ({ privacy: v.raw ? "raw" : "filtered", filter: v.filter, area_km: v.filter === "area" ? v.area_km : undefined, zones: v.zones.length });

/** Stats from the view's check-ins: what apps and the member's filtered pages show instead of the published totals. */
export async function stats(tx: Tx, v: View) {
  const [s] = await queryRows<any>(tx, sql`select count(distinct v.cc) filter (where v.cc is not null)::int countries,
      count(distinct (v.cc, v.city)) filter (where v.city is not null)::int cities, count(*)::int checkins, count(distinct v.id)::int places,
      count(distinct to_char(to_timestamp(k.created_at), 'YYYY'))::int years
    from checkins k join venues v on v.id = k.venue_id where ${sqlKeeps(v)}`);
  return s;
}
