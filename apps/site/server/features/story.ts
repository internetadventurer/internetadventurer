/**
 * "Your story": the places and cities you keep coming back to, at home and away, how they changed as you moved,
 * and how they compare with the community. Everything is computed from the member's own rows in one pass over
 * their checkins (assigned to home eras and trips from the trips model), then cached per data version.
 */
import { sql } from "drizzle-orm";
import { db, queryRows, type Tx } from "../db/client.js";
import { kvGet } from "../db/kv.js";
import { userCities, userCountries, userStats, user } from "../db/schema.js";
import { LIKED_LIST } from "../fsq/lists.js";
import { countryName } from "../geo/taxonomy.js";
import * as trips from "./trips.js";

const HOME_KM = 40;            // a place within this distance of the home of its era counts as "at home"
const ERA_MIN_DAYS = 35;       // a stay shorter than ~5 weeks is a stint, folded into the era around it
/** Places you pass through rather than choose (airports, stations, bridges, roads): kept in stats, left out of lists. */
const TRANSIT = /airport|terminal|\bgate\b|bridge|highway|^road$|intersection|train station|rail station|metro station|subway|bus (station|stop|line)|tram|platform|ferry|toll|parking|gas station|fuel|transportation|baggage|lounge|rest area|^plane$|rental car|^(city|town|village|neighborhood|state|country|county|island)$/i;
const LIST_SIZES = { top20: 20, top100: 100, home: 50, away: 100, loved: 100, liked: 100 } as const;
export type StoryListKey = keyof typeof LIST_SIZES;

