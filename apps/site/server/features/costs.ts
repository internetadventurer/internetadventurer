/**
 * Cost modes and the budget guard.
 *
 * Three modes, chosen by the administrator or automatically from the month's estimated spend:
 *   normal   everything on
 *   light    (80% of the budget) caches held 12× longer, syncs refresh every 3 days instead of daily,
 *            paid extras paused (Firecrawl, Google Places, new Wikimedia photo lookups), slower game polling
 *   minimal  (100% of the budget) caches held 60× longer, background refreshes weekly, no new live race rooms,
 *            public pages fall back to the deploy-time snapshots; signing in, your data and exports still work
 * Vercel's own spend management (a hard limit that pauses the project) is the last line, outside the app.
 *
 * Spend is estimated from the app's own meter (requests, CPU time, emails, Firecrawl credits) at list prices, or
 * read from Vercel's billing API when VERCEL_API_TOKEN is set (the larger of the two counts).
 */
import { sql } from "drizzle-orm";
import { db, queryRows } from "../db/client.js";
import { env } from "../env.js";
import { stateGet, stateSet } from "./settings.js";

export type Mode = "normal" | "light" | "minimal";
export type CostSettings = { mode: "auto" | Mode; budget: number; alerted?: string };
const DEFAULTS: CostSettings = { mode: "auto", budget: 50 };

/** List prices used by the meter (USD), November 2026. Kept in one place so the forecast and the guard agree. */
const PRICES = {
  invocation: 0.60 / 1e6,          // Vercel Functions, per invocation
  cpuHour: 0.128,                  // Vercel Active CPU, per hour
  memGbHour: 0.0106,               // Vercel provisioned memory, per GB-hour
  edgeRequest: 2 / 1e6,            // Vercel Edge Requests beyond the included 10M (Pro)
  email: 0.0009,                   // Resend overage, per email
  firecrawlCredit: 0.0053,         // Firecrawl Hobby-tier effective price per credit
  mapboxGeocode: 0.00075,          // Mapbox Temporary Geocoding past the 100,000 free a month (counted from the first, to be safe)
  mapboxPermanent: 0.005,          // Mapbox Permanent Geocoding, no free tier (open places enrichment, opt-in)
  fsqPlaces: 0.015,                // Foursquare Places API, Pro rate (Admin › Places has the exact tiered spend)
  dbCuHour: 0.106,                 // Neon Launch, per compute-unit hour
};

export const EFFECTS: Record<Mode, { cacheScale: number; refreshHours: number; paidExtras: boolean; rooms: boolean; roomPollMs: number; lobbyPollMs: number; snapshots: boolean }> = {
  normal: { cacheScale: 1, refreshHours: 20, paidExtras: true, rooms: true, roomPollMs: 1500, lobbyPollMs: 5000, snapshots: false },
  light: { cacheScale: 12, refreshHours: 72, paidExtras: false, rooms: true, roomPollMs: 4000, lobbyPollMs: 20000, snapshots: false },
  minimal: { cacheScale: 60, refreshHours: 168, paidExtras: false, rooms: false, roomPollMs: 8000, lobbyPollMs: 60000, snapshots: true },
};

export const settings = async (): Promise<CostSettings> => ({ ...DEFAULTS, ...(await stateGet<Partial<CostSettings>>("cost_settings", {})) });
export async function saveSettings(b: any) {
  const cur = await settings();
  const next: CostSettings = { ...cur,
    mode: ["auto", "normal", "light", "minimal"].includes(b.mode) ? b.mode : cur.mode,
    budget: Number.isFinite(Number(b.budget)) && Number(b.budget) >= 0 ? Math.round(Number(b.budget) * 100) / 100 : cur.budget };
  await stateSet("cost_settings", next);
  memo = null;
  return next;
}

// ------------------------------------------------------------------------------------------------- meter ---
// counted per instance and flushed every ~30 s (one upsert per metric), so the meter costs almost nothing
const pending = new Map<string, number>();
let lastFlush = Date.now();
const month = (d = new Date()) => d.toISOString().slice(0, 7);
export function count(metric: "requests" | "cpu_ms" | "emails" | "firecrawl_credits" | "snapshot_hits" | "mapbox_geocodes" | "mapbox_permanent" | "fsq_places", n = 1) {
  pending.set(metric, (pending.get(metric) ?? 0) + n);
  if (Date.now() - lastFlush > 30_000) void flush();
}
export async function flush() {
  void import("./analytics.js").then((a) => a.flush()).catch(() => {});   // the page-view counters ride the same 30 s flush
  if (!pending.size) return;
  lastFlush = Date.now();
  const rows = [...pending].map(([metric, n]) => ({ metric, n: Math.round(n) }));
  pending.clear();
  const day = new Date().toISOString().slice(0, 10);
  await db().execute(sql`insert into usage_daily(day, metric, n) select ${day}, metric, n from json_to_recordset(${JSON.stringify(rows)}::json) as x(metric text, n bigint)
    on conflict (day, metric) do update set n = usage_daily.n + excluded.n`).catch(() => { for (const r of rows) pending.set(r.metric, (pending.get(r.metric) ?? 0) + r.n); });
}

