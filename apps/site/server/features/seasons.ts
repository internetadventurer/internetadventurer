/**
 * Seasons and the best time to go.
 *
 * Two kinds of evidence, both stored so a page never waits on an outside service:
 *   - climate normals: five years of daily weather from Open-Meteo (CC BY 4.0, credited wherever shown), reduced to
 *     twelve months of average highs and lows, rain and sunshine, kept as a sourced claim on the place
 *     (property climate_normals). Fetched a few places a day by the reference tick, wanted places first.
 *   - the community's months: which months approved members check in at a city, published with their community stats
 *     (user_city_months) and shown only as an aggregate of at least MIN_EXPLORERS people.
 * Public holidays come from Nager.Date (MIT), per country and year, fetched when a dated plan needs them.
 *
 * The best time is computed from those: comfortable highs, few rainy days and sunshine score each month; the best
 * months are the top ones, and months when the community crowds in are flagged so quieter good months can be preferred.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { setting } from "../config.js";
import { db, queryOne, queryRows, type Tx } from "../db/client.js";
import { user, userCityMonths } from "../db/schema.js";
import { USER_AGENT } from "../env.js";
import { km } from "../geo/taxonomy.js";
import { assertMany } from "./reference.js";
import { stateGet, stateSet } from "./settings.js";

export const MIN_EXPLORERS = 3;
const PERIOD = { from: "2019-01-01", to: "2023-12-31", label: "2019–2023" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ATTRIBUTION = { name: "Open-Meteo", url: "https://open-meteo.com", license: "CC BY 4.0", text: "Weather data by Open-Meteo.com (CC BY 4.0)" };
const now = () => Math.floor(Date.now() / 1000);

type Month = { tmax: number; tmin: number; precip_mm: number; rain_days: number; sun_h: number };
export type Normals = { period: string; months: Month[]; at?: string | null };

async function fetchJson(url: string, ms = 20_000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { "User-Agent": USER_AGENT, Accept: "application/json" } });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r.json() as Promise<any>;
}

// ------------------------------------------------------------------------------------------- climate normals
/** Daily weather for the period, reduced to monthly normals. */
export async function normalsAt(lat: number, lng: number): Promise<Normals> {
  const u = new URL(setting("services.openmeteo"));
  for (const [k, v] of Object.entries({ latitude: lat.toFixed(3), longitude: lng.toFixed(3), start_date: PERIOD.from, end_date: PERIOD.to,
    daily: "temperature_2m_max,temperature_2m_min,precipitation_sum,sunshine_duration", timezone: "UTC" })) u.searchParams.set(k, v);
  const d = (await fetchJson(u.toString()))?.daily;
  if (!d?.time?.length) throw new Error("Open-Meteo returned no daily data");
  const acc = Array.from({ length: 12 }, () => ({ tmax: 0, tmin: 0, precip: 0, rainy: 0, sun: 0, n: 0, years: new Set<string>() }));
  d.time.forEach((t: string, i: number) => {
    const a = acc[Number(t.slice(5, 7)) - 1];
    const hi = d.temperature_2m_max?.[i], lo = d.temperature_2m_min?.[i], p = d.precipitation_sum?.[i], s = d.sunshine_duration?.[i];
    if (hi == null || lo == null) return;
    a.n++; a.years.add(t.slice(0, 4)); a.tmax += hi; a.tmin += lo; a.precip += p ?? 0; a.rainy += (p ?? 0) >= 1 ? 1 : 0; a.sun += (s ?? 0) / 3600;
  });
  const r1 = (x: number) => Math.round(x * 10) / 10;
  const months = acc.map((a) => {
    const y = Math.max(1, a.years.size);
    return a.n ? { tmax: r1(a.tmax / a.n), tmin: r1(a.tmin / a.n), precip_mm: Math.round(a.precip / y), rain_days: r1(a.rainy / y), sun_h: r1(a.sun / a.n) }
      : { tmax: NaN, tmin: NaN, precip_mm: 0, rain_days: 0, sun_h: 0 };
  });
  if (months.some((m) => !Number.isFinite(m.tmax))) throw new Error("Open-Meteo data doesn't cover every month");
  return { period: PERIOD.label, months };
}

