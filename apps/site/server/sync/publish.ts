/**
 * Public Foursquare lists owned by this app, kept in sync by diffing desired vs. published membership.
 *
 * - "Best of <Country>": every place rated ≥ 8.8 with at least 8 ratings. A country with more than 200 such places
 *   gets one list per region; a region over 200 gets one per province/county; anything still over 200 continues in
 *   ", 2". Splits are sticky so lists don't flip back and forth as ratings move.
 * - "Best of the World": the 200 best-scoring places anywhere.
 * - "Best of My Saved Places": saved/liked places ≥ 9.0, most-rated first.
 *
 * Lists are reused instead of recreated: when the structure changes, an existing list is renamed and re-filled for
 * the new list it overlaps most, so published URLs survive.
 */
import { BEST_SQL } from "../features/best.js";
import { sql } from "drizzle-orm";
import { queryRows, type Tx } from "../db/client.js";
import { kvGet, kvSet, nowInt } from "../db/kv.js";
import { ApiError } from "../fsq/client.js";
import { BEST_MIN_RATING, BEST_MIN_SIGNALS, LIST_CAP, MIN_RATING_SIGNALS, TOP_LIST_NAME, TOP_LIST_SIZE, TOP_MIN_RATING,
  WORLD_LIST_NAME, WORLD_LIST_SIZE } from "../env.js";
import * as atlas from "../features/atlas.js";
import * as story from "../features/story.js";
import { countryName } from "../geo/taxonomy.js";
import { currentRun, enqueue, logWrite, TOP_SQL, type Ctx } from "./tasks.js";

const CREDIT = "Curated with Internet Adventurer · internetadventurer.com";
const BEST_WHERE = `${BEST_SQL} and v.lat is not null`;

const desc = (where: string) => `The best places in ${where}: Foursquare rating ${BEST_MIN_RATING}+ (at least `
  + `${BEST_MIN_SIGNALS} ratings) or endorsed by many curated lists, ranked by favorites score. ${CREDIT}`;

type Want = { title: string; description: string; kind: string; cc: string | null; region: string | null;
  province: string | null; venues: string[] };
export type Selection = string[] | "all" | null;


/** key -> wanted list; plus venue ids frozen for now (their region needs a province split but the country's
 * boundaries haven't been downloaded yet). */