/** This month's usage and what it costs at list prices (plus Vercel's own number, when it can be read). */
export async function spend() {
  const m = month();
  const rows = await queryRows(db(), sql`select metric, sum(n)::float8 n from usage_daily where day like ${`${m}-%`} group by metric`).catch(() => []);
  const u = Object.fromEntries(rows.map((r) => [r.metric, Number(r.n)])) as Record<string, number>;
  const requests = u.requests ?? 0, cpuHours = (u.cpu_ms ?? 0) / 3.6e6;
  const items = {
    functions: requests * PRICES.invocation + cpuHours * PRICES.cpuHour + cpuHours * 2 * PRICES.memGbHour,
    email: Math.max(0, (u.emails ?? 0) - 50_000) * PRICES.email,
    firecrawl: (u.firecrawl_credits ?? 0) * PRICES.firecrawlCredit,
    mapbox: (u.mapbox_geocodes ?? 0) * PRICES.mapboxGeocode + (u.mapbox_permanent ?? 0) * PRICES.mapboxPermanent,
    foursquare: (u.fsq_places ?? 0) * PRICES.fsqPlaces,
  };
  const metered = Object.values(items).reduce((a, b) => a + b, 0);
  const vercel = await vercelBilled().catch(() => null);
  const day = new Date().getUTCDate(), days = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, 0)).getUTCDate();
  const total = Math.max(metered, vercel ?? 0);
  return { month: m, usage: { requests, cpu_hours: Math.round(cpuHours * 100) / 100, emails: u.emails ?? 0, firecrawl_credits: u.firecrawl_credits ?? 0, snapshot_hits: u.snapshot_hits ?? 0, mapbox_geocodes: u.mapbox_geocodes ?? 0, mapbox_permanent: u.mapbox_permanent ?? 0, fsq_places: u.fsq_places ?? 0 },
    items: Object.fromEntries(Object.entries(items).map(([k, v]) => [k, Math.round(v * 100) / 100])), metered: Math.round(metered * 100) / 100,
    vercel_billed: vercel, total: Math.round(total * 100) / 100, projected: Math.round((total / Math.max(1, day)) * days * 100) / 100 };
}

/** Vercel's billed charges this month (FOCUS records), when VERCEL_API_TOKEN and VERCEL_TEAM_ID are set. */
async function vercelBilled(): Promise<number | null> {
  const token = env("VERCEL_API_TOKEN");
  const team = token ? await (await import("./vercel.js")).teamId().catch(() => null) : null;   // VERCEL_TEAM_ID or found from the token
  if (!token || !team) return null;
  const cached = await stateGet<{ at: number; usd: number } | null>("vercel_billed", null);
  if (cached && Date.now() - cached.at < 6 * 3600_000) return cached.usd;
  const from = `${month()}-01T00:00:00.000Z`, to = new Date(Date.now() + 86400_000).toISOString().slice(0, 10) + "T00:00:00.000Z";
  const r = await fetch(`https://api.vercel.com/v1/billing/charges?teamId=${encodeURIComponent(team)}&from=${from}&to=${to}`,
    { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) return null;
  const text = await r.text();
  let usd = 0;
  for (const line of text.split("\n")) { try { const x = JSON.parse(line); usd += Number(x.BilledCost ?? x.billedCost ?? 0) || 0; } catch { /* not a record */ } }
  await stateSet("vercel_billed", { at: Date.now(), usd: Math.round(usd * 100) / 100 });
  return Math.round(usd * 100) / 100;
}

// -------------------------------------------------------------------------------------------------- mode ---
let memo: { at: number; v: { mode: Mode; why: string } } | null = null;
/** The mode in force (30 s per instance): a manual choice, or auto from spend against the budget. */
export async function mode(): Promise<{ mode: Mode; why: string }> {
  if (memo && Date.now() - memo.at < 30_000) return memo.v;
  const s = await settings().catch(() => DEFAULTS);
  let v: { mode: Mode; why: string };
  if (s.mode !== "auto") v = { mode: s.mode, why: "set by the administrator" };
  else if (!s.budget) v = { mode: "normal", why: "no budget set" };
  else {
    const sp = await spend().catch(() => null);
    const pct = sp ? (100 * sp.total) / s.budget : 0;
    v = pct >= 100 ? { mode: "minimal", why: `spend at ${Math.round(pct)}% of the $${s.budget} budget` }
      : pct >= 80 ? { mode: "light", why: `spend at ${Math.round(pct)}% of the $${s.budget} budget` }
      : { mode: "normal", why: `spend at ${Math.round(pct)}% of the $${s.budget} budget` };
  }
  memo = { at: Date.now(), v };
  return v;
}
export const effects = async () => EFFECTS[(await mode()).mode];
/** The effects of the last known mode, without waiting (callers on hot paths; refreshed by every request). */
export const effectsNow = () => EFFECTS[memo?.v.mode ?? "normal"];
/** @public (tests) */
export const forgetMode = () => { memo = null; };
