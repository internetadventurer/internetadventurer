/**
 * Offline state/province normalization. Foursquare's `state` field is free text ("CA" vs "California", local
 * scripts, even postcodes), so the admin-1 region comes from coordinates: the nearest GeoNames populated place
 * (>= 1,000 people) within the venue's own country. Data: GeoNames, CC BY 4.0 (data/admin1.tsv.gz).
 */
import { sql } from "drizzle-orm";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import type { Tx } from "../db/client.js";
import { kvGet, kvSet, nowInt } from "../db/kv.js";
import { countryName } from "./taxonomy.js";

const CELL = 1.0;     // grid cell size in degrees
const MAX_RING = 4;   // search up to ~4 cells away (~450 km) before giving up
const VERSION = 4;  // bump to force a re-normalization of every venue
const BORDER_KM = 30; // a raw-text match this much farther than the nearest place still wins (border towns)

const OVERRIDES: Record<string, string> = { "State of Berlin": "Berlin", "City state Bremen": "Bremen",
  "Baden-Wurttemberg": "Baden-Württemberg", "Rheinland-Pfalz": "Rhineland-Palatinate", Basilicate: "Basilicata",
  "The Marches": "Marche", Canakkale: "Çanakkale", "Castille and León": "Castile and León",
  "Castille-La Mancha": "Castile-La Mancha", Valencia: "Valencian Community", "Long An Povince": "Long An",
  Murcia: "Region of Murcia", Asturias: "Asturias" };

export function tidy(name: string): string {
  let n = OVERRIDES[name] ?? name;
  for (const pre of ["Changwat ", "Chang Wat ", "Provincia de ", "Província de ", "Province of ", "İl "])
    if (n.startsWith(pre)) n = n.slice(pre.length);
  for (const suf of [" province", " Province", " Prefecture", " prefecture"])
    if (n.endsWith(suf)) n = n.slice(0, -suf.length);
  return n.trim();
}

type Point = [lat: number, lng: number, idx: number];
let index: { names: string[]; grid: Map<string, Map<string, Point[]>> } | undefined;

function load() {
  if (index) return index;
  const names: string[] = [];
  const grid = new Map<string, Map<string, Point[]>>();
  const text = gunzipSync(readFileSync(new URL("../data/admin1.tsv.gz", import.meta.url))).toString("utf8");
  for (const line of text.split("\n")) {
    if (!line) continue;
    if (line.startsWith("#S\t")) {
      names.push(...line.split("\t").slice(1).map((x) => tidy(x.slice(x.indexOf("|") + 1))));
      continue;
    }
    if (line.startsWith("#")) continue;
    const [cc, la, lo, i] = line.split("\t");
    const lat = Number(la), lng = Number(lo);
    let cells = grid.get(cc);
    if (!cells) grid.set(cc, (cells = new Map()));
    const key = `${Math.floor(lat / CELL)},${Math.floor(lng / CELL)}`;
    let pts = cells.get(key);
    if (!pts) cells.set(key, (pts = []));
    pts.push([lat, lng, Number(i)]);
  }
  return (index = { names, grid });
}

export const US_CODES: Record<string, string> = Object.fromEntries(
  ("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR "
   + "PA RI SC SD TN TX UT VT VA WA WV WI WY PR").split(" ").map((c, i) => [c, ["Alabama", "Alaska", "Arizona",
    "Arkansas", "California", "Colorado", "Connecticut", "Delaware", "District of Columbia", "Florida", "Georgia",
    "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa", "Kansas", "Kentucky", "Louisiana", "Maine", "Maryland",
    "Massachusetts", "Michigan", "Minnesota", "Mississippi", "Missouri", "Montana", "Nebraska", "Nevada",
    "New Hampshire", "New Jersey", "New Mexico", "New York", "North Carolina", "North Dakota", "Ohio", "Oklahoma",
    "Oregon", "Pennsylvania", "Rhode Island", "South Carolina", "South Dakota", "Tennessee", "Texas", "Utah",
    "Vermont", "Virginia", "Washington", "West Virginia", "Wisconsin", "Wyoming", "Puerto Rico"][i]]));
const RAW_ALIASES: Record<string, string> = { dc: "District of Columbia", "d.c.": "District of Columbia",
  "washington, d.c.": "District of Columbia", "washington dc": "District of Columbia", "calif.": "California" };
const NOISE = ["province", "changwat", "chang wat", "state of", "region of", "community of", "principality of", "il ",
  "provincia de", "prefecture", "county", "region", "state"];

/** Accent/case/boilerplate-insensitive key: 'Changwat Surat Thani' == 'Suratthani' == 'Surat Thani'. */
function fold(s?: string | null): string {
  if (!s) return "";
  let t = s.replaceAll("ı", "i").replaceAll("İ", "I").normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "");
  for (const w of NOISE) t = t.replaceAll(w, " ");
  return t.replace(/[^\p{L}\p{N}]/gu, "");
}

function hint(cc: string, raw?: string | null): string {
  if (!raw) return "";
  let r = raw.trim();
  if (cc === "US" && US_CODES[r.toUpperCase()]) r = US_CODES[r.toUpperCase()];
  return fold(RAW_ALIASES[r.toLowerCase()] ?? r);
}

