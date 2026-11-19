/**
 * The external API: a member's own places, read-only, for their other apps (a personal site, a script, a dashboard).
 *
 * Like a library card rather than a house key: a key reads only what its scopes name (places, visits, lists), at the
 * precision the member chose (exact, or city only with no coordinates or addresses), and never anything inside a
 * privacy zone or a private home. Keys are made in the privacy center, shown once, kept only as a SHA-256 hash, and
 * stop working the moment they are revoked. 600 requests an hour per key.
 */
import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows, withMember } from "../db/client.js";
import { hide, listZones } from "./points.js";

export const SCOPES = ["places", "visits", "lists"] as const;
const PRECISIONS = ["exact", "city"];
const HOURLY = 600, MAX_KEYS = 10;
const now = () => Math.floor(Date.now() / 1000);
const bad = (m: string, s: 400 | 401 | 403 | 404 | 429 = 400) => new HTTPException(s, { message: m });
const hash = (t: string) => createHash("sha256").update(t).digest("hex");
const day = (t: number | null) => (t ? new Date(Number(t) * 1000).toISOString().slice(0, 10) : null);

// ---------------------------------------------------------------------------------------------- the member's keys
export const keys = (uid: string) => queryRows(db(), sql`select id, name, hint, scopes, precision, created_at, last_used_at from api_keys
  where user_id = ${uid} and revoked_at is null order by created_at desc`);

export async function createKey(uid: string, b: { name?: unknown; scopes?: unknown; precision?: unknown }) {
  const name = String(b.name ?? "").trim().slice(0, 60);
  if (!name) throw bad("Name the app this key is for.");
  const scopes = [...new Set(Array.isArray(b.scopes) ? b.scopes.map(String) : [])].filter((s) => (SCOPES as readonly string[]).includes(s));
  if (!scopes.length) throw bad(`Choose what it may read: ${SCOPES.join(", ")}.`);
  const precision = PRECISIONS.includes(String(b.precision)) ? String(b.precision) : "exact";
  const n = await queryOne<{ n: number }>(db(), sql`select count(*)::int n from api_keys where user_id = ${uid} and revoked_at is null`);
  if (Number(n?.n ?? 0) >= MAX_KEYS) throw bad(`Up to ${MAX_KEYS} keys. Revoke one first.`);
  const key = `ia_key_${randomBytes(30).toString("base64url")}`;
  await db().execute(sql`insert into api_keys(id, user_id, name, hash, hint, scopes, precision, created_at)
    values (${randomBytes(8).toString("hex")}, ${uid}, ${name}, ${hash(key)}, ${key.slice(-4)},
      array(select jsonb_array_elements_text(${JSON.stringify(scopes)}::jsonb)), ${precision}, ${now()})`);
  return { key, keys: await keys(uid) };
}
export async function revokeKey(uid: string, id: string) {
  const r = await queryOne(db(), sql`update api_keys set revoked_at = ${now()} where id = ${id} and user_id = ${uid} and revoked_at is null returning id`);
  if (!r) throw bad("No such key.", 404);
  return { keys: await keys(uid) };
}

// ------------------------------------------------------------------------------------------------- a request's key
export type Caller = { id: string; uid: string; scopes: string[]; precision: string; handle: string | null; name: string };
export async function caller(authorization: string | undefined): Promise<Caller> {
  const m = /^Bearer\s+(ia_key_[A-Za-z0-9_-]{20,80})$/.exec(authorization ?? "");
  if (!m) throw bad("Send your key as: Authorization: Bearer ia_key_…", 401);
  const r = await queryOne<any>(db(), sql`select k.id, k.user_id uid, k.scopes, k.precision, u.handle, u.name from api_keys k join "user" u on u.id = k.user_id
    where k.hash = ${hash(m[1])} and k.revoked_at is null and u.banned is not true and u.role in ('member', 'admin')`);
  if (!r) throw bad("That key isn't valid, or was revoked.", 401);
  const hour = new Date().toISOString().slice(0, 13);
  const q = (await db().execute(sql`insert into service_quota(name, period, used) values (${`extapi:${r.id}`}, ${hour}, 1)
    on conflict (name, period) do update set used = service_quota.used + 1 returning used`)).rows[0] as any;
  if (Number(q.used) > HOURLY) throw bad(`This key has made ${HOURLY} requests this hour. Try again next hour.`, 429);
  if (Number(q.used) === 1) await db().execute(sql`update api_keys set last_used_at = ${now()} where id = ${r.id}`);
  return r;
}
const need = (c: Caller, scope: string) => { if (!c.scopes.includes(scope)) throw bad(`This key can't read ${scope}.`, 403); };

// ---------------------------------------------------------------------------------------------------- what it reads
type Row = { id: string; name: string | null; lat: number | null; lng: number | null; address: string | null; city: string | null; state: string | null;
  cc: string | null; country: string | null; category: string | null; visits: number; first: number | null; last: number | null };
