/**
 * The sync's work list: idempotent tasks keyed (kind, key), their handlers, and the planner that decides what work
 * exists. Handlers run inside the worker's per-task transaction; the task is only marked done after the handler
 * returns, so a crash replays at most one task.
 */
import * as paid from "../features/paidplaces.js";
import { SAVED_LIST, LIKED_LIST } from "../fsq/lists.js";
import { sql } from "drizzle-orm";
import { queryOne, type Tx } from "../db/client.js";
import { kvGet, kvSet, now, nowInt } from "../db/kv.js";
import { MIN_RATING_SIGNALS, TOP_MIN_RATING, TOP_MIN_SCORE, fsq } from "../env.js";
import { ApiError, fromPlace, type FsqClient } from "../fsq/client.js";
import { indexPeople, indexStickers, learnStickers, storeCheckin, upsertVenue } from "./venues.js";
import * as atlas from "../features/atlas.js";
import * as collections from "../features/collections.js";
import * as publish from "./publish.js";
import { discoveryOn, friendsOn, ratingsOn } from "../features/switches.js";

const PRIO: Record<string, number> = { profile: 100, categories: 90, atlas_country: 85, lists_index: 80,
  list_page: 70, checkins_page: 70, ml_delete: 49, ml_ensure: 48, ml_remove: 47, save_venue: 40, ml_add: 30, venue_details: 20, collection: 60, discover: 25, collection_ref: 15, site_resolve: 26 };
export const GROUP: Record<string, string> = { profile: "users", lists_index: "users", checkins_page: "users",
  list_page: "lists", save_venue: "lists", categories: "venues", venue_details: "venues", collection: "users", atlas_country: "geo", ml_delete: "lists",
  ml_ensure: "lists", ml_remove: "lists", ml_add: "lists", discover: "places", collection_ref: "geo", site_resolve: "places" };
const SAVED = SAVED_LIST, LIKED = LIKED_LIST;
/** The only tasks that change a member's Foursquare account. */
export const WRITE_KINDS = ["save_venue", "ml_delete", "ml_ensure", "ml_add", "ml_remove"];
export const WRITES_OFF = "writes off";
const LIST_REFRESH = 7 * 86400;   // re-page an unchanged list at least weekly
const LIST_PRIO: Record<string, number> = { saved: 78, liked: 78, followed: 74, top: 72, created: 70 };

export type Ctx = { client: FsqClient; uid: string };
type Handler = (ctx: Ctx, tx: Tx, p: any) => Promise<void>;

export const currentRun = async (tx: Tx) => (await kvGet<number>(tx, "run_id", 0))!;

export async function enqueue(tx: Tx, kind: string, key: string, payload: object = {},
                              opts: { force?: boolean; priority?: number } = {}): Promise<void> {
  const run = await currentRun(tx);
  const prio = opts.priority ?? PRIO[kind];
  const values = sql`(${kind}, ${key}, ${GROUP[kind]}, ${prio}, ${JSON.stringify(payload)}, 'pending', 0, 0, ${run}, ${now()})`;
  if (opts.force) {
    // re-open a finished task (refreshes on a new run), never one that is running
    await tx.execute(sql`insert into tasks(kind, key, grp, priority, payload, status, attempts, next_at, run_id, updated_at)
      values ${values} on conflict (user_id, kind, key) do update set status = 'pending', attempts = 0, next_at = 0,
      payload = excluded.payload, priority = excluded.priority, run_id = excluded.run_id, last_error = null, updated_at = excluded.updated_at
      where tasks.status <> 'running'`);
  } else {
    await tx.execute(sql`insert into tasks(kind, key, grp, priority, payload, status, attempts, next_at, run_id, updated_at)
      values ${values} on conflict do nothing`);
  }
}

/** (may write to the member's Foursquare account?, which best-of lists to publish). Writes only after the member
 * turns them on (mirrored into their kv by syncWrites); lists only those they dispatched. */
export async function writesPolicy(tx: Tx): Promise<[boolean, string[] | "all" | null]> {
  return [Boolean(await kvGet(tx, "writes_allowed")), await kvGet(tx, "publish_selection")];
}


async function pendingOf(tx: Tx, ...kinds: string[]): Promise<number> {
  const r = await queryOne(tx, sql`select count(*) n from tasks where kind = any(${sql.param(kinds)}) and status in ('pending', 'running')`);
  return r.n;
}

