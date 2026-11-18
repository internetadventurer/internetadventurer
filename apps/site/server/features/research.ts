/**
 * Weekly research with Firecrawl, on top of the free sources (which stay the default):
 *  - health:   probe the free data sources (free); when one breaks, search for where it moved (Firecrawl)
 *  - stickers: the full Swarm sticker catalog with unlock hints, so "still to unlock" is complete
 *  - lists:    check each curated top list against current published rankings; suggestions for review
 *  - fill:     reference sources that failed (Overpass state parks, Wikidata long lists), filled from Wikipedia
 * Runs from the 30-minute cron, one job per tick, under a weekly credit budget (the limits.firecrawl_weekly_credits setting, 240 by default).
 */
import { count, effects } from "./costs.js";
import { setting } from "../config.js";
import { sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { nowInt } from "../db/kv.js";
import { env, OSM_SEARCH, OVERPASS, WIKIDATA_SPARQL, BOUNDARIES_META, USER_AGENT } from "../env.js";
import { US_CODES } from "../geo/admin1.js";
import { invalidateCommunity } from "./cache.js";
import { stateGet, stateSet } from "./settings.js";
import { catalogsOn, STICKERS_RETIRED } from "./switches.js";

const API = () => setting("services.firecrawl");
const KEY = () => env("FIRECRAWL_API_KEY");
const BUDGET = () => setting<number>("limits.firecrawl_weekly_credits");
const UA = USER_AGENT;   // Wikimedia and OpenStreetMap ask for a descriptive agent with a contact
const WEEK = 7 * 86400;

/** ISO week label, e.g. 2026-W46: the budget period. */
function isoWeek(t = Date.now()): string {
  const d = new Date(t); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const y = d.getUTCFullYear(), jan4 = new Date(Date.UTC(y, 0, 4));
  return `${y}-W${String(1 + Math.round(((+d - +jan4) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7)).padStart(2, "0")}`;
}

async function creditsUsed(period = isoWeek()): Promise<number> {
  const r = (await db().execute(sql`select used from service_quota where name = 'firecrawl' and period = ${period}`)).rows[0] as any;
  return r?.used ?? 0;
}
async function spend(n: number) {
  await db().execute(sql`insert into service_quota(name, period, used) values ('firecrawl', ${isoWeek()}, ${n})
    on conflict (name, period) do update set used = service_quota.used + excluded.used`);
}

class OverBudget extends Error {}
/** One Firecrawl call, refused when the estimate would pass this week's budget; actual credits recorded. */
async function fc(path: "search" | "scrape", body: any, estimate: number): Promise<any> {
  if (!KEY()) throw new OverBudget("FIRECRAWL_API_KEY is not set");
  if ((await creditsUsed()) + estimate > BUDGET()) throw new OverBudget(`weekly budget of ${BUDGET()} credits reached`);
  const r = await fetch(`${API()}/v2/${path}`, { method: "POST", signal: AbortSignal.timeout(45_000),
    headers: { Authorization: `Bearer ${KEY()}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j: any = await r.json().catch(() => ({}));
  const used = Number(j.creditsUsed ?? j.data?.metadata?.creditsUsed ?? (r.ok ? estimate : 0));
  await spend(used);
  count("firecrawl_credits", used);
  if (!r.ok || j.success === false) throw new Error(`Firecrawl ${path} ${r.status}: ${String(j.error ?? "").slice(0, 160)}`);
  return j.data;
}
const search = async (query: string, limit = 5) => ((await fc("search", { query, limit }, 2))?.web ?? []) as { url: string; title: string; description?: string }[];
const extract = async (url: string, schema: any, prompt: string) =>
  (await fc("scrape", { url, onlyMainContent: true, timeout: 40_000, formats: [{ type: "json", schema, prompt }] }, 5))?.json ?? null;

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/^the\s+/, "").replace(/[^a-z0-9]+/g, " ").trim();
const slug = (s: string) => norm(s).replace(/ /g, "-");
/** The distinctive words of a place name ("Royal Botanic Gardens, Kew" → royal, kew): generic words don't identify it. */
const GENERIC = new Set("garden gardens botanic botanical park parks national museum museo musee art arts of the and de la le du di del des at in st saint".split(" "));
const words = (s: string) => new Set(norm(s).split(" ").filter((w) => w.length > 1 && !GENERIC.has(w)));

// ------------------------------------------------------------------------------------------------- jobs ---
type Result = { ok: boolean; at: number; detail?: string; [k: string]: any };
type Job = { key: string; title: string; run: () => Promise<Result> };

/** Free probes of every open data source the app depends on. A broken one gets a Firecrawl search for its new home. */
async function health(): Promise<Result> {
  const probes: [string, string, (j: any) => boolean][] = [
    ["Wikidata SPARQL", `${WIKIDATA_SPARQL()}?format=json&query=${encodeURIComponent("ASK { wd:Q90 wdt:P31 wd:Q515 }")}`, (j) => typeof j?.boolean === "boolean"],
    ["OpenStreetMap Overpass", `${OVERPASS()}?data=${encodeURIComponent("[out:json];node(1);out;")}`, (j) => Array.isArray(j?.elements)],
    ["OpenStreetMap Nominatim", `${OSM_SEARCH()}?format=json&limit=1&q=Paris`, (j) => Array.isArray(j)],
    ["geoBoundaries", BOUNDARIES_META().replace("{iso3}", "PRT"), (j) => !!(Array.isArray(j) ? j.length : j)],
  ];
  const sources: any[] = [];
  for (const [name, url, ok] of probes) {
    const t0 = Date.now();
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { "User-Agent": UA, Accept: "application/json" } });
      const good = r.ok && ok(await r.json().catch(() => null));
      sources.push({ name, ok: good, status: r.status, ms: Date.now() - t0 });
    } catch (e: any) { sources.push({ name, ok: false, status: 0, ms: Date.now() - t0, error: String(e?.message ?? e).slice(0, 120) }); }
  }
  for (const s of sources.filter((x) => !x.ok && x.status !== 429 && x.status < 500 && KEY()))
    try { s.hints = (await search(`${s.name} API endpoint changed new URL`, 4)).map((h) => ({ title: h.title, url: h.url })); } catch { /* budget */ }
  return { ok: sources.every((s) => s.ok), at: nowInt(), sources };
}

const STICKER_SCHEMA = { type: "object", properties: { stickers: { type: "array", items: { type: "object",
  properties: { name: { type: "string" }, unlock: { type: "string", description: "how to unlock it" }, image: { type: "string", description: "image URL" } },
  required: ["name"] } } }, required: ["stickers"] };

/** The full Swarm sticker list: names, unlock hints and images, merged into the catalog by name. */
async function stickerCatalog(): Promise<Result> {
  const hits = (await search("complete list of all Foursquare Swarm stickers and how to unlock them", 6))
    .filter((h) => !/foursquare\.com|swarmapp\.com\/(?!stickers)/.test(h.url));
  const known = new Set(((await db().execute(sql`select lower(name) n from stickers`)).rows as any[]).map((r) => r.n));
  let found = 0, added = 0; const from: string[] = [];
  for (const h of hits.slice(0, 2)) {
    const j = await extract(h.url, STICKER_SCHEMA, "Every Swarm sticker on the page: its name, how to unlock it, and its image URL.").catch(() => null);
    const list: any[] = (j?.stickers ?? []).filter((s: any) => s?.name && s.name.length < 60);
    if (!list.length) continue;
    from.push(h.url); found += list.length;
    for (const s of list) {
      if (known.has(s.name.toLowerCase())) {   // keep a real sticker's own text; only fill a missing hint
        if (s.unlock) await db().execute(sql`update stickers set tease = coalesce(tease, ${s.unlock}) where lower(name) = ${s.name.toLowerCase()}`);
        continue;
      }
      const img = /^https:\/\/[^\s]+\.(png|jpg|jpeg|gif|webp)/i.test(s.image ?? "") ? s.image : null;
      await db().execute(sql`insert into stickers(id, name, image, type, grp, tease, seen_at)
        values (${`fc:${slug(s.name)}`}, ${s.name}, ${img}, 'researched', null, ${s.unlock ?? null}, ${nowInt()}) on conflict (id) do nothing`);
      known.add(s.name.toLowerCase()); added++;
    }
    if (found > 40) break;
  }
  if (added) await invalidateCommunity();
  return { ok: found > 0, at: nowInt(), found, added, from, detail: found ? undefined : "no sticker list found this week" };
}

const LIST_SCHEMA = { type: "object", properties: { places: { type: "array", items: { type: "object",
  properties: { name: { type: "string" }, city: { type: "string" }, country: { type: "string" }, rank: { type: "number" } }, required: ["name"] } } },
  required: ["places"] };
const LISTS: Record<string, string> = {
  gardens: "best gardens in the world ranked list",
  art_museums: "best art museums in the world ranked list",
  monuments: "most famous monuments in the world ranked list",
  top50: "greatest natural and man-made wonders of the world list",
};

/** One curated top list against what is published now: what we have, and candidates we don't (for review). */
async function checkList(key: string): Promise<Result> {
  const ours = ((await db().execute(sql`select name from sites where collection = ${key}`)).rows as any[]).map((r) => norm(r.name));
  const has = (n: string) => { const x = words(n); return x.size > 0 && ourWords.some((o) => [...x].every((w) => o.has(w)) || [...o].every((w) => x.has(w))); };
  const ourWords = ours.map(words).filter((o) => o.size);
  const hits = (await search(`${LISTS[key]} ${new Date().getUTCFullYear()}`, 5)).filter((h) => !/youtube\.com|pinterest|instagram/.test(h.url));
  for (const h of hits.slice(0, 2)) {
    const j = await extract(h.url, LIST_SCHEMA, "The places this ranking lists, in order, with city and country.").catch(() => null);
    const places: any[] = (j?.places ?? []).filter((p: any) => p?.name);
    if (places.length < 5) continue;
    const missing = places.filter((p) => !has(p.name)).slice(0, 20);
    return { ok: true, at: nowInt(), source: { title: h.title, url: h.url }, checked: places.length,
      matched: places.length - places.filter((p) => !has(p.name)).length, missing };
  }
  return { ok: false, at: nowInt(), detail: "no usable ranking found" };
}

const PARK_SCHEMA = { type: "object", properties: { parks: { type: "array", items: { type: "object",
  properties: { name: { type: "string" }, latitude: { type: "number" }, longitude: { type: "number" } }, required: ["name"] } } }, required: ["parks"] };

/** A state's parks from Wikipedia's list, when Overpass failed for it. Missing coordinates come from Nominatim (free). */
async function fillStateParks(source: string): Promise<Result> {
  const code = source.slice(6), state = US_CODES[code];
  const hit = (await search(`List of state parks of ${state} wikipedia`, 3)).find((h) => /wikipedia\.org/.test(h.url));
  if (!hit) return { ok: false, at: nowInt(), detail: "no Wikipedia list found" };
  const j = await extract(hit.url, PARK_SCHEMA, `Every state park in ${state} listed on the page, with coordinates when given.`);
  const parks: any[] = (j?.parks ?? []).filter((p: any) => p?.name);
  const rows: any[] = [];
  let geocoded = 0;
  for (const p of parks) {
    let lat = p.latitude, lng = p.longitude;
    if ((lat == null || lng == null) && geocoded < 25) {
      geocoded++;
      try {
        const r = await fetch(`${OSM_SEARCH()}?format=json&limit=1&countrycodes=us&q=${encodeURIComponent(`${p.name}, ${state}`)}`,
          { signal: AbortSignal.timeout(8000), headers: { "User-Agent": UA } });
        const g: any[] = r.ok ? await r.json() : [];
        if (g[0]) { lat = Number(g[0].lat); lng = Number(g[0].lon); }
        if (OSM_SEARCH().includes("openstreetmap.org")) await new Promise((r) => setTimeout(r, 1100));
      } catch { /* skip */ }
    }
    if (lat == null || lng == null || Math.abs(lat) > 90) continue;
    rows.push({ collection: "us_state_parks", id: `${code}-${slug(p.name)}`, name: p.name, cc: "US", state, lat, lng, r: 2.5 });
  }
  if (!rows.length) return { ok: false, at: nowInt(), detail: "list had no locatable parks", from: hit.url };
  await db().transaction(async (t) => {
    await t.execute(sql`delete from sites where source = ${source}`);
    await t.execute(sql`insert into sites(collection, id, source, name, cc, state, lat, lng, r)
      select collection, id, ${source}, name, cc, state, lat, lng, r from json_to_recordset(${JSON.stringify(rows)}::json)
        as x(collection text, id text, name text, cc text, state text, lat float8, lng float8, r float8) on conflict (collection, id) do nothing`);
    await t.execute(sql`insert into site_sources(source, status, at, count, detail) values (${source}, 'ok', ${nowInt()}, ${rows.length}, ${"Wikipedia via Firecrawl"})
      on conflict (source) do update set status = 'ok', at = excluded.at, count = excluded.count, detail = excluded.detail`);
  });
  return { ok: true, at: nowInt(), parks: rows.length, from: hit.url };
}

/** This week's jobs: health first (free), then stickers, the lists, then failed sources while budget lasts. */
async function plan(): Promise<Job[]> {
  const failed = ((await db().execute(sql`select source from site_sources where status = 'error' and source like 'us_sp:%'
    order by at limit 20`)).rows as any[]).map((r) => r.source as string);
  return [
    { key: "health", title: "Data-source health check", run: health },
    ...(catalogsOn() ? [...(STICKERS_RETIRED ? [] : [{ key: "stickers", title: "Swarm sticker catalog", run: stickerCatalog }]),
      ...Object.keys(LISTS).map((k) => ({ key: `list:${k}`, title: `Check the ${k.replace("_", " ")} list`, run: () => checkList(k) }))] : []),
    ...failed.map((s) => ({ key: `fill:${s}`, title: `Fill ${US_CODES[s.slice(6)]} state parks`, run: () => fillStateParks(s) })),
  ];
}

type Run = { week: string; started: number; finished: number | null; queue: { key: string; title: string }[]; done: string[] };
export async function status() {
  const run = await stateGet<Run | null>("research_run", null);
  const results = await stateGet<Record<string, Result & { title: string }>>("research_results", {});
  return { enabled: !!KEY(), budget: BUDGET(), used: await creditsUsed(), week: isoWeek(), run, results };
}

/** Called by the cron: start this week's run when due, then work through jobs for up to `ms`. */
export async function tick(ms = 40_000, force = false): Promise<{ ran: string[]; paused?: string }> {
  const t0 = Date.now();
  if (!force && !(await effects()).paidExtras) return { ran: [], paused: "paid extras are paused (low-cost or minimal mode)" };
  let run = await stateGet<Run | null>("research_run", null);
  if (force || !run || (run.finished && nowInt() - run.started >= WEEK)) {
    const jobs = await plan();
    run = { week: isoWeek(), started: nowInt(), finished: null, queue: jobs.map(({ key, title }) => ({ key, title })), done: [] };
    await stateSet("research_run", run);
  }
  if (run.finished) return { ran: [] };
  const jobs = new Map((await plan()).map((j) => [j.key, j]));
  const ran: string[] = [];
  while (run.queue.length && Date.now() - t0 < ms) {
    const next = run.queue.shift()!;
    const job = jobs.get(next.key);
    let res: Result;
    if (!job) res = { ok: true, at: nowInt(), detail: "no longer needed" };
    else if (job.key !== "health" && !KEY()) res = { ok: false, at: nowInt(), detail: "FIRECRAWL_API_KEY is not set" };
    else try { res = await job.run(); }
      catch (e: any) {
        if (e instanceof OverBudget) {   // stop for the week: the rest waits for next week's budget
          res = { ok: false, at: nowInt(), detail: e.message };
          run.queue = [];
        } else res = { ok: false, at: nowInt(), detail: String(e?.message ?? e).slice(0, 300) };
      }
    const results = await stateGet<Record<string, any>>("research_results", {});
    results[next.key] = { ...res, title: next.title };
    await stateSet("research_results", results);
    run.done.push(next.key); ran.push(next.key);
    if (!run.queue.length) run.finished = nowInt();
    await stateSet("research_run", run);
  }
  return { ran };
}
