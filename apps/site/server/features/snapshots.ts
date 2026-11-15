/**
 * Dashboards are served from snapshots in the member's kv rows, rebuilt when the sync bumps `data_version` (at most
 * hourly while a big import runs, and whenever a run finishes). After every sync pass the member's public
 * footprint (aggregates only) is refreshed in the shared community tables.
 */
import { LIKED_LIST, SAVED_LIST } from "../fsq/lists.js";
import { eq, sql } from "drizzle-orm";
import { db, withMember, type Tx } from "../db/client.js";
import { kvDel, kvGet, kvSet, now, nowInt } from "../db/kv.js";
import { user, userCountries, userStats } from "../db/schema.js";
import { isApproved } from "../auth.js";
import { status as engineStatus, type PassResult } from "../sync/engine.js";
import { invalidateCommunity } from "./cache.js";
import { globe, graphs, headline, overview } from "./insights.js";
import * as trips from "./trips.js";

const BUMP_EVERY = 3600;   // while syncing, refresh dashboards at most hourly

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
  const read = async (t: Tx) => {
    const snap = await kvGet<any>(t, "snap_overview");
    if (!snap) return null;
    return { snap, globe: (await kvGet<any>(t, "snap_globe"))?.data ?? [], trips: trips.publicCounts(await trips.cached(t)) };
  };
  const got = tx ? await read(tx) : await withMember(uid, read);
  if (!got) return;
  const h = got.snap.data.headline ?? {}, reach = h.reach ?? {}, act = h.activity ?? {};
  const stats = { countries: reach.countries, regions: reach.regions, provinces: reach.provinces,
    continents: (reach.continents ?? []).length, cities: reach.cities, checkins: act.checkins, places: act.places,
    bestSeen: h.bucket?.best_seen, bestTotal: h.bucket?.best_total, km: Math.trunc(reach.km ?? 0), streak: act.streak?.days,
    years: act.years, trips: got.trips.total,
    headline: JSON.stringify({ ...publicHeadline(got.snap.data, got.globe), trips: got.trips }), updatedAt: nowInt() };
  const countries = got.globe.filter((r: any) => r.cc && (r.checkins ?? 0) > 0)
    .map((r: any) => ({ userId: uid, cc: r.cc, checkins: r.checkins ?? 0, places: r.places ?? 0 }));
  await db().transaction(async (t) => {
    await t.insert(userStats).values({ userId: uid, ...stats }).onConflictDoUpdate({ target: userStats.userId, set: stats });
    await t.delete(userCountries).where(eq(userCountries.userId, uid));
    if (countries.length) await t.insert(userCountries).values(countries);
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