/** Resume the unfinished run, or begin a new incremental run if the last one completed. A new run refreshes the
 * profile, fetches only checkins newer than the latest stored one and re-reads every list. `full` starts a new
 * run now and re-fetches the whole checkin history (rows are upserted, so nothing disappears meanwhile). */
export async function startRun(tx: Tx, full = false): Promise<{ run: number; isNew: boolean }> {
  await tx.execute(sql`update tasks set status = 'pending' where status = 'running'`);
  await tx.execute(sql`update tasks set status = 'pending', attempts = 0, next_at = 0 where status = 'failed'`);
  let run = await currentRun(tx);
  if (run && (await kvGet(tx, "run_complete")) !== run && !full) {
    await tx.execute(sql`update tasks set next_at = 0 where status = 'pending'`);
    await ensureCheckinBackfill(tx);
    return { run, isNew: false };
  }
  run += 1;
  await kvSet(tx, "run_id", run);
  await kvSet(tx, "run_started_at", now());
  await enqueue(tx, "profile", "self", {}, { force: true });
  if (!(await queryOne(tx, sql`select 1 x from categories limit 1`))) await enqueue(tx, "categories", "all");
  const last = full ? 0 : (await queryOne(tx, sql`select max(created_at) m from checkins`)).m ?? 0;
  const floor = Math.max(0, last - 1);
  await kvSet(tx, "run_full", full);
  await enqueue(tx, "checkins_page", `run${run}:head:floor:${floor}`, { before: null, floor }, { force: true });
  await enqueue(tx, "lists_index", `run${run}`, {}, { force: true });
  return { run, isNew: true };
}

export async function finishRun(tx: Tx): Promise<void> {
  await kvSet(tx, "run_complete", await currentRun(tx));
  await kvSet(tx, "run_finished_at", now());
}

export async function logWrite(tx: Tx, action: string, listId: string | null, venueId: string | null, status: string,
                               detail = ""): Promise<void> {
  await tx.execute(sql`insert into writes(ts, action, list_id, venue_id, status, detail)
    values (${nowInt()}, ${action}, ${listId}, ${venueId}, ${status}, ${detail.slice(0, 300)})`);
}

// ---------------------------------------------------------------------------------------------- handlers ---
const hProfile: Handler = async ({ client }, tx) => {
  const user = (await client.request("GET", "users/self")).user ?? {};
  await kvSet(tx, "profile", { id: user.id, firstName: user.firstName, lastName: user.lastName, homeCity: user.homeCity });
  // the member's full Foursquare profile as received: part of their own archive (export and backup ZIP)
  await kvSet(tx, "profile_raw", user);
  await kvSet(tx, "profile_checkins", user.checkins?.count ?? null);
  // keys earlier versions wrote and nothing reads (snap_photos was replaced by snap_photos2)
  await tx.execute(sql`delete from kv where k in ('profile_lists', 'discover_budget_exhausted', 'snap_photos')`);
};

const hCategories: Handler = async ({ client }, tx) => {
  const cats: any[] = (await client.request("GET", "venues/categories")).categories ?? [];
  const rows: { id: string; name: string | null; parent: string | null; top: string | null }[] = [];
  const walk = (items: any[], parent: string | null, top: string | null) => {
    for (const c of items) {
      const t = top ?? c.name;
      rows.push({ id: c.id, name: c.name ?? null, parent, top: t });
      walk(c.categories ?? [], c.id, t);
    }
  };
  walk(cats, null, null);
  for (let i = 0; i < rows.length; i += 500) {
    await tx.execute(sql`insert into categories(id, name, parent_id, top_name)
      select id, name, parent, top from json_to_recordset(${JSON.stringify(rows.slice(i, i + 500))}::json)
        as x(id text, name text, parent text, top text)
      on conflict (user_id, id) do update set name = excluded.name, parent_id = excluded.parent_id, top_name = excluded.top_name`);
  }
};