/** Full English admin-1 name for a point, or null when unknown. Coordinates decide; near a border, Foursquare's
 * own state text breaks the tie if it names a region whose nearest place is within BORDER_KM of the nearest. */
function admin1(cc?: string | null, lat?: number | null, lng?: number | null, raw?: string | null): string | null {
  if (!cc || lat == null || lng == null) return null;
  const { names, grid } = load();
  const C = cc.toUpperCase();
  const cells = grid.get(C);
  if (!cells) return null;
  const ci = Math.floor(lat / CELL), cj = Math.floor(lng / CELL);
  const k = Math.cos((lat * Math.PI) / 180) ** 2;
  const per = new Map<number, number>();
  let best: number | null = null, bestD = Infinity;
  for (let ring = 0; ring <= MAX_RING; ring++) {
    for (let di = -ring; di <= ring; di++) for (let dj = -ring; dj <= ring; dj++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== ring) continue;
      for (const [la, lo, i] of cells.get(`${ci + di},${cj + dj}`) ?? []) {
        const d = (la - lat) ** 2 + k * (lo - lng) ** 2;
        if (d < (per.get(i) ?? Infinity)) per.set(i, d);
        if (d < bestD) { best = i; bestD = d; }
      }
    }
    if (best != null && Math.sqrt(bestD) + BORDER_KM / 111 <= ring * CELL * Math.sqrt(k)) break;
  }
  if (best == null) return null;
  const h = hint(C, raw);
  if (h && fold(names[best]) !== h) {
    const limit = Math.sqrt(bestD) + BORDER_KM / 111;
    for (const [i, d] of [...per].sort((a, b) => a[1] - b[1])) {
      if (Math.sqrt(d) > limit) break;
      if (fold(names[i]) === h) return names[i];
    }
  }
  return names[best];
}

const COUNTRY_LOCAL: Record<string, string[]> = { TR: ["turkiye", "turkey"], ES: ["espana", "spain"], DE: ["deutschland"],
  IT: ["italia"], MX: ["mexico"], JP: ["nihon", "nippon"], GR: ["ellada", "hellas"], HR: ["hrvatska"],
  TH: ["prathetthai", "thailand"], BR: ["brasil"], CH: ["schweiz", "suisse", "svizzera"], NL: ["nederland"],
  AT: ["osterreich"], PL: ["polska"], CZ: ["cesko"], PT: ["portugal"] };

/** Fallback when coordinates can't decide: keep the raw value only if it looks like a region name. */
function cleanRaw(s?: string | null, cc?: string | null): string | null {
  if (!s) return null;
  const t = s.trim();
  if (t.length <= 3 || /\d/.test(t)) return null;
  if (cc) {
    const f = fold(t);
    if (f === fold(countryName(cc)) || f === fold(cc) || (COUNTRY_LOCAL[cc.toUpperCase()] ?? []).includes(f)) return null;
  }
  return tidy(t);
}

export const stateOf = (cc?: string | null, lat?: number | null, lng?: number | null, raw?: string | null) =>
  admin1(cc, lat, lng, raw) ?? cleanRaw(raw, cc);

/** Every admin-1 name GeoNames knows for a country (to pick the matching geoBoundaries level). */
export function admin1Names(cc: string): Set<string> {
  const { names, grid } = load();
  const out = new Set<string>();
  for (const pts of grid.get(cc.toUpperCase())?.values() ?? []) for (const [, , i] of pts) out.add(names[i]);
  return out;
}

export function admin1Points(cc: string): [number, number, string][] {
  const { names, grid } = load();
  const out: [number, number, string][] = [];
  for (const pts of grid.get(cc.toUpperCase())?.values() ?? []) for (const [la, lo, i] of pts) out.push([la, lo, names[i]]);
  return out;
}

/** (Re)derive venues.state from coordinates; the original text stays in venues.state_raw. Places already assigned
 * to a boundary polygon (atlas) keep that region. Returns rows touched. */
export async function normalizeAll(tx: Tx, force = false): Promise<number> {
  const done = await kvGet(tx, "state_norm_version");
  const all = force || String(done) !== String(VERSION);
  const r = await tx.execute(sql`select id, cc, lat, lng, state_raw from venues v
    where (${all} or state_norm_at is null)
      and v.id not in (select venue_id from venue_areas where region is not null)`);
  const upd = (r.rows as any[]).map((v) => ({ id: v.id as string, state: stateOf(v.cc, v.lat, v.lng, v.state_raw) }));
  if (!upd.length && !all) return 0;
  for (let i = 0; i < upd.length; i += 1000) {
    const chunk = upd.slice(i, i + 1000);
    await tx.execute(sql`update venues v set state = u.state, state_norm_at = ${nowInt()}
      from (select * from json_to_recordset(${JSON.stringify(chunk)}::json) as x(id text, state text)) u
      where v.id = u.id`);
  }
  await kvSet(tx, "state_norm_version", VERSION);
  return upd.length;
}
