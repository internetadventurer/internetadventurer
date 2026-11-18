/**
 * This weekend, for you (docs/specs/trips.md): the best places to go this coming weekend from your home (or a city you
 * pick), within a short trip, a drive or a short flight. Ranked by:
 *   - what you'd like: the kinds of places you check in at most (your taste), your saved places;
 *   - your gaps: wonders and parks you haven't ticked off, famous streets and neighbourhoods you haven't walked;
 *   - what the community loves nearby (only places at least MIN_MEMBERS explorers chose);
 *   - the weekend's weather (Open-Meteo, fetched live, never stored) or, without a forecast, the season;
 *   - distance.
 * Every suggestion says why. A thin history (under THIN check-ins) leans on community favourites and open data, and with
 * no home we ask once for a city.
 */
import { sql } from "drizzle-orm";
import { queryOne, queryRows, type Tx } from "../db/client.js";
import { kvGet } from "../db/kv.js";
import { setting } from "../config.js";
import { USER_AGENT } from "../env.js";
import { SAVED_LIST, SAVED_OR_LIKED } from "../fsq/lists.js";
import { km } from "../geo/taxonomy.js";
import { COLLECTIONS, type visits as visitsFn } from "./collections.js";
import { boxAround, GROUPS, gridOf, MIN_MEMBERS, myVenues, RADIUS, votesIn } from "./discover.js";
import { discoveryOn } from "./switches.js";
import * as trips from "./trips.js";
import { WD_SET } from "./wdsets.js";

const THIN = 20;
export const REACH = { near: 80, drive: 300, flight: 1500 } as const;
export type Reach = keyof typeof REACH;
/** How fast a suggestion's worth falls with distance, per reach (km at which it halves). */
const HALF: Record<Reach, number> = { near: 20, drive: 80, flight: 400 };

/** The kinds of places a weekend is made of; indoor ones win on a rainy weekend, outdoor ones on a fine one. */
const TASTES = [
  { key: "culture", label: "museums and culture", re: /museum|gallery|theat|opera|concert|library|cultural|historic site|performing|university|stadium|place of worship/i, outdoor: false },
  { key: "outdoors", label: "parks and the outdoors", re: /park|garden|trail|beach|lake|mountain|nature|forest|scenic|lookout|hiking/i, outdoor: true },
  { key: "strolls", label: "neighbourhoods and famous streets", re: /neighbo|district|street|avenue|boulevard|promenade|plaza|square|pedestrian/i, outdoor: true },
  { key: "sights", label: "landmarks", re: /monument|castle|palace|tower|bridge|lighthouse|church|cathedral|temple|landmark|archaeolog|fort|skyscraper|fountain|attraction/i, outdoor: true },
  { key: "food", label: "restaurants and cafés", re: /restaurant|bistro|trattoria|sushi|tapas|pizza|steak|ramen|diner|food|bakery|caf[eé]|coffee/i, outdoor: false },
  { key: "drinks", label: "bars", re: /\bbar\b|pub|brewery|wine|cocktail|beer/i, outdoor: false },
] as const;
const tasteOf = (text?: string | null) => TASTES.find((t) => t.re.test(String(text ?? "")))?.key ?? null;
const label = (key: string | null) => TASTES.find((t) => t.key === key)?.label ?? "places";
const outdoor = (key: string | null) => Boolean(TASTES.find((t) => t.key === key)?.outdoor);

/** The coming weekend: Saturday and Sunday from Monday to Saturday; on a Sunday, the next one. */
export function comingWeekend(today = new Date()) {
  const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const day = d.getUTCDay();
  const toSat = day === 6 ? 0 : day === 0 ? 6 : 6 - day;
  const sat = new Date(d.getTime() + toSat * 86400_000), sun = new Date(sat.getTime() + 86400_000);
  return { saturday: sat.toISOString().slice(0, 10), sunday: sun.toISOString().slice(0, 10) };
}
function season(lat: number, date: string) {
  const m = Number(date.slice(5, 7)), north = lat >= 0;
  const s = [12, 1, 2].includes(m) ? "winter" : [3, 4, 5].includes(m) ? "spring" : [6, 7, 8].includes(m) ? "summer" : "autumn";
  return north ? s : ({ winter: "summer", spring: "autumn", summer: "winter", autumn: "spring" } as const)[s];
}