async function desired(tx: Tx): Promise<{ want: Map<string, Want>; frozen: Set<string> }> {
  const splits = new Set<string>((await kvGet<string[]>(tx, "ml_splits")) ?? []);
  const rows = await queryRows(tx, sql.raw(`select v.id, v.cc, coalesce(va.region, v.state) region, va.province, v.score s
    from venues v left join venue_areas va on va.venue_id = v.id
    where ${BEST_WHERE} order by s desc nulls last, v.rating_signals desc, v.id`));
  const want = new Map<string, Want>();
  const frozen = new Set<string>();
  const emit = (key: string, title: string, where: string, ids: string[], cc: string | null = null,
                region: string | null = null, province: string | null = null, kind = "best_of") => {
    for (let n = 0; n < ids.length; n += LIST_CAP) {
      const part = n / LIST_CAP + 1;
      const [k, t] = part === 1 ? [key, title] : [`${key}:${part}`, `${title}, ${part}`];
      want.set(k, { title: t, description: desc(where), kind, cc, region, province, venues: ids.slice(n, n + LIST_CAP) });
    }
  };
  const groupBy = <T>(xs: T[], f: (x: T) => string | null) => {
    const m = new Map<string | null, T[]>();
    for (const x of xs) { const k = f(x); m.set(k, [...(m.get(k) ?? []), x]); }
    return m;
  };
  for (const [cc, items] of groupBy(rows, (r) => r.cc)) {
    const country = countryName(cc), ckey = `c:${cc}`;
    if (items.length <= LIST_CAP && !splits.has(ckey)) { emit(ckey, `Best of ${country}`, country, items.map((r) => r.id), cc); continue; }
    splits.add(ckey);
    for (const [region, ritems] of groupBy(items, (r) => r.region)) {
      if (!region) {
        emit(`${ckey}:~`, `Best of ${country}, Other`, `${country} (outside any region)`, ritems.map((r) => r.id), cc);
        continue;
      }
      const rkey = `r:${cc}:${region}`, title = `Best of ${country}, ${region}`, where = `${region}, ${country}`;
      if (ritems.length <= LIST_CAP && !splits.has(rkey)) { emit(rkey, title, where, ritems.map((r) => r.id), cc, region); continue; }
      splits.add(rkey);
      const st = (await atlas.status(tx, cc!))?.status;
      if (st == null || st === "pending") { ritems.forEach((r) => frozen.add(r.id)); continue; } // still downloading
      const byProv = groupBy(ritems, (r) => r.province);
      if (st !== "ok" || (byProv.size === 1 && byProv.has(null))) { emit(rkey, title, where, ritems.map((r) => r.id), cc, region); continue; }
      for (const [prov, pitems] of byProv) {
        if (!prov) emit(`${rkey}:~`, `${title}, Other`, where, pitems.map((r) => r.id), cc, region);
        else emit(`p:${cc}:${region}:${prov}`, `${title}, ${prov}`, `${prov}, ${region}, ${country}`, pitems.map((r) => r.id), cc, region, prov);
      }
    }
  }
  want.set("world", { title: WORLD_LIST_NAME, kind: "world", cc: null, region: null, province: null,
    description: `The ${WORLD_LIST_SIZE} best places on Earth by Foursquare rating and popularity (rated ${BEST_MIN_RATING}+, `
      + `at least ${BEST_MIN_SIGNALS} ratings). ${CREDIT}`, venues: rows.slice(0, WORLD_LIST_SIZE).map((r) => r.id) });
  want.set("top", { title: TOP_LIST_NAME, kind: "top", cc: null, region: null, province: null,
    description: `My most popular saved places worldwide: rating ${TOP_MIN_RATING}+ with more than ${MIN_RATING_SIGNALS} `
      + `ratings, most-rated first. ${CREDIT}`,
    venues: (await queryRows(tx, sql.raw(`${TOP_SQL} limit ${TOP_LIST_SIZE}`))).map((r) => r.id) });
  // proposed personal lists (Your story): published only when picked one by one, never by "all"
  const st = await story.cached(tx);
  for (const [k, meta] of Object.entries(story.STORY_LISTS) as [story.StoryListKey, { title: string; description: string }][])
    want.set(`story:${k}`, { title: meta.title, description: `${meta.description} ${CREDIT}`, kind: "story", cc: null, region: null,
      province: null, venues: st.lists[k].map((p) => p.id) });
  // journey plans picked on Next journeys: must-sees (as soon as each is matched to a Foursquare venue), then eat & stay
  const plans = (await kvGet<Record<string, any>>(tx, "journey_plans")) ?? {};
  if (Object.keys(plans).length) {
    const resolved = new Map((await queryRows(tx, sql`select collection || '|' || site_id k, venue_id from site_venues where venue_id is not null`))
      .map((r) => [r.k, r.venue_id as string]));
    for (const [id, p] of Object.entries(plans)) {
      const venues = [...new Set([...(p.sites as any[]).map((s) => resolved.get(`${s.collection}|${s.id}`)).filter(Boolean) as string[],
        ...(p.venues as string[])])].slice(0, LIST_CAP);
      want.set(`journey:${id}`, { title: p.title, description: `${p.description} ${CREDIT}`, kind: "journey", cc: null, region: null,
        province: null, venues });
    }
  }
  await kvSet(tx, "ml_splits", [...splits].sort());
  return { want, frozen };
}

async function members(tx: Tx, listId: string | null): Promise<Map<string, string | null>> {
  if (!listId) return new Map();
  return new Map((await queryRows(tx, sql`select venue_id, item_id from list_items where list_id = ${listId}`))
    .map((r) => [r.venue_id, r.item_id]));
}