/** Where a place's climate is measured: the place itself, or a country's capital when we know it. */
async function climatePoint(p: any): Promise<{ lat: number; lng: number; at: string | null } | null> {
  if (p.kind === "country") {
    const cap = await queryOne<any>(db(), sql`select c.name, c.lat, c.lng from claims k join places c on c.id = k.value->>'wikidata'
      where k.place_id = ${p.id} and k.property = 'capital' and k.superseded_at is null and c.lat is not null limit 1`);
    if (cap) return { lat: cap.lat, lng: cap.lng, at: cap.name };
  }
  return p.lat == null || p.lng == null ? null : { lat: p.lat, lng: p.lng, at: null };
}

/** Fetch and store one place's normals (a claim from Open-Meteo, superseding an older one). */
export async function fetchClimate(placeId: string): Promise<boolean> {
  const p = await queryOne<any>(db(), sql`select id, kind, name, lat, lng from places where id = ${placeId}`);
  const pt = p && await climatePoint(p);
  if (!pt) return false;
  const n = await normalsAt(pt.lat, pt.lng);
  await assertMany([{ placeId, property: "climate_normals", value: { ...n, at: pt.at }, asOf: n.period, sourceId: "openmeteo",
    sourceRef: `${pt.lat.toFixed(2)},${pt.lng.toFixed(2)}`, license: "CC-BY-4.0" }]);
  return true;
}

/** Ask for a place's climate soon (the next ticks fetch wanted places first). */
export async function want(placeId: string) {
  const w = await stateGet<string[]>("climate_wanted", []);
  if (w.includes(placeId)) return;
  await stateSet("climate_wanted", [...w, placeId].slice(-300));
}

/** One slice of climate fetching: wanted places, then countries, then the biggest cities, within a daily cap. */
export async function tick(deadline: number) {
  const day = new Date().toISOString().slice(0, 10);
  const st = await stateGet<{ day?: string; n?: number; failed?: Record<string, number> }>("climate_progress", {});
  if (st.day !== day) { st.day = day; st.n = 0; }
  const cap = Number(setting("limits.climate_daily")) || 0, failed = st.failed ?? {};
  const have = sql`exists (select 1 from claims k where k.place_id = p.id and k.property = 'climate_normals' and k.superseded_at is null)`;
  const wanted = await stateGet<string[]>("climate_wanted", []);
  const next = [...wanted, ...(await queryRows<{ id: string }>(db(), sql`select p.id from places p where p.lat is not null and p.kind in ('country', 'city')
      and not ${have} order by (p.kind = 'country') desc, p.population desc nulls last limit 40`)).map((r) => r.id)];
  let done = 0, errors = 0;
  const tried = new Set<string>();
  for (const id of [...new Set(next)]) {
    if ((st.n ?? 0) >= cap || Date.now() > deadline - 3_000) break;
    if (failed[id] && now() - failed[id] < 7 * 86400) { tried.add(id); continue; }
    tried.add(id);
    if (await queryOne(db(), sql`select 1 from claims p where p.place_id = ${id} and p.property = 'climate_normals' and p.superseded_at is null`)) continue;
    try { if (await fetchClimate(id)) done++; delete failed[id]; }
    catch { failed[id] = now(); errors++; }
    st.n = (st.n ?? 0) + 1;
  }
  // wanted places that were tried leave the queue (a failed one is retried after a week, from the general order)
  await stateSet("climate_wanted", (await stateGet<string[]>("climate_wanted", [])).filter((id) => !tried.has(id)));
  await stateSet("climate_progress", { ...st, failed: Object.fromEntries(Object.entries(failed).slice(-500)) });
  return { fetched: done, errors, today: st.n, cap };
}