const rad = (d: number) => (d * Math.PI) / 180;
function km(a: number, b: number, c: number, d: number) {
  const x = Math.sin(rad(c - a) / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(rad(d - b) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}
const ym = (ts: number) => new Date(ts * 1000).toISOString().slice(0, 7);
const year = (ts: number) => new Date(ts * 1000).getUTCFullYear();

type Venue = { id: string; name: string; cc: string | null; city: string | null; region: string | null; category: string | null;
  lat: number; lng: number; n: number; home: number; away: number; years: Set<number>; trips: Set<string>; first: number; last: number;
  liked: boolean; listable: boolean; private: boolean };
type Place = { key: string; name: string; cc: string | null; n: number; places: Set<string>; trips: Set<string>; years: Set<number>;
  days: Set<string>; home: boolean; first: number; last: number };

/** Personal favourite score: how often, over how many years, on how many trips, and whether you liked it. */
const personal = (v: Venue) => 2 * Math.log(1 + v.n) + v.years.size + 1.5 * Math.min(v.trips.size, 5) + (v.liked ? 3 : 0);

export async function compute(tx: Tx) {
  const t = await trips.cached(tx);
  const windows = t.trips.filter((x: any) => !x.hidden).map((x: any) => ({ id: x.id as string, s: x.start_ts as number, e: x.end_ts as number }))
    .sort((a, b) => a.s - b.s);
  const rows = await queryRows(tx, sql`select k.venue_id, k.created_at, v.name, v.lat, v.lng, v.cc, v.city, v.category,
      coalesce(va.region, v.state) region, v.is_private, coalesce(v.closed, 0) closed
    from checkins k join venues v on v.id = k.venue_id left join venue_areas va on va.venue_id = v.id
    where v.lat is not null order by k.created_at`);
  const homes = eraCut((t.homes as any[]).map((h) => ({ ...h, days: stayDays(h, rows) }))) as { from: string; to: string; name: string;
    cc: string | null; country: string | null; lat: number; lng: number; days: number }[];
  const kept = new Set((await queryRows(tx, sql`select distinct li.venue_id from list_items li join lists l on l.id = li.list_id
    where l.kind in ('saved', 'liked', 'followed')`)).map((r) => r.venue_id));
  const liked = new Set((await queryRows(tx, sql`select venue_id from list_items where list_id = ${LIKED_LIST}`)).map((r) => r.venue_id));
  const homeOf = (ts: number) => { const m = ym(ts); return homes.find((h) => h.from <= m && m <= h.to) ?? null; };

  const venues = new Map<string, Venue>(), cities = new Map<string, Place>(), regions = new Map<string, Place>();
  const perYear = new Map<number, Map<string, number>>(), perEra = homes.map(() => ({ n: 0, cities: new Map<string, number>(),
    away: new Map<string, number>(), countries: new Set<string>(), venues: new Map<string, number>(), all: new Map<string, number>(),
    cats: new Map<string, number>(), fresh: 0 }));
  // per-year trends
  const trend = new Map<number, { n: number; away: number; places: Set<string>; fresh: number; countries: Set<string>; cities: Set<string>;
    days: Set<string>; cats: Map<string, number>; venues: Map<string, number> }>();
  let w = 0;
  const bump = (m: Map<string, Place>, key: string, name: string, cc: string | null, r: any, trip: string | null, home: boolean, vid: string) => {
    const p = m.get(key) ?? { key, name, cc, n: 0, places: new Set(), trips: new Set(), years: new Set(), days: new Set(), home: false,
      first: r.created_at, last: 0 };
    p.n++; p.days.add(new Date(r.created_at * 1000).toISOString().slice(0, 10)); p.places.add(vid); p.years.add(year(r.created_at)); p.last = r.created_at; if (trip) p.trips.add(trip); if (home) p.home = true;
    m.set(key, p);
  };
  for (const r of rows) {
    while (w < windows.length && windows[w].e < r.created_at) w++;
    const trip = w < windows.length && windows[w].s <= r.created_at && r.created_at <= windows[w].e ? windows[w].id : null;
    const h = homeOf(r.created_at);
    const atHome = !trip && !!h && km(h.lat, h.lng, r.lat, r.lng) <= HOME_KM;
    const v = venues.get(r.venue_id) ?? { id: r.venue_id, name: r.name, cc: r.cc, city: r.city, region: r.region, category: r.category,
      lat: r.lat, lng: r.lng, n: 0, home: 0, away: 0, years: new Set(), trips: new Set(), first: r.created_at, last: 0,
      liked: liked.has(r.venue_id), private: Boolean(r.is_private), listable: !r.is_private && !r.closed && !TRANSIT.test(r.category ?? "") };
    const isNew = v.n === 0;
    v.n++; v.years.add(year(r.created_at)); v.last = r.created_at;
    const ty = year(r.created_at);
    const tr = trend.get(ty) ?? { n: 0, away: 0, places: new Set(), fresh: 0, countries: new Set(), cities: new Set(), days: new Set(),
      cats: new Map(), venues: new Map() };
    tr.n++; if (!atHome) tr.away++; tr.places.add(r.venue_id); if (isNew) tr.fresh++;
    if (r.cc) tr.countries.add(r.cc); if (r.city) tr.cities.add(`${r.cc}|${r.city}`);
    tr.days.add(new Date(r.created_at * 1000).toISOString().slice(0, 10));
    if (r.category) tr.cats.set(r.category, (tr.cats.get(r.category) ?? 0) + 1);
    if (!TRANSIT.test(r.category ?? "") && !r.is_private) tr.venues.set(r.venue_id, (tr.venues.get(r.venue_id) ?? 0) + 1);
    trend.set(ty, tr);
    if (atHome) v.home++; else v.away++;
    if (trip) v.trips.add(trip);
    venues.set(r.venue_id, v);
    if (r.city) bump(cities, `${r.cc}|${r.city}`, r.city, r.cc, r, trip, atHome, r.venue_id);
    if (r.region) bump(regions, `${r.cc}|${r.region}`, r.region, r.cc, r, trip, atHome, r.venue_id);
    const y = year(r.created_at), ck = `${r.cc}|${r.city ?? "?"}`;
    const py = perYear.get(y) ?? new Map(); py.set(ck, (py.get(ck) ?? 0) + 1); perYear.set(y, py);
    const ei = h ? homes.indexOf(h) : -1;
    if (ei >= 0) {
      const e = perEra[ei];
      e.n++; if (r.cc) e.countries.add(r.cc);
      if (r.city) { e.cities.set(ck, (e.cities.get(ck) ?? 0) + 1); if (!atHome) e.away.set(ck, (e.away.get(ck) ?? 0) + 1); }
      if (atHome && v.listable) e.venues.set(r.venue_id, (e.venues.get(r.venue_id) ?? 0) + 1);
      if (v.listable) e.all.set(r.venue_id, (e.all.get(r.venue_id) ?? 0) + 1);
      if (r.category) e.cats.set(r.category, (e.cats.get(r.category) ?? 0) + 1);
      if (isNew) e.fresh++;
    }
  }

  const place = (v: Venue) => ({ id: v.id, name: v.name, city: v.city, cc: v.cc, country: v.cc ? countryName(v.cc) : null,
    category: v.category, lat: v.lat, lng: v.lng, checkins: v.n, years: v.years.size, trips: v.trips.size, liked: v.liked,
    first: v.first, last: v.last, where: v.home >= v.away ? "home" : "away", score: Math.round(personal(v) * 10) / 10 });
  const listable = [...venues.values()].filter((v) => v.listable);
  const anyLiked = liked.size > 0;
  const byScore = [...listable].sort((a, b) => personal(b) - personal(a) || b.n - a.n);
  const current = homes.at(-1);
  const lists: Record<StoryListKey, ReturnType<typeof place>[]> = {
    top20: byScore.slice(0, LIST_SIZES.top20).map(place),
    top100: byScore.slice(0, LIST_SIZES.top100).map(place),
    home: listable.filter((v) => current && v.n >= 3 && km(current.lat, current.lng, v.lat, v.lng) <= HOME_KM)
      .sort((a, b) => b.n * b.years.size - a.n * a.years.size).slice(0, LIST_SIZES.home).map(place),
    away: listable.filter((v) => v.trips.size >= 2 && v.away > v.home).sort((a, b) => b.trips.size - a.trips.size || b.n - a.n)
      .slice(0, LIST_SIZES.away).map(place),
    // loved: liked and kept visiting over the years; before likes have synced, places you kept returning to for 3+ years
    loved: (anyLiked ? listable.filter((v) => v.liked && v.n >= 2 && v.years.size >= 2) : listable.filter((v) => v.n >= 5 && v.years.size >= 3))
      .sort((a, b) => b.years.size - a.years.size || b.n - a.n).slice(0, LIST_SIZES.loved).map(place),
    liked: listable.filter((v) => v.liked && v.n >= 2).sort((a, b) => b.n - a.n).slice(0, LIST_SIZES.liked).map(place),
  };
  // places you go a lot but never liked, saved, or found on a list you follow (necessities included; private homes not)
  // (only once your likes and saves have synced: before that every regular would look "unloved")
  const likesSynced = anyLiked || (await queryRows(tx, sql`select 1 x from lists where kind in ('liked', 'saved') and synced_at is not null limit 1`)).length > 0;
  const unloved = !likesSynced ? [] : [...venues.values()].filter((v) => v.n >= 5 && !kept.has(v.id) && !v.private)
    .sort((a, b) => b.n - a.n).slice(0, 50).map(place);

  const placeRow = (p: Place) => ({ key: p.key, name: p.name, cc: p.cc, country: p.cc ? countryName(p.cc) : null, checkins: p.n,
    places: p.places.size, trips: p.trips.size, years: p.years.size, first: p.first, last: p.last, home: p.home });
  const recurring = (m: Map<string, Place>) => [...m.values()].filter((p) => p.trips.size >= 2)
    .sort((a, b) => b.trips.size - a.trips.size || b.years.size - a.years.size || b.n - a.n).slice(0, 30).map(placeRow);
  const top = (m: Map<string, number>, k = 5) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k)
    .map(([key, n]) => { const [cc, city] = key.split("|"); return { cc, city, country: countryName(cc), checkins: n }; });
  const eras = homes.map((h, i) => ({ home: h.name, cc: h.cc, country: h.country, from: h.from, to: h.to,
    months: monthsBetween(h.from, h.to), checkins: perEra[i].n, countries: perEra[i].countries.size,
    cities: top(perEra[i].cities), travel: top(perEra[i].away),
    spots: [...perEra[i].venues].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, n]) => ({ ...place(venues.get(id)!), era_checkins: n })),
    trips: t.trips.filter((x: any) => !x.hidden && x.start >= `${h.from}-01` && x.start <= `${h.to}-31`).length,
    // favourites of the era, at home and away, and what you did most
    favourites: [...perEra[i].all].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, n]) => ({ ...place(venues.get(id)!), era_checkins: n })),
    categories: [...perEra[i].cats].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, n]) => ({ name, checkins: n })),
    new_share: perEra[i].n ? Math.round((100 * perEra[i].fresh) / perEra[i].n) : 0 }));
  const tripYears = new Map((t.years as any[]).map((y) => [y.year, y]));
  const trends = [...trend].sort((a, b) => a[0] - b[0]).map(([y, x]) => {
    const fav = [...x.venues].sort((a, b) => b[1] - a[1])[0];
    return { year: y, checkins: x.n, places: x.places.size, new_places: x.fresh, new_share: Math.round((100 * x.fresh) / x.n),
      away_share: Math.round((100 * x.away) / x.n), countries: x.countries.size, cities: x.cities.size, active_days: x.days.size,
      trips: tripYears.get(y)?.trips ?? 0, days_away: tripYears.get(y)?.days ?? 0, km: tripYears.get(y)?.km ?? 0,
      top_category: [...x.cats].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
      favourite: fav ? { id: fav[0], name: venues.get(fav[0])!.name, city: venues.get(fav[0])!.city, checkins: fav[1] } : null };
  });
  const years = [...perYear].sort((a, b) => a[0] - b[0]).map(([y, m]) => ({ year: y, cities: top(m, 3) }));

  // places you lived: every home, with all the stretches you spent there and your go-to spots
  const lived = new Map<string, any>();
  homes.forEach((h, i) => {
    const x = lived.get(h.name) ?? { home: h.name, cc: h.cc, country: h.country, lat: h.lat, lng: h.lng, stints: [], months: 0, checkins: 0 };
    x.stints.push({ from: h.from, to: h.to, months: monthsBetween(h.from, h.to) });
    x.months += monthsBetween(h.from, h.to); x.checkins += perEra[i].n;
    lived.set(h.name, x);
  });
  for (const x of lived.values()) x.spots = listable.filter((v) => v.n >= 2 && km(x.lat, x.lng, v.lat, v.lng) <= HOME_KM)
    .sort((a, b) => b.n * b.years.size - a.n * a.years.size).slice(0, 8).map(place);
  // cities you loved: where you keep returning and spend the most days
  const lovedCities = [...cities.values()].filter((c) => c.trips.size >= 1 || c.home)
    .map((c) => ({ ...placeRow(c), days: c.days.size, love: c.days.size + 5 * c.trips.size + 2 * c.years.size }))
    .sort((a, b) => b.love - a.love).slice(0, 30);

  return { lists, eras, years, trends, cities: recurring(cities), regions: recurring(regions),
    lived: [...lived.values()].sort((a, b) => b.months - a.months), loved_cities: lovedCities, unloved, likes_synced: likesSynced,
    all_cities: [...cities.values()].sort((a, b) => b.n - a.n).slice(0, 200).map(placeRow),
    totals: { places: venues.size, home_places: listable.filter((v) => v.home > v.away).length,
      away_places: listable.filter((v) => v.away >= v.home).length, cities: cities.size, regions: regions.size,
      trips: windows.length, eras: homes.length, liked_frequented: lists.liked.length } };
}