/** Page newest-first with a beforeTimestamp cursor; `floor` bounds incremental runs. */
const hCheckinsPage: Handler = async ({ client }, tx, p) => {
  const before: number | null = p.before ?? null;
  const floor = Number(p.floor ?? 0);
  const res = await client.request("GET", "users/self/checkins", { limit: 250, sort: "newestfirst",
    beforeTimestamp: before, afterTimestamp: floor || null });
  const items: any[] = (res.checkins?.items ?? []).filter((c: any) => (c.createdAt ?? 0) > floor);
  for (const c of items) await storeCheckin(tx, c);
  if (items.length) {
    const ids = sql`k.id = any(${sql.param(items.map((c) => c.id))})`;
    await indexPeople(tx, ids);
    await indexStickers(tx, ids);
  }
  if (items.length < 250 && floor === 0) {
    const oldestAll = (await queryOne(tx, sql`select min(created_at) m from checkins`)).m;
    await kvSet(tx, `backfill_exhausted:${oldestAll}`, true);
  }
  if (items.length >= 250) {
    const oldest = Math.min(...items.map((c) => c.createdAt ?? 0));
    const nxt = before == null || oldest + 1 < before ? oldest + 1 : oldest; // +1 keeps same-second ties
    if (before == null || nxt < before)
      await enqueue(tx, "checkins_page", `run${await currentRun(tx)}:before:${nxt}:floor:${floor}`, { before: nxt, floor });
  }
};

// ----------------------------------------------------------------------------------- Foursquare collections ---
/** Friends, tips, mayorships, the photo library and Swarm trips, refreshed once per run into fsq_items. `replace`
 * kinds are rewritten on each refresh (an unfriend or a lost mayorship disappears); the others accumulate. */
const COLLECTIONS: Record<string, { path: string; key: string; limit: number; replace?: boolean; params?: Record<string, string> }> = {
  friend: { path: "users/self/friends", key: "friends", limit: 500, replace: true },
  tip: { path: "users/self/tips", key: "tips", limit: 500, params: { sort: "recent" } },
  mayorship: { path: "users/self/mayorships", key: "mayorships", limit: 500, replace: true },
  photo: { path: "users/self/photos", key: "photos", limit: 200 },
  trip: { path: "users/self/trips", key: "trips", limit: 100 },
  sticker: { path: "users/self/stickers", key: "stickers", limit: 500, replace: true },   // unlocked stickers, when offered
};
const COLLECTION_KINDS = Object.keys(COLLECTIONS);

async function planCollections(tx: Tx): Promise<void> {
  const run = await currentRun(tx);
  if (!run) return;
  for (const kind of COLLECTION_KINDS)
    // the friend list is other people's data: read only while the friend graph is switched on
    if (!(kind === "friend" && !friendsOn()) && !(await kvGet(tx, `collection_unsupported:${kind}`)))
      await enqueue(tx, "collection", `run${run}:${kind}:0`, { kind, offset: 0 });
}

const itemTime = (it: any) => it.createdAt ?? it.startDate ?? null;
const itemVenue = (it: any) => it.venue ?? null;

const hCollection: Handler = async ({ client }, tx, p) => {
  const c = COLLECTIONS[p.kind];
  if (!c || (p.kind === "friend" && !friendsOn())) return;
  let res: any;
  try {
    res = await client.request("GET", c.path, { limit: c.limit, offset: p.offset, ...(c.params ?? {}) });
  } catch (e) {
    // an endpoint this account or API version doesn't offer: note it and stop asking (never retried as a failure)
    if (e instanceof ApiError && [400, 404, 405, 410].includes(e.status)) {
      await kvSet(tx, `collection_unsupported:${p.kind}`, { status: e.status, detail: e.detail.slice(0, 200), at: nowInt() });
      return;
    }
    throw e;
  }
  const box = res[c.key] ?? {};
  const items: any[] = Array.isArray(box) ? box : box.items ?? [];
  if (c.replace && p.offset === 0) await tx.execute(sql`delete from fsq_items where kind = ${p.kind}`);
  for (const it of items) {
    const v = itemVenue(it);
    const vid = v?.id ? await upsertVenue(tx, v) : null;
    const id = String(it.id ?? v?.id ?? "");
    if (!id) continue;
    await tx.execute(sql`insert into fsq_items(kind, id, created_at, venue_id, raw)
      values (${p.kind}, ${id}, ${itemTime(it)}, ${vid}, ${JSON.stringify(it)})
      on conflict (user_id, kind, id) do update set created_at = excluded.created_at, venue_id = excluded.venue_id, raw = excluded.raw`);
  }
  await kvSet(tx, `collection_count:${p.kind}`, box.count ?? items.length);
  if (p.kind === "sticker") await learnStickers(tx, sql`select raw::jsonb s from fsq_items where kind = 'sticker'`);
  if (items.length >= c.limit)
    await enqueue(tx, "collection", `run${await currentRun(tx)}:${p.kind}:${p.offset + c.limit}`, { kind: p.kind, offset: p.offset + c.limit });
};

