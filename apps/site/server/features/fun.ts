/**
 * Passport, Year in review, Time machine, Bingo & quests, your travel personality, and the Labs experiments
 * (travel twin, antipode & extremes). Everything here reads the member's own data (call inside withMember),
 * except the travel twin, which compares published aggregates of public explorers only.
 */
import { sql } from "drizzle-orm";
import { db, queryRows, type Tx } from "../db/client.js";
import { countries, countryName, km } from "../geo/taxonomy.js";
import { COLLECTIONS, type visits as visitsFn } from "./collections.js";
import { CONTINENTS } from "./journeys.js";
import * as trips from "./trips.js";

type Visits = Awaited<ReturnType<typeof visitsFn>>;
const LOCAL = "(to_timestamp(k.created_at + coalesce(k.tz_offset, 0) * 60) at time zone 'UTC')";
const contOf = (cc?: string | null) => CONTINENTS[(countries()[cc ?? ""] as any)?.continentcode ?? ""] ?? null;
const rows = (tx: Tx, text: string) => queryRows(tx, sql.raw(text));

// ------------------------------------------------------------------------------------------------ Passport ---
/** A stamp for every country (first visit, where, how often) and a visa page for every home. */
export async function passport(tx: Tx) {
  const cs = await queryRows(tx, sql`with x as (select v.cc, k.created_at, v.name, v.city,
      row_number() over (partition by v.cc order by k.created_at) rn from checkins k join venues v on v.id = k.venue_id where v.cc is not null)
    select x.cc, min(x.created_at) first, max(x.created_at) last, count(*)::int checkins,
      max(case when rn = 1 then x.name end) first_place, max(case when rn = 1 then x.city end) first_city
    from x group by x.cc order by first`);
  const t = await trips.cached(tx);
  const homes = (t.homes ?? []).map((h: any) => ({ name: h.name, cc: h.cc, country: h.country, from: h.from, to: h.to }));
  const trips2 = new Map<string, number>();
  for (const tr of t.trips ?? []) for (const cc of tr.ccs ?? []) trips2.set(cc, (trips2.get(cc) ?? 0) + 1);
  const stamps = cs.map((c, i) => ({ n: i + 1, cc: c.cc, country: countryName(c.cc), continent: contOf(c.cc), first: Number(c.first), last: Number(c.last),
    checkins: c.checkins, trips: trips2.get(c.cc) ?? 0, first_place: c.first_place, first_city: c.first_city }));
  const conts = [...new Set(stamps.map((s) => s.continent).filter(Boolean))];
  return { stamps, homes, continents: conts, issued: stamps[0]?.first ?? null };
}

