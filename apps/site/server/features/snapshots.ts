/**
 * Dashboards are served from snapshots in the member's kv rows, rebuilt when the sync bumps `data_version` (at most
 * hourly while a big import runs, and whenever a run finishes). After every sync pass the member's public
 * footprint (aggregates only) is refreshed in the shared community tables.
 */
import { LIKED_LIST, SAVED_LIST } from "../fsq/lists.js";
import { eq, sql } from "drizzle-orm";
import { db, queryOne, queryRows, withMember, type Tx } from "../db/client.js";
import { kvDel, kvGet, kvSet, now, nowInt } from "../db/kv.js";
import { communityVotes, user, userCities, userCountries, userSites, userStats, userStickers } from "../db/schema.js";
import * as stickersF from "./stickers.js";
import * as collections from "./collections.js";
import * as story from "./story.js";
import * as seasons from "./seasons.js";
import { isApproved } from "../auth.js";
import { status as engineStatus, type PassResult } from "../sync/engine.js";
import { invalidateCommunity } from "./cache.js";
import { globe, graphs, headline, overview } from "./insights.js";
import * as trips from "./trips.js";
import * as trust from "./trust.js";

const BUMP_EVERY = 3600;   // while syncing, refresh dashboards at most hourly

/** The overview as the community sees it (computed, not saved): trust.forCommunity has left held check-ins out. */
async function communityOverview(tx: Tx) {
  const stats = await overview(tx), g = await graphs(tx);
  return { stats, graphs: g, headline: await headline(tx, stats, g) };
}

async function overviewSnapshot(tx: Tx) {
  const ver = await kvGet(tx, "data_version", 0);
  const stats = await overview(tx), g = await graphs(tx);
  const data = { stats, graphs: g, headline: await headline(tx, stats, g) };
  await kvSet(tx, "snap_overview", { v: ver, at: now(), data });
  await kvSet(tx, "snap_globe", { v: ver, data: await globe(tx) });
  return data;
}

export async function cachedOverview(tx: Tx) {
  return (await kvGet<any>(tx, "snap_overview"))?.data ?? (await overviewSnapshot(tx));
}

export async function cachedGlobe(tx: Tx): Promise<any[]> {
  let snap = await kvGet<any>(tx, "snap_globe");
  if (!snap) { await overviewSnapshot(tx); snap = await kvGet<any>(tx, "snap_globe"); }
  return snap.data;
}

/** What the Sync page and sidebar poll; totals (full counts) only on full snapshots. */
export async function statusSnapshot(tx: Tx, uid: string, light = false) {
  const prev = (await kvGet<any>(tx, "snap_status")) ?? {};
  let totals = prev.totals ?? {};
  if (!light || !Object.keys(totals).length) {
    const n = async (q: ReturnType<typeof sql>) => ((await tx.execute(q)).rows[0] as any).n as number;
    totals = { checkins: await n(sql`select count(*) n from checkins`), venues: await n(sql`select count(*) n from venues`),
      saved: await n(sql`select count(*) n from list_items where list_id = ${SAVED_LIST}`),
      liked: await n(sql`select count(*) n from list_items where list_id = ${LIKED_LIST}`),
      lists: await n(sql`select count(*) n from lists`), best: 0,
      writes: await n(sql`select count(*) n from writes where status in ('ok', 'exists')`) };
  }
  const snap = { at: now(), totals, sync: await engineStatus(tx, uid), profile: await kvGet(tx, "profile") };
  await kvSet(tx, "snap_status", snap);
  return snap;
}

export async function cachedStatus(tx: Tx) {
  return (await kvGet<any>(tx, "snap_status")) ?? { totals: {}, sync: null, profile: await kvGet(tx, "profile") };
}

/** Aggregates only (privacy policy): no individual checkins, venues, timestamps or locations. */
function publicHeadline(data: any, globeRows: any[]) {
  const h = structuredClone(data?.headline ?? {});
  delete h.records;
  const a = h.activity ?? {};
  for (const k of ["first", "last", "busiest_day"]) delete a[k];
  if (a.streak && typeof a.streak === "object") a.streak = { days: a.streak.days };
  if (h.bucket) delete h.bucket.next_regions;
  const g = (globeRows ?? []).map((r) => ({ cc: r.cc, name: r.name, iso_n3: r.iso_n3, continent: r.continent, checkins: r.checkins,
    places: r.places, best_total: r.best_total, best_seen: r.best_seen }));
  return { headline: h, globe: g };
}