/** Days actually spent at a home within its months: first to last checkin within HOME_KM of it. */
function stayDays(h: any, rows: any[]): number {
  let first = 0, last = 0;
  for (const r of rows) {
    const m = ym(r.created_at);
    if (m < h.from) continue;
    if (m > h.to) break;
    if (km(h.lat, h.lng, r.lat, r.lng) > HOME_KM) continue;
    if (!first) first = r.created_at;
    last = r.created_at;
  }
  return first ? Math.round((last - first) / 86400) + 1 : 0;
}

/** Coarse eras from the month-by-month homes: stays shorter than ERA_MIN_DAYS fold into the era before (or after),
 * then neighbouring eras with the same home merge. */
function eraCut(homes: any[]) {
  const out: any[] = [];
  const now = ym(Date.now() / 1000);
  for (const h of homes) {
    // the home you're in now is still going: never fold it, however short so far
    const short = (h.days ?? 0) < ERA_MIN_DAYS && h.to < now;
    const last = out.at(-1);
    if (last && (short || last.name === h.name)) { last.to = h.to; continue; }
    out.push({ ...h });
  }
  // a short first stay joins the next era
  if (out.length > 1 && (out[0].days ?? 0) < ERA_MIN_DAYS) { out[1].from = out[0].from; out.shift(); }
  for (let i = out.length - 1; i > 0; i--) if (out[i].name === out[i - 1].name) { out[i - 1].to = out[i].to; out.splice(i, 1); }
  return out;
}