// ------------------------------------------------------------------------------------------ Year in review ---
/** One year as a story: the numbers, the firsts, the farthest point, the favourites, the trips. */
export async function wrapped(tx: Tx, year?: number) {
  const ys = (await rows(tx, `select distinct extract(year from ${LOCAL})::int y from checkins k order by y desc`)).map((r) => r.y as number);
  const y = year && ys.includes(year) ? year : ys[0];
  if (!y) return { years: [], year: null };
  const inYear = `extract(year from ${LOCAL}) = ${y}`;
  const before = `extract(year from ${LOCAL}) < ${y}`;
  const [tot] = await rows(tx, `select count(*)::int checkins, count(distinct k.venue_id)::int places, count(distinct v.cc)::int countries,
      count(distinct v.city)::int cities, count(distinct date_trunc('day', ${LOCAL}))::int days
    from checkins k join venues v on v.id = k.venue_id where ${inYear}`);
  const newCountries = await rows(tx, `select v.cc, min(k.created_at) first from checkins k join venues v on v.id = k.venue_id
    where v.cc is not null group by v.cc having min(extract(year from ${LOCAL})) = ${y} order by first`);
  const [newPlaces] = await rows(tx, `select count(*)::int n from (select k.venue_id from checkins k group by k.venue_id
    having min(extract(year from ${LOCAL})) = ${y}) x`);
  const topCities = await rows(tx, `select v.city, v.cc, count(*)::int n from checkins k join venues v on v.id = k.venue_id
    where ${inYear} and v.city is not null group by v.city, v.cc order by n desc limit 10`);
  const topPlaces = await rows(tx, `select v.id, v.name, v.city, v.cc, v.category, count(*)::int n from checkins k join venues v on v.id = k.venue_id
    where ${inYear} and v.is_private = 0 group by v.id, v.name, v.city, v.cc, v.category order by n desc limit 10`);
  const topCats = await rows(tx, `select v.category, count(*)::int n from checkins k join venues v on v.id = k.venue_id
    where ${inYear} and v.category is not null group by v.category order by n desc limit 10`);
  const months = await rows(tx, `select extract(month from ${LOCAL})::int m, count(*)::int n from checkins k where ${inYear} group by m order by m`);
  const [sticker] = await rows(tx, `select cs.sticker_id, s.name, s.image, count(*)::int n from checkin_stickers cs join checkins k on k.id = cs.checkin_id
    left join stickers s on s.id = cs.sticker_id where ${inYear} group by cs.sticker_id, s.name, s.image order by n desc limit 1`).catch(() => [] as any[]);
  const pts = await rows(tx, `select v.name, v.city, v.cc, v.lat, v.lng from checkins k join venues v on v.id = k.venue_id
    where ${inYear} and v.lat is not null group by v.name, v.city, v.cc, v.lat, v.lng`);
  const t = await trips.cached(tx);
  const home = [...(t.homes ?? [])].reverse().find((h: any) => String(h.from) <= `${y}-12`) ?? (t.homes ?? [])[0];
  let far: any = null;
  if (home) for (const p of pts) { const d = km(home.lat, home.lng, p.lat, p.lng); if (!far || d > far.km) far = { ...p, country: countryName(p.cc), km: Math.round(d) }; }
  const yt = (t.trips ?? []).filter((x: any) => x.year === y && !x.hidden);
  const longest = yt.reduce((a: any, b: any) => (!a || b.days > a.days ? b : a), null);
  const [prev] = await rows(tx, `select count(*)::int checkins from checkins k where ${before} and extract(year from ${LOCAL}) = ${y - 1}`);
  return { years: ys, year: y, totals: { ...tot, new_places: newPlaces?.n ?? 0, trips: yt.length, trip_days: yt.reduce((a: number, b: any) => a + b.days, 0),
      km: yt.reduce((a: number, b: any) => a + (b.km ?? 0), 0) },
    vs_last_year: prev?.checkins ? Math.round((100 * (tot.checkins - prev.checkins)) / prev.checkins) : null,
    new_countries: newCountries.map((c) => ({ cc: c.cc, country: countryName(c.cc), first: Number(c.first) })),
    top_cities: topCities.map((c) => ({ ...c, country: countryName(c.cc) })), top_places: topPlaces, top_categories: topCats,
    months: Array.from({ length: 12 }, (_, i) => months.find((m) => m.m === i + 1)?.n ?? 0),
    sticker: sticker ? { id: sticker.sticker_id, name: sticker.name ?? sticker.sticker_id, image: sticker.image, n: sticker.n } : null,
    farthest: far, home: home ? { name: home.name, country: home.country } : null,
    longest_trip: longest ? { id: longest.id, name: longest.name, days: longest.days, start: longest.start } : null };
}

