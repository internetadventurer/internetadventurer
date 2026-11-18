/**
 * Where a coordinate is, offline: the country and admin-1 region of the nearest GeoNames populated place (>= 1,000
 * people, data/admin1.tsv.gz) within about 450 km, and the nearest major city (data/geo_small.json.gz seeds) within
 * 25 km. Out at sea, nothing. Approximate at borders, like any nearest-place lookup. Data: GeoNames, CC BY 4.0.
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { countryName } from "./taxonomy.js";

const CELL = 1;
type Ref = [lat: number, lng: number, cc: string, name: string];
let idx: { places: Map<string, Ref[]>; cities: Map<string, Ref[]> } | undefined;
const keyOf = (lat: number, lng: number) => `${Math.floor(lat / CELL)},${Math.floor(lng / CELL)}`;
const put = (m: Map<string, Ref[]>, r: Ref) => { const k = keyOf(r[0], r[1]); (m.get(k) ?? m.set(k, []).get(k)!).push(r); };

function load() {
  if (idx) return idx;
  const places = new Map<string, Ref[]>(), cities = new Map<string, Ref[]>();
  const names: string[] = [];
  for (const line of gunzipSync(readFileSync(new URL("../data/admin1.tsv.gz", import.meta.url))).toString("utf8").split("\n")) {
    if (!line) continue;
    if (line.startsWith("#S\t")) { names.push(...line.split("\t").slice(1).map((x) => x.slice(x.indexOf("|") + 1))); continue; }
    if (line.startsWith("#")) continue;
    const [cc, la, lo, i] = line.split("\t");
    put(places, [Number(la), Number(lo), cc, names[Number(i)] ?? ""]);
  }
  const geo = JSON.parse(gunzipSync(readFileSync(new URL("../data/geo_small.json.gz", import.meta.url))).toString());
  for (const s of geo.seeds ?? []) if (Number.isFinite(s.lat) && Number.isFinite(s.lng)) put(cities, [s.lat, s.lng, s.cc, s.name]);
  return (idx = { places, cities });
}

/** Kilometres between two points (equirectangular: plenty for "nearest within a few hundred km"). */
export function kmBetween(aLat: number, aLng: number, bLat: number, bLng: number) {
  const r = Math.PI / 180, x = (bLng - aLng) * r * Math.cos(((aLat + bLat) / 2) * r), y = (bLat - aLat) * r;
  return Math.sqrt(x * x + y * y) * 6371;
}

function nearest(m: Map<string, Ref[]>, lat: number, lng: number, maxKm: number, rings: number): Ref | null {
  const ci = Math.floor(lat / CELL), cj = Math.floor(lng / CELL);
  let best: Ref | null = null, bestD = Infinity;
  for (let ring = 0; ring <= rings; ring++) {
    for (let di = -ring; di <= ring; di++) for (let dj = -ring; dj <= ring; dj++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== ring) continue;
      const j = ((cj + dj + 180) % 360 + 360) % 360 - 180;   // across the antimeridian
      for (const r of m.get(`${ci + di},${j}`) ?? []) { const d = kmBetween(lat, lng, r[0], r[1]); if (d < bestD) { best = r; bestD = d; } }
    }
    if (best && bestD <= ring * CELL * 111 * Math.max(0.2, Math.cos((lat * Math.PI) / 180))) break;   // nothing closer in a farther ring
  }
  return best && bestD <= maxKm ? best : null;
}

/** The country (and admin-1 region) a point is in, or null at sea / far from any town. */
export function countryAt(lat: number, lng: number): { cc: string; country: string; region: string } | null {
  const r = nearest(load().places, lat, lng, 450, 4);
  return r ? { cc: r[2], country: countryName(r[2]), region: r[3] } : null;
}

/** The nearest major city within 25 km, or null. */
export function majorCityAt(lat: number, lng: number): { city: string; cc: string } | null {
  const r = nearest(load().cities, lat, lng, 25, 1);
  return r ? { city: r[3], cc: r[2] } : null;
}