/** The weekend forecast where you start from: live from Open-Meteo, a few seconds at most, nothing stored. */
async function forecast(lat: number, lng: number, w: { saturday: string; sunday: string }) {
  try {
    const u = new URL(setting<string>("services.open_meteo"));
    Object.entries({ latitude: lat.toFixed(3), longitude: lng.toFixed(3), daily: "precipitation_probability_max,temperature_2m_max", timezone: "auto",
      start_date: w.saturday, end_date: w.sunday }).forEach(([k, v]) => u.searchParams.set(k, v));
    const r = await fetch(u, { signal: AbortSignal.timeout(3_000), headers: { "User-Agent": USER_AGENT, Accept: "application/json" } });
    if (!r.ok) return null;
    const d = (await r.json() as any)?.daily;
    if (!Array.isArray(d?.time)) return null;
    return d.time.map((t: string, i: number) => ({ date: t, rain_pct: d.precipitation_probability_max?.[i] ?? null, max_c: d.temperature_2m_max?.[i] ?? null })) as { date: string; rain_pct: number | null; max_c: number | null }[];
  } catch { return null; }
}

type Candidate = { key: string; name: string; source: "saved" | "community" | "reference" | "collection"; taste: string | null; lat: number; lng: number;
  base: number; why: string[]; category?: string | null; slug?: string | null; venue_id?: string | null };

const fold = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
function travel(d: number) {
  if (d > 600) return "a short flight";
  if (d < 2) return "in town";
  const h = d / 70 + (d > 40 ? 0.25 : 0), mins = Math.max(5, Math.round((h * 60) / 5) * 5);
  return mins < 60 ? `about ${mins} min by car` : `about ${Math.floor(mins / 60)} h${mins % 60 ? ` ${mins % 60}` : ""} by car`;
}
function collectionWeight(key: string) {
  const set = WD_SET.get(key);
  if (set) return set.section === "tastes" ? 0 : set.weight ?? 1;
  return ({ top50: 5, wonders: 4, nature_regions: 3, us_national_parks: 2.5, monuments: 2, art_museums: 1.5, gardens: 1.2, unesco: 1.5, world_national_parks: 1.5, us_state_parks: 0.5 } as Record<string, number>)[key] ?? 1;
}
const collectionTitle = (key: string) => COLLECTIONS.find((c) => c.key === key)?.title ?? WD_SET.get(key)?.title ?? key;

/** Where the weekend starts: a city you chose now, the one you saved, or your home. */
async function originOf(tx: Tx, city: string | null) {
  const pick = async (slug: string) => {
    const tail = slug.match(/-(q\d+)$/i)?.[1]?.toUpperCase();
    return queryOne<any>(tx, sql`select id, name, slug, lat, lng, cc from places where (slug = ${slug} or id = ${slug} or id = ${tail ?? ""}) and lat is not null limit 1`);
  };
  if (city) { const p = await pick(city); if (p) return { name: p.name as string, slug: p.slug as string, lat: p.lat as number, lng: p.lng as number, from: "chosen" as const }; }
  const saved = await kvGet<string>(tx, "weekend_origin");
  if (saved) { const p = await pick(saved); if (p) return { name: p.name as string, slug: p.slug as string, lat: p.lat as number, lng: p.lng as number, from: "saved" as const }; }
  const home = ((await trips.cached(tx)).homes ?? []).at(-1) as any;
  return home?.lat != null ? { name: String(home.name), slug: null, lat: Number(home.lat), lng: Number(home.lng), from: "home" as const } : null;
}