/** Hand lists that are no longer wanted to new keys that need one (most overlap first, same country first). */
async function reconcile(tx: Tx, want: Map<string, Want>): Promise<void> {
  const rows = new Map((await queryRows(tx, sql`select * from managed_lists`)).map((r) => [r.key as string, r]));
  const spare = [...rows].filter(([k, r]) => !want.has(k) && r.list_id);
  const need = [...want.keys()].filter((k) => !rows.get(k)?.list_id);
  if (!spare.length || !need.length) return;
  const pairs: [number, number, number, string, string][] = [];
  for (const [sk, sr] of spare) {
    const m = new Set((await members(tx, sr.list_id)).keys());
    for (const nk of need) {
      const ov = want.get(nk)!.venues.filter((v) => m.has(v)).length;
      const same = Number((sr.cc ?? "") === (want.get(nk)!.cc ?? "-"));
      pairs.push([ov, same, -pairs.length, sk, nk]);
    }
  }
  pairs.sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2] || (b[3] > a[3] ? 1 : b[3] < a[3] ? -1 : 0)
    || (b[4] > a[4] ? 1 : b[4] < a[4] ? -1 : 0));
  const usedS = new Set<string>(), usedN = new Set<string>();
  for (const [ov, same, , sk, nk] of pairs) {
    if (usedS.has(sk) || usedN.has(nk) || want.get(nk)!.kind !== (rows.get(sk)!.kind || "best_of")) continue;
    if (!ov && !same) continue;
    usedS.add(sk); usedN.add(nk);
    await tx.execute(sql`delete from managed_lists where key = ${nk}`);
    await tx.execute(sql`update managed_lists set key = ${nk} where key = ${sk}`);
  }
}

/** Selection scopes a desired list answers to: its own key (parts fold into the base key), "world", "top", and
 * "country:<CC>" for every list inside a country. */
function scopeOf(key: string, w: Want): Set<string> {
  const last = key.slice(key.lastIndexOf(":") + 1);
  const base = /^\d+$/.test(last) && key.includes(":") ? key.slice(0, key.lastIndexOf(":")) : key;
  const out = new Set([key, base]);
  if (w.kind === "world" || w.kind === "top") out.add(w.kind);
  if (w.cc) out.add(`country:${w.cc}`);
  return out;
}

/** "all" (alone or inside a list) means every best-of list; proposed story lists are only ever picked by key. */
const everything = (selection: Selection) => selection === "all" || (Array.isArray(selection) && selection.includes("all"));
const OPT_IN = new Set(["story", "journey"]);
const selected = (selection: Selection, key: string, w: Want) =>
  (everything(selection) && !OPT_IN.has(w.kind)) || (Array.isArray(selection) && [...scopeOf(key, w)].some((s) => selection.includes(s)));

/** Every list the member could publish, with what's published and queued so far (Account page). */
export async function candidates(tx: Tx, selection: Selection = null) {
  const { want } = await desired(tx);
  const rows = new Map((await queryRows(tx, sql`select key, list_id, item_count from managed_lists`)).map((r) => [r.key, r]));
  const urls = new Map((await queryRows(tx, sql`select id, url from lists where url is not null`)).map((r) => [r.id, r.url]));
  const queued = new Map<string, number>();
  for (const r of await queryRows(tx, sql`select key from tasks where kind in ('ml_ensure','ml_add') and status in ('pending','running')`)) {
    const k = r.key.split("|")[1];
    queued.set(k, (queued.get(k) ?? 0) + 1);
  }
  const out = [...want].map(([key, w]) => {
    const row = rows.get(key) ?? {};
    return { key, title: w.title, kind: w.kind, cc: w.cc, country: w.cc ? countryName(w.cc) : null, region: w.region,
      places: w.venues.length, list_id: row.list_id ?? null, url: urls.get(row.list_id) ?? null,
      published: row.item_count ?? 0, queued: queued.get(key) ?? 0, selected: selected(selection, key, w) };
  });
  const order: Record<string, number> = { world: 0, top: 1 };
  return out.sort((a, b) => (order[a.kind] ?? 2) - (order[b.kind] ?? 2) || (a.country ?? "").localeCompare(b.country ?? "")
    || a.title.localeCompare(b.title));
}

/** Enqueue creates/renames, removals and additions so Foursquare matches desired() for the selected lists. Lists
 * outside the selection are left exactly as they are. */