/** One place as the key may see it: no coordinates or address at city precision, visit facts only with the visits scope. */
function shape(c: Caller, r: Row) {
  const exact = c.precision === "exact";
  return { id: r.id, name: r.name, category: r.category, city: r.city, region: r.state, country: r.country, cc: r.cc,
    ...(exact ? { lat: r.lat, lng: r.lng, address: r.address } : {}),
    ...(c.scopes.includes("visits") ? { visits: Number(r.visits), first_visit: day(r.first), last_visit: day(r.last) } : {}) };
}
const visible = async (c: Caller, rows: Row[]) => {
  const zones = await listZones(c.uid) as any[];
  // a place with no position can't be checked against a privacy zone, so it is only shown when there are none
  return rows.filter((r) => r.category !== "Home (private)" && (r.lat != null && r.lng != null ? hide([r as any], zones).length : !zones.length));
};
const PLACE = sql`v.id, v.name, v.lat, v.lng, v.address, v.city, v.state, v.cc, v.country, v.category`;

/** Places the member has checked in at, by id; filter by country (cc), category or name; `cursor` is the last id seen. */
export async function places(c: Caller, q: { cc?: string; category?: string; q?: string; since?: string; limit?: string; cursor?: string }) {
  need(c, "places");
  const limit = Math.min(500, Math.max(1, Number(q.limit) || 100));
  const since = q.since && /^\d{4}-\d{2}-\d{2}$/.test(q.since) ? Math.floor(Date.parse(q.since) / 1000) : null;
  const rows = await withMember(c.uid, (tx) => queryRows<Row>(tx, sql`select ${PLACE}, count(k.id)::int visits, min(k.created_at) first, max(k.created_at) last
    from venues v join checkins k on k.venue_id = v.id
    where ${q.cursor ? sql`v.id > ${String(q.cursor).slice(0, 80)}` : sql`true`}
      and ${q.cc ? sql`upper(v.cc) = ${String(q.cc).toUpperCase().slice(0, 2)}` : sql`true`}
      and ${q.category ? sql`v.category ilike ${String(q.category).slice(0, 60)}` : sql`true`}
      and ${q.q ? sql`v.name ilike ${`%${String(q.q).slice(0, 60)}%`}` : sql`true`}
    group by v.id, v.name, v.lat, v.lng, v.address, v.city, v.state, v.cc, v.country, v.category
    having ${since ? sql`max(k.created_at) >= ${since}` : sql`true`}
    order by v.id limit ${limit + 1}`));
  const page = rows.slice(0, limit);
  return { places: (await visible(c, page)).map((r) => shape(c, r)), next_cursor: rows.length > limit ? page.at(-1)!.id : null };
}

/** The same places as GeoJSON points (exact precision only, since a city-precision key has no coordinates). */
export async function geojson(c: Caller, q: Parameters<typeof places>[1]) {
  if (c.precision !== "exact") throw bad("This key reads cities only, so it has no map points.", 403);
  const r = await places(c, q);
  return { type: "FeatureCollection", next_cursor: r.next_cursor, features: r.places.filter((p: any) => p.lat != null).map((p: any) => {
    const { lat, lng, ...properties } = p;
    return { type: "Feature", id: p.id, geometry: { type: "Point", coordinates: [lng, lat] }, properties };
  }) };
}

export async function lists(c: Caller) {
  need(c, "lists");
  return { lists: await withMember(c.uid, (tx) => queryRows(tx, sql`select l.id, l.name, l.description, l.kind,
    (select count(*)::int from list_items i where i.list_id = l.id) places from lists l order by l.name`)) };
}
export async function list(c: Caller, id: string) {
  need(c, "lists");
  const got = await withMember(c.uid, async (tx) => {
    const l = await queryOne<any>(tx, sql`select id, name, description, kind from lists where id = ${id}`);
    if (!l) return null;
    const rows = await queryRows<Row & { note: string | null }>(tx, sql`select ${PLACE}, i.note,
      (select count(*)::int from checkins k where k.venue_id = v.id) visits,
      (select min(created_at) from checkins k where k.venue_id = v.id) first, (select max(created_at) from checkins k where k.venue_id = v.id) last
      from list_items i join venues v on v.id = i.venue_id where i.list_id = ${id} order by v.name limit 2000`);
    return { l, rows };
  });
  if (!got) throw bad("No such list.", 404);
  const shown = await visible(c, got.rows);
  return { list: got.l, places: shown.map((r) => ({ ...shape(c, r), note: (r as any).note ?? null })) };
}

export const me = (c: Caller) => ({ handle: c.handle, name: c.name, scopes: c.scopes, precision: c.precision,
  limits: { requests_per_hour: HOURLY, page_size: 500 } });