// --------------------------------------------------------------------------------------------- the best time
/** How good each month is for a visit, 0–1: comfortable highs (18–28 °C best), few rainy days, sunshine. */
export function monthScores(n: Normals): number[] {
  return n.months.map((m) => {
    const t = m.tmax >= 18 && m.tmax <= 28 ? 1 : m.tmax < 18 ? Math.max(0, (m.tmax - 4) / 14) : Math.max(0, (38 - m.tmax) / 10);
    const rain = 1 - Math.min(1, m.rain_days / 16), sun = Math.min(1, m.sun_h / 8);
    return Math.round((0.5 * t + 0.3 * rain + 0.2 * sun) * 100) / 100;
  });
}
/** Months as words, with runs joined: [4, 5, 8] → "May–June and September". */
export function monthsText(ms: number[]): string {
  const set = new Set(ms), runs: number[][] = [];
  if (set.size === 12) return "all year";
  const start = [...Array(12).keys()].find((m) => set.has(m) && !set.has((m + 11) % 12));
  if (start == null) return "";
  for (let i = 0; i < 12; i++) {
    const m = (start + i) % 12;
    if (!set.has(m)) continue;
    if (runs.length && runs.at(-1)!.at(-1) === (m + 11) % 12) runs.at(-1)!.push(m); else runs.push([m]);
  }
  const words = runs.map((r) => r.length === 1 ? MONTH_NAMES[r[0]] : `${MONTH_NAMES[r[0]]}–${MONTH_NAMES[r.at(-1)!]}`);
  return words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}
function why(n: Normals, ms: number[]): string[] {
  const pick = ms.map((m) => n.months[m]);
  const avg = (f: (m: Month) => number) => pick.reduce((a, m) => a + f(m), 0) / Math.max(1, pick.length);
  return [`highs around ${Math.round(avg((m) => m.tmax))} °C and lows around ${Math.round(avg((m) => m.tmin))} °C`,
    `about ${Math.round(avg((m) => m.rain_days))} rainy days a month`, `${Math.round(avg((m) => m.sun_h))} hours of sunshine a day`];
}

/** The best months from climate and the community: what to recommend, and why. */
export function best(climate: Normals | null, crowd: { share: number[]; peak: number[] } | null) {
  if (climate) {
    const sc = monthScores(climate), top = Math.max(...sc);
    const months = sc.map((s, m) => ({ s, m })).filter((x) => x.s >= Math.max(0.45, top - 0.08)).map((x) => x.m);
    const quiet = crowd ? months.filter((m) => !crowd.peak.includes(m)) : [];
    const avoid = sc.map((s, m) => ({ s, m })).filter((x) => x.s < 0.3).map((x) => x.m);
    return { months, text: monthsText(months), scores: sc, basis: "climate" as const, why: why(climate, months),
      quieter: crowd && quiet.length && quiet.length < months.length ? { months: quiet, text: monthsText(quiet) } : null,
      avoid: avoid.length ? { months: avoid, text: monthsText(avoid) } : null };
  }
  if (crowd) {
    const top = Math.max(...crowd.share);
    const months = crowd.share.map((s, m) => ({ s, m })).filter((x) => x.s >= top * 0.8).map((x) => x.m);
    return { months, text: monthsText(months), scores: null, basis: "community" as const,
      why: ["when explorers here check in most (no climate data for this place yet)"], quieter: null, avoid: null };
  }
  return null;
}

// --------------------------------------------------------------------------------------------- the community
/** The checkins of a member per city and calendar month (local time), for their community stats. */
export async function cityMonthRows(tx: Tx) {
  const rows = await queryRows<{ cc: string; city: string; m: number; n: number }>(tx, sql`select v.cc, v.city,
      extract(month from (to_timestamp(k.created_at + coalesce(k.tz_offset, 0) * 60) at time zone 'UTC'))::int m, count(*)::int n
    from checkins k join venues v on v.id = k.venue_id where v.city is not null and v.city <> '' and v.cc is not null group by 1, 2, 3`);
  const by = new Map<string, { cc: string; city: string; months: number[] }>();
  for (const r of rows) {
    const k = `${r.cc}|${r.city}`;
    const e = by.get(k) ?? by.set(k, { cc: r.cc, city: r.city, months: Array(12).fill(0) }).get(k)!;
    e.months[r.m - 1] += r.n;
  }
  return [...by.values()];
}