function monthsBetween(a: string, b: string) {
  const [ya, ma] = a.split("-").map(Number), [yb, mb] = b.split("-").map(Number);
  return (yb - ya) * 12 + (mb - ma) + 1;
}

export type Story = Awaited<ReturnType<typeof compute>>;

/** Per data version, stored in the member's kv (one compute per sync bump). */
export async function cached(tx: Tx): Promise<Story> {
  const ver = await kvGet(tx, "data_version", 0);
  const snap = await kvGet<any>(tx, "snap_story");
  if (snap?.ver === ver && snap.v === 6) return snap.data;
  const data = await compute(tx);
  await tx.execute(sql`insert into kv(k, v) values ('snap_story', ${JSON.stringify({ ver, v: 6, data })})
    on conflict (user_id, k) do update set v = excluded.v`);
  return data;
}

/** Venue ids for a proposed list, in rank order (used by the list publisher). */
export async function listVenues(tx: Tx, key: StoryListKey): Promise<string[]> {
  return ((await cached(tx)).lists[key] ?? []).map((p) => p.id);
}

export const STORY_LISTS: Record<StoryListKey, { title: string; description: string }> = {
  top20: { title: "My Top 20 Places", description: "The 20 places I love most: how often, over how many years and trips, and what I liked." },
  top100: { title: "My Top 100 Places", description: "My 100 favourite places anywhere, ranked by visits, years, trips and likes." },
  home: { title: "My Go-To Spots Near Home", description: "The places near home I keep coming back to, year after year." },
  away: { title: "Places I Keep Coming Back To", description: "Places around the world I've returned to on more than one trip." },
  loved: { title: "Places I Loved", description: "Places I liked and kept going back to, year after year." },
  liked: { title: "Liked & Frequented", description: "Places I liked on Foursquare and keep visiting, at home and away." },
};