/** Full details (rating, price, stats) for visited places that came without them, a batch at a time. */
const DETAILS_BATCH = 200;
async function planVenueDetails(tx: Tx): Promise<void> {
  if (!fsq.venueDetails() || !ratingsOn()) return;
  const r = await tx.execute(sql`select v.id from venues v where v.rating is null and v.is_private = 0
    and v.id in (select venue_id from checkins)
    and not exists (select 1 from tasks t where t.kind = 'venue_details' and t.key = v.id)
    order by v.checkins_count desc nulls last limit ${DETAILS_BATCH}`);
  for (const row of r.rows as any[]) await enqueue(tx, "venue_details", row.id, { venue_id: row.id });
}

const hVenueDetails: Handler = async ({ client }, tx, p) => {
  // the member's own token (free); if their quota runs out, the shared paid store (at most one paid call per place, ever)
  const { venue } = await client.venue(p.venue_id, (id) => paid.detailsOnce(tx, id, () => client.placeDetails(id)));
  if (venue) await upsertVenue(tx, venue);
};

// ------------------------------------------------------------------ discovery: best-rated places around your cities
const DISCOVER_PER_MEMBER = 60;   // cities per member per month: each city is searched once ever, for everyone
const month = () => new Date().toISOString().slice(0, 7);

/** Once a month: the cities worth searching — saved hotspots, recent travel, the community's favourite cities, home. */
async function planDiscovery(tx: Tx): Promise<void> {
  if (!discoveryOn()) return;   // switched off in Admin: no new searches
  if ((await kvGet(tx, "discover_month")) === month()) return;   // planning is free; the paid search happens once per city, ever
  const where = `v.lat is not null and v.city is not null and v.city <> '' and v.is_private = 0`;
  const sources: [string, string][] = [
    ["hotspot", `select v.cc, v.city, avg(v.lat) lat, avg(v.lng) lng, count(*) n from venues v where ${where}
      and v.id in (select venue_id from list_items where list_id in ('${SAVED}', '${LIKED}'))
      and v.id not in (select venue_id from checkins) group by 1, 2 order by n desc limit 25`],
    ["recent", `select v.cc, v.city, avg(v.lat) lat, avg(v.lng) lng, count(*) n from checkins k join venues v on v.id = k.venue_id
      where ${where} and k.created_at > ${nowInt() - 180 * 86400} group by 1, 2 order by n desc limit 15`],
    ["community", `select cv.cc, cv.city, avg(cv.lat) lat, avg(cv.lng) lng, count(distinct cv.user_id) * 1000 + count(*) n
      from community_votes cv where cv.city is not null and cv.city <> '' group by 1, 2 order by n desc limit 15`],
  ];
  const home = String((await kvGet<any>(tx, "profile"))?.homeCity ?? "").split(",")[0].trim();
  if (home) sources.push(["home", `select v.cc, v.city, avg(v.lat) lat, avg(v.lng) lng, count(*) n from checkins k
    join venues v on v.id = k.venue_id where ${where} and lower(v.city) = lower('${home.replace(/'/g, "''")}') group by 1, 2 limit 1`]);
  const seen = new Set<string>(), m = month();
  let queued = 0;
  for (const [why, q] of sources) for (const r of (await tx.execute(sql.raw(q))).rows as any[]) {
    const k = `${r.cc}|${String(r.city).toLowerCase()}`;
    if (seen.has(k) || queued >= DISCOVER_PER_MEMBER) continue;
    seen.add(k); queued++;
    await enqueue(tx, "discover", `${m}:${k}`, { cc: r.cc, city: r.city, lat: Number(r.lat), lng: Number(r.lng), why });
  }
  await kvSet(tx, "discover_month", m);
}