/** Publish a member's months (called with their other community stats; approved members only). */
export async function publish(t: Tx, uid: string, rows: { cc: string; city: string; months: number[] }[]) {
  await t.delete(userCityMonths).where(eq(userCityMonths.userId, uid));
  for (let i = 0; i < rows.length; i += 1000) await t.insert(userCityMonths).values(rows.slice(i, i + 1000).map((r) => ({ userId: uid, ...r })));
}

/** When the community visits: each member's months as shares (so one heavy user doesn't dominate), averaged. */
async function crowd(where: { cc: string; cities?: string[] }) {
  const approved = sql`${user.role} in ('admin', 'member') and coalesce(${user.banned}, false) = false`;
  const rows = await db().select({ userId: userCityMonths.userId, months: userCityMonths.months }).from(userCityMonths)
    .innerJoin(user, eq(user.id, userCityMonths.userId))
    .where(and(eq(userCityMonths.cc, where.cc), approved, where.cities ? (where.cities.length ? inArray(userCityMonths.city, where.cities) : sql`false`) : undefined));
  const per = new Map<string, number[]>();
  for (const r of rows) { const a = per.get(r.userId) ?? Array(12).fill(0); r.months.forEach((n, i) => { a[i] += n; }); per.set(r.userId, a); }
  if (per.size < MIN_EXPLORERS) return null;
  const share = Array(12).fill(0);
  for (const a of per.values()) { const t = a.reduce((x, y) => x + y, 0) || 1; a.forEach((n, i) => { share[i] += n / t / per.size; }); }
  const avg = 1 / 12;
  return { explorers: per.size, share: share.map((s) => Math.round(s * 1000) / 1000), peak: share.map((s, m) => ({ s, m })).filter((x) => x.s >= avg * 1.4).map((x) => x.m) };
}

// ------------------------------------------------------------------------------------------------- reading
async function climateOf(placeId: string): Promise<{ n: Normals; retrieved_at: number; ref: string | null } | null> {
  const r = await queryOne<any>(db(), sql`select value, retrieved_at, source_ref from claims where place_id = ${placeId} and property = 'climate_normals'
    and superseded_at is null and status = 'live' order by retrieved_at desc limit 1`);
  return r ? { n: r.value as Normals, retrieved_at: r.retrieved_at, ref: r.source_ref } : null;
}

/** Everything the "Best time to go" card shows for a reference place. A place without climate yet is queued. */
export async function forPlace(p: { id: string; kind: string; name: string; cc: string | null }) {
  const c = await climateOf(p.id);
  if (!c && p.kind !== "neighbourhood" && p.kind !== "place") await want(p.id);
  let community = null;
  if (p.cc && p.kind === "country") community = await crowd({ cc: p.cc });
  else if (p.cc && p.kind === "city") community = await crowd({ cc: p.cc, cities: [p.name] });
  else if (p.cc && p.kind === "region") {
    const cities = (await queryRows<{ name: string }>(db(), sql`select name from places where parent_id = ${p.id} and kind = 'city' limit 500`)).map((r) => r.name);
    community = await crowd({ cc: p.cc, cities });
  }
  return {
    place: { id: p.id, name: p.name, kind: p.kind },
    climate: c ? { ...c.n, retrieved_at: c.retrieved_at, source: ATTRIBUTION } : null,
    community: community && { explorers: community.explorers, share: community.share, peak: community.peak, min_explorers: MIN_EXPLORERS },
    best: best(c?.n ?? null, community),
    pending: !c,
    months: MONTHS,
  };
}

/** The best time near a point: the closest place with climate within `maxKm` (cities first). Queues the nearest city
 * when none has climate yet. */
export async function near(lat: number, lng: number, maxKm = 150) {
  const d = maxKm / 111, dl = maxKm / (111 * Math.max(0.1, Math.cos((lat * Math.PI) / 180)));
  const box = sql`p.lat between ${lat - d} and ${lat + d} and p.lng between ${lng - dl} and ${lng + dl}`;
  const rows = await queryRows<any>(db(), sql`select p.id, p.kind, p.name, p.cc, p.lat, p.lng from places p
    where ${box} and p.kind in ('city', 'region', 'country') and exists (select 1 from claims k where k.place_id = p.id and k.property = 'climate_normals' and k.superseded_at is null)
    limit 200`);
  const hit = rows.map((r) => ({ r, d: km(lat, lng, r.lat, r.lng) })).filter((x) => x.d <= maxKm).sort((a, b) => a.d - b.d)[0];
  if (hit) return { ...(await forPlace(hit.r)), km: Math.round(hit.d) };
  const city = (await queryRows<any>(db(), sql`select p.id, p.lat, p.lng from places p where ${box} and p.kind = 'city' order by p.population desc nulls last limit 50`))
    .map((r) => ({ r, d: km(lat, lng, r.lat, r.lng) })).filter((x) => x.d <= maxKm).sort((a, b) => a.d - b.d)[0];
  if (city) await want(city.r.id);
  return null;
}

