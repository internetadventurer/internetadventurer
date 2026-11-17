/**
 * Feature switches: every data use that isn't plainly defensible can be turned off from Admin in seconds.
 *
 * Like circuit breakers in a fuse box: each risky use has its own breaker, flipping it cuts the power at once (the
 * feature stops fetching, stops counting and disappears from every response), and a separate, deliberate step pulls
 * the wiring out (purge deletes what was stored). Links out, open data and members' own data have no breaker: they
 * are always on.
 *
 * Off takes effect on every server within the settings cache (about 30 seconds), and at once on the server that saved it.
 * Turning a switch either way bumps every member's data version, so cached dashboards and browser copies are refetched.
 */
import { sql } from "drizzle-orm";
import { db, queryOne } from "../db/client.js";
import { setting, save } from "../config.js";

type Switch = {
  key: string; label: string; what: string; off: string;
  /** Rows currently stored that purge would remove. */
  stored: () => Promise<number>;
  /** Delete the stored data (only allowed while the switch is off). */
  purge?: () => Promise<number>;
};

const count = async (q: ReturnType<typeof sql>) => Number((await queryOne<{ n: number }>(db(), q))?.n ?? 0);

/** Every member's dashboards and conditional GETs refetch: the data version moves on. */
async function bumpAll() {
  await db().execute(sql`update kv set v = (coalesce(nullif(v, ''), '0')::numeric + 1)::text where k = 'data_version'`);
  await db().execute(sql`delete from kv where k like 'snap\_%'`);
}

export const SWITCHES: Switch[] = [
  {
    key: "features.stored_ratings", label: "Stored Foursquare ratings",
    what: "Foursquare ratings, rating counts, price and popularity kept on members' places, used in best-of lists, scores, maps and exports.",
    off: "Ratings and popularity disappear from every page, export and API response, stop counting in scores, and no more are fetched. Best-of lists fall back to members' own favourites and community scores.",
    stored: () => count(sql`select count(*)::int n from venues where rating is not null or rating_signals is not null or users_count is not null or checkins_count is not null or tip_count is not null or price_tier is not null`),
    purge: async () => {
      const r = await db().execute(sql`update venues set rating = null, rating_signals = null, price_tier = null, checkins_count = null,
        users_count = null, tip_count = null where rating is not null or rating_signals is not null or users_count is not null
        or checkins_count is not null or tip_count is not null or price_tier is not null`);
      await db().execute(sql`update kv set v = '0' where k = 'scored_run'`);   // re-score without them on the next pass
      return r.rowCount ?? 0;
    },
  },
  {
    key: "features.places_discovery", label: "Foursquare Places discovery",
    what: "A rating-sorted Foursquare Places search around members' cities, kept as \"discovered\" lists that feed Tastes, Journeys and scores.",
    off: "No more searches; discovered lists stop appearing in Tastes, Journeys and the discovery view, and stop counting in scores.",
    stored: () => count(sql`select count(*)::int n from list_items where list_id in (select id from lists where kind = 'discovered')`),
    purge: async () => {
      const r = await db().execute(sql`delete from list_items where list_id in (select id from lists where kind = 'discovered')`);
      await db().execute(sql`delete from lists where kind = 'discovered'`);
      await db().execute(sql`update kv set v = '0' where k = 'scored_run'`);
      return r.rowCount ?? 0;
    },
  },
  {
    key: "features.scraped_catalogs", label: "Web research of third-party catalogs",
    what: "The weekly research run's Swarm sticker catalog and its checks of curated lists against published rankings (Firecrawl).",
    off: "Those research jobs stop; the free source health check and Wikipedia fills keep running. Stickers members actually used stay; purge removes the ones found by research and their scraped hints.",
    stored: () => count(sql`select count(*)::int n from stickers where type = 'researched'`),
    purge: async () => {
      const r = await db().execute(sql`delete from stickers where type = 'researched'`);
      const { invalidateCommunity } = await import("./cache.js");
      await invalidateCommunity();
      return r.rowCount ?? 0;
    },
  },
];
const BY_KEY = new Map(SWITCHES.map((s) => [s.key, s]));

/** Is this use switched on? (Synchronous: settings are already loaded for the request.) */
export const on = (key: string): boolean => setting<boolean>(key);
export const ratingsOn = () => on("features.stored_ratings");
export const discoveryOn = () => on("features.places_discovery");
export const catalogsOn = () => on("features.scraped_catalogs");

/** Rows with stored ratings and popularity blanked when the switch is off (so rankings and weights ignore them too). */
export function unrate<T extends Record<string, any>>(rows: T[]): T[] {
  if (ratingsOn()) return rows;
  return rows.map((r) => ({ ...r, rating: null, rating_signals: null, price_tier: null, users_count: null, checkins_count: null, tip_count: null }));
}

/** Fields that carry stored third-party ratings or popularity, in any response. */
const RATING_FIELDS = new Set(["rating", "ratings", "rating_signals", "ratingSignals", "avg_rating", "best_rating", "price_tier",
  "priceTier", "users_count", "usersCount", "checkins_count", "checkinsCount", "tip_count", "tipCount", "Rating", "Ratings", "Price"]);

/** A copy of a response body with stored ratings removed (when the switch is off). Pure, so it's easy to test. */
export function scrub(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(scrub);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) if (!RATING_FIELDS.has(k)) out[k] = scrub(x);
    return out;
  }
  return v;
}

/** Everything Admin shows: each switch, whether it's on, and how much it has stored. */
export async function overview() {
  return Promise.all(SWITCHES.map(async (s) => ({ key: s.key, label: s.label, what: s.what, off: s.off, on: on(s.key),
    stored: await s.stored().catch(() => null), purgeable: Boolean(s.purge) })));
}

export async function set(key: string, value: boolean) {
  if (!BY_KEY.has(key)) throw Object.assign(new Error(`There is no feature switch called ${key}.`), { status: 404 });
  await save({ [key]: value });
  await bumpAll();
  return overview();
}

export async function purge(key: string) {
  const s = BY_KEY.get(key);
  if (!s?.purge) throw Object.assign(new Error(`There is nothing to purge for ${key}.`), { status: 404 });
  if (on(key)) throw Object.assign(new Error(`Switch "${s.label}" off before purging what it stored.`), { status: 409 });
  const removed = await s.purge();
  await bumpAll();
  return { key, removed, switches: await overview() };
}
