/**
 * Foursquare Open Source Places, the whole world, read straight from the primary bucket.
 *
 * The monthly ops job (internetadventurer-operations ia/jobs/places/fsq_os_to_r2.py) copies each release into
 * places/fsq-os/<release>/ as Parquet, twice over, like a library that shelves every book by call number and again by
 * shelf location:
 *   by-id/prefix=<2 hex>/…       sorted by fsq_place_id, small row groups: one place costs a footer and a row group
 *   by-country/country=<CC>/…    sorted along a Hilbert curve: a neighbourhood is a handful of row groups
 *   categories.parquet           the six-level category tree
 *   deltas.parquet               what changed since the last release (add, update, remove, merge) and merge redirects
 *   manifest.json                release, counts and the file list; places/fsq-os/latest.json points at it
 * Nothing goes through Postgres: each query reads only the byte ranges it needs (row-group min/max statistics prune the
 * rest), and footers stay in memory for the life of the function. The data is Apache 2.0 (attribution in Built with).
 */
import { parquetMetadataAsync, parquetReadObjects, type AsyncBuffer, type FileMetaData } from "hyparquet";
import * as storage from "./storage.js";

const ROOT = "places/fsq-os";
type Manifest = {
  release: string; imported_at: number; places: number; categories: number; countries: Record<string, number>;
  deltas: { added: number; updated: number; removed: number; merged: number; source: string };
  files: { by_id: Record<string, string[]>; by_country: Record<string, string[]>; categories: string; deltas: string; redirects?: string };
  columns: string[];
};
export type Place = Record<string, unknown> & { fsq_place_id: string; name: string | null; latitude: number | null; longitude: number | null };

// ------------------------------------------------------------------------------------------- the files ---
let manifestMemo: { at: number; m: Manifest | null } | null = null;
/** The current release's manifest, or null before the first import (remembered for ten minutes). */
async function manifest(): Promise<Manifest | null> {
  if (manifestMemo && Date.now() - manifestMemo.at < 600_000) return manifestMemo.m;
  let m: Manifest | null = null;
  if (storage.configured()) {
    const latest = await storage.get(`${ROOT}/latest.json`).then((r) => r?.json() as Promise<{ release: string } | undefined>).catch(() => undefined);
    if (latest?.release) m = await storage.get(`${ROOT}/${latest.release}/manifest.json`).then((r) => (r ? r.json() as Promise<Manifest> : null)).catch(() => null);
  }
  manifestMemo = { at: Date.now(), m };
  return m;
}

const footers = new Map<string, Promise<{ file: AsyncBuffer; meta: FileMetaData }>>();
/** A Parquet file in the bucket, with its footer parsed once and kept (the 64 most recent). */
function open(key: string) {
  let hit = footers.get(key);
  if (!hit) {
    hit = (async () => {
      const size = await storage.primarySize(key);
      if (size == null) throw Object.assign(new Error(`${key} is missing`), { status: 404 });
      const file: AsyncBuffer = { byteLength: size, slice: (start, end) => storage.readRange(key, start, end ?? size) };
      return { file, meta: await parquetMetadataAsync(file) };
    })();
    hit.catch(() => footers.delete(key));
    footers.set(key, hit);
    if (footers.size > 64) footers.delete(footers.keys().next().value!);
  } else { footers.delete(key); footers.set(key, hit); }   // most recently used last
  return hit;
}

type Range = { min: unknown; max: unknown };
const stats = (meta: FileMetaData, group: number, column: string): Range | null => {
  const c = meta.row_groups[group].columns.find((x) => x.meta_data?.path_in_schema.join(".") === column);
  const s = c?.meta_data?.statistics;
  return s && s.min_value != null && s.max_value != null ? { min: s.min_value, max: s.max_value } : null;
};
/** Rows of the row groups `keep` picks (by its statistics), from one file. */
async function scan(key: string, keep: (meta: FileMetaData, group: number) => boolean, columns?: string[]) {
  const { file, meta } = await open(key);
  const out: Record<string, unknown>[] = [];
  let start = 0;
  for (let g = 0; g < meta.row_groups.length; g++) {
    const n = Number(meta.row_groups[g].num_rows);
    if (keep(meta, g)) out.push(...(await parquetReadObjects({ file, metadata: meta, columns, rowStart: start, rowEnd: start + n })));
    start += n;
  }
  return out;
}
/** Plain JSON values: BigInt counts become numbers, binary geometry becomes hex. */
const plain = (row: Record<string, unknown>): Record<string, unknown> =>
  JSON.parse(JSON.stringify(row, (_k, v) => typeof v === "bigint" ? Number(v) : v instanceof Uint8Array ? Buffer.from(v).toString("hex") : v));

