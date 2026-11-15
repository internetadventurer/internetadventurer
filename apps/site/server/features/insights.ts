/** Overview statistics. Local time = UTC + the checkin's timeZoneOffset (minutes). Call inside withMember. */
import { SAVED_OR_LIKED } from "../fsq/lists.js";
import { sql } from "drizzle-orm";
import type { Tx } from "../db/client.js";
import { BEST_MIN_RATING, BEST_MIN_SIGNALS, MIN_RATING_SIGNALS, TOP_MIN_RATING } from "../env.js";
import { categoryGroup, countries, countryName, km, regionOf } from "../geo/taxonomy.js";

const LOCAL = "(to_timestamp(k.created_at + coalesce(k.tz_offset, 0) * 60) at time zone 'UTC')";
const UTC = (col: string) => `(to_timestamp(${col}) at time zone 'UTC')`;
const DAY = `to_char(${LOCAL}, 'YYYY-MM-DD')`;
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SAVED_LISTS = SAVED_OR_LIKED;
const BEST = `v.is_private = 0 and coalesce(v.closed, 0) = 0 and v.rating >= ${BEST_MIN_RATING}
  and v.rating_signals >= ${BEST_MIN_SIGNALS}`;

const q = async (tx: Tx, text: string, ...params: unknown[]) => {
  const parts = text.split("?");
  const chunks = parts.flatMap((p, i) => (i < params.length ? [sql.raw(p), sql`${sql.param(params[i])}`] : [sql.raw(p)]));
  return (await tx.execute(sql.join(chunks, sql``))).rows as any[];
};
const one = async (tx: Tx, text: string, ...params: unknown[]) => (await q(tx, text, ...params))[0];
const mostCommon = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (s: string, n: number) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d); };

