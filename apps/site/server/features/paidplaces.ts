/**
 * Paid Foursquare Places API calls, made as rarely as possible.
 *
 * Think of a library's interlibrary loans: the first time anyone asks for a book it's ordered (and paid for), then it
 * stays on the shelf for everyone. Here every paid answer (a place's details, a city's top-rated search, a collection
 * site's match) is stored in paid_places / paid_searches and shared by all members; nothing is ever re-fetched on its
 * own. Admin › Places can clear stored entries to re-fetch them, after showing what that will cost.
 *
 * Gates, all checked before any paid call:
 *   1. the master switch "Allow paid Foursquare calls" (off by default: no paid calls at all, stored data still used)
 *   2. the feature's own switch (discovery, site matching, details when a member's own quota runs out)
 *   3. the cost mode (low-cost and minimal modes make no paid calls)
 *   4. the monthly dollar cap (default $40), priced with Foursquare's published per-1,000 tiers
 * The data members sync with their own Foursquare login (checkins, venues, lists) is free and never goes through here.
 */
import { sql } from "drizzle-orm";
import { db, type Tx } from "../db/client.js";
import { nowInt } from "../db/kv.js";
import { fsq } from "../env.js";
import * as costs from "./costs.js";
import { stateGet, stateSet } from "./settings.js";

export type Feature = "discovery" | "site_search" | "details_fallback";
export type Tier = "pro" | "premium";
export type PaidSettings = { enabled: boolean; cap_usd: number } & Record<Feature, boolean>;
const KEY = "paid_places";
const DEFAULTS: PaidSettings = { enabled: false, cap_usd: 40, discovery: true, site_search: true, details_fallback: true };

/**
 * Foursquare's published Places API prices, per 1,000 calls in a calendar month (foursquare.com/products/pricing):
 * Pro = search and details with basic fields; Premium = with rating, stats, price, photos or tips.
 */
const TIERS: Record<Tier, [upTo: number, cpm: number][]> = {
  pro: [[500, 0], [100_000, 15], [500_000, 12], [Infinity, 9]],
  premium: [[100_000, 18.75], [500_000, 15], [Infinity, 11.25]],
};

/** Dollars for `calls` more calls when `done` were already made this month (tiers apply to the month's running total). */
export function costOf(calls: number, done = 0, tier: Tier = "pro"): number {
  let usd = 0, at = done, left = Math.max(0, calls);
  for (const [upTo, cpm] of TIERS[tier]) {
    if (left <= 0) break;
    const here = Math.max(0, Math.min(left, upTo - at));
    usd += (here * cpm) / 1000; at += here; left -= here;
  }
  return Math.round(usd * 100) / 100;
}

async function settings(): Promise<PaidSettings> {
  return { ...DEFAULTS, ...(await stateGet<Partial<PaidSettings>>(KEY, {}).catch(() => ({}))) };
}

export async function saveSettings(b: Partial<Record<keyof PaidSettings, unknown>>) {
  const s = await settings();
  for (const k of ["enabled", "discovery", "site_search", "details_fallback"] as const) if (typeof b[k] === "boolean") s[k] = b[k] as boolean;
  if (b.cap_usd != null) {
    const cap = Number(b.cap_usd);
    if (!Number.isFinite(cap) || cap < 0 || cap > 10_000) throw Object.assign(new Error("The monthly cap must be between $0 and $10,000."), { status: 400 });
    s.cap_usd = Math.round(cap * 100) / 100;
  }
  await stateSet(KEY, s);
  return s;
}

const month = () => new Date().toISOString().slice(0, 7);
const counter = (tier: Tier) => `places_${tier}`;

/** This month's paid calls and dollars, per tier. */
async function spend() {
  const rows = (await db().execute(sql`select name, used from service_quota where period = ${month()} and name in ('places_pro', 'places_premium')`)).rows as any[];
  const calls = { pro: 0, premium: 0 } as Record<Tier, number>;
  for (const r of rows) calls[r.name === "places_premium" ? "premium" : "pro"] = Number(r.used);
  const usd = costOf(calls.pro, 0, "pro") + costOf(calls.premium, 0, "premium");
  return { month: month(), calls, usd: Math.round(usd * 100) / 100 };
}