// ------------------------------------------------------------------------------------------- the queries ---
const ID = /^[0-9a-f]{24}$/;
async function byId(m: Manifest, id: string, columns?: string[]): Promise<Record<string, unknown> | null> {
  for (const key of m.files.by_id[id.slice(0, 2)] ?? []) {
    const rows = await scan(key, (meta, g) => { const s = stats(meta, g, "fsq_place_id"); return !s || (String(s.min) <= id && id <= String(s.max)); }, columns);
    const hit = rows.find((r) => r.fsq_place_id === id);
    if (hit) return hit;
  }
  return null;
}
/** Where a merged place went (the release's merge redirects), or null. */
async function redirect(m: Manifest, id: string): Promise<string | null> {
  if (!m.files.redirects) return null;
  const rows = await scan(m.files.redirects, (meta, g) => { const s = stats(meta, g, "fsq_place_id"); return !s || (String(s.min) <= id && id <= String(s.max)); });
  const to = rows.find((r) => r.fsq_place_id === id)?.redirect;
  return typeof to === "string" && ID.test(to) ? to : null;
}

/** One place with every column of the release, following merges (at most three hops). */
export async function place(id: string): Promise<{ release: string; place: Place | null; redirected_from?: string }> {
  if (!ID.test(id)) throw Object.assign(new Error("A Foursquare place id is 24 hex characters."), { status: 400 });
  const m = await manifest();
  if (!m) throw Object.assign(new Error("Foursquare Open Source Places hasn't been imported yet."), { status: 404 });
  let at = id;
  for (let hop = 0; hop < 3; hop++) {
    const row = await byId(m, at);
    if (row) return { release: m.release, place: plain(row) as Place, ...(at !== id ? { redirected_from: id } : {}) };
    const next = await redirect(m, at);
    if (!next || next === at) break;
    at = next;
  }
  return { release: m.release, place: null };
}

const NEAR_COLUMNS = ["fsq_place_id", "name", "latitude", "longitude", "address", "locality", "region", "fsq_category_ids", "fsq_category_labels", "date_closed"];
/** Places within `radius` metres of a point in one country, nearest first (open places unless `closed`). */
export async function near(q: { country: string; lat: number; lng: number; radius?: number; limit?: number; closed?: boolean }) {
  const cc = q.country.toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc) || !Number.isFinite(q.lat) || !Number.isFinite(q.lng) || Math.abs(q.lat) > 90 || Math.abs(q.lng) > 180)
    throw Object.assign(new Error("Give a two-letter country and a latitude and longitude."), { status: 400 });
  const radius = Math.min(Math.max(q.radius ?? 250, 10), 5_000), limit = Math.min(Math.max(q.limit ?? 50, 1), 200);
  const m = await manifest();
  if (!m) throw Object.assign(new Error("Foursquare Open Source Places hasn't been imported yet."), { status: 404 });
  const dLat = radius / 111_320, dLng = radius / (111_320 * Math.max(Math.cos((q.lat * Math.PI) / 180), 0.01));
  const box = { s: q.lat - dLat, n: q.lat + dLat, w: q.lng - dLng, e: q.lng + dLng };
  const inBox = (meta: FileMetaData, g: number) => {
    const la = stats(meta, g, "latitude"), lo = stats(meta, g, "longitude");
    return !la || !lo || (Number(la.max) >= box.s && Number(la.min) <= box.n && Number(lo.max) >= box.w && Number(lo.min) <= box.e);
  };
  const found: (Record<string, unknown> & { distance_m: number })[] = [];
  for (const key of m.files.by_country[cc] ?? [])
    for (const r of await scan(key, inBox, NEAR_COLUMNS)) {
      const d = metres(q.lat, q.lng, Number(r.latitude), Number(r.longitude));
      if (d <= radius && (q.closed || r.date_closed == null)) found.push({ ...plain(r), distance_m: Math.round(d) });
    }
  return { release: m.release, places: found.sort((a, b) => a.distance_m - b.distance_m).slice(0, limit) };
}
function metres(lat1: number, lng1: number, lat2: number, lng2: number) {
  const r = Math.PI / 180, a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lng2 - lng1) * r) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(a));
}

let categoryMemo: { release: string; rows: Record<string, unknown>[] } | null = null;
/** The whole category tree (about a thousand rows, six levels), for the current release. */
export async function categories() {
  const m = await manifest();
  if (!m) throw Object.assign(new Error("Foursquare Open Source Places hasn't been imported yet."), { status: 404 });
  if (categoryMemo?.release !== m.release) categoryMemo = { release: m.release, rows: (await scan(m.files.categories, () => true)).map(plain) };
  return { release: m.release, categories: categoryMemo.rows };
}

/** For Admin › Data: what's imported, from when, and how big. */
export async function status() {
  const m = await manifest().catch(() => null);
  if (!m) return { imported: false as const, runner: "GitHub Actions ia-fsq-os, monthly (internetadventurer-operations)" };
  return { imported: true as const, release: m.release, imported_at: m.imported_at, places: m.places, categories: m.categories,
    countries: Object.keys(m.countries).length, deltas: m.deltas, runner: "GitHub Actions ia-fsq-os, monthly (internetadventurer-operations)" };
}
