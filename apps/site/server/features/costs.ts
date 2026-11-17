/**
 * Cost management: the meter, a forecast by provider, and the guard that switches the site to cheaper modes.
 *
 * Like a thermostat with a fuse box behind it: three modes, chosen by the administrator or automatically.
 *   normal   everything on
 *   low      (low-cost mode) caches held 12× longer, syncs refresh every 3 days instead of daily, paid extras paused
 *            (Firecrawl, Google Places, Mapbox, paid Foursquare, new Wikimedia photo lookups), slower game polling
 *   minimal  caches held 60× longer, background refreshes weekly, no new live race rooms, public pages fall back to the
 *            deploy-time snapshots; signing in, your data and exports still work
 * Automatic mode trips low-cost mode the moment any one of these is true, and minimal at the budget:
 *   - month-to-date spend reaches the billing threshold
 *   - the month-end forecast reaches the budget (on pace to overspend)
 *   - a traffic spike: the last hour's requests are `spike`× the trailing week's hourly average (held for 6 hours),
 *     or one server instance sees a burst (checked per request, no database round trip)
 * Vercel's own spend management (a hard limit that pauses the project) is the last line, outside the app.
 *
 * Spend is "real bills + our meters": Vercel's billed charges (when VERCEL_API_TOKEN is set) or our own estimate of
 * Vercel usage, whichever is larger, plus the metered providers (Resend, Firecrawl, Mapbox, Foursquare Places) and
 * each provider's fixed monthly plan, which the administrator keeps current in Admin › Costs.
 */
import { sql } from "drizzle-orm";
import { setting } from "../config.js";
import { db, queryRows } from "../db/client.js";
import { env } from "../env.js";
import { stateGet, stateSet } from "./settings.js";

export type Mode = "normal" | "low" | "minimal";
const PROVIDERS = ["vercel", "neon", "cloudflare", "resend", "firecrawl", "mapbox", "foursquare", "domain"] as const;
export type Provider = (typeof PROVIDERS)[number];
export type CostSettings = { mode: "auto" | Mode; budget: number; threshold: number; spike: number; fixed: Record<Provider, number>; alerted?: string };
/** Plan prices as of November 2026; the administrator edits them in Admin › Costs when a plan changes. */
const FIXED: Record<Provider, number> = { vercel: 20, neon: 5, cloudflare: 2, resend: 0, firecrawl: 0, mapbox: 0, foursquare: 0, domain: 1 };
const DEFAULTS: CostSettings = { mode: "auto", budget: 50, threshold: 35, spike: 5, fixed: FIXED };
export const PROVIDER_NAMES: Record<Provider, string> = { vercel: "Vercel (hosting, functions, CDN)", neon: "Neon Postgres", cloudflare: "Cloudflare R2 (backups, tiles, offline cache)",
  resend: "Resend (email)", firecrawl: "Firecrawl (research)", mapbox: "Mapbox (maps, geocoding)", foursquare: "Foursquare Places API (paid data)", domain: "internetadventurer.com domain" };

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
  fsqPlaces: 0.015,                // Foursquare Places API, Pro rate (Admin › Data has the exact tiered spend)
  dbCuHour: 0.106,                 // Neon Launch, per compute-unit hour
  transferGb: 0.15,                // Vercel Fast Data Transfer beyond the included 1 TB (tiles served from /tiles/)
};

export const EFFECTS: Record<Mode, { cacheScale: number; refreshHours: number; paidExtras: boolean; rooms: boolean; roomPollMs: number; lobbyPollMs: number; snapshots: boolean }> = {
  normal: { cacheScale: 1, refreshHours: 20, paidExtras: true, rooms: true, roomPollMs: 1500, lobbyPollMs: 5000, snapshots: false },
  low: { cacheScale: 12, refreshHours: 72, paidExtras: false, rooms: true, roomPollMs: 4000, lobbyPollMs: 20000, snapshots: false },
  minimal: { cacheScale: 60, refreshHours: 168, paidExtras: false, rooms: false, roomPollMs: 8000, lobbyPollMs: 60000, snapshots: true },
};