/** Why a paid call can't be made right now (null = it can). */
export async function blocked(feature: Feature): Promise<string | null> {
  const s = await settings();
  if (!fsq.placesKey()) return "no Places API key";
  if (!s.enabled) return "paid calls are off";
  if (!s[feature]) return `${feature.replace("_", " ")} is off`;
  if (!costs.effectsNow().paidExtras) return "cost mode is low-cost or minimal";
  return null;
}

/** Take one paid call out of this month's budget, atomically across all members; false when it would pass the cap. */
async function reserve(tier: Tier): Promise<boolean> {
  const cap = (await settings()).cap_usd, m = month();
  if (cap <= 0) return false;   // a $0 cap means no calls, even ones inside Foursquare's free tier
  return db().transaction(async (t) => {
    for (const x of ["pro", "premium"] as const)
      await t.execute(sql`insert into service_quota(name, period, used) values (${counter(x)}, ${m}, 0) on conflict do nothing`);
    const rows = (await t.execute(sql`select name, used from service_quota where period = ${m}
      and name in ('places_pro', 'places_premium') order by name for update`)).rows as any[];
    const used = { pro: 0, premium: 0 } as Record<Tier, number>;
    for (const r of rows) used[r.name === "places_premium" ? "premium" : "pro"] = Number(r.used);
    const after = costOf(used.pro + (tier === "pro" ? 1 : 0), 0, "pro") + costOf(used.premium + (tier === "premium" ? 1 : 0), 0, "premium");
    if (after > cap + 1e-9) return false;
    await t.execute(sql`update service_quota set used = used + 1 where name = ${counter(tier)} and period = ${m}`);
    return true;
  });
}

async function allowed(feature: Feature, tier: Tier): Promise<boolean> {
  if (await blocked(feature)) return false;
  if (!(await reserve(tier))) return false;
  costs.count("fsq_places");
  return true;
}

const parse = (s: string) => { try { return JSON.parse(s); } catch { return null; } };

/** A stored place, as Foursquare's Places API returned it (null when we never paid for it). */
async function storedPlace(tx: Tx, id: string): Promise<any | null> {
  const r = (await tx.execute(sql`select data from paid_places where fsq_id = ${id}`)).rows[0] as any;
  return r ? parse(r.data) : null;
}

/** Keep each place from a paid answer; a place already stored is kept as it was (one fetch per place, ever). */
async function keep(tx: Tx, places: any[], tier: Tier) {
  for (const p of places) {
    const id = p?.fsq_place_id ?? p?.fsq_id;
    if (id) await tx.execute(sql`insert into paid_places(fsq_id, data, tier, fetched_at) values (${id}, ${JSON.stringify(p)}, ${tier}, ${nowInt()})
      on conflict (fsq_id) do nothing`);
  }
}

/**
 * A paid search, made once ever per key and shared: a stored answer is returned without a call. null when it isn't
 * stored and can't be paid for now (switched off, cost mode, or the monthly cap).
 */
export async function searchOnce(tx: Tx, key: string, feature: Feature, params: unknown, run: () => Promise<any[]>): Promise<any[] | null> {
  const hit = (await tx.execute(sql`select ids from paid_searches where key = ${key}`)).rows[0] as any;
  if (hit) {
    const ids: string[] = parse(hit.ids) ?? [];
    if (!ids.length) return [];
    const rows = (await tx.execute(sql`select fsq_id, data from paid_places where fsq_id = any(${sql.param(ids)}::text[])`)).rows as any[];
    const by = new Map(rows.map((r) => [r.fsq_id, parse(r.data)]));
    return ids.map((i) => by.get(i)).filter(Boolean);
  }
  if (!(await allowed(feature, "pro"))) return null;
  const places = await run();
  await keep(tx, places, "pro");
  const ids = places.map((p) => p.fsq_place_id ?? p.fsq_id).filter(Boolean);
  await tx.execute(sql`insert into paid_searches(key, ids, params, fetched_at) values (${key}, ${JSON.stringify(ids)}, ${JSON.stringify(params ?? null)}, ${nowInt()})
    on conflict (key) do nothing`);
  return places;
}