export async function plan(tx: Tx, selection: Selection = "all"): Promise<void> {
  const { want, frozen } = await desired(tx);
  await reconcile(tx, want);
  const run = await currentRun(tx);
  const status = new Map((await queryRows(tx, sql`select kind, key, status from tasks
    where kind in ('ml_ensure','ml_add','ml_remove')`)).map((r) => [`${r.kind}\u0000${r.key}`, r.status]));
  const put = (kind: string, key: string, payload: object, priority?: number) =>
    enqueue(tx, kind, key, payload, { force: status.get(`${kind}\u0000${key}`) === "done", priority });
  const rows = new Map((await queryRows(tx, sql`select * from managed_lists`)).map((r) => [r.key as string, r]));
  const names = new Map((await queryRows(tx, sql`select id, name, description from lists`)).map((r) => [r.id, r]));
  await tx.execute(sql`delete from managed_items`);
  for (const [key, w] of want) {
    if (!selected(selection, key, w)) continue;
    const row = rows.get(key);
    await tx.execute(sql`insert into managed_lists(key, title, description, kind, cc, region, province)
      values (${key}, ${w.title}, ${w.description}, ${w.kind}, ${w.cc}, ${w.region}, ${w.province})
      on conflict (user_id, key) do update set title = excluded.title, description = excluded.description,
        kind = excluded.kind, cc = excluded.cc, region = excluded.region, province = excluded.province`);
    if (w.venues.length) await tx.execute(sql`insert into managed_items(key, venue_id, rank)
      select ${key}, v, ord from unnest(${sql.param(w.venues)}::text[]) with ordinality as t(v, ord) on conflict do nothing`);
    const lid: string | null = row?.list_id ?? null;
    const cur = lid ? names.get(lid) : undefined;
    if (!lid || cur?.name !== w.title || cur?.description !== w.description)
      await put("ml_ensure", `${run}|${key}|${w.title}`, { key });
    const current = await members(tx, lid);
    const target = new Set(w.venues);
    for (const [vid, itemId] of current)
      if (!target.has(vid) && !frozen.has(vid))
        await put("ml_remove", `${run}|${lid}|${vid}`, { list_id: lid, venue_id: vid, item_id: itemId });
    for (const [i, vid] of w.venues.entries())
      if (!current.has(vid)) await put("ml_add", `${run}|${key}|${vid}`, { key, venue_id: vid }, 30 - Math.floor(Math.min(i, 199) / 50));
  }
  // lists nobody wants any more (rare): empty them; they stay on Foursquare as empty lists
  if (everything(selection)) for (const [key, row] of rows) {
    if (want.has(key) || !row.list_id || OPT_IN.has(row.kind)) continue;
    for (const [vid, itemId] of await members(tx, row.list_id))
      if (!frozen.has(vid)) await put("ml_remove", `${run}|${row.list_id}|${vid}`,
        { list_id: row.list_id, venue_id: vid, item_id: itemId });
  }
}

// ---------------------------------------------------------------------------------------------- handlers ---
const managedRow = async (tx: Tx, key: string) => (await queryRows(tx, sql`select * from managed_lists where key = ${key}`))[0];

async function recount(tx: Tx, lid: string) {
  await tx.execute(sql`update lists set item_count = (select count(*) from list_items where list_id = ${lid}) where id = ${lid}`);
  await tx.execute(sql`update managed_lists set item_count = (select count(*) from list_items where list_id = ${lid})
    where list_id = ${lid}`);
}

export async function hEnsure({ client }: Ctx, tx: Tx, p: any): Promise<void> {
  const row = await managedRow(tx, p.key);
  if (!row) return;
  if (!row.list_id) {
    const res = await client.request("POST", "lists/add", { name: row.title, description: row.description ?? "",
      collaborative: "false" });
    const lid: string = res.list.id;
    await tx.execute(sql`update managed_lists set list_id = ${lid}, updated_at = ${nowInt()} where key = ${row.key}`);
    await tx.execute(sql`insert into lists(id, name, description, kind, item_count, url)
      values (${lid}, ${row.title}, ${row.description}, ${row.kind}, 0, ${res.list?.canonicalUrl ?? null})
      on conflict (user_id, id) do update set name = excluded.name, description = excluded.description, kind = excluded.kind`);
    if (row.kind === "top") await kvSet(tx, "top_list_id", lid);
    await logWrite(tx, "create_list", lid, null, "ok", row.title);
    return;
  }
  const cur = (await queryRows(tx, sql`select name, description from lists where id = ${row.list_id}`))[0];
  if (cur && cur.name === row.title && cur.description === row.description) return;
  await client.request("POST", `lists/${row.list_id}/update`, { name: row.title, description: row.description ?? "" });
  await tx.execute(sql`insert into lists(id, name, description, kind) values (${row.list_id}, ${row.title}, ${row.description}, ${row.kind})
    on conflict (user_id, id) do update set name = excluded.name, description = excluded.description, kind = excluded.kind`);
  await tx.execute(sql`update managed_lists set updated_at = ${nowInt()} where key = ${row.key}`);
  await logWrite(tx, "rename_list", row.list_id, null, "ok", row.title);
}

