/**
 * Countries, regions and cities visited, from points alone (no check-ins needed). DuckDB (points-history.ts) groups
 * the member's points into ~1 km cells per UTC day, privacy zones already left out; each cell is placed offline: its
 * country and region from the nearest GeoNames town (geo/where.ts), its city from the member's own places within 2 km
 * (their check-ins and saved places know the local name) or else the nearest major city within 25 km.
 */
import { sql } from "drizzle-orm";
import { queryRows, withMember } from "../db/client.js";
import { countryAt, kmBetween, majorCityAt } from "../geo/where.js";
import { history } from "./points-history.js";

type Row = { lat: number; lng: number; day: string; n: number; first: number };
type Acc = { days: Set<string>; first: number; last: number; points: number };
const add = (m: Map<string, Acc & Record<string, any>>, k: string, extra: Record<string, any>, r: Row) => {
  const a = m.get(k) ?? m.set(k, { ...extra, days: new Set(), first: Infinity, last: -Infinity, points: 0 }).get(k)!;
  a.days.add(r.day); a.first = Math.min(a.first, r.first); a.last = Math.max(a.last, r.first); a.points += r.n;
};
const out = (m: Map<string, Acc & Record<string, any>>) => [...m.values()].map(({ days, ...a }) => ({ ...a, days: days.size }))
  .sort((a, b) => b.days - a.days || b.points - a.points);

export async function visited(uid: string, from: number, to: number) {
  const rows = (await history(uid, from, to, { agg: "celldays", precision: 2, limit: 300_000 })) as Row[];
  // the member's own gazetteer: places they checked in at or saved, on a 0.05° grid
  const grid = new Map<string, { lat: number; lng: number; city: string; cc: string | null }[]>();
  const g = (lat: number, lng: number) => `${Math.floor(lat * 20)},${Math.floor(lng * 20)}`;
  if (rows.length) for (const v of await withMember(uid, (tx) => queryRows<{ lat: number; lng: number; city: string; cc: string | null }>(tx,
    sql`select lat, lng, city, cc from venues where city is not null and city <> '' and lat is not null and lng is not null limit 200000`))) {
    const k = g(v.lat, v.lng); (grid.get(k) ?? grid.set(k, []).get(k)!).push(v);
  }
  const cityNear = (lat: number, lng: number) => {
    let best: { city: string; cc: string | null } | null = null, d = 2;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
      for (const v of grid.get(`${Math.floor(lat * 20) + i},${Math.floor(lng * 20) + j}`) ?? []) {
        const k = kmBetween(lat, lng, v.lat, v.lng); if (k < d) { d = k; best = v; }
      }
    return best ?? majorCityAt(lat, lng);
  };
  const where = new Map<string, { cc: string; country: string; region: string; city: string | null } | null>();
  const countries = new Map<string, any>(), regions = new Map<string, any>(), cities = new Map<string, any>();
  const days = new Set<string>();
  for (const r of rows) {
    const key = `${r.lat},${r.lng}`;
    if (!where.has(key)) {
      const c = countryAt(r.lat, r.lng);
      const city = c ? cityNear(r.lat, r.lng) : null;
      where.set(key, c ? { ...c, city: city && (!city.cc || city.cc === c.cc) ? city.city : null } : null);
    }
    const w = where.get(key);
    days.add(r.day);
    if (!w) continue;
    add(countries, w.cc, { cc: w.cc, name: w.country }, r);
    if (w.region) add(regions, `${w.cc}|${w.region}`, { cc: w.cc, name: w.region }, r);
    if (w.city) add(cities, `${w.cc}|${w.city}`, { cc: w.cc, name: w.city }, r);
  }
  return { days: days.size, countries: out(countries), regions: out(regions), cities: out(cities) };
}