export async function overview(tx: Tx): Promise<any> {
  const t = await one(tx, `select count(*) checkins, count(distinct k.venue_id) venues, count(distinct v.cc) countries,
      count(distinct v.cc || '|' || coalesce(v.state, '')) states, count(distinct v.cc || '|' || coalesce(v.city, '')) cities,
      min(k.created_at) first, max(k.created_at) last, count(distinct ${DAY}) days,
      count(distinct to_char(${UTC("k.created_at")}, 'YYYY')) years
    from checkins k left join venues v on v.id = k.venue_id`);
  const out: any = { totals: t ?? {} };
  if (!t?.checkins) return out;

  const days: string[] = (await q(tx, `select distinct ${DAY} d from checkins k order by d`)).map((r) => r.d);
  let best = 0, cur = 0, bestEnd: string | null = null, prev: string | null = null;
  for (const d of days) {
    cur = prev && addDays(prev, 1) === d ? cur + 1 : 1;
    if (cur > best) { best = cur; bestEnd = d; }
    prev = d;
  }
  const span = (Date.parse(days.at(-1)!) - Date.parse(days[0])) / 86400000 + 1;
  out.streak = { days: best, start: bestEnd ? addDays(bestEnd, -(best - 1)) : null, end: bestEnd };
  out.active_share = Math.round((1000 * days.length) / span) / 10;
  out.per_active_day = Math.round((10 * t.checkins) / days.length) / 10;

  out.busiest_day = await one(tx, `select ${DAY} d, count(*) n, count(distinct k.venue_id) venues from checkins k
    group by d order by n desc, d limit 1`);
  const where = await one(tx, `select v.city, v.cc, count(*) n from checkins k join venues v on v.id = k.venue_id
    where ${DAY} = ? group by v.cc, v.city order by n desc limit 1`, out.busiest_day.d);
  if (where) out.busiest_day.where = `${where.city ?? ""}, ${countryName(where.cc)}`;
  out.busiest_year = await one(tx, `select to_char(${UTC("created_at")}, 'YYYY') y, count(*) n from checkins group by y order by n desc, y limit 1`);
  out.busiest_month = await one(tx, `select to_char(${UTC("created_at")}, 'YYYY-MM') m, count(*) n from checkins group by m order by n desc, m limit 1`);

  out.dow = Array(7).fill(0);
  for (const r of await q(tx, `select extract(dow from ${LOCAL})::int d, count(*) n from checkins k group by d`)) out.dow[r.d] = r.n;
  out.hour = Array(24).fill(0);
  for (const r of await q(tx, `select extract(hour from ${LOCAL})::int h, count(*) n from checkins k group by h`)) out.hour[r.h] = r.n;
  out.peak_dow = DOW[out.dow.indexOf(Math.max(...out.dow))];
  out.peak_hour = out.hour.indexOf(Math.max(...out.hour));

  // firsts per year: new countries, new cities, new venues
  const years = new Map<string, any>();
  for (const r of await q(tx, `select to_char(${UTC("k.created_at")}, 'YYYY') y, count(*) n, count(distinct v.cc) countries
      from checkins k left join venues v on v.id = k.venue_id group by y`))
    years.set(r.y, { y: r.y, n: r.n, countries: r.countries, new_countries: 0, new_cities: 0, new_venues: 0 });
  for (const [key, expr] of [["new_countries", "v.cc"], ["new_cities", "v.cc || '|' || coalesce(v.city, '')"], ["new_venues", "k.venue_id"]]) {
    for (const r of await q(tx, `select to_char(${UTC("min(k.created_at)")}, 'YYYY') y from checkins k
        join venues v on v.id = k.venue_id where ${expr} is not null group by ${expr}`))
      if (years.has(r.y)) years.get(r.y)[key] += 1;
  }
  out.years = [...years.keys()].sort().map((y) => years.get(y));

  out.repeat = await one(tx, `select count(*) filter (where n = 1) once, count(*) filter (where n > 1) repeat,
    count(*) filter (where n >= 10) ten, count(*) filter (where n >= 100) hundred
    from (select venue_id, count(*) n from checkins group by venue_id) x`);
  out.new_place_share = Math.round((1000 * t.venues) / t.checkins) / 10;

  const top = (text: string, n = 50) => q(tx, `${text} limit ${n}`);
  out.top_venues = await top(`select v.id, v.name, v.city, v.cc, v.category, count(*) n, min(k.created_at) first,
    max(k.created_at) last from checkins k join venues v on v.id = k.venue_id where v.is_private = 0
    group by v.user_id, v.id order by n desc, v.id`);
  out.top_cities = await top(`select v.city, min(v.state) state, v.cc, count(*) n, count(distinct v.id) venues from checkins k
    join venues v on v.id = k.venue_id where v.city is not null group by v.cc, v.city order by n desc, v.city`);
  out.top_countries = await top(`select v.cc, count(*) n, count(distinct v.id) venues, count(distinct v.city) cities
    from checkins k join venues v on v.id = k.venue_id where v.cc is not null group by v.cc order by n desc, v.cc`);
  out.top_categories = await top(`select v.category, count(*) n, count(distinct v.id) venues from checkins k
    join venues v on v.id = k.venue_id where v.category is not null and v.is_private = 0 group by v.category order by n desc, v.category`);
  out.top_chains = await top(`select v.name, count(*) n, count(distinct v.id) locations, count(distinct v.cc) countries
    from checkins k join venues v on v.id = k.venue_id where v.is_private = 0 group by v.name
    having count(distinct v.id) >= 3 order by locations desc, n desc, v.name`);
  const groups = new Map<string, number>();
  for (const r of await q(tx, `select v.category, cat.top_name, count(*) n from checkins k join venues v on v.id = k.venue_id
      left join categories cat on cat.id = v.category_id where v.is_private = 0 group by v.category, cat.top_name`)) {
    const g = categoryGroup(r.category, r.top_name);
    groups.set(g, (groups.get(g) ?? 0) + r.n);
  }
  out.groups = mostCommon(groups);
  const regions = new Map<string, number>();
  for (const r of await q(tx, `select v.cc, count(*) n from checkins k join venues v on v.id = k.venue_id group by v.cc`)) {
    const g = regionOf(r.cc);
    regions.set(g, (regions.get(g) ?? 0) + r.n);
  }
  out.regions = mostCommon(regions);

  out.extremes = {};
  for (const [label, order] of [["Northernmost", "v.lat desc"], ["Southernmost", "v.lat asc"], ["Easternmost", "v.lng desc"],
                                ["Westernmost", "v.lng asc"]]) {
    const r = await one(tx, `select v.id, v.name, v.city, v.cc, v.lat, v.lng from venues v where v.is_private = 0
      and v.lat is not null and v.id in (select venue_id from checkins) order by ${order} limit 1`);
    if (r) out.extremes[label] = r;
  }
  out.saved = await one(tx, `select count(distinct li.venue_id) saved,
      count(distinct case when li.venue_id in (select venue_id from checkins) then li.venue_id end) visited
    from list_items li join venues v on v.id = li.venue_id where li.list_id in ${SAVED_LISTS} and v.is_private = 0`);
  out.best_unvisited = await top(`select v.id, v.name, v.city, v.cc, v.category, v.rating, v.rating_signals from venues v
    where v.is_private = 0 and v.rating >= ${TOP_MIN_RATING} and v.rating_signals > ${MIN_RATING_SIGNALS}
      and v.id in (select venue_id from list_items where list_id in ${SAVED_LISTS})
      and v.id not in (select venue_id from checkins) order by v.rating_signals desc, v.id`);
  out.with_photos = (await one(tx, `select count(*) n from checkins where (raw::jsonb #>> '{photos,count}')::int > 0`)).n;
  out.with_shout = (await one(tx, `select count(*) n from checkins where shout is not null and shout <> ''`)).n;
  for (const key of ["top_venues", "top_cities", "top_countries", "best_unvisited"]) for (const r of out[key]) r.country = countryName(r.cc);
  for (const r of out.top_countries) r.name = r.country;
  return out;
}