export async function hAdd({ client }: Ctx, tx: Tx, p: any): Promise<void> {
  const row = await managedRow(tx, p.key);
  const vid: string = p.venue_id;
  if (!row || !(await queryRows(tx, sql`select 1 x from managed_items where key = ${p.key} and venue_id = ${vid}`)).length) return;
  if (!row.list_id) throw new ApiError(0, "waiting", "list not created yet", true);
  const lid: string = row.list_id;
  if ((await queryRows(tx, sql`select 1 x from list_items where list_id = ${lid} and venue_id = ${vid}`)).length) return;
  const [{ n }] = await queryRows(tx, sql`select count(*) n from list_items where list_id = ${lid}`);
  if (n >= LIST_CAP) throw new ApiError(0, "list_full", "waiting for removals", true);
  let itemId: string | null = null, st = "ok";
  try {
    itemId = (await client.request("POST", `lists/${lid}/additem`, { venueId: vid })).item?.id ?? null;
  } catch (e: any) {
    if (!(e instanceof ApiError) || e.retryable || !String(e).toLowerCase().includes("already")) throw e;
    st = "exists";
  }
  await tx.execute(sql`insert into list_items(list_id, venue_id, item_id, seen_run) values (${lid}, ${vid}, ${itemId}, ${await currentRun(tx)})
    on conflict (user_id, list_id, venue_id) do update set item_id = excluded.item_id, seen_run = excluded.seen_run`);
  await recount(tx, lid);
  await logWrite(tx, "list_add", lid, vid, st);
}

export async function hRemove({ client }: Ctx, tx: Tx, p: any): Promise<void> {
  const lid: string = p.list_id, vid: string = p.venue_id;
  if (!(await queryRows(tx, sql`select 1 x from list_items where list_id = ${lid} and venue_id = ${vid}`)).length) return;
  let status = "ok", detail = "";
  try {
    await client.request("POST", `lists/${lid}/deleteitem`, p.item_id ? { itemId: p.item_id } : { venueId: vid });
  } catch (e: any) {
    if (!(e instanceof ApiError) || e.retryable) throw e;
    status = "error"; detail = String(e).slice(0, 300);   // surfaced by the health check; don't loop on it
  }
  await tx.execute(sql`delete from list_items where list_id = ${lid} and venue_id = ${vid}`);
  await recount(tx, lid);
  await logWrite(tx, "list_remove", lid, vid, status, detail);
}

/** Delete every best-of list this app made on the member's account, then start over. Returns lists queued. */
export async function recreate(tx: Tx): Promise<number> {
  const ids = (await queryRows(tx, sql`select list_id from managed_lists where list_id is not null`)).map((r) => r.list_id as string);
  const run = await currentRun(tx);
  await tx.execute(sql`update tasks set status = 'skipped', last_error = 'superseded: lists recreated'
    where kind in ('ml_ensure','ml_add','ml_remove') and status in ('pending','failed')`);
  for (const lid of ids) await enqueue(tx, "ml_delete", `${run}|${lid}`, { list_id: lid }, { force: true });
  await tx.execute(sql`delete from managed_items`);
  await tx.execute(sql`delete from managed_lists`);
  await kvSet(tx, "ml_splits", []);
  await kvSet(tx, "top_list_id", null);
  await kvSet(tx, "last_plan_at", 0);   // plan the fresh lists on the next pass (after the deletes)
  return ids.length;
}

export async function hDelete({ client }: Ctx, tx: Tx, p: any): Promise<void> {
  const lid: string = p.list_id;
  let status = "ok", detail = "";
  try {
    await client.request("POST", `lists/${lid}/delete`);
  } catch (e: any) {
    if (!(e instanceof ApiError) || e.retryable) throw e;
    [status, detail] = e.status === 404 ? ["ok", "already gone"] : ["error", String(e).slice(0, 300)];
  }
  await tx.execute(sql`delete from list_items where list_id = ${lid}`);
  await tx.execute(sql`delete from lists where id = ${lid}`);
  await logWrite(tx, "list_delete", lid, null, status, detail);
}