// -------------------------------------------------------------------------------------------- Time machine ---
/** Every place-day you checked in, oldest first, as [unix day, lat, lng] (compact: plays back on a map). */
export async function timemachine(tx: Tx) {
  const pts = await rows(tx, `select (min(k.created_at) / 86400)::int d, round(v.lat::numeric, 3)::float8 lat, round(v.lng::numeric, 3)::float8 lng
    from checkins k join venues v on v.id = k.venue_id where v.lat is not null
    group by v.id, v.lat, v.lng, (k.created_at / 86400)::int order by d limit 80000`);
  const t = await trips.cached(tx);
  return { points: pts.map((p) => [p.d, p.lat, p.lng]), homes: (t.homes ?? []).map((h: any) => ({ name: h.name, from: h.from, to: h.to, lat: h.lat, lng: h.lng })),
    trips: (t.trips ?? []).filter((x: any) => !x.hidden && x.days >= 2).map((x: any) => ({ name: x.name, start: x.start, end: x.end, days: x.days })) };
}

// --------------------------------------------------------------------------------------- Bingo and quests ---
type Square = { id: string; label: string; done: boolean; how?: string };
const has = (v: Visits, key: string) => (v.visits.get(key)?.size ?? 0) > 0;
const count = (v: Visits, key: string) => v.visits.get(key)?.size ?? 0;
/** A 5×5 card drawn from every kind of place there is (the middle is free), plus tiered quests per collection. */
export async function bingo(tx: Tx, v: Visits) {
  const [s] = await rows(tx, `select count(distinct v.cc)::int countries, count(distinct v.city)::int cities, count(*)::int checkins,
      count(*) filter (where extract(hour from ${LOCAL}) between 4 and 5)::int dawn, count(*) filter (where extract(hour from ${LOCAL}) between 2 and 3)::int latenight,
      max(v.lat) north, min(v.lat) south
    from checkins k join venues v on v.id = k.venue_id`);
  const cats = new Set((await rows(tx, `select distinct lower(v.category) c from checkins k join venues v on v.id = k.venue_id where v.category is not null`)).map((r) => r.c as string));
  const anyCat = (re: RegExp) => [...cats].some((c) => re.test(c));
  const conts = new Set((await rows(tx, `select distinct v.cc from checkins k join venues v on v.id = k.venue_id where v.cc is not null`)).map((r) => contOf(r.cc)).filter(Boolean));
  const t = await trips.cached(tx);
  const long = (t.trips ?? []).some((x: any) => x.days >= 14);
  const pool: Square[] = [
    { id: "unesco", label: "A UNESCO site", done: has(v, "unesco") },
    { id: "wonder", label: "A wonder of the world", done: has(v, "wonders") },
    { id: "np", label: "A national park", done: has(v, "world_national_parks") || has(v, "us_national_parks") },
    { id: "castle", label: "A castle, palace or lighthouse", done: has(v, "castles_palaces") },
    { id: "skyline", label: "A famous skyscraper", done: has(v, "skylines") },
    { id: "stadium", label: "A great stadium", done: has(v, "stadiums") },
    { id: "museum", label: "A most-visited museum", done: has(v, "visited_museums") || has(v, "art_museums") },
    { id: "capital", label: "A national capital", done: has(v, "capitals") },
    { id: "mega", label: "A megacity", done: has(v, "megacities") },
    { id: "falls", label: "A waterfall, volcano or hot spring", done: has(v, "waterfalls_volcanoes") },
    { id: "beach", label: "A famous beach, island or dark sky", done: has(v, "beaches_islands") },
    { id: "film", label: "A film location", done: has(v, "film_locations") },
    { id: "old", label: "One of the oldest restaurants or bars", done: has(v, "oldest_venues") },
    { id: "view", label: "A great viewpoint", done: has(v, "scenic_views") },
    { id: "odd", label: "An oddity or curiosity", done: has(v, "oddities") },
    { id: "offpath", label: "Somewhere off the beaten path", done: has(v, "off_path") },
    { id: "garden", label: "A great garden", done: has(v, "gardens") || has(v, "wd_gardens") },
    { id: "c3", label: "3 continents", done: conts.size >= 3 },
    { id: "c5", label: "5 continents", done: conts.size >= 5 },
    { id: "n10", label: "10 countries", done: (s?.countries ?? 0) >= 10 },
    { id: "n25", label: "25 countries", done: (s?.countries ?? 0) >= 25 },
    { id: "cities100", label: "100 cities", done: (s?.cities ?? 0) >= 100 },
    { id: "k1", label: "1,000 checkins", done: (s?.checkins ?? 0) >= 1000 },
    { id: "dawn", label: "A checkin before 6 am", done: (s?.dawn ?? 0) > 0 },
    { id: "late", label: "A checkin after 2 am", done: (s?.latenight ?? 0) > 0 },
    { id: "trip14", label: "A trip of two weeks or more", done: long },
    { id: "arctic", label: "North of 60°", done: (s?.north ?? 0) >= 60 },
    { id: "south", label: "South of the equator", done: (s?.south ?? 0) < 0 },
    { id: "airport", label: "An airport", done: anyCat(/airport/) },
    { id: "train", label: "A train station", done: anyCat(/train|rail/) },
    { id: "theme", label: "A theme park", done: anyCat(/theme park|amusement/) || has(v, "taste_play") },
    { id: "concert", label: "A concert hall or opera", done: anyCat(/concert|opera|music venue/) || has(v, "taste_culture") },
  ];
  // the card is the member's own, stable from day to day; 24 squares + the free middle
  const seed = [...String(s?.checkins ?? 0)].reduce((a, c) => a + c.charCodeAt(0), 7);
  const shuffled = pool.map((p, i) => ({ p, k: Math.sin(seed * 9301 + i * 49297) })).sort((a, b) => a.k - b.k).map((x) => x.p).slice(0, 24);
  const card: Square[] = [...shuffled.slice(0, 12), { id: "free", label: "Free: you're an explorer", done: true }, ...shuffled.slice(12)];
  const lines: number[][] = [];
  for (let r = 0; r < 5; r++) lines.push([0, 1, 2, 3, 4].map((c) => r * 5 + c));
  for (let c = 0; c < 5; c++) lines.push([0, 1, 2, 3, 4].map((r) => r * 5 + c));
  lines.push([0, 6, 12, 18, 24], [4, 8, 12, 16, 20]);
  const bingos = lines.filter((l) => l.every((i) => card[i].done)).length;
  const TIERS = [[1, "Bronze"], [5, "Silver"], [20, "Gold"], [50, "Platinum"]] as const;
  const quests = COLLECTIONS.map((c) => {
    const n = count(v, c.key), total = v.sites.filter((x) => x.collection === c.key).length;
    if (!total) return null;
    const goals = TIERS.map(([g]) => Math.min(g, total)).filter((g, i, a) => a.indexOf(g) === i);
    const next = goals.find((g) => g > n) ?? null;
    const reached = TIERS.filter(([g]) => n >= Math.min(g, total)).map(([, l]) => l);
    return { key: c.key, title: c.title, section: c.section ?? "wonders", visited: n, total, next, badge: reached.at(-1) ?? null, complete: n >= total };
  }).filter(Boolean).sort((a: any, b: any) => (b.badge ? 1 : 0) - (a.badge ? 1 : 0) || b.visited / b.total - a.visited / a.total);
  return { card, bingos, full: card.every((x) => x.done), done: card.filter((x) => x.done).length, quests,
    badges: quests.filter((q: any) => q.badge).length };
}