/** A place's details, paid for once ever: stored → no call; otherwise one Premium call if allowed. undefined = not allowed. */
export async function detailsOnce(tx: Tx, id: string, run: () => Promise<any | null>): Promise<any | null | undefined> {
  const have = await storedPlace(tx, id);
  if (have && (await tx.execute(sql`select 1 from paid_places where fsq_id = ${id} and tier = 'premium'`)).rows.length) return have;
  if (!(await allowed("details_fallback", "premium"))) return undefined;
  const p = await run();
  if (p) await tx.execute(sql`insert into paid_places(fsq_id, data, tier, fetched_at) values (${id}, ${JSON.stringify(p)}, 'premium', ${nowInt()})
    on conflict (fsq_id) do update set data = excluded.data, tier = 'premium', fetched_at = excluded.fetched_at`);
  return p;
}

// --------------------------------------------------------------------------------------------- admin overview ---
export type Scope = "discovery" | "sites" | "details" | "all";
const SCOPE_SQL: Record<Exclude<Scope, "all">, { searches?: string; places?: string; tier: Tier }> = {
  discovery: { searches: "key like 'discover:%'", tier: "pro" },
  sites: { searches: "key like 'site:%'", tier: "pro" },
  details: { places: "tier = 'premium'", tier: "premium" },
};

/** What re-fetching a scope would cost: one call per stored search or premium place, priced from this month's usage. */
async function estimate(scope: Scope) {
  const sp = await spend(), parts = scope === "all" ? (["discovery", "sites", "details"] as const) : [scope];
  let usd = 0, calls = 0;
  const done = { ...sp.calls };
  const out: Record<string, { calls: number; usd: number }> = {};
  for (const s of parts) {
    const q = SCOPE_SQL[s];
    const n = Number(((await db().execute(sql.raw(q.searches ? `select count(*) n from paid_searches where ${q.searches}`
      : `select count(*) n from paid_places where ${q.places}`))).rows[0] as any).n);
    const c = costOf(n, done[q.tier], q.tier);
    done[q.tier] += n; usd += c; calls += n;
    out[s] = { calls: n, usd: c };
  }
  const s = await settings();
  return { scope, calls, usd: Math.round(usd * 100) / 100, parts: out, cap_usd: s.cap_usd, spent_usd: sp.usd,
    months_at_cap: s.cap_usd > 0 ? Math.max(1, Math.ceil((sp.usd + usd) / s.cap_usd)) : null };
}

/** Clear a scope's stored answers so each is fetched again, once, as members need it (all the gates still apply). */
export async function resync(scope: Scope, confirm: unknown) {
  const est = await estimate(scope);
  if (confirm !== `RESYNC ${scope} $${est.usd.toFixed(2)}`)
    throw Object.assign(new Error(`Confirm with "RESYNC ${scope} $${est.usd.toFixed(2)}".`), { status: 400 });
  const parts = scope === "all" ? (["discovery", "sites", "details"] as const) : [scope];
  for (const s of parts) {
    const q = SCOPE_SQL[s];
    if (q.searches) await db().execute(sql.raw(`delete from paid_searches where ${q.searches}`));
    if (s === "sites") await db().execute(sql`delete from site_venues`);
    if (q.places) await db().execute(sql.raw(`delete from paid_places where ${q.places}`));
  }
  return est;
}

export async function overview() {
  const s = await settings(), sp = await spend();
  const n = async (q: string) => Number(((await db().execute(sql.raw(q))).rows[0] as any).n);
  return {
    settings: s, key: Boolean(fsq.placesKey()), cost_mode_allows: costs.effectsNow().paidExtras, spend: sp,
    stored: { places: await n("select count(*) n from paid_places"), premium_places: await n("select count(*) n from paid_places where tier = 'premium'"),
      discovery_cities: await n("select count(*) n from paid_searches where key like 'discover:%'"),
      sites: await n("select count(*) n from paid_searches where key like 'site:%'") },
    blocked: { discovery: await blocked("discovery"), site_search: await blocked("site_search"), details_fallback: await blocked("details_fallback") },
    prices: TIERS,
    estimates: { discovery: await estimate("discovery"), sites: await estimate("sites"), details: await estimate("details"), all: await estimate("all") },
  };
}
