/**
 * Next journeys: where to go next, and what to do there. Everything you haven't seen yet from the Wonders
 * collections is grouped into trip-sized regions (unseen places within ~300 km of each other), and regions are
 * ranked by what's left there (greatest wonders count most), the places you saved, what other explorers love, how
 * much of it you've already seen and how far it is from home. Each region comes with an ordered route of must-sees,
 * suggested days, and places to eat and stay from your saves, discoveries and community favourites.
 */
import { sql } from "drizzle-orm";
import { db, queryRows, type Tx } from "../db/client.js";
import { SAVED_OR_LIKED } from "../fsq/lists.js";
import { countries, countryName } from "../geo/taxonomy.js";
import { WD_SET } from "./wdsets.js";
import type { visits as visitsFn } from "./collections.js";
import * as trips from "./trips.js";

type Visits = Awaited<ReturnType<typeof visitsFn>>;
const CLUSTER_KM = 300, BIG_CLUSTER_KM = 650, STOP_KM = 15, AREA_KM = 150;
/** Big countries: regions there are road-trip sized, so they're grouped wider and planned more loosely. */
const BIG = new Set(["US", "CA", "RU", "CN", "BR", "AU", "IN", "AR", "KZ", "DZ", "CD", "SA", "MX", "ID", "SD", "LY", "IR", "MN", "PE", "TD", "NE",
  "AO", "ML", "ZA", "CO", "ET", "BO", "MR", "EG", "TZ", "NG", "VE", "NA", "PK", "MZ", "TR", "CL", "ZM", "MM", "AF"]);
export const CONTINENTS: Record<string, string> = { NA: "North America", SA: "South America", EU: "Europe", AS: "Asia", AF: "Africa",
  OC: "Oceania", AN: "Antarctica" };
/** Every ranked list keeps at least one journey on each of these. */
const MUST = ["NA", "SA", "EU", "AS", "AF"];
const continentOf = (cc?: string | null) => (cc ? (countries()[cc.toUpperCase()]?.continentcode as string | undefined) ?? null : null);
const EAT = /restaurant|café|cafe|\bbar\b|food|bakery|pizza|steak|sushi|bistro|brasserie|tapas|coffee|diner|grill|kitchen|pub|wine|trattoria|taqueria|ramen|noodle|seafood/i;
const STAY = /hotel|hostel|resort|\binn\b|b&b|bed and breakfast|lodge|guest ?house|motel|ryokan/i;

/** How much one unseen place is worth, by collection (and rank inside ranked top-100 lists). */
function weight(collection: string, rank?: number | null): number {
  const set = WD_SET.get(collection);
  if (set) return set.section === "tastes" ? 0 : (set.weight ?? 1) * (rank != null && rank <= 20 ? 1.5 : 1);   // open-data sets
  const top = rank != null && rank <= 20;
  switch (collection) {
    case "top50": return 5;
    case "wonders": return 4;
    case "nature_regions": return 3;
    case "us_national_parks": return 2.5;
    case "monuments": return top ? 3 : 2;
    case "art_museums": return top ? 2.5 : 1.5;
    case "gardens": return top ? 2 : 1.2;
    case "unesco": return 1.5;
    case "world_national_parks": return 1;
    case "us_state_parks": return 0.3;
    default: return 1;
  }
}
const DAYS: Record<string, number> = { top50: 1, wonders: 1, nature_regions: 2, us_national_parks: 1.5, world_national_parks: 1, us_state_parks: 0.5,
  monuments: 0.5, art_museums: 0.5, gardens: 0.5, unesco: 0.5 };