// ---------------------------------------------------------------------------------- travel personality ---
/** For fun: traits from your own habits (share of checkins), and the archetype they add up to. */
export async function personality(tx: Tx) {
  const [s] = await rows(tx, `select count(*)::float8 n,
      count(*) filter (where extract(hour from ${LOCAL}) >= 22 or extract(hour from ${LOCAL}) < 4)::float8 night,
      count(*) filter (where extract(hour from ${LOCAL}) between 5 and 8)::float8 early,
      count(*) filter (where v.category ~* 'museum|gallery|historic|monument|church|temple|cathedral')::float8 culture,
      count(*) filter (where v.category ~* 'beach|coast|harbor|marina|pier|surf|island')::float8 coast,
      count(*) filter (where v.category ~* 'park|trail|mountain|lake|forest|garden|nature|campground')::float8 nature,
      count(*) filter (where v.category ~* 'restaurant|food|bakery|café|cafe|coffee|diner|eatery|bistro')::float8 food,
      count(*) filter (where v.category ~* 'bar|pub|club|lounge|brewery|winery|speakeasy')::float8 nightlife,
      count(*) filter (where v.category ~* 'airport|station|terminal|hotel|hostel')::float8 transit,
      count(distinct v.cc)::float8 countries, count(distinct k.venue_id)::float8 places
    from checkins k join venues v on v.id = k.venue_id`);
  if (!s?.n) return null;
  const [rep] = await rows(tx, `select coalesce(sum(n), 0)::float8 top from (select count(*) n from checkins k group by k.venue_id order by n desc limit 10) x`);
  const share = (x: number) => x / s.n;
  const traits = [
    { key: "night_owl", label: "Night owl", score: share(s.night) * 3, line: "the city after dark is your city" },
    { key: "early_bird", label: "Early bird", score: share(s.early) * 4, line: "out before the crowds" },
    { key: "culture", label: "Culture vulture", score: share(s.culture) * 5, line: "museums, monuments and old stones" },
    { key: "coast", label: "Coast chaser", score: share(s.coast) * 8, line: "drawn to the water" },
    { key: "nature", label: "Trail seeker", score: share(s.nature) * 4, line: "parks, peaks and open sky" },
    { key: "foodie", label: "Foodie", score: share(s.food) * 1.6, line: "you travel on your stomach" },
    { key: "nightlife", label: "Bar hopper", score: share(s.nightlife) * 3, line: "first round's on the road" },
    { key: "transit", label: "Always in transit", score: share(s.transit) * 4, line: "airports and stations are your second home" },
    { key: "globetrotter", label: "Globetrotter", score: Math.min(1, s.countries / 40), line: "the passport never rests" },
    { key: "loyal", label: "Repeat lover", score: (rep?.top ?? 0) / s.n * 1.5, line: "you know what you like and go back" },
    { key: "explorer", label: "Endlessly curious", score: Math.min(1, s.places / s.n * 1.4), line: "always somewhere new" },
  ].map((t) => ({ ...t, score: Math.round(Math.min(1, t.score) * 100) })).sort((a, b) => b.score - a.score);
  const [a, b] = traits;
  const NAMES: Record<string, string> = { night_owl: "The Midnight Wanderer", early_bird: "The Dawn Patrol", culture: "The Time Traveller",
    coast: "The Shoreline Drifter", nature: "The Trailblazer", foodie: "The Gourmand Nomad", nightlife: "The Night Navigator",
    transit: "The Perpetual Passenger", globetrotter: "The Globetrotter", loyal: "The Regular", explorer: "The Pathfinder" };
  return { archetype: NAMES[a.key], summary: `${a.label} first, ${b.label.toLowerCase()} second: ${a.line}, and ${b.line}.`,
    traits: traits.slice(0, 6), note: "Just for fun: worked out from the kinds of places you check in and when." };
}