// -------------------------------------------------------------------------------------------------- holidays
/** Public holidays in a country for a year (Nager.Date, MIT), stored as a claim on the country once fetched. */
export async function holidays(cc: string, year: number): Promise<{ date: string; name: string }[] | null> {
  const c = await queryOne<any>(db(), sql`select id from places where kind = 'country' and cc = ${cc} limit 1`);
  if (!c) return null;
  const have = await queryOne<any>(db(), sql`select value from claims where place_id = ${c.id} and property = 'public_holidays' and as_of = ${String(year)}
    and superseded_at is null limit 1`);
  if (have) return have.value;
  try {
    const rows = await fetchJson(`${setting("services.nager")}/PublicHolidays/${year}/${cc}`, 8_000);
    const list = (Array.isArray(rows) ? rows : []).filter((h: any) => h.global !== false).map((h: any) => ({ date: String(h.date), name: String(h.name ?? h.localName ?? "Holiday") }));
    await assertMany([{ placeId: c.id, property: "public_holidays", value: list, asOf: String(year), sourceId: "nager", sourceRef: `${year}/${cc}`, license: "MIT" }]);
    return list;
  } catch { return null; }
}

// -------------------------------------------------------------------------------------------- school holidays
type SchoolHoliday = { start: string; end: string; name: string; regions: string[] | null };
const schoolMemo = new Map<string, { at: number; v: SchoolHoliday[] }>();
/**
 * School holidays in a country for a year, from the OpenHolidays API. Its database is ODbL (share-alike), so by default
 * (level "live") it's fetched for a dated plan, credited and kept only in this server's memory for 12 hours; at "store"
 * it's kept as a claim on the country under the ODbL; at "link" it isn't fetched. Null when unknown or unavailable.
 */
export async function schoolHolidays(cc: string, year: number): Promise<SchoolHoliday[] | null> {
  const level = (await (await import("./sources.js")).levels()).openholidays;
  if (level === "link") return null;
  const key = `${cc}:${year}`, hit = schoolMemo.get(key);
  if (hit && Date.now() - hit.at < 12 * 3600_000) return hit.v;
  const country = level === "store" ? await queryOne<any>(db(), sql`select id from places where kind = 'country' and cc = ${cc} limit 1`) : null;
  if (country) {
    const have = await queryOne<any>(db(), sql`select value from claims where place_id = ${country.id} and property = 'school_holidays' and as_of = ${String(year)}
      and superseded_at is null limit 1`);
    if (have) return have.value;
  }
  try {
    const u = new URL(`${setting("services.openholidays")}/SchoolHolidays`);
    for (const [k, v] of Object.entries({ countryIsoCode: cc, languageIsoCode: "EN", validFrom: `${year}-01-01`, validTo: `${year}-12-31` })) u.searchParams.set(k, v);
    const rows = await fetchJson(u.toString(), 8_000);
    const list: SchoolHoliday[] = (Array.isArray(rows) ? rows : []).filter((h: any) => h.startDate && h.endDate).map((h: any) => ({
      start: String(h.startDate).slice(0, 10), end: String(h.endDate).slice(0, 10),
      name: String((h.name ?? []).find((n: any) => n.language === "EN")?.text ?? h.name?.[0]?.text ?? "School holidays"),
      regions: h.nationwide ? null : (h.subdivisions ?? []).map((s: any) => String(s.shortName ?? s.code)).slice(0, 20) }));
    schoolMemo.set(key, { at: Date.now(), v: list });
    if (schoolMemo.size > 500) schoolMemo.delete(schoolMemo.keys().next().value!);
    if (country) await assertMany([{ placeId: country.id, property: "school_holidays", value: list, asOf: String(year), sourceId: "openholidays",
      sourceRef: `${year}/${cc}`, license: "ODbL-1.0" }]);
    return list;
  } catch { return null; }
}
export const SCHOOL_ATTRIBUTION = { name: "OpenHolidays API", url: "https://www.openholidaysapi.org", license: "ODbL 1.0", text: "School holidays from the OpenHolidays API (ODbL)" };