/** Find a collection site's Foursquare venue: one paid Places search by name near it, once ever, shared by everyone. */
const hSiteResolve: Handler = async ({ client }, tx, p) => {
  if ((await tx.execute(sql`select 1 from site_venues where collection = ${p.collection} and site_id = ${p.id}`)).rows.length) return;
  const params = { ll: `${Number(p.lat).toFixed(4)},${Number(p.lng).toFixed(4)}`, query: p.name,
    radius: Math.min(50000, Math.max(2000, Math.round(Number(p.r ?? 2) * 1000))), limit: 1 };
  const found = await paid.searchOnce(tx, `site:${p.collection}:${p.id}`, "site_search", params, () => client.searchPlaces(params));
  if (!found) return;   // not stored and paid calls not allowed now: the site stays unmatched (asked again when a plan needs it)
  const v = found[0] ? fromPlace(found[0]) : null;
  const vid = v ? await upsertVenue(tx, v) : null;
  await tx.execute(sql`insert into site_venues(collection, site_id, venue_id, at) values (${p.collection}, ${p.id}, ${vid}, ${nowInt()})
    on conflict (collection, site_id) do update set venue_id = excluded.venue_id, at = excluded.at`);
  await tx.execute(sql`update kv set v = '0' where k = 'last_plan_at'`);   // plan the journey list again with this venue
};

/**
 * One rating-sorted Places search around a city; the result order becomes a "discovered" list (rank = item_id).
 * Searched once ever per city and shared: a city anyone already discovered costs nothing for the next member.
 */
const hDiscover: Handler = async ({ client }, tx, p) => {
  if (!discoveryOn()) return;   // switched off after it was queued
  const m = month(), params = { ll: `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`, radius: 15000, limit: 50 };
  const found = await paid.searchOnce(tx, `discover:${p.cc}:${String(p.city).toLowerCase()}`, "discovery", params, () => client.searchPlaces(params));
  if (!found) return;   // not stored and paid calls not allowed now: skip quietly
  const venues = found.map(fromPlace);
  const lid = `discover:${p.cc}:${String(p.city).toLowerCase()}`, run = await currentRun(tx);
  await tx.execute(sql`insert into lists(id, name, description, kind, item_count, raw) values (${lid}, ${`Top rated · ${p.city}`},
      ${`Best-rated places within 15 km of ${p.city} (Foursquare Places, found once and shared) · picked from your ${p.why}`}, 'discovered', ${venues.length},
      ${JSON.stringify({ cc: p.cc, city: p.city, why: p.why, month: m })})
    on conflict (user_id, id) do update set name = excluded.name, description = excluded.description, item_count = excluded.item_count, raw = excluded.raw`);
  let rank = 0;
  for (const v of venues) {
    const vid = await upsertVenue(tx, v);
    if (!vid) continue;
    rank++;
    await tx.execute(sql`insert into list_items(list_id, venue_id, item_id, seen_run) values (${lid}, ${vid}, ${String(rank)}, ${run})
      on conflict (user_id, list_id, venue_id) do update set item_id = excluded.item_id, seen_run = excluded.seen_run`);
  }
  await tx.execute(sql`delete from list_items where list_id = ${lid} and coalesce(seen_run, 0) < ${run}`);
  await tx.execute(sql`update lists set synced_run = ${run}, synced_at = ${nowInt()} where id = ${lid}`);
  await kvSet(tx, "scored_run", 0);   // re-score so discoveries count
};

/** One-time (per PEOPLE_V): index the people on every stored checkin, for members synced before checkin_people. */
const PEOPLE_V = 1;
async function ensurePeopleIndex(tx: Tx): Promise<void> {
  if ((await kvGet(tx, "people_v")) !== PEOPLE_V) {
    await indexPeople(tx, sql`true`);
    await kvSet(tx, "people_v", PEOPLE_V);
  }
  if ((await kvGet(tx, "stickers_v")) !== 1) {
    await indexStickers(tx, sql`true`);
    await kvSet(tx, "stickers_v", 1);
  }
}

/** If history is incomplete and no checkin task is queued, continue backwards from the oldest stored checkin. */
async function ensureCheckinBackfill(tx: Tx): Promise<void> {
  const want = (await kvGet<number>(tx, "profile_checkins")) ?? 0;
  const have = (await queryOne(tx, sql`select count(*) n from checkins`)).n;
  if (want && have < want && (await pendingOf(tx, "checkins_page")) === 0) {
    const oldest = (await queryOne(tx, sql`select min(created_at) m from checkins`)).m;
    if (oldest && !(await kvGet(tx, `backfill_exhausted:${oldest}`)))
      await enqueue(tx, "checkins_page", `backfill:before:${oldest + 1}`, { before: oldest + 1, floor: 0 });
  }
}