/** Refresh the member's row in the shared community tables from their latest snapshot. */
export async function publishStats(uid: string, tx?: Tx): Promise<void> {
  const [m] = await db().select({ role: user.role, banned: user.banned }).from(user).where(eq(user.id, uid)).limit(1);
  if (!m || !isApproved(m)) return;   // only approved members ever get public stats
  // held check-ins (impossible travel, mass check-ins) stay out of everything published here (trust.ts)
  const read = async (t: Tx) => trust.forCommunity(t, async (held) => {
    const saved = await kvGet<any>(t, "snap_overview");
    if (!saved) return null;
    const snap = held ? { data: await communityOverview(t) } : saved;
    // extra leaderboard metrics: checkins this calendar year, new places in the last 30 days, kinds of places visited
    const yearStart = Date.UTC(new Date().getUTCFullYear(), 0, 1) / 1000;
    const extra = await queryOne(t, sql`select
        (select count(*) from checkins where created_at >= ${yearStart})::int checkins_year,
        (select count(*) from (select venue_id from checkins group by venue_id having min(created_at) >= ${nowInt() - 30 * 86400}) f)::int new_places_month,
        (select count(distinct v.category_id) from venues v where v.is_private = 0 and v.id in (select venue_id from checkins))::int category_count`);
    return { snap, extra, globe: held ? await globe(t) : (await kvGet<any>(t, "snap_globe"))?.data ?? [], trips: trips.publicCounts(await trips.cached(t, { community: held })),
      cities: await story.cityRows(t), sites: await collections.visits(t), stickers: await stickersF.usage(t), months: await seasons.cityMonthRows(t) };
  });
  const got = tx ? await read(tx) : await withMember(uid, read);
  await publishFavorites(uid, tx).catch((e) => console.warn("publishFavorites failed:", e?.message ?? e));
  // the map's community activity: this member's counted check-ins (features/map.ts), outside this transaction
  if (!tx) await import("./map.js").then((m) => m.publishActivity(uid)).catch((e) => console.warn("publishActivity failed:", e?.message ?? e));
  if (!got) return;
  const h = got.snap.data.headline ?? {}, reach = h.reach ?? {}, act = h.activity ?? {};
  const stats = { countries: reach.countries, regions: reach.regions, provinces: reach.provinces,
    continents: (reach.continents ?? []).length, cities: reach.cities, checkins: act.checkins, places: act.places,
    bestSeen: h.bucket?.best_seen, bestTotal: h.bucket?.best_total, km: Math.trunc(reach.km ?? 0), streak: act.streak?.days,
    years: act.years, trips: got.trips.total, checkinsYear: got.extra.checkins_year, newPlacesMonth: got.extra.new_places_month,
    categoryCount: got.extra.category_count,
    usParks: got.sites.visits.get("us_national_parks")?.size ?? 0, stateParks: got.sites.visits.get("us_state_parks")?.size ?? 0,
    worldParks: got.sites.visits.get("world_national_parks")?.size ?? 0, unesco: got.sites.visits.get("unesco")?.size ?? 0,
    wonders: got.sites.visits.get("top50")?.size ?? 0, stickers: got.stickers.length,
    headline: JSON.stringify({ ...publicHeadline(got.snap.data, got.globe), trips: got.trips }), updatedAt: nowInt() };
  const countries = got.globe.filter((r: any) => r.cc && (r.checkins ?? 0) > 0)
    .map((r: any) => ({ userId: uid, cc: r.cc, checkins: r.checkins ?? 0, places: r.places ?? 0 }));
  await db().transaction(async (t) => {
    await t.insert(userStats).values({ userId: uid, ...stats }).onConflictDoUpdate({ target: userStats.userId, set: stats });
    await t.delete(userCountries).where(eq(userCountries.userId, uid));
    if (countries.length) await t.insert(userCountries).values(countries);
    await t.delete(userStickers).where(eq(userStickers.userId, uid));
    if (got.stickers.length) await t.insert(userStickers).values(got.stickers.map((s: any) => ({ userId: uid, stickerId: s.sticker_id,
      uses: s.uses, firstAt: s.first_at, lastAt: s.last_at })));
    await t.delete(userSites).where(eq(userSites.userId, uid));
    const visited = [...got.sites.visits].flatMap(([collection, m]) => [...m.keys()].map((siteId) => ({ userId: uid, collection, siteId })));
    for (let i = 0; i < visited.length; i += 1000) await t.insert(userSites).values(visited.slice(i, i + 1000));
    await t.delete(userCities).where(eq(userCities.userId, uid));
    const cities = got.cities.map((r: any) => ({ userId: uid, cc: r.cc, city: r.city, checkins: r.checkins, places: r.places,
      firstAt: r.first_at, lastAt: r.last_at }));
    for (let i = 0; i < cities.length; i += 1000) await t.insert(userCities).values(cities.slice(i, i + 1000));
    await seasons.publish(t, uid, got.months);
  });
  await invalidateCommunity();
}