// ---------------------------------------------------------------------------------- where people from a region go
const REGIONS = ["Europe", "USA", "Americas (ex-USA)", "Asia", "Middle East & Africa", "Oceania"] as const;
/**
 * Where explorers from one home region (or one country) go in a month: each approved member's home is the city they
 * check in at most (from their published city months); their checkins that month away from it count, as their own
 * share of the month so one heavy user doesn't dominate. A destination shows only when at least MIN_EXPLORERS people
 * from the group went, and the group itself needs that many people.
 */
export async function whereFrom(from: string, month: number) {
  const { regionOf, countryName: cn } = await import("../geo/taxonomy.js");
  if (!(month >= 0 && month <= 11)) throw Object.assign(new Error("Month is 0 (January) to 11 (December)."), { status: 400 });
  const isCc = /^[A-Z]{2}$/.test(from);
  if (!isCc && !(REGIONS as readonly string[]).includes(from)) throw Object.assign(new Error(`From is a country code or one of ${REGIONS.join(", ")}.`), { status: 400 });
  const approved = sql`${user.role} in ('admin', 'member') and coalesce(${user.banned}, false) = false`;
  const rows = await db().select({ userId: userCityMonths.userId, cc: userCityMonths.cc, city: userCityMonths.city, months: userCityMonths.months })
    .from(userCityMonths).innerJoin(user, eq(user.id, userCityMonths.userId)).where(approved);
  const by = new Map<string, typeof rows>();
  for (const r of rows) (by.get(r.userId) ?? by.set(r.userId, []).get(r.userId)!).push(r);
  const dest = new Map<string, { cc: string; city: string; explorers: number; weight: number }>();
  let group = 0;
  for (const rs of by.values()) {
    const home = rs.reduce((a, b) => (b.months.reduce((x, y) => x + y, 0) > a.months.reduce((x, y) => x + y, 0) ? b : a));
    if (isCc ? home.cc !== from : regionOf(home.cc) !== from) continue;
    group++;
    const away = rs.filter((r) => r !== home && r.months[month] > 0);
    const total = away.reduce((a, r) => a + r.months[month], 0);
    for (const r of away) {
      const k = `${r.cc}|${r.city}`, d = dest.get(k) ?? { cc: r.cc, city: r.city, explorers: 0, weight: 0 };
      d.explorers++; d.weight += r.months[month] / total; dest.set(k, d);
    }
  }
  const label = isCc ? cn(from) : from;
  if (group < MIN_EXPLORERS) return { from, label, month, explorers: group, min_explorers: MIN_EXPLORERS, places: [], too_few: true };
  const top = [...dest.values()].filter((d) => d.explorers >= MIN_EXPLORERS).sort((a, b) => b.explorers - a.explorers || b.weight - a.weight).slice(0, 20);
  const slugs = top.length ? await queryRows<{ name: string; cc: string; slug: string }>(db(), sql`select name, cc, slug from places where kind = 'city'
    and (cc, name) in (${sql.join(top.map((d) => sql`(${d.cc}, ${d.city})`), sql`, `)})`) : [];
  return { from, label, month, explorers: group, min_explorers: MIN_EXPLORERS, too_few: false,
    places: top.map((d) => ({ city: d.city, cc: d.cc, country: cn(d.cc), explorers: d.explorers, share: Math.round((100 * d.weight) / group) / 100,
      abroad: isCc ? d.cc !== from : regionOf(d.cc) !== from, slug: slugs.find((s) => s.cc === d.cc && s.name === d.city)?.slug ?? null })) };
}
export const HOME_REGIONS = REGIONS;