const num = (x: unknown, min = 0) => (Number.isFinite(Number(x)) && Number(x) >= min ? Math.round(Number(x) * 100) / 100 : null);
const modeOf = (m: unknown) => (["auto", "normal", "low", "minimal"].includes(m as string) ? (m as CostSettings["mode"]) : null);
export async function settings(): Promise<CostSettings> {
  const s = await stateGet<Partial<CostSettings>>("cost_settings", {});
  return { ...DEFAULTS, ...s, mode: modeOf(s.mode) ?? DEFAULTS.mode, fixed: { ...FIXED, ...(s.fixed ?? {}) } };
}
export async function saveSettings(b: any) {
  const cur = await settings();
  const fixed = { ...cur.fixed };
  for (const p of PROVIDERS) { const v = num(b?.fixed?.[p]); if (v != null) fixed[p] = v; }
  const next: CostSettings = { ...cur, fixed,
    mode: modeOf(b?.mode) ?? cur.mode,
    budget: num(b?.budget) ?? cur.budget,
    threshold: num(b?.threshold) ?? cur.threshold,
    spike: num(b?.spike, 2) ?? cur.spike };
  if (b?.clear_spike) await stateSet("cost_spike", null);
  await stateSet("cost_settings", next);
  memo = null;
  return next;
}

// ------------------------------------------------------------------------------------------------- meter ---
// counted per instance and flushed every ~30 s (one upsert per metric per table), so the meter costs almost nothing
type Metric = "requests" | "tile_requests" | "tile_bytes" | "cpu_ms" | "emails" | "firecrawl_credits" | "snapshot_hits" | "offline_hits" | "mapbox_geocodes" | "mapbox_permanent" | "fsq_places";
const pending = new Map<string, number>();
let lastFlush = Date.now();
const month = (d = new Date()) => d.toISOString().slice(0, 7);
const hourKey = (d = new Date()) => d.toISOString().slice(0, 13);   // 2026-11-16T19

/** A burst on this instance trips low-cost mode at once, before the hourly numbers catch up. */
export const burstPerMinute = () => setting<number>("limits.burst_per_minute");
let burst = { minute: 0, n: 0 };
let burstUntil = 0;
export function count(metric: Metric, n = 1) {
  pending.set(metric, (pending.get(metric) ?? 0) + n);
  if (metric === "requests") {
    const m = Math.floor(Date.now() / 60_000);
    burst = burst.minute === m ? { minute: m, n: burst.n + n } : { minute: m, n };
    if (burst.n === burstPerMinute() && Date.now() > burstUntil) {
      burstUntil = Date.now() + 6 * 3600_000;
      memo = null;
      void stateSet("cost_spike", { until: Math.floor(burstUntil / 1000), why: `a burst of ${burstPerMinute().toLocaleString()} requests a minute on one server` }).catch(() => {});
    }
  }
  if (Date.now() - lastFlush > 30_000) void flush();
}
export async function flush() {
  void import("./analytics.js").then((a) => a.flush()).catch(() => {});   // the page-view counters ride the same 30 s flush
  if (!pending.size) return;
  lastFlush = Date.now();
  const rows = [...pending].map(([metric, n]) => ({ metric, n: Math.round(n) }));
  pending.clear();
  const day = new Date().toISOString().slice(0, 10), hour = hourKey(), json = JSON.stringify(rows);
  await db().execute(sql`insert into usage_daily(day, metric, n) select ${day}, metric, n from json_to_recordset(${json}::json) as x(metric text, n bigint)
    on conflict (day, metric) do update set n = usage_daily.n + excluded.n`)
    .then(() => db().execute(sql`insert into usage_hourly(hour, metric, n) select ${hour}, metric, n from json_to_recordset(${json}::json) as x(metric text, n bigint)
      on conflict (hour, metric) do update set n = usage_hourly.n + excluded.n`).catch(() => {}))
    .catch(() => { for (const r of rows) pending.set(r.metric, (pending.get(r.metric) ?? 0) + r.n); });
}

// ------------------------------------------------------------------------------------------------- spend ---
const round = (x: number) => Math.round(x * 100) / 100;
/** What a set of usage counters costs, by provider (variable part only). */
function priced(u: Record<string, number>) {
  const cpuHours = (u.cpu_ms ?? 0) / 3.6e6;
  return {
    vercel: ((u.requests ?? 0) + (u.tile_requests ?? 0)) * PRICES.invocation + cpuHours * PRICES.cpuHour + cpuHours * 2 * PRICES.memGbHour
      + ((u.tile_bytes ?? 0) / 1e9) * PRICES.transferGb,
    resend: Math.max(0, (u.emails ?? 0) - 50_000) * PRICES.email,
    firecrawl: (u.firecrawl_credits ?? 0) * PRICES.firecrawlCredit,
    mapbox: (u.mapbox_geocodes ?? 0) * PRICES.mapboxGeocode + (u.mapbox_permanent ?? 0) * PRICES.mapboxPermanent,
    foursquare: (u.fsq_places ?? 0) * PRICES.fsqPlaces,
  } as Partial<Record<Provider, number>>;
}
const usageSince = async (from: string, to?: string) => Object.fromEntries((await queryRows(db(),
  sql`select metric, sum(n)::float8 n from usage_daily where day >= ${from} ${to ? sql`and day < ${to}` : sql``} group by metric`).catch(() => []))
  .map((r) => [r.metric, Number(r.n)])) as Record<string, number>;

