/**
 * This weekend, for you (docs/specs/trips.md): the best places to go this coming weekend from your home (or a city you
 * pick), within a short trip, a drive or a short flight. Ranked by:
 *   - what you'd like: the kinds of places you check in at most (your taste), your saved places;
 *   - your gaps: wonders and parks you haven't ticked off, famous streets and neighbourhoods you haven't walked;
 *   - what the community loves nearby (only places at least MIN_MEMBERS explorers chose);
 *   - members like you: explorers with a public profile whose favourites look like your check-ins (at least MIN_LIKE of
 *     them, and a place only when MIN_MEMBERS of them chose it; nobody is ever named or counted below those minimums);
 *   - the weekend's weather (Open-Meteo, fetched live, never stored) or, without a forecast, the month's climate normals
 *     (seasons.ts) and failing those the season;
 *   - public holidays (Nager.Date, through seasons.ts) that make a long weekend, and crowds: on a holiday weekend or in
 *     the month the community crowds in, the most famous places weigh a little less and say why;
 *   - distance.
 * Every suggestion says why. A thin history (under THIN check-ins) leans on community favourites and open data, and with
 * no home we ask once for a city.
 */
import { sql } from "drizzle-orm";
import { db, queryOne, queryRows, type Tx } from "../db/client.js";
import { kvGet } from "../db/kv.js";
import { setting } from "../config.js";
import { USER_AGENT } from "../env.js";
import { SAVED_LIST, SAVED_OR_LIKED } from "../fsq/lists.js";
import { km } from "../geo/taxonomy.js";
import { COLLECTIONS, type visits as visitsFn } from "./collections.js";
import { boxAround, GROUPS, gridOf, MIN_MEMBERS, myVenues, RADIUS, votesIn } from "./discover.js";
import { discoveryOn } from "./switches.js";
import * as seasons from "./seasons.js";
import * as trips from "./trips.js";
import { WD_SET } from "./wdsets.js";

const THIN = 20;
/** Members like you: how many similar explorers must stand behind the idea, how alike tastes must be (cosine), and how
 * many favourites an explorer needs before their tastes are read at all. */
const MIN_LIKE = 3;
const LIKE = 0.8, MIN_FAVOURITES = 8;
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
function comingWeekend(today = new Date()) {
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

type Candidate = { key: string; name: string; source: "saved" | "community" | "like_you" | "reference" | "collection"; taste: string | null; lat: number; lng: number;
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
  const of = (p: any, from: "chosen" | "saved") => ({ name: p.name as string, slug: p.slug as string, lat: p.lat as number, lng: p.lng as number, cc: (p.cc ?? null) as string | null, from });
  if (city) { const p = await pick(city); if (p) return of(p, "chosen"); }
  const saved = await kvGet<string>(tx, "weekend_origin");
  if (saved) { const p = await pick(saved); if (p) return of(p, "saved"); }
  const home = ((await trips.cached(tx)).homes ?? []).at(-1) as any;
  return home?.lat != null ? { name: String(home.name), slug: null, lat: Number(home.lat), lng: Number(home.lng), cc: (home.cc ?? null) as string | null, from: "home" as const } : null;
}

/** Members like you: public explorers whose published favourites, read as tastes, look like your check-ins. Returns
 * only aggregates: how many of them there are (at least MIN_LIKE) and the places in the box at least MIN_MEMBERS of them
 * chose, never who. */
async function likeYou(uid: string, mine: Record<string, { share: number }>, box: { s: number; n: number; w: number; e: number }) {
  const keys = TASTES.map((t) => t.key as string), me = keys.map((k) => mine[k]?.share ?? 0);
  if (!me.some((x) => x > 0)) return null;
  const rows = await queryRows<{ user_id: string; category: string | null; n: number }>(db(), sql`select cv.user_id, cv.category, count(*)::int n
    from community_votes cv join "user" u on u.id = cv.user_id
    where u.is_public = true and u.role in ('admin', 'member') and coalesce(u.banned, false) = false and cv.user_id <> ${uid} group by 1, 2`);
  const vec = new Map<string, number[]>();
  for (const r of rows) { const i = keys.indexOf(tasteOf(r.category) ?? ""); if (i < 0) continue; (vec.get(r.user_id) ?? vec.set(r.user_id, keys.map(() => 0)).get(r.user_id)!)[i] += r.n; }
  const norm = (v: number[]) => Math.sqrt(v.reduce((a, x) => a + x * x, 0));
  const similar = [...vec].filter(([, v]) => v.reduce((a, x) => a + x, 0) >= MIN_FAVOURITES
    && v.reduce((a, x, i) => a + x * me[i], 0) / (norm(v) * norm(me) || 1) >= LIKE).map(([id]) => id);
  if (similar.length < MIN_LIKE) return null;
  const places = await queryRows<{ id: string; name: string; category: string | null; lat: number; lng: number; members: number }>(db(), sql`select cv.venue_id id,
      max(cv.name) name, max(cv.category) category, avg(cv.lat) lat, avg(cv.lng) lng, count(distinct cv.user_id)::int members
    from community_votes cv where cv.user_id in (${sql.join(similar.map((x) => sql`${x}`), sql`, `)}) and cv.lat between ${box.s} and ${box.n} and cv.lng between ${box.w} and ${box.e}
    group by cv.venue_id having count(distinct cv.user_id) >= ${MIN_MEMBERS}`);
  return { explorers: similar.length, places };
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const within = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]).catch(() => null);
/** The weekend's season where it starts: this month's climate normals (and whether it's one of the best months), the
 * public holidays from Friday to Monday (a long weekend), and whether the community crowds in this month. All from
 * stored data; a country's holidays are fetched once (a few seconds at most) and then kept. */