/** Data for the summary visualisations: calendar heatmap, punch card, cumulative discovery, distance, treemap. */
export async function graphs(tx: Tx): Promise<any> {
  const out: any = {};
  out.calendar = Object.fromEntries((await q(tx, `select ${DAY} d, count(*) n from checkins k group by d`)).map((r) => [r.d, r.n]));
  const punch = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const r of await q(tx, `select extract(dow from ${LOCAL})::int d, extract(hour from ${LOCAL})::int h, count(*) n
      from checkins k group by d, h`)) punch[r.d][r.h] = r.n;
  out.punchcard = punch;

  const firsts: Record<string, Map<string, number>> = { countries: new Map(), cities: new Map(), places: new Map() };
  for (const [key, expr] of [["countries", "v.cc"], ["cities", "v.cc || '|' || coalesce(v.city, '')"], ["places", "k.venue_id"]]) {
    for (const r of await q(tx, `select to_char(${UTC("min(k.created_at)")}, 'YYYY-MM') m from checkins k
        join venues v on v.id = k.venue_id where ${expr} is not null group by ${expr}`))
      firsts[key].set(r.m, (firsts[key].get(r.m) ?? 0) + 1);
  }
  const months = [...new Set(Object.values(firsts).flatMap((m) => [...m.keys()]))].sort();
  if (months.length) {
    let [y, m] = months[0].split("-").map(Number);
    const [y1, m1] = months.at(-1)!.split("-").map(Number);
    const allm: string[] = [];
    while (y < y1 || (y === y1 && m <= m1)) { allm.push(`${y}-${String(m).padStart(2, "0")}`); if (++m > 12) { y++; m = 1; } }
    const cum: Record<string, number[]> = {}, tot: Record<string, number> = {};
    for (const k of Object.keys(firsts)) { cum[k] = []; tot[k] = 0; }
    for (const mm of allm) for (const k of Object.keys(firsts)) { tot[k] += firsts[k].get(mm) ?? 0; cum[k].push(tot[k]); }
    out.cumulative = { months: allm, ...cum };
  }

  // distance travelled between consecutive checkins (great-circle), per year
  const perYear = new Map<number, number>();
  let longest: any = null, prev: any = null;
  for (const r of await q(tx, `select k.created_at t, v.lat, v.lng, v.name, v.city, v.cc from checkins k
      join venues v on v.id = k.venue_id where v.lat is not null order by k.created_at, k.id`)) {
    if (prev) {
      const d = km(prev.lat, prev.lng, r.lat, r.lng);
      const year = new Date(r.t * 1000).getUTCFullYear();
      perYear.set(year, (perYear.get(year) ?? 0) + d);
      if (!longest || d > longest.km) longest = { km: Math.round(d), from: `${prev.city || prev.name}, ${countryName(prev.cc)}`,
        to: `${r.city || r.name}, ${countryName(r.cc)}`, date: iso(new Date(r.t * 1000)) };
    }
    prev = r;
  }
  const total = [...perYear.values()].reduce((a, b) => a + b, 0);
  out.distance = { total_km: Math.round(total), earth_laps: Math.round((10 * total) / 40075) / 10,
    moon_trips: Math.round((100 * total) / 384400) / 100,
    per_year: [...perYear].sort((a, b) => a[0] - b[0]).map(([y, k]) => ({ y, km: Math.round(k) })), longest_hop: longest };

  // home = city with most checkins; furthest checked-in place from home
  const home = await one(tx, `select v.city, v.cc, avg(v.lat) lat, avg(v.lng) lng, count(*) n from checkins k
    join venues v on v.id = k.venue_id where v.city is not null and v.lat is not null group by v.cc, v.city order by n desc, v.city limit 1`);
  if (home) {
    let far: any = null;
    for (const r of await q(tx, `select v.id, v.name, v.city, v.cc, v.lat, v.lng from venues v where v.is_private = 0
        and v.lat is not null and v.id in (select venue_id from checkins)`)) {
      const d = km(home.lat, home.lng, r.lat, r.lng);
      if (!far || d > far.km) far = { km: Math.round(d), name: r.name, city: r.city, country: countryName(r.cc), id: r.id };
    }
    out.home = { city: home.city, country: countryName(home.cc), checkins: home.n, furthest: far };
  }
  out.treemap = (await q(tx, `select v.cc, count(*) n, count(distinct v.id) venues from checkins k join venues v
      on v.id = k.venue_id where v.cc is not null group by v.cc order by n desc, v.cc`))
    .map((r) => ({ cc: r.cc, name: countryName(r.cc), region: regionOf(r.cc), n: r.n, venues: r.venues }));
  return out;
}