/** This month's spend by provider (real bills + our meters), the month-end and 12-month forecasts. */
export async function spend() {
  const s = await settings().catch(() => DEFAULTS);
  const now = new Date(), m = month(now);
  const day = now.getUTCDate(), days = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  const u = await usageSince(`${m}-01`);
  const variable = priced(u);
  const vercel = await vercelBilled().catch(() => null);
  // Vercel's bill already includes its plan fee; our estimate doesn't, so the larger of (bill) and (plan + estimate) counts
  const vercelMtd = Math.max(vercel ?? 0, (s.fixed.vercel * day) / days + (variable.vercel ?? 0));
  // the trailing 30 days set the run rate for the forecast (this month so far when there's less history)
  const since = new Date(now.getTime() - 30 * 86400_000).toISOString().slice(0, 10);
  const run = priced(await usageSince(since));
  const histDays = Math.max(1, Math.min(30, Number((await queryRows(db(), sql`select count(distinct day)::int n from usage_daily where day >= ${since}`).catch(() => [{ n: 1 }]))[0]?.n ?? 1)));
  const providers = PROVIDERS.map((p) => {
    const fixed = s.fixed[p] ?? 0, metered = p === "vercel" ? Math.max(0, vercelMtd - (fixed * day) / days) : variable[p] ?? 0;
    const mtd = p === "vercel" ? vercelMtd : (fixed * day) / days + metered;
    const daily = (run[p] ?? 0) / histDays;
    return { id: p, name: PROVIDER_NAMES[p], fixed: round(fixed), metered: round(metered), mtd: round(mtd),
      month_end: round(fixed + metered + daily * (days - day)), monthly_run_rate: round(fixed + daily * 30.4),
      billed: p === "vercel" ? vercel : null };
  });
  const total = round(providers.reduce((a, p) => a + p.mtd, 0));
  const projected = round(providers.reduce((a, p) => a + p.month_end, 0));
  const monthly = providers.reduce((a, p) => a + p.monthly_run_rate, 0);
  return { month: m, day, days,
    usage: { requests: u.requests ?? 0, cpu_hours: round((u.cpu_ms ?? 0) / 3.6e6), emails: u.emails ?? 0, firecrawl_credits: u.firecrawl_credits ?? 0,
      tile_requests: u.tile_requests ?? 0, tile_gb: round((u.tile_bytes ?? 0) / 1e9), snapshot_hits: u.snapshot_hits ?? 0, offline_hits: u.offline_hits ?? 0, mapbox_geocodes: u.mapbox_geocodes ?? 0, mapbox_permanent: u.mapbox_permanent ?? 0, fsq_places: u.fsq_places ?? 0 },
    providers, items: Object.fromEntries(providers.map((p) => [p.id, p.mtd])), metered: round(providers.reduce((a, p) => a + p.metered, 0)),
    vercel_billed: vercel, total, projected,
    forecast: { month_end: projected, next_month: round(monthly), next_12_months: round(monthly * 12),
      doubled_traffic_month: round(monthly + PROVIDERS.reduce((a, p) => a + ((run[p] ?? 0) / histDays) * 30.4, 0)),
      basis: `run rate of the last ${histDays} day${histDays === 1 ? "" : "s"} plus fixed plans` } };
}

