/** Shared by the route modules: the signed-in member, account fields, community scoping and per-member memos. */
import { and, eq, sql } from "drizzle-orm";
import type { Context } from "hono";
import { APPROVED, contactEmail, isAdmin, statusOf, type Member } from "../auth.js";
import { db, queryOne, withMember, type Tx } from "../db/client.js";
import { user, userStats } from "../db/schema.js";
import * as collections from "../features/collections.js";
import * as journeys from "../features/journeys.js";
import * as trips from "../features/trips.js";
import type { Env } from "./types.js";
import { effectsNow } from "../features/costs.js";

export const epoch = (d: Date | null | undefined) => (d ? Math.floor(d.getTime() / 1000) : null);
export const getUser = async (uid: string) => (await db().select().from(user).where(eq(user.id, uid)).limit(1))[0] ?? null;

/** Run as the signed-in member (row-level security). */
export const member = <T>(c: Context<Env>, fn: (tx: Tx, uid: string) => Promise<T>) => withMember(c.get("user").id, (tx) => fn(tx, c.get("user").id));

/** The account fields the SPA reads. */
export const publicUser = (u: Member) => ({ id: u.id, handle: u.handle, name: u.name, photo: u.image, home_city: u.homeCity,
  fsq_id: u.fsqId ?? null, public: u.isPublic, show_level: Boolean((u as any).showLevel), allow_writes: u.allowWrites, is_owner: isAdmin(u), role: u.role, status: statusOf(u), status_reason: u.banReason,
  sync_state: u.syncState, sync_message: u.syncMessage, last_tick: u.lastTick, created_at: epoch(u.createdAt),
  last_seen: u.lastSeen, decided_at: u.decidedAt });
export const withEmail = (u: Member) => ({ ...publicUser(u), email: contactEmail(u), email_verified: u.emailVerified });

/** Shared-cache headers for public, aggregate-only responses. */
// browsers always re-check (max-age=0); the CDN keeps it briefly. `swr` false where staleness matters (a profile that
// just went private must disappear quickly).
export const cdn = (c: Context, seconds = 60, swr = true) =>
  c.header("Cache-Control", `public, max-age=0, s-maxage=${Math.round(seconds * (swr ? effectsNow().cacheScale : 1))}${swr ? `, stale-while-revalidate=${600 * effectsNow().cacheScale}` : ""}`);
export const PUBLIC_MEMBER = and(eq(user.isPublic, true), APPROVED);

export const BOARD_METRICS = ["countries", "continents", "regions", "provinces", "cities", "checkins", "places", "km", "streak", "years",
  "trips", "checkins_year", "new_places_month", "category_count", "us_parks", "state_parks", "world_parks", "unesco", "wonders"] as const;   // stickers retired
export const statCols = { countries: userStats.countries, continents: userStats.continents, regions: userStats.regions, cities: userStats.cities,
  checkins: userStats.checkins, places: userStats.places, km: userStats.km, years: userStats.years, updated_at: userStats.updatedAt,
  provinces: userStats.provinces, streak: userStats.streak, trips: userStats.trips, checkins_year: userStats.checkinsYear,
  new_places_month: userStats.newPlacesMonth, category_count: userStats.categoryCount, us_parks: userStats.usParks,
  state_parks: userStats.stateParks, world_parks: userStats.worldParks, unesco: userStats.unesco, wonders: userStats.wonders,
  stickers: userStats.stickers };

// Per-member memos keyed by the member's data version and the reference data's age: unchanged data is computed once.
function memo<T>(size = 50) {
  const m = new Map<string, Promise<T>>();
  return async (key: string, make: () => Promise<T>): Promise<T> => {
    if (!m.has(key)) { if (m.size > size) m.clear(); m.set(key, make()); }
    try { return await m.get(key)!; } catch (e) { m.delete(key); throw e; }
  };
}
const versionKey = async (uid: string, tx: Tx) => {
  const v = await queryOne(tx, sql`select (select coalesce(max(at), 0) from site_sources) sat, (select v from kv where k = 'data_version') dv`);
  return `${uid}:${v.dv}:${v.sat}`;
};
const visitMemo = memo<Awaited<ReturnType<typeof collections.visits>>>();
const regionMemo = memo<any[]>();
/** Which collection sites the member has been to. */
export const visitsFor = async (uid: string, tx: Tx) => visitMemo(await versionKey(uid, tx), () => collections.visits(tx));
/** Every ranked Next-journey region for the member (the API shows the top 50; the planner uses them all). */
export const regionsFor = async (uid: string, tx: Tx) => regionMemo(await versionKey(uid, tx), async () => journeys.recommend(tx, uid, await visitsFor(uid, tx)));
export const homeOf = async (tx: Tx) => { const h = ((await trips.cached(tx)).homes ?? []).at(-1) as any;
  return h ? { name: h.name as string, lat: h.lat as number, lng: h.lng as number } : null; };