// ----------------------------------------------------------------------------------------------- community ---
/** What a member publishes for comparisons: checkins and places per city (approved members only, server-side). */
export async function cityRows(tx: Tx) {
  return queryRows(tx, sql`select v.cc, v.city, count(*)::int checkins, count(distinct v.id)::int places,
      min(k.created_at) first_at, max(k.created_at) last_at
    from checkins k join venues v on v.id = k.venue_id where v.city is not null and v.city <> '' and v.cc is not null
    group by v.cc, v.city`);
}

const APPROVED_SQL = sql`u.role in ('admin', 'member') and coalesce(u.banned, false) = false`;

/** You vs the community: where your cities rank, your share of community favourites there, percentiles, and
 * (public) explorers who share your cities. */
export async function community(uid: string, s: Story) {
  const mine = s.all_cities.slice(0, 25);
  const keys = mine.map((c) => `${c.cc}|${c.name}`);
  // per city: how many explorers have been, and how many checked in there more than you
  const mineJson = JSON.stringify(mine.map((c) => ({ cc: c.cc, city: c.name, n: c.checkins })));
  const cityStats = keys.length ? (await db().execute(sql`with me as (select * from json_to_recordset(${mineJson}::json)
        as x(cc text, city text, n int))
    select me.cc, me.city, count(*)::int explorers, count(*) filter (where uc.checkins > me.n)::int above
    from me join user_cities uc on uc.cc = me.cc and uc.city = me.city join "user" u on u.id = uc.user_id
    where ${APPROVED_SQL} group by me.cc, me.city`)).rows as any[] : [];
  const rankAll = (await db().execute(sql`select cc, city, rank() over (order by count(*) desc, sum(checkins) desc)::int r
    from user_cities uc join "user" u on u.id = uc.user_id where ${APPROVED_SQL} group by cc, city`)).rows as any[];
  const rankOf = new Map(rankAll.map((r) => [`${r.cc}|${r.city}`, r.r]));
  const favs = keys.length ? (await db().execute(sql`select cv.cc, cv.city, count(distinct cv.venue_id)::int favourites,
      count(distinct cv.venue_id) filter (where cv.venue_id in (select venue_id from community_votes where user_id = ${uid} and visited = 1))::int seen
    from community_votes cv join "user" u on u.id = cv.user_id
    where ${APPROVED_SQL} and cv.user_id <> ${uid} and (cv.cc || '|' || cv.city) = any(${sql.param(keys)}) group by cv.cc, cv.city`)).rows as any[] : [];
  const st = new Map(cityStats.map((r) => [`${r.cc}|${r.city}`, r])), fv = new Map(favs.map((r) => [`${r.cc}|${r.city}`, r]));
  const cities = mine.map((c) => {
    const k = `${c.cc}|${c.name}`, x = st.get(k), f = fv.get(k);
    return { ...c, explorers: x?.explorers ?? 1, community_rank: rankOf.get(k) ?? null, your_rank: x ? x.above + 1 : 1,
      community_favourites: f?.favourites ?? 0, favourites_seen: f?.seen ?? 0 };
  });

  // percentiles on the leaderboard metrics (approved members with stats)
  const metrics = ["countries", "cities", "checkins", "places", "trips", "years"] as const;
  const all = await db().select({ id: userStats.userId, countries: userStats.countries, cities: userStats.cities,
    checkins: userStats.checkins, places: userStats.places, trips: userStats.trips, years: userStats.years })
    .from(userStats).innerJoin(user, sql`${user.id} = ${userStats.userId}`)
    .where(sql`${user.role} in ('admin', 'member') and coalesce(${user.banned}, false) = false`);
  const me = all.find((r) => r.id === uid);
  const percentiles = Object.fromEntries(metrics.map((m) => {
    const vals = all.map((r) => r[m] ?? 0), v = me?.[m] ?? 0;
    const below = vals.filter((x) => x < v).length;
    return [m, { you: v, median: median(vals), percentile: vals.length > 1 ? Math.round((100 * below) / (vals.length - 1)) : 100 }];
  }));

  // public explorers who share the most cities with you
  const twins = keys.length ? (await db().execute(sql`select u.handle, u.name, u.image photo, count(*)::int shared,
      array_agg(uc.city order by uc.checkins desc) cities
    from user_cities uc join "user" u on u.id = uc.user_id
    where ${APPROVED_SQL} and u.is_public = true and uc.user_id <> ${uid} and (uc.cc || '|' || uc.city) = any(${sql.param(keys)})
    group by u.id order by shared desc, u.handle limit 12`)).rows as any[] : [];
  return { cities, percentiles, members: all.length, twins: twins.map((t) => ({ ...t, cities: t.cities.slice(0, 5) })) };
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};