async function seasonOf(origin: { lat: number; lng: number; cc: string | null }, w: { saturday: string; sunday: string }) {
  const m = Number(w.saturday.slice(5, 7)) - 1;
  const here = await within(seasons.near(origin.lat, origin.lng), 4_000);
  const month = here?.climate?.months?.[m] ?? null;
  const days = [-1, 0, 1, 2].map((k) => new Date(Date.parse(`${w.saturday}T12:00:00Z`) + k * 86400_000).toISOString().slice(0, 10));
  let cc = origin.cc;
  if (!cc) cc = (await queryOne<{ cc: string }>(db(), sql`select cc from places where kind = 'city' and cc is not null and lat between ${origin.lat - 1} and ${origin.lat + 1}
    and lng between ${origin.lng - 1.5} and ${origin.lng + 1.5} order by abs(lat - ${origin.lat}) + abs(lng - ${origin.lng}) limit 1`))?.cc ?? null;
  const years = [...new Set(days.map((d) => Number(d.slice(0, 4))))];
  const lists = cc ? await Promise.all(years.map((y) => within(seasons.holidays(cc!, y), 3_000))) : [];
  const holidays = lists.flatMap((l) => l ?? []).filter((h) => days.includes(h.date))
    .map((h) => ({ ...h, day: DAY_NAMES[new Date(`${h.date}T12:00:00Z`).getUTCDay()] }));
  const peak = here?.community?.peak?.includes(m) ?? false;
  return { month: MONTH_NAMES[m], at: here?.place?.name ?? null,
    climate: month ? { tmax: month.tmax, tmin: month.tmin, rain_days: month.rain_days, sun_h: month.sun_h, source: "Open-Meteo climate normals (CC BY 4.0)" } : null,
    good: Boolean(here?.best?.months?.includes(m)), avoid: Boolean(here?.best?.avoid?.months?.includes(m)), best: here?.best?.text ?? null,
    holidays, long_weekend: holidays.some((h) => h.day === "Friday" || h.day === "Monday"), holiday: holidays.length > 0,
    crowds: here?.community ? { peak, explorers: here.community.explorers } : null, country: cc };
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

  // 2b. members like you: what explorers with tastes like yours love nearby (aggregates only)
  const like = thin ? null : await likeYou(uid, share, box);
  for (const v of like?.places ?? []) {
    if (beenIds.has(v.id) || !inReach(v.lat, v.lng)) continue;
    out.push({ key: `v:${v.id}`, name: v.name, source: "like_you", taste: tasteOf(v.category), category: v.category, lat: v.lat, lng: v.lng, venue_id: v.id,
      base: 2.5 + Math.min(6, v.members), why: [`Loved by ${plural(v.members, "explorer")} with tastes like yours`] });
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
  const sea = await seasonOf(origin, weekend);
  // without a forecast, the month's climate normals where we have them; the hemisphere's season otherwise
  const clim = !days && sea.climate ? sea.climate : null;
  const wetMonth = Boolean(clim && (clim.rain_days >= 12 || sea.avoid)), fineMonth = Boolean(clim && sea.good && !wetMonth);
  const climateWhy = (o: boolean) => fineMonth && o ? `${sea.month} is one of the best months here: highs around ${Math.round(clim!.tmax)} °C`
    : wetMonth && !o ? `${sea.month} is often wet here (about ${Math.round(clim!.rain_days)} rainy days): a good one to do indoors` : null;
  const weatherWhy = (o: boolean) => rainy ? (o ? null : `Rain is likely on ${wet.map((d) => dayName(d.date)).join(" and ")} (${wet[0].rain_pct}%): an indoor pick`)
    : sunny ? (o ? `Dry and ${Math.round(fine[0].max_c ?? 0)}° on ${dayName(fine[0].date)}` : null)
    : clim ? climateWhy(o)
    : !days && when === "summer" && o ? "It's summer: a good time to be outside" : !days && when === "winter" && !o ? "It's winter: a good one to do indoors" : null;
  const weatherX = (o: boolean) => rainy ? (o ? 0.75 : 1.3) : sunny ? (o ? 1.2 : 1) : clim ? ((fineMonth && o) || (wetMonth && !o) ? 1.15 : wetMonth && o ? 0.9 : 1)
    : !days && ((when === "summer" && o) || (when === "winter" && !o)) ? 1.1 : 1;
  // crowds: a holiday weekend, or the month the community crowds in, weighs the most famous places a little less
  const busy = sea.holiday ? `${sea.holidays[0].name} (${sea.holidays[0].day}): expect crowds at the famous spots` : sea.crowds?.peak ? `${sea.month} is when explorers crowd in here` : null;
  const FAMOUS = 6;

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
    const crowded = Boolean(busy) && (c.source === "reference" || c.source === "collection") && c.base >= FAMOUS;
    if (crowded) why.push(`Popular: ${busy}`);
    const score = c.base * (1 / (1 + d / HALF[reach])) * (1 + (t ? 1.5 * t.share : 0)) * weatherX(o) * (crowded ? 0.85 : 1);
    return { id: c.key, name: c.name, source: c.source, taste: c.taste, category: c.category ?? null, slug: c.slug ?? null, venue_id: c.venue_id ?? null,
      lat: c.lat, lng: c.lng, distance_km: Math.round(d * 10) / 10, travel: travel(d), score: Math.round(score * 100) / 100, why };
  }).sort((a, b) => b.score - a.score || a.distance_km - b.distance_km).slice(0, 24);
  return { origin, ask: false, weekend, reach, radius_km: R, thin, checkins: total, season: when,
    weather: days ? { days, rainy, sunny, source: "Open-Meteo (forecast, not stored)" } : null,
    seasons: sea, like_you: like ? { explorers: like.explorers, places: like.places.length, min_explorers: MIN_LIKE } : null,
    tastes: Object.entries(share).filter(([, t]) => t.share >= 0.15).sort((a, b) => b[1].share - a[1].share).map(([k, t]) => ({ key: k, label: label(k), checkins: t.n })),
    suggestions };
}