// ------------------------------------------------------------------------------------------------- Labs ---
/** Your travel twin: the public explorer whose collection sites and countries overlap yours most (Jaccard). */
export async function twin(uid: string) {
  const mine = await queryRows(db(), sql`select collection || ':' || site_id k from user_sites where user_id = ${uid}`);
  const myCc = await queryRows(db(), sql`select cc from user_countries where user_id = ${uid}`);
  if (!mine.length && !myCc.length) return null;
  const others = await queryRows(db(), sql`select u.id, u.handle, u.name, u.image,
      array(select collection || ':' || site_id from user_sites s where s.user_id = u.id) sites,
      array(select cc from user_countries c where c.user_id = u.id) ccs
    from "user" u where u.id <> ${uid} and u.is_public = true and u.role in ('admin', 'member') and coalesce(u.banned, false) = false`);
  const A = new Set(mine.map((r) => r.k)), C = new Set(myCc.map((r) => r.cc));
  const jac = (a: Set<string>, b: string[]) => { const inter = b.filter((x) => a.has(x)).length; const uni = a.size + b.length - inter; return uni ? inter / uni : 0; };
  const scored = others.map((o) => ({ o, s: 0.6 * jac(A, o.sites ?? []) + 0.4 * jac(C, o.ccs ?? []),
    shared: (o.sites ?? []).filter((x: string) => A.has(x)).length, sharedCc: (o.ccs ?? []).filter((x: string) => C.has(x)) }))
    .filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  const best = scored[0];
  if (!best) return { twin: null, others: 0 };
  const theirs = (best.o.sites ?? []).filter((x: string) => !A.has(x)).slice(0, 400);
  const sites = theirs.length ? await queryRows(db(), sql`select collection, id, name, cc, lat, lng from sites
      where (collection || ':' || id) = any(${sql.param(theirs)}) order by coalesce((meta->>'links')::int, 0) desc limit 12`) : [];
  return { twin: { handle: best.o.handle, name: best.o.name, photo: best.o.image, match: Math.round(best.s * 100), shared_sites: best.shared,
      shared_countries: best.sharedCc.map((c: string) => countryName(c)) },
    their_places: sites.map((x) => ({ name: x.name, country: countryName(x.cc), cc: x.cc, lat: x.lat, lng: x.lng,
      collection: COLLECTIONS.find((c) => c.key === x.collection)?.title ?? x.collection })),
    runners_up: scored.slice(1, 4).map((x) => ({ handle: x.o.handle, name: x.o.name, photo: x.o.image, match: Math.round(x.s * 100) })),
    others: others.length };
}