const rad = (d: number) => (d * Math.PI) / 180;
function km(a: number, b: number, c: number, d: number) {
  const x = Math.sin(rad(c - a) / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(rad(d - b) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}
const norm = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

type Site = { key: string; name: string; cc: string | null; state: string | null; lat: number; lng: number; r: number;
  w: number; collections: { collection: string; id: string; rank: number | null }[]; days: number };

export async function recommend(tx: Tx, uid: string, v: Visits) {
  // one entry per real place: the same wonder can sit on several lists (top 50, monuments, UNESCO)
  const merged = new Map<string, Site>(), seenW = new Map<string, Site>();
  const grid = new Map<string, Site[]>();   // same place under other names: within a kilometre, same country
  const cell = (lat: number, lng: number) => `${Math.round(lat * 50)},${Math.round(lng * 50)}`;
  for (const s of v.sites) {
    const visited = v.visits.get(s.collection)?.has(s.id);
    const target = visited ? seenW : merged;
    const key = `${s.cc}|${norm(s.name)}`;
    const w = weight(s.collection, s.meta?.rank);
    if (w <= 0) continue;   // capitals, megacities and tastes aren't reasons to travel on their own
    const ex = target.get(key) ?? (grid.get(cell(s.lat, s.lng)) ?? []).find((x) => x.cc === s.cc && target.has(x.key) && km(x.lat, x.lng, s.lat, s.lng) <= 1);
    if (ex) {
      ex.w = Math.max(ex.w, w) + 0.5 * Math.min(ex.w, w);
      ex.collections.push({ collection: s.collection, id: s.id, rank: s.meta?.rank ?? null });
      ex.days = Math.max(ex.days, DAYS[s.collection] ?? 0.5);
    } else {
      const site: Site = { key, name: s.name, cc: s.cc, state: s.state, lat: s.lat, lng: s.lng, r: s.r, w,
        collections: [{ collection: s.collection, id: s.id, rank: s.meta?.rank ?? null }], days: (DAYS[s.collection] ?? 0.5) * (s.r > 10 ? 1.5 : 1) };
      target.set(key, site);
      const c = cell(s.lat, s.lng);
      (grid.get(c) ?? grid.set(c, []).get(c)!).push(site);
    }
  }
  const unseen = [...merged.values()].sort((a, b) => b.w - a.w), seen = [...seenW.values()];

  // context: home now, saved places not yet visited, food & lodging candidates, community favourites
  const homes = ((await trips.cached(tx)).homes ?? []) as any[];
  const home = homes.at(-1) ?? null;
  const saved = await queryRows(tx, sql`select v.id, v.name, v.lat, v.lng, v.category, v.city, v.score from venues v
    where v.lat is not null and v.is_private = 0 and v.id in (select venue_id from list_items where list_id in ${sql.raw(SAVED_OR_LIKED)}
      or list_id in (select id from lists where kind = 'discovered'))
      and v.id not in (select venue_id from checkins)`);
  const community = (await db().execute(sql`select cv.venue_id id, max(cv.name) name, avg(cv.lat) lat, avg(cv.lng) lng, max(cv.category) category,
      count(*)::int members, sum(cv.score) score
    from community_votes cv join "user" u on u.id = cv.user_id
    where cv.user_id <> ${uid} and u.role in ('admin', 'member') and coalesce(u.banned, false) = false
    group by cv.venue_id`)).rows as any[];
  // spatial grids (5° cells) so clustering and "what's nearby" look at neighbouring cells, not every place on Earth
  const seenG = grid5(seen), savedG = grid5(saved), communityG = grid5(community), unseenG = grid5(unseen);
  const near = <T extends { lat: number; lng: number }>(g: Grid<T>, lat: number, lng: number, r: number) =>
    g.around(lat, lng, r).filter((x) => km(lat, lng, x.lat, x.lng) <= r);

  // greedy clustering around the most valuable unseen places
  const used = new Set<string>(), regions: any[] = [];
  for (const seed of unseen) {
    if (used.has(seed.key)) continue;
    const radius = BIG.has(seed.cc ?? "") ? BIG_CLUSTER_KM : CLUSTER_KM;
    const members = unseenG.around(seed.lat, seed.lng, radius).filter((s) => !used.has(s.key) && s.cc != null === (seed.cc != null)
      && km(seed.lat, seed.lng, s.lat, s.lng) <= radius && (radius === CLUSTER_KM || s.cc === seed.cc)).sort((a, b) => b.w - a.w);
    members.forEach((m) => used.add(m.key));
    const lat = members.reduce((a, m) => a + m.lat, 0) / members.length, lng = members.reduce((a, m) => a + m.lng, 0) / members.length;
    const wonders = members.reduce((a, m) => a + m.w, 0);
    const seenHere = near(seenG, lat, lng, CLUSTER_KM);
    const seenShare = seenHere.reduce((a, s) => a + s.w, 0) / Math.max(1e-9, wonders + seenHere.reduce((a, s) => a + s.w, 0));
    const savedHere = near(savedG, lat, lng, CLUSTER_KM), communityHere = near(communityG, lat, lng, CLUSTER_KM);
    const distance = home ? Math.round(km(home.lat, home.lng, lat, lng)) : null;
    const score = (wonders + 0.15 * Math.min(savedHere.length, 200) + 0.3 * Math.min(communityHere.length, 60))
      * (1 - 0.4 * seenShare) * (distance == null ? 1 : 1 - 0.25 * Math.min(1, distance / 15000));
    regions.push({ seed, members, lat, lng, wonders, seenHere, seenShare, savedHere, communityHere, distance, score, radius });
  }
  regions.sort((a, b) => b.score - a.score);

  return regions.slice(0, 150).map((g, i) => {
    const route = order(g.members);
    const routeKm = route.slice(1).reduce((a, s, j) => a + km(route[j].lat, route[j].lng, s.lat, s.lng), 0);
    const days = Math.max(2, Math.ceil(route.reduce((a: number, s: Site) => a + s.days, 0) + routeKm / 350));
    // span: twice the farthest stop from the centre (cheap, and close enough to choose loose planning)
    const span = 2 * Math.max(0, ...route.map((a) => km(g.lat, g.lng, a.lat, a.lng)));
    // a large region is planned loosely: areas to base yourself in, and a range of days rather than an exact count
    const fuzzy = route.length > 10 || span > 700;
    const areas = fuzzy ? areasOf(route) : null;
    const ccs = ranked(route.map((s) => s.cc)), cc = ccs[0] ?? null;
    const state = cc === "US" && ccs.length === 1 ? mode(route.map((s) => s.state)) : null;
    const pick = (re: RegExp, k: number) => {
      const xs = [...g.savedHere.map((x: any) => ({ ...x, why: "saved" })), ...g.communityHere.map((x: any) => ({ ...x, why: "community" }))]
        .filter((x) => re.test(x.category ?? "") && route.some((s) => km(s.lat, s.lng, x.lat, x.lng) <= STOP_KM));
      const ded = new Map<string, any>();
      for (const x of xs) if (!ded.has(x.id)) ded.set(x.id, x);
      return [...ded.values()].sort((a, b) => (b.members ?? 0) - (a.members ?? 0) || (b.score ?? 0) - (a.score ?? 0)).slice(0, k)
        .map((x) => ({ id: x.id, name: x.name, category: x.category, city: x.city ?? null, why: x.why, lat: x.lat, lng: x.lng }));
    };
    const states = cc === "US" && ccs.length === 1 ? ranked(route.map((s) => s.state)) : [];
    const where = fuzzy && states.length > 1 ? `${states.slice(0, 3).join(", ")}${states.length > 3 ? ` +${states.length - 3}` : ""}, United States`
      : state ? `${state}, United States` : ccs.length ? ccs.slice(0, 3).map((c) => countryName(c) ?? c).join(" & ")
      + (ccs.length > 3 ? ` +${ccs.length - 3}` : "") : "Somewhere";
    return {
      id: slugId(g.seed), rank: i + 1, continent: continentOf(cc), fuzzy, span_km: Math.round(span),
      days_range: fuzzy ? [Math.max(2, Math.round(days * 0.75)), Math.round(days * 1.35)] : null, areas, name: `${where}: ${route.slice(0, 2).map((s) => s.name).join(" & ")}`, where, cc, state,
      lat: g.lat, lng: g.lng, score: Math.round(g.score * 10) / 10, distance_km: g.distance, long_haul: g.distance != null && g.distance > 5000,
      days, route_km: Math.round(routeKm), left: route.length, seen: g.seenHere.length, seen_pct: Math.round(100 * g.seenShare),
      saved: g.savedHere.length, community: g.communityHere.length,
      stops: route.map((s, j) => ({ order: j + 1, name: s.name, cc: s.cc, country: s.cc ? countryName(s.cc) : null, state: s.state, lat: s.lat, lng: s.lng,
        days: s.days, weight: Math.round(s.w * 10) / 10, collections: s.collections })),
      eat: pick(EAT, 6), stay: pick(STAY, 3),
    };
  });
}

type Grid<T> = { around: (lat: number, lng: number, r: number) => T[] };
/** Bucket points into 5° cells; `around` returns the points in every cell a circle of r km can touch. */
function grid5<T extends { lat: number; lng: number }>(xs: T[]): Grid<T> {
  const cells = new Map<string, T[]>();
  for (const x of xs) { const k = `${Math.floor(x.lat / 5)},${Math.floor(x.lng / 5)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(x); }
  return {
    around(lat, lng, r) {
      const dLat = r / 111, dLng = r / (111 * Math.max(0.05, Math.cos(rad(Math.min(89, Math.abs(lat) + dLat)))));
      const out: T[] = [];
      const y0 = Math.floor((lat - dLat) / 5), y1 = Math.floor((lat + dLat) / 5);
      const wrap = dLng >= 180;
      const x0 = wrap ? -36 : Math.floor((lng - dLng) / 5), x1 = wrap ? 35 : Math.floor((lng + dLng) / 5);
      for (let y = y0; y <= y1; y++) for (let xi = x0; xi <= x1; xi++) {
        const x = ((xi + 36) % 72 + 72) % 72 - 36;   // wrap across the antimeridian
        for (const p of cells.get(`${y},${x}`) ?? []) out.push(p);
      }
      return [...new Set(out)];
    },
  };
}

/** Group a long route into areas of nearby stops (in route order), each named for its main state or best place. */
function areasOf(route: Site[]) {
  const out: { name: string; lat: number; lng: number; days: number; stops: number[] }[] = [];
  route.forEach((s, i) => {
    const a = out.at(-1);
    if (a && km(a.lat, a.lng, s.lat, s.lng) <= AREA_KM) {
      a.stops.push(i); a.days += s.days;
      a.lat = (a.lat * (a.stops.length - 1) + s.lat) / a.stops.length; a.lng = (a.lng * (a.stops.length - 1) + s.lng) / a.stops.length;
    } else out.push({ name: "", lat: s.lat, lng: s.lng, days: s.days, stops: [i] });
  });
  for (const a of out) {
    const xs = a.stops.map((i) => route[i]);
    const best = [...xs].sort((x, y) => y.w - x.w)[0];
    const st = mode(xs.map((x) => x.state));
    a.name = st && xs.length > 2 ? `${best.name} & around ${st}` : xs.length > 1 ? `Around ${best.name}` : best.name;
    a.days = Math.max(1, Math.round(a.days));
  }
  return out;
}

/** The top 50, with at least one journey on every inhabited continent that has one (its best replaces the lowest). */
export function top50(regions: any[], n = 50) {
  const top = regions.slice(0, n);
  for (const c of MUST) {
    if (top.some((r) => r.continent === c)) continue;
    const best = regions.slice(n).find((r) => r.continent === c);
    if (!best) continue;
    const drop = [...top].reverse().find((r) => !r.continent_pick && top.filter((x) => x.continent === r.continent).length > 1);
    if (!drop) continue;
    top.splice(top.indexOf(drop), 1, { ...best, continent_pick: true });
  }
  return top.sort((a, b) => b.score - a.score).map((r, i) => ({ ...r, rank: i + 1 }));
}

/** A route through the stops: start at an end (farthest from the centre), then always the nearest next stop. */
function order(xs: Site[]): Site[] {
  if (xs.length < 3) return [...xs];
  const cLat = xs.reduce((a, s) => a + s.lat, 0) / xs.length, cLng = xs.reduce((a, s) => a + s.lng, 0) / xs.length;
  const left = [...xs];
  let cur = left.splice(left.reduce((bi, s, i) => (km(cLat, cLng, s.lat, s.lng) > km(cLat, cLng, left[bi].lat, left[bi].lng) ? i : bi), 0), 1)[0];
  const out = [cur];
  while (left.length) {
    const i = left.reduce((bi, s, j) => (km(cur.lat, cur.lng, s.lat, s.lng) < km(cur.lat, cur.lng, left[bi].lat, left[bi].lng) ? j : bi), 0);
    cur = left.splice(i, 1)[0];
    out.push(cur);
  }
  return out;
}

/** Distinct values, most frequent first. */
const ranked = <T>(xs: T[]) => {
  const m = new Map<T, number>();
  for (const x of xs) if (x != null) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]).map(([x]) => x);
};
const mode = <T>(xs: T[]) => {
  const m = new Map<T, number>();
  for (const x of xs) if (x != null) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};
const slugId = (s: Site) => `${s.collections[0].collection}-${s.collections[0].id}`.slice(0, 80);
