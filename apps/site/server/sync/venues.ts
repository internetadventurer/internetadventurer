/** Venue upsert: merge a compact or full Foursquare venue without clobbering known values with nulls. */
import { sql } from "drizzle-orm";
import type { Tx } from "../db/client.js";
import { nowInt } from "../db/kv.js";
import { stateOf } from "../geo/admin1.js";

/** Store one Foursquare checkin (from the history pager or the push webhook) with its venue. */
export async function storeCheckin(tx: Tx, c: any): Promise<void> {
  const vid = await upsertVenue(tx, c.venue ?? {});
  await tx.execute(sql`insert into checkins(id, created_at, tz_offset, venue_id, shout, raw)
    values (${c.id}, ${c.createdAt ?? null}, ${c.timeZoneOffset ?? null}, ${vid}, ${c.shout ?? null}, ${JSON.stringify(c)})
    on conflict (user_id, id) do update set created_at = excluded.created_at, tz_offset = excluded.tz_offset,
      venue_id = excluded.venue_id, shout = excluded.shout, raw = excluded.raw`);
}

/** Rank = Bayesian rating (pulled toward 8.8 when there are few ratings) + a popularity bonus.
 * 9.9 with 15 ratings ranks below 9.6 with 5,000; ties go to the more popular place. */
function score(rating?: number | null, signals?: number | null): number | null {
  if (rating == null || signals == null) return null;
  const m = 50, prior = 8.8;
  return Math.round(((signals * rating + m * prior) / (signals + m) + 0.1 * Math.log10(signals + 1)) * 1e4) / 1e4;
}

const PRIVATE_CATEGORY_HINTS = ["home (private)", "private home"];

export async function upsertVenue(tx: Tx, v: any): Promise<string | null> {
  if (!v?.id) return null;
  const loc = v.location ?? {};
  const cats: any[] = v.categories ?? [];
  const primary = cats.find((c) => c.primary) ?? cats[0] ?? {};
  const catName: string | null = primary.name ?? null;
  const stats = v.stats ?? {};
  const row = {
    id: v.id, name: v.name ?? null, lat: loc.lat ?? null, lng: loc.lng ?? null, address: loc.address ?? null,
    city: loc.city ?? null, state_raw: loc.state ?? null, state: stateOf(loc.cc, loc.lat, loc.lng, loc.state),
    state_norm_at: nowInt(), postal_code: loc.postalCode ?? null, cc: loc.cc || null, country: loc.country ?? null,
    category_id: primary.id ?? null, category: catName, rating: v.rating ?? null, rating_signals: v.ratingSignals ?? null,
    score: score(v.rating, v.ratingSignals), price_tier: v.price?.tier ?? null,
    checkins_count: stats.checkinsCount ?? null, users_count: stats.usersCount ?? null, tip_count: stats.tipCount ?? null,
    url: v.url ?? null,
    is_private: Number(Boolean(loc.isFuzzed) || PRIVATE_CATEGORY_HINTS.includes((catName ?? "").toLowerCase())),
    closed: v.closed ? 1 : null, raw: JSON.stringify(v), updated_at: nowInt(),
  };
  const cols = Object.keys(row) as (keyof typeof row)[];
  const keepNew = new Set(["is_private", "updated_at", "state_norm_at"]);
  const sets = cols.filter((c) => c !== "id").map((c) => {
    if (keepNew.has(c)) return `${c} = excluded.${c}`;
    // a boundary-polygon region (atlas) beats the nearest-town guess on every re-sync
    if (c === "state") return `state = coalesce((select region from venue_areas where venue_id = venues.id), excluded.state, venues.state)`;
    return `${c} = coalesce(excluded.${c}, venues.${c})`;
  }).join(", ");
  await tx.execute(sql`insert into venues(${sql.raw(cols.join(", "))})
    values (${sql.join(cols.map((c) => sql`${row[c]}`), sql`, `)})
    on conflict (user_id, id) do update set ${sql.raw(sets)}`);
  return v.id;
}