const hListsIndex: Handler = async ({ client }, tx) => {
  const run = await currentRun(tx);
  const full = Boolean(await kvGet(tx, "lists_full"));   // a manual re-index re-reads everything
  if (full) await kvSet(tx, "lists_full", false);
  const found: [string, any][] = [];
  for (const group of ["followed", "created"]) {
    let offset = 0;
    for (;;) {
      const lists = (await client.request("GET", "users/self/lists", { group, limit: 200, offset })).lists ?? {};
      let items: any[] | undefined = lists.items;
      if (items == null) items = (lists.groups ?? []).flatMap((g: any) => g.items ?? []); // grouped response shape
      found.push(...items!.map((l) => [group, l] as [string, any]));
      offset += items!.length;
      if (!items!.length || offset >= (lists.count ?? 0)) break;
    }
  }
  // what we already hold: a list whose count is unchanged and that synced within a week isn't re-paged
  const held = new Map((await tx.execute(sql`select l.id, l.item_count, l.synced_at,
      (select count(*) from list_items li where li.list_id = l.id)::int local from lists l`)).rows.map((r: any) => [r.id, r]));
  const fresh = (id: string, count: number | null | undefined) => {
    const h: any = held.get(id);
    return h && count != null && h.item_count === count && h.local === count && (h.synced_at ?? 0) > nowInt() - LIST_REFRESH;
  };
  const managed = new Map<string, string>((await tx.execute(sql`select list_id, kind from managed_lists
    where list_id is not null`)).rows.map((r: any) => [r.list_id, r.kind]));
  const topId = await kvGet<string>(tx, "top_list_id");
  if (topId && !managed.has(topId)) managed.set(topId, "top");
  for (const [group, l] of found) {
    const kind = managed.get(l.id) ?? (group === "followed" || group === "created" ? group : "other");
    await tx.execute(sql`insert into lists(id, name, description, owner, kind, item_count, url, raw)
      values (${l.id}, ${l.name ?? null}, ${l.description ?? null}, ${l.user?.firstName ?? null}, ${kind},
              ${l.listItems?.count ?? null}, ${l.canonicalUrl ?? null}, ${JSON.stringify(l)})
      on conflict (user_id, id) do update set name = excluded.name, description = excluded.description,
        owner = excluded.owner, kind = excluded.kind, item_count = excluded.item_count, url = excluded.url, raw = excluded.raw`);
  }
  for (const [lid, name, kind] of [[SAVED, "My Saved Places", "saved"], [LIKED, "My Liked Places", "liked"]])
    await tx.execute(sql`insert into lists(id, name, kind) values (${lid}, ${name}, ${kind}) on conflict do nothing`);
  // page every list we care about (not best-of lists: we own their contents locally); your saves and likes first,
  // then lists you follow (they drive favorites), then your own; unchanged lists are skipped
  const upstream = new Map(found.map(([, l]) => [l.id, l.listItems?.count as number | undefined]));
  for (const r of (await tx.execute(sql`select id, kind from lists where kind in ('followed','created','saved','liked','top')`)).rows as any[]) {
    if (!full && fresh(r.id, upstream.get(r.id))) continue;
    const prio = LIST_PRIO[r.kind] ?? PRIO.list_page;
    await enqueue(tx, "list_page", `run${run}:${r.id}:0`, { list_id: r.id, offset: 0, full, prio }, { force: true, priority: prio });
  }
  await kvSet(tx, "lists_index_run", run);
};