/** Vercel's billed charges this month (FOCUS records), when VERCEL_API_TOKEN and VERCEL_TEAM_ID are set. */
async function vercelBilled(): Promise<number | null> {
  const token = env("VERCEL_API_TOKEN");
  const team = token ? await (await import("./vercel.js")).teamId().catch(() => null) : null;   // VERCEL_TEAM_ID or found from the token
  if (!token || !team) return null;
  const cached = await stateGet<{ at: number; usd: number } | null>("vercel_billed", null);
  if (cached && Date.now() - cached.at < 30 * 60_000) return cached.usd;   // the 30-minute cron keeps it fresh
  const from = `${month()}-01T00:00:00.000Z`, to = new Date(Date.now() + 86400_000).toISOString().slice(0, 10) + "T00:00:00.000Z";
  const r = await fetch(`https://api.vercel.com/v1/billing/charges?teamId=${encodeURIComponent(team)}&from=${from}&to=${to}`,
    { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) return null;
  const text = await r.text();
  let usd = 0;
  for (const line of text.split("\n")) { try { const x = JSON.parse(line); usd += Number(x.BilledCost ?? x.billedCost ?? 0) || 0; } catch { /* not a record */ } }
  await stateSet("vercel_billed", { at: Date.now(), usd: round(usd) });
  return round(usd);
}

// ------------------------------------------------------------------------------------------- spike guard ---
/** Is traffic spiking? The last hour against the trailing week's hourly average; a trip is held for 6 hours. */
async function spikeCheck(multiplier: number): Promise<{ until: number; why: string } | null> {
  const held = await stateGet<{ until: number; why: string } | null>("cost_spike", null);
  if (held && held.until * 1000 > Date.now()) return held;
  const now = Date.now(), last = hourKey(new Date(now - 3600_000)), cur = hourKey(new Date(now)), weekAgo = hourKey(new Date(now - 7 * 86400_000));
  const r = (await queryRows(db(), sql`select
      coalesce(sum(n) filter (where hour in (${last}, ${cur})), 0)::float8 recent,
      coalesce(sum(n) filter (where hour >= ${weekAgo} and hour < ${last}), 0)::float8 week,
      count(distinct hour) filter (where hour >= ${weekAgo} and hour < ${last})::int hours
    from usage_hourly where metric = 'requests' and hour >= ${weekAgo}`).catch(() => []))[0];
  if (!r) return null;
  const minutes = 60 + new Date(now).getUTCMinutes();                         // the previous hour plus this one so far
  const perHour = (Number(r.recent) / minutes) * 60, avg = Number(r.week) / Math.max(1, Number(r.hours));
  if (Number(r.hours) < 24 || perHour < 2000 || perHour < multiplier * avg) return null;   // a day of history and real volume first
  const v = { until: Math.floor(now / 1000) + 6 * 3600, why: `traffic at ${Math.round(perHour).toLocaleString()} requests an hour, ${Math.round(perHour / Math.max(1, avg))}× the weekly average` };
  await stateSet("cost_spike", v);
  return v;
}

// -------------------------------------------------------------------------------------------------- mode ---
let memo: { at: number; v: { mode: Mode; why: string; trigger: string } } | null = null;
/** The mode in force (30 s per instance): a manual choice, or automatic from spend, forecast and traffic. */
export async function mode(): Promise<{ mode: Mode; why: string; trigger: string }> {
  if (memo && Date.now() - memo.at < 30_000) return memo.v;
  const s = await settings().catch(() => DEFAULTS);
  let v: { mode: Mode; why: string; trigger: string };
  if (s.mode !== "auto") v = { mode: s.mode, why: "set by the administrator", trigger: "manual" };
  else if (Date.now() < burstUntil) v = { mode: "low", why: `a burst of ${burstPerMinute().toLocaleString()} requests a minute on one server`, trigger: "spike" };
  else {
    const sp = await spend().catch(() => null);
    const spike = await spikeCheck(s.spike).catch(() => null);
    const pct = sp && s.budget ? Math.round((100 * sp.total) / s.budget) : 0;
    v = !sp ? { mode: "normal", why: "spend unknown", trigger: "none" }
      : s.budget && sp.total >= s.budget ? { mode: "minimal", why: `spend $${sp.total} reached the $${s.budget} budget`, trigger: "budget" }
      : spike ? { mode: "low", why: spike.why, trigger: "spike" }
      : s.threshold && sp.total >= s.threshold ? { mode: "low", why: `spend $${sp.total} passed the $${s.threshold} billing threshold`, trigger: "threshold" }
      : s.budget && sp.projected >= s.budget ? { mode: "low", why: `on pace for $${sp.projected} by month end, over the $${s.budget} budget`, trigger: "forecast" }
      : { mode: "normal", why: s.budget ? `spend at ${pct}% of the $${s.budget} budget` : "no budget set", trigger: "none" };
  }
  memo = { at: Date.now(), v };
  return v;
}
export const effects = async () => EFFECTS[(await mode()).mode];
/** The effects of the last known mode, without waiting (callers on hot paths; refreshed by every request). */
export const effectsNow = () => EFFECTS[memo?.v.mode ?? "normal"];
/** @public (tests) */
export const forgetMode = () => { memo = null; burstUntil = 0; burst = { minute: 0, n: 0 }; };

/** A monthly dollar cap for a paid API, from the admin: $0 to $10,000, to the cent. */
export function monthlyCap(v: unknown): number {
  const cap = Number(v);
  if (!Number.isFinite(cap) || cap < 0 || cap > 10_000) throw Object.assign(new Error("The monthly cap must be between $0 and $10,000."), { status: 400 });
  return Math.round(cap * 100) / 100;
}