const CONTINENTS: Record<string, string> = { AF: "Africa", AN: "Antarctica", AS: "Asia", EU: "Europe", NA: "North America",
  OC: "Oceania", SA: "South America" };

/** The landing page's four headline groups: reach, activity, bucket list, records & firsts. */
export async function headline(tx: Tx, stats: any, g: any): Promise<any> {
  const t = stats.totals ?? {};
  if (!t.checkins) return {};
  const meta = countries();
  const ccs = (await q(tx, `select distinct v.cc from checkins k join venues v on v.id = k.venue_id where v.cc is not null`)).map((r) => r.cc);
  const continents = [...new Set(ccs.map((cc) => CONTINENTS[meta[cc]?.continentcode ?? ""] ?? "").filter(Boolean))].sort();
  const been = await one(tx, `select count(distinct va.cc || '|' || va.region) regions,
      count(distinct va.cc || '|' || va.region || '|' || va.province) provinces
    from venue_areas va where va.venue_id in (select venue_id from checkins)`);
  const totals: Record<string, number> = {};
  for (const lvl of ["region", "province"])
    totals[lvl] = (await one(tx, `select count(*) n from areas where level = ? and cc = any(?)`, lvl, ccs)).n;
  const dist = g.distance ?? {};
  const reach = { countries: t.countries, countries_world: Object.keys(meta).length, continents,
    regions: been.regions || t.states, provinces: been.provinces, cities: t.cities, km: dist.total_km,
    earth_laps: dist.earth_laps, moon_trips: dist.moon_trips };
  const activity = { checkins: t.checkins, places: t.venues, years: t.years, days: t.days, first: t.first, last: t.last,
    streak: stats.streak, per_active_day: stats.per_active_day, busiest_day: stats.busiest_day,
    busiest_year: stats.busiest_year, new_place_share: stats.new_place_share };
  const b = await one(tx, `select count(*) total, count(*) filter (where v.id in (select venue_id from checkins)) seen
    from venues v where ${BEST}`);
  const saved = stats.saved ?? {};
  const nxt = (await q(tx, `with been as (select distinct va.cc, va.region from venue_areas va join checkins k on k.venue_id = va.venue_id)
    select va.cc, va.region, count(*) best, max(v.rating) top_rating,
      (select v2.name from venue_areas va2 join venues v2 on v2.id = va2.venue_id
        where va2.cc = va.cc and va2.region = va.region and v2.is_private = 0 order by v2.score desc nulls last limit 1) top_place
    from venue_areas va join venues v on v.id = va.venue_id
    where ${BEST} and va.region is not null and va.cc in (select cc from been)
      and (va.cc, va.region) not in (select cc, region from been where region is not null)
    group by va.cc, va.region order by best desc, va.region limit 5`)).map((r) => ({ ...r, country: countryName(r.cc) }));
  const bucket = { best_total: b.total ?? 0, best_seen: b.seen ?? 0,
    best_pct: b.total ? Math.round((1000 * (b.seen ?? 0)) / b.total) / 10 : 0,
    saved: saved.saved ?? 0, saved_left: (saved.saved ?? 0) - (saved.visited ?? 0),
    regions_left: Math.max(0, totals.region - (been.regions ?? 0)), regions_total: totals.region,
    provinces_left: Math.max(0, totals.province - (been.provinces ?? 0)), provinces_total: totals.province, next_regions: nxt };
  const first = await one(tx, `select k.created_at t, v.name, v.city, v.cc from checkins k left join venues v on v.id = k.venue_id
    order by k.created_at limit 1`);
  const top = (stats.top_venues ?? [])[0];
  const records = { home: g.home ?? null, furthest: g.home?.furthest ?? null, longest_hop: dist.longest_hop ?? null,
    extremes: stats.extremes, most_visited: top ? { name: top.name, city: top.city, country: top.country, n: top.n } : null,
    first: first ? { t: first.t, name: first.name, city: first.city, country: countryName(first.cc) } : null };
  return { reach, activity, bucket, records };
}

/** One row per country you have anything in: what the 3D globe shades (ISO numeric ids match world-atlas). */
export async function globe(tx: Tx): Promise<any[]> {
  const meta = countries();
  const rows = await q(tx, `with vis as materialized (select venue_id, count(*) n, min(created_at) first from checkins group by venue_id),
       sav as materialized (select distinct venue_id from list_items where list_id in ${SAVED_LISTS})
    select v.cc, coalesce(sum(vis.n), 0) checkins, count(vis.venue_id) places, min(vis.first) first,
      count(*) filter (where ${BEST}) best_total, count(*) filter (where vis.venue_id is not null and ${BEST}) best_seen,
      count(*) filter (where sav.venue_id is not null and vis.venue_id is null) saved_left
    from venues v left join vis on vis.venue_id = v.id left join sav on sav.venue_id = v.id
    where v.cc is not null and v.is_private = 0 group by v.cc`);
  return rows.map((r) => {
    const m = meta[r.cc] ?? {};
    return { ...r, name: countryName(r.cc), iso_n3: m.isonumeric ? String(m.isonumeric).padStart(3, "0") : null,
      continent: CONTINENTS[m.continentcode ?? ""] ?? "" };
  });
}