/** The point on the other side of the Earth from your home, how close you've come, and your four extremes. */
export async function extremes(tx: Tx) {
  const ext = async (order: string) => (await rows(tx, `select v.name, v.city, v.cc, v.lat, v.lng, min(k.created_at) first from checkins k
    join venues v on v.id = k.venue_id where v.lat is not null group by v.name, v.city, v.cc, v.lat, v.lng order by ${order} limit 1`))[0];
  const north = await ext("v.lat desc"), south = await ext("v.lat asc"), east = await ext("v.lng desc"), west = await ext("v.lng asc");
  const t = await trips.cached(tx);
  const home = (t.homes ?? []).at(-1) as any;
  const card = (p: any) => (p ? { name: p.name, city: p.city, country: countryName(p.cc), cc: p.cc, lat: p.lat, lng: p.lng, first: Number(p.first) } : null);
  let anti: any = null;
  if (home) {
    const ap = { lat: -home.lat, lng: ((home.lng + 360) % 360) - 180 };
    const near = (await rows(tx, `select v.name, v.city, v.cc, v.lat, v.lng from venues v join checkins k on k.venue_id = v.id where v.lat is not null
      group by v.name, v.city, v.cc, v.lat, v.lng`)).reduce((a: any, p: any) => { const d = km(ap.lat, ap.lng, p.lat, p.lng); return !a || d < a.km ? { ...p, km: Math.round(d) } : a; }, null);
    anti = { home: { name: home.name, country: home.country, lat: home.lat, lng: home.lng }, point: ap,
      closest: near ? { ...near, country: countryName(near.cc) } : null };
  }
  const span = north && south ? Math.round(km(north.lat, 0, south.lat, 0)) : null;
  return { north: card(north), south: card(south), east: card(east), west: card(west), antipode: anti, north_south_km: span };
}