export async function suggest(tx: Tx, uid: string, visits: Awaited<ReturnType<typeof visitsFn>>, opts: { city?: string | null; reach?: Reach; today?: Date } = {}) {
  const reach: Reach = opts.reach && opts.reach in REACH ? opts.reach : "drive";
  const weekend = comingWeekend(opts.today);
  const origin = await originOf(tx, opts.city ?? null);
  if (!origin) return { origin: null, ask: true, weekend, reach, suggestions: [] };
  const R = REACH[reach], box = boxAround(origin.lat, origin.lng, R);
  const inReach = (lat: number, lng: number) => km(origin.lat, origin.lng, lat, lng) <= R;

  // your history: what you go back to, and everywhere you've been (so suggestions are new to you)
  const mine = await myVenues(tx);
  const been = gridOf(mine), beenIds = new Set(mine.map((v) => v.id));
  const cats = await queryRows<{ category: string | null; n: number }>(tx, sql`select v.category, count(*)::int n from checkins k join venues v on v.id = k.venue_id group by v.category`);
  const total = cats.reduce((a, c) => a + c.n, 0), thin = total < THIN;
  const share: Record<string, { n: number; share: number }> = {};
  for (const c of cats) { const t = tasteOf(c.category); if (t) { share[t] ??= { n: 0, share: 0 }; share[t].n += c.n; } }
  for (const t of Object.values(share)) t.share = total ? t.n / total : 0;

  const out: Candidate[] = [];
  // 1. your saved places you haven't been to
  const saved = await queryRows<any>(tx, sql`select v.id, v.name, v.category, v.lat, v.lng, v.score, bool_or(li.list_id = ${SAVED_LIST}) saved
    from venues v join list_items li on li.venue_id = v.id
    where v.lat between ${box.s} and ${box.n} and v.lng between ${box.w} and ${box.e} and v.is_private = 0 and coalesce(v.closed, 0) = 0
      and (li.list_id in ${sql.raw(SAVED_OR_LIKED)} or li.list_id in (select id from lists where kind = 'discovered' and ${discoveryOn()}))
      and v.id not in (select venue_id from checkins where venue_id is not null)
    group by v.id, v.name, v.category, v.lat, v.lng, v.score`);
  for (const v of saved) if (inReach(v.lat, v.lng)) out.push({ key: `v:${v.id}`, name: v.name, source: "saved", taste: tasteOf(v.category), category: v.category, lat: v.lat, lng: v.lng,
    venue_id: v.id, base: 3 + Math.min(3, (v.score ?? 0) / 2), why: [v.saved ? "On your saved list" : "One of your likes and discoveries you haven't visited"] });

  // 2. what the community loves nearby (enough explorers, not counting you)
  for (const v of await votesIn(box)) {
    const others = v.user_ids.filter((x) => x !== uid).length;
    if (others < MIN_MEMBERS || beenIds.has(v.id) || !inReach(v.lat, v.lng)) continue;
    out.push({ key: `v:${v.id}`, name: v.name, source: "community", taste: tasteOf(v.category), category: v.category, lat: v.lat, lng: v.lng, venue_id: v.id,
      base: 2 + Math.min(6, others), why: [`A favourite of ${plural(others, "explorer")}`] });
  }

  // 3. the place reference: notable places, famous streets and neighbourhoods you haven't been to
  const refs = await queryRows<any>(tx, sql`select p.id, p.name, p.slug, p.kind, p.lat, p.lng,
      max(c.value #>> '{}') filter (where c.property = 'type') type, max((c.value #>> '{}')::float8) filter (where c.property = 'notability') notability,
      max(c.value #>> '{}') filter (where c.property = 'heritage') heritage, max(c.value::text) filter (where c.property = 'michelin_stars') michelin
    from places p left join claims c on c.place_id = p.id and c.superseded_at is null and c.status = 'live' and c.property in ('type', 'notability', 'heritage', 'michelin_stars')
    where p.kind in ('place', 'street', 'neighbourhood') and p.lat between ${box.s} and ${box.n} and p.lng between ${box.w} and ${box.e}
    group by p.id`);
  for (const p of refs) {
    if (!inReach(p.lat, p.lng) || been(p.lat, p.lng, RADIUS[p.kind] ?? 0.2).length) continue;
    const m = p.michelin ? JSON.parse(p.michelin) : null;
    const why: string[] = [];
    if (m) why.push(m.stars ? `${m.stars} Michelin star${m.stars === 1 ? "" : "s"}${m.year ? ` (${m.year})` : ""}` : `Michelin-starred${m.year ? ` (${m.year})` : ""}`);
    if (p.kind === "street") why.push("A famous street you haven't walked yet");
    if (p.kind === "neighbourhood") why.push("A neighbourhood you haven't explored yet");
    if (p.notability) why.push(`Written about in ${plural(p.notability, "Wikipedia")}`);
    if (p.heritage) why.push(p.heritage);
    const group = GROUPS.find((g) => g.types.includes(p.type))?.key;
    const taste = p.kind === "street" || p.kind === "neighbourhood" ? "strolls" : m ? "food" : tasteOf(p.type) ?? (group === "nature" ? "outdoors" : group === "landmarks" ? "sights" : null);
    out.push({ key: `p:${p.id}`, name: p.name, source: "reference", taste, category: p.type ?? p.kind, lat: p.lat, lng: p.lng, slug: p.slug,
      base: 1 + Math.log2(1 + (p.notability ?? 0)) + (m ? 1.5 * (m.stars ?? 1) : 0) + (p.heritage ? 1 : 0), why });
  }

  // 4. your gaps: wonders and parks still to tick off
  for (const s of visits.sites as any[]) {
    if (visits.visits.get(s.collection)?.has(s.id) || s.lat == null || !inReach(s.lat, s.lng)) continue;
    const w = collectionWeight(s.collection);
    if (w <= 0) continue;
    out.push({ key: `s:${s.collection}:${s.id}`, name: s.name, source: "collection", taste: /park|nature|garden/i.test(s.collection) ? "outdoors" : "sights", lat: s.lat, lng: s.lng,
      base: 1.5 * w, why: [`Still to tick off: ${collectionTitle(s.collection)}`] });
  }

  // the weekend's weather (or the season)
  const days = await forecast(origin.lat, origin.lng, weekend);
  const wet = days ? days.filter((d) => (d.rain_pct ?? 0) >= 60) : [];
  const fine = days ? days.filter((d) => (d.rain_pct ?? 100) < 30 && (d.max_c ?? 0) >= 15) : [];
  const dayName = (date: string) => (date === weekend.saturday ? "Saturday" : "Sunday");
  const rainy = days ? wet.length > 0 : false, sunny = days ? fine.length > 0 && !rainy : false;
  const when = season(origin.lat, weekend.saturday);
  const weatherWhy = (o: boolean) => rainy ? (o ? null : `Rain is likely on ${wet.map((d) => dayName(d.date)).join(" and ")} (${wet[0].rain_pct}%): an indoor pick`)
    : sunny ? (o ? `Dry and ${Math.round(fine[0].max_c ?? 0)}° on ${dayName(fine[0].date)}` : null)
    : !days && when === "summer" && o ? "It's summer: a good time to be outside" : !days && when === "winter" && !o ? "It's winter: a good one to do indoors" : null;
  const weatherX = (o: boolean) => rainy ? (o ? 0.75 : 1.3) : sunny ? (o ? 1.2 : 1) : !days && ((when === "summer" && o) || (when === "winter" && !o)) ? 1.1 : 1;

  // merge the same place from several sources (same name, or within 100 m), then rank
  const merged: Candidate[] = [];
  for (const c of out.sort((a, b) => b.base - a.base)) {
    const twin = merged.find((m) => fold(m.name) === fold(c.name) && km(m.lat, m.lng, c.lat, c.lng) < 2 || km(m.lat, m.lng, c.lat, c.lng) < 0.1);
    if (twin) { twin.base += 0.5 * c.base; twin.why.push(...c.why.filter((w) => !twin.why.includes(w))); twin.slug ??= c.slug; twin.venue_id ??= c.venue_id; }
    else merged.push({ ...c, why: [...c.why] });
  }
  const suggestions = merged.map((c) => {
    const d = km(origin.lat, origin.lng, c.lat, c.lng), o = outdoor(c.taste);
    const t = !thin && c.taste ? share[c.taste] : undefined;
    const why = [...c.why];
    if (t && t.share >= 0.15) why.push(`You often go to ${label(c.taste)} (${plural(t.n, "check-in")})`);
    const ww = weatherWhy(o);
    if (ww) why.push(ww);
    const score = c.base * (1 / (1 + d / HALF[reach])) * (1 + (t ? 1.5 * t.share : 0)) * weatherX(o);
    return { id: c.key, name: c.name, source: c.source, taste: c.taste, category: c.category ?? null, slug: c.slug ?? null, venue_id: c.venue_id ?? null,
      lat: c.lat, lng: c.lng, distance_km: Math.round(d * 10) / 10, travel: travel(d), score: Math.round(score * 100) / 100, why };
  }).sort((a, b) => b.score - a.score || a.distance_km - b.distance_km).slice(0, 24);
  return { origin, ask: false, weekend, reach, radius_km: R, thin, checkins: total, season: when,
    weather: days ? { days, rainy, sunny, source: "Open-Meteo (forecast, not stored)" } : null,
    tastes: Object.entries(share).filter(([, t]) => t.share >= 0.15).sort((a, b) => b[1].share - a[1].share).map(([k, t]) => ({ key: k, label: label(k), checkins: t.n })),
    suggestions };
}