/** After a sync pass: refresh dashboards when there's enough new data (or the run finished), keep the status
 * snapshot fresh, publish community stats. */
export async function afterPass(uid: string, r: PassResult): Promise<void> {
  const publish = await withMember(uid, async (tx) => {
    const last = (await kvGet<number>(tx, "data_bumped_at", 0)) ?? 0;
    // a finished run always gets one full snapshot, however recently a mid-run one was taken
    const run = await kvGet(tx, "run_id");
    const finished = r.state === "finished" && (await kvGet(tx, "snap_finished_run")) !== run;
    let full = false;
    if ((r.processed && now() - last > BUMP_EVERY) || finished || !(await kvGet(tx, "snap_overview"))) {
      await kvSet(tx, "data_version", ((await kvGet<number>(tx, "data_version", 0)) ?? 0) + 1);
      await kvSet(tx, "data_bumped_at", now());
      if (r.state === "finished") await kvSet(tx, "snap_finished_run", run);
      await overviewSnapshot(tx);
      await statusSnapshot(tx, uid);
      full = true;
    } else if (r.processed || r.state === "paused") {
      await statusSnapshot(tx, uid, true);
    }
    if ((r.processed || r.state === "finished") && (await kvGet(tx, "sync_error"))) await kvDel(tx, "sync_error"); // working again
    return full;
  });
  if (publish) await publishStats(uid);
}

/** Publish this member's favorite places to the community table once per scoring run (see recomputeScores). */
async function publishFavorites(uid: string, tx?: Tx): Promise<number> {
  const read = async (t: Tx) => {
    const run = await kvGet<number>(t, "scored_run");
    if (!run || (await kvGet<number>(t, "favorites_published_run")) === run) return null;
    return trust.forCommunity(t, () => favoriteRows(t, run));
  };
  const favoriteRows = async (t: Tx, run: number) => {
    const rows = await queryRows(t, sql`with li as (select li.venue_id,
        count(distinct li.list_id) filter (where l.kind = 'followed') f, bool_or(l.kind = 'liked') lk, bool_or(l.kind = 'saved') sv
        from list_items li join lists l on l.id = li.list_id group by li.venue_id)
      select v.id, v.name, v.cc, coalesce(va.region, v.state) state, v.city, v.category, v.lat, v.lng, v.score,
        coalesce(li.sv, false) saved, coalesce(li.lk, false) liked, coalesce(li.f, 0) endorsements,
        exists(select 1 from checkins k where k.venue_id = v.id) visited
      from venues v left join li on li.venue_id = v.id left join venue_areas va on va.venue_id = v.id
      where v.is_private = 0 and coalesce(v.closed, 0) = 0 and v.lat is not null and v.score >= 3
      order by v.score desc limit 25000`);
    await kvSet(t, "favorites_published_run", run);
    return rows;
  };
  const rows = tx ? await read(tx) : await withMember(uid, read);
  if (!rows) return 0;
  const vals = rows.map((r) => ({ userId: uid, venueId: r.id, name: r.name, cc: r.cc, state: r.state, city: r.city,
    category: r.category, lat: r.lat, lng: r.lng, score: r.score, saved: r.saved ? 1 : 0, liked: r.liked ? 1 : 0,
    visited: r.visited ? 1 : 0, endorsements: Number(r.endorsements) || 0 }));
  await db().transaction(async (t) => {
    await t.delete(communityVotes).where(eq(communityVotes.userId, uid));
    for (let i = 0; i < vals.length; i += 1000) await t.insert(communityVotes).values(vals.slice(i, i + 1000));
  });
  await invalidateCommunity();
  return vals.length;
}