const hListPage: Handler = async ({ client }, tx, p) => {
  const lid: string = p.list_id, offset = Number(p.offset), run = await currentRun(tx);
  const lst = (await client.request("GET", `lists/${lid}`, { limit: 200, offset })).list ?? {};
  const items: any[] = lst.listItems?.items ?? [];
  const total: number = lst.listItems?.count ?? 0;
  if (offset === 0 && !p.full) {   // saves/likes have no count in the index: the first page tells us nothing changed
    const h = await queryOne(tx, sql`select l.item_count, l.synced_at, (select count(*) from list_items li where li.list_id = l.id)::int local
      from lists l where l.id = ${lid}`);
    const first = new Set((await tx.execute(sql`select item_id from list_items where list_id = ${lid} and item_id is not null`)).rows
      .map((r: any) => r.item_id));
    if (h && h.item_count === total && h.local === total && (h.synced_at ?? 0) > nowInt() - LIST_REFRESH
        && items.every((it) => !it.id || first.has(it.id))) {
      await tx.execute(sql`update list_items set seen_run = ${run} where list_id = ${lid}`);
      await tx.execute(sql`update lists set synced_run = ${run}, synced_at = ${nowInt()} where id = ${lid}`);
      return;
    }
  }
  for (const it of items) {
    const vid = await upsertVenue(tx, it.venue ?? it.tip?.venue ?? {});
    if (vid) await tx.execute(sql`insert into list_items(list_id, venue_id, item_id, note, seen_run)
      values (${lid}, ${vid}, ${it.id ?? null}, ${it.note?.text ?? null}, ${run})
      on conflict (user_id, list_id, venue_id) do update set item_id = excluded.item_id, note = excluded.note,
        seen_run = excluded.seen_run`);
  }
  await tx.execute(sql`update lists set item_count = ${total} where id = ${lid}`);
  if (offset + 200 < total && items.length) {
    await enqueue(tx, "list_page", `run${run}:${lid}:${offset + 200}`, { list_id: lid, offset: offset + 200, full: p.full, prio: p.prio },
      { priority: p.prio });
  } else { // last page: drop items that disappeared upstream, mark synced
    await tx.execute(sql`delete from list_items where list_id = ${lid} and coalesce(seen_run, 0) < ${run}`);
    await tx.execute(sql`update lists set synced_run = ${run}, synced_at = ${nowInt()} where id = ${lid}`);
  }
};

const hSaveVenue: Handler = async ({ client }, tx, p) => {
  const vid: string = p.venue_id;
  if (await queryOne(tx, sql`select 1 x from list_items where list_id = ${SAVED} and venue_id = ${vid}`)) return;
  let status = "ok", itemId: string | null = null;
  try {
    itemId = (await client.request("POST", `lists/${SAVED_LIST}/additem`, { venueId: vid })).item?.id ?? null;
  } catch (e: any) {
    if (e.retryable !== false || !String(e).toLowerCase().includes("already")) {
      if (e.retryable === false) await logWrite(tx, "save", SAVED, vid, "error", String(e));
      throw e;
    }
    status = "exists";
  }
  await tx.execute(sql`insert into list_items(list_id, venue_id, item_id, seen_run)
    values (${SAVED}, ${vid}, ${itemId}, ${await currentRun(tx)}) on conflict do nothing`);
  await logWrite(tx, "save", SAVED, vid, status);
};

const hAtlasCountry: Handler = async ({ client }, tx, p) => atlas.build(client, tx, p.cc);
const hCollectionRef: Handler = async ({ client }, tx, p) => collections.build(client, tx, p.source);

/** Collections reference data: the curated file now, each stale open-data source as its own task. */
async function planCollectionsRef(tx: Tx): Promise<void> {
  await collections.ensureCurated(tx);
  // force: re-open a task an older deployment parked; the handler itself skips sources someone else just built
  const hour = Math.floor(nowInt() / 3600);
  for (const source of await collections.staleSources(tx)) await enqueue(tx, "collection_ref", `${source}:${hour}`, { source }, { force: true });
}

export const HANDLERS: Record<string, Handler> = {
  profile: hProfile, categories: hCategories, checkins_page: hCheckinsPage, lists_index: hListsIndex, discover: hDiscover, collection_ref: hCollectionRef, site_resolve: hSiteResolve,
  list_page: hListPage, save_venue: hSaveVenue, venue_details: hVenueDetails, collection: hCollection, atlas_country: hAtlasCountry,
  ml_delete: publish.hDelete, ml_ensure: publish.hEnsure, ml_add: publish.hAdd, ml_remove: publish.hRemove,
};

// ----------------------------------------------------------------------------------------------- planner ---
export async function listsSynced(tx: Tx): Promise<boolean> {
  return (await kvGet(tx, "lists_index_run")) === (await currentRun(tx)) && (await pendingOf(tx, "lists_index", "list_page")) === 0;
}

export { BEST_SQL } from "../features/best.js";
import { BEST_SQL } from "../features/best.js";