/** You and another explorer (public, or yourself): shared countries and cities, favourites you both have, stats. */
export async function compare(uid: string, other: { id: string; handle: string; name: string | null; image: string | null }) {
  const cs = async (id: string) => (await db().select({ cc: userCountries.cc, checkins: userCountries.checkins })
    .from(userCountries).where(sql`${userCountries.userId} = ${id}`));
  const ct = async (id: string) => (await db().select({ cc: userCities.cc, city: userCities.city, checkins: userCities.checkins })
    .from(userCities).where(sql`${userCities.userId} = ${id}`));
  const stats = async (id: string) => (await db().select().from(userStats).where(sql`${userStats.userId} = ${id}`))[0] ?? null;
  const [ac, bc, aci, bci, as, bs] = await Promise.all([cs(uid), cs(other.id), ct(uid), ct(other.id), stats(uid), stats(other.id)]);
  const bcc = new Set(bc.map((r) => r.cc)), bcity = new Map(bci.map((r) => [`${r.cc}|${r.city}`, r]));
  const sharedCountries = ac.filter((r) => bcc.has(r.cc)).map((r) => ({ cc: r.cc, country: countryName(r.cc) }));
  const sharedCities = aci.filter((r) => bcity.has(`${r.cc}|${r.city}`))
    .map((r) => ({ cc: r.cc, city: r.city, country: countryName(r.cc), you: r.checkins, them: bcity.get(`${r.cc}|${r.city}`)!.checkins }))
    .sort((a, b) => (b.you ?? 0) + (b.them ?? 0) - (a.you ?? 0) - (a.them ?? 0));
  const favourites = (await db().execute(sql`select a.venue_id id, a.name, a.city, a.cc from community_votes a
    join community_votes b on b.venue_id = a.venue_id and b.user_id = ${other.id}
    where a.user_id = ${uid} order by a.score + b.score desc limit 20`)).rows as any[];
  const pick = (s: any) => s && { countries: s.countries, cities: s.cities, checkins: s.checkins, places: s.places, trips: s.trips,
    years: s.years, continents: s.continents, km: s.km };
  return { them: { handle: other.handle, name: other.name, photo: other.image }, stats: { you: pick(as), them: pick(bs) },
    countries: { shared: sharedCountries, you_only: ac.length - sharedCountries.length, them_only: bc.length - sharedCountries.length },
    cities: { shared: sharedCities.slice(0, 50), shared_total: sharedCities.length, you_only: aci.length - sharedCities.length,
      them_only: bci.length - sharedCities.length },
    favourites: favourites.map((f) => ({ ...f, country: countryName(f.cc) })) };
}