/** Recompute every venue's favorites score in one statement. Like a citation count: each followed list that
 * features a place is a vote from a curator; your own likes and repeat visits add weight (saves don't: we auto-save best places, which would feed back); popularity
 * (log of Foursquare visitors) breaks ties; a known rating adds a bonus. */
async function recomputeScores(tx: Tx): Promise<number> {
  const r = await tx.execute(sql`with li as (
      select li.venue_id, count(distinct li.list_id) filter (where l.kind = 'followed') f,
        count(distinct li.list_id) filter (where l.kind = 'created') c,
        bool_or(l.kind = 'liked') lk, bool_or(l.kind = 'saved') sv,
        max(case when l.kind = 'discovered' and ${discoveryOn()} then 4 - 3 * (least(li.item_id::int, 50) - 1) / 49.0 end) d
      from list_items li join lists l on l.id = li.list_id group by li.venue_id),
    ck as (select venue_id, count(*) n from checkins group by venue_id),
    s as (select v.id, round((2 * least(coalesce(li.f, 0), 5) + 0.5 * least(coalesce(li.c, 0), 4)
        + 3 * coalesce(li.lk, false)::int + coalesce(li.d, 0)
        + least(3, log(2, 1 + coalesce(ck.n, 0))) + case when ${ratingsOn()} then log(1 + coalesce(v.users_count, 0)) else 0 end
        + case when ${ratingsOn()} and v.rating is not null then 2 * greatest(0, v.rating - 8) else 0 end)::numeric, 3)::float8 score
      from venues v left join li on li.venue_id = v.id left join ck on ck.venue_id = v.id)
    update venues v set score = s.score from s where s.id = v.id and v.score is distinct from s.score`);
  await kvSet(tx, "scored_run", await currentRun(tx));
  if (r.rowCount) await kvSet(tx, "score_version", ((await kvGet<number>(tx, "score_version", 0)) ?? 0) + 1);
  return r.rowCount ?? 0;
}

export const TOP_SQL = `select v.* from venues v where v.is_private = 0 and coalesce(v.closed, 0) = 0
  and ((coalesce(current_setting('ia.ratings', true), 'on') = 'on' and v.rating >= ${TOP_MIN_RATING} and v.rating_signals > ${MIN_RATING_SIGNALS}) or coalesce(v.score, 0) >= ${TOP_MIN_SCORE})
  and v.id in (select venue_id from list_items where list_id in ('${SAVED}', '${LIKED}'))
  order by v.score desc nulls last, v.rating_signals desc nulls last, v.users_count desc nulls last`;

/** Boundaries for every country in the archive (refreshed yearly); new places get assigned locally. */
async function planAtlas(tx: Tx): Promise<void> {
  for (const cc of await atlas.countriesNeeded(tx)) {
    const st = await atlas.status(tx, cc);
    if (!atlas.atlasFresh(st)) await enqueue(tx, "atlas_country", `${cc}:${st?.at ?? 0}:v${atlas.ATLAS_V}`, { cc });
    else if (st?.status === "ok") await atlas.assign(tx, cc);
  }
}

/** Idempotent: add any tasks implied by the current data. Safe to call often. */
export async function plan(tx: Tx): Promise<void> {
  await ensureCheckinBackfill(tx);
  await ensurePeopleIndex(tx);
  await planCollections(tx);
  await planAtlas(tx);
  await planCollectionsRef(tx);
  await planVenueDetails(tx);
  if (!(await listsSynced(tx))) return;
  await planDiscovery(tx);
  if (await pendingOf(tx, "discover")) return;   // score and publish once this month's discoveries are in
  if ((await kvGet(tx, "scored_run")) !== (await currentRun(tx))) await recomputeScores(tx);
  const [writes, selection] = await writesPolicy(tx);
  if (writes && selection) await publish.plan(tx, selection);
  if (!writes) return;
  // Save: liked + followed-list places + qualifying best-of places not yet in Saved
  const r = await tx.execute(sql.raw(`select distinct v.id from venues v where v.is_private = 0
    and v.id not in (select venue_id from list_items where list_id = '${SAVED}')
    and (v.id in (select li.venue_id from list_items li join lists l on l.id = li.list_id
                  where l.kind in ('liked', 'followed')) or (${BEST_SQL}))`));
  for (const row of r.rows as any[]) await enqueue(tx, "save_venue", row.id, { venue_id: row.id });
}

