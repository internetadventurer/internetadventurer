/**
 * Trips inferred from a member's checkin history (private to the member; only counts go public).
 *
 * 1. Areas: cities (country + state + city) are grouped around their busiest city: every city within `merge_km`
 *    of an area's anchor joins it, so Kyoto, Osaka and Nara become one area but nearby areas don't chain together.
 * 2. Homes over time: for every month, home is the area with the most distinct checkin days in the five months
 *    around it (at least HOME_MIN_DAYS), so moves are picked up and a long trip doesn't become "home". Months
 *    without a clear winner keep the previous home; the Foursquare home city breaks near-ties.
 * 3. Trips: a run of checkins more than `away_km` from that month's home. A trip ends at the first checkin back
 *    home or after `gap_days` without checkins; trips need at least two checkins. Checkins to a whole country or
 *    state sit at its middle, often far from where you are: they're ignored when the checkin before was in the same
 *    country, so they never start or split a trip.
 * 4. Member edits (kv, keyed by stable checkin ids so they survive recomputes): rename, hide, merge a trip with the
 *    next one, split a trip at a checkin.
 */
import * as instagram from "./instagram.js";
import * as places from "./places.js";
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Tx } from "../db/client.js";
import { kvGet, kvSet } from "../db/kv.js";
import { countryName, km } from "../geo/taxonomy.js";

/** @public (tests) */
export const DEFAULTS = { away_km: 80, merge_km: 150, gap_days: 4 };
const LIMITS: Record<keyof typeof DEFAULTS, [number, number]> = { away_km: [20, 1000], merge_km: [10, 500], gap_days: [1, 30] };
const HOME_MIN_DAYS = 8, HOME_WINDOW = 2, MIN_CHECKINS = 2;
type Settings = typeof DEFAULTS;
type Edits = { names: Record<string, string>; hidden: string[]; merge_next: string[]; splits: string[] };
type Row = { id: string; ts: number; tz: number; venue: string | null; category: string | null; lat: number; lng: number;
  city: string | null; state: string | null; cc: string | null };

const ROWS = `select k.id, k.created_at ts, coalesce(k.tz_offset, 0) tz, v.name venue, v.category, v.lat, v.lng,
  v.city, v.state, v.cc from checkins k join venues v on v.id = k.venue_id
  where v.lat is not null and v.lng is not null`;

// ----------------------------------------------------------------------------------------- settings / edits ---
async function settings(tx: Tx): Promise<Settings> {
  const s = { ...DEFAULTS, ...((await kvGet(tx, "trip_settings")) ?? {}) };
  return { away_km: s.away_km, merge_km: s.merge_km, gap_days: s.gap_days };
}

/** Clamp to sane ranges; null (or {}) resets to the defaults. */
export async function saveSettings(tx: Tx, body: Partial<Settings> | null): Promise<Settings> {
  if (!body || !Object.keys(body).length) { await kvSet(tx, "trip_settings", {}); return settings(tx); }
  const s = await settings(tx);
  for (const [k, [lo, hi]] of Object.entries(LIMITS) as [keyof Settings, [number, number]][])
    if (body[k] != null) s[k] = Math.max(lo, Math.min(hi, Math.trunc(Number(body[k]))));
  await kvSet(tx, "trip_settings", s);
  return s;
}

async function edits(tx: Tx): Promise<Edits> {
  const e = (await kvGet<any>(tx, "trip_edits")) ?? {};
  return { names: e.names ?? {}, hidden: e.hidden ?? [], merge_next: e.merge_next ?? [], splits: e.splits ?? [] };
}

// ----------------------------------------------------------------------------------------------- inference ---
const REGION_CATEGORIES = new Set(["country", "state", "state / province", "province", "region", "administrative region",
  "states & municipalities", "county", "prefecture"]);

/** A checkin to a whole country / state / province rather than a place in it. @public (tests) */
export function isRegion(r: Pick<Row, "category" | "venue" | "city" | "cc" | "state">): boolean {
  if (REGION_CATEGORIES.has((r.category ?? "").trim().toLowerCase())) return true;
  const name = (r.venue ?? "").trim().toLowerCase();
  return !r.city && Boolean(name) && [countryName(r.cc).toLowerCase(), (r.state ?? "").trim().toLowerCase()].includes(name);
}

/** Ignore country/state checkins made in the same country as the checkin before them. */
function dropRegionCheckins<T extends Row>(rows: T[]): T[] {
  const out: T[] = [];
  let prevCc: string | null = null;
  for (const r of rows) {
    if (isRegion(r) && prevCc && r.cc === prevCc) continue;
    out.push(r);
    prevCc = r.cc || prevCc;
  }
  return out;
}

const local = (r: { ts: number; tz: number }) => new Date((r.ts + r.tz * 60) * 1000);
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const ym = (d: Date) => d.toISOString().slice(0, 7);
const hm = (d: Date) => d.toISOString().slice(11, 16);
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const r1 = (x: number) => Math.round(x * 10) / 10;
const cityKey = (r: Row) => r.city ? `${r.cc ?? ""}|${r.state ?? ""}|${r.city.trim()}` : `~${r1(r.lat)},${r1(r.lng)}`;
type Anchor = { name: string; cc: string | null; lat: number; lng: number };
const mostCommon = <K>(m: Map<K, number>) => [...m].sort((a, b) => b[1] - a[1]);
const bump = <K>(m: Map<K, number>, k: K, n = 1) => m.set(k, (m.get(k) ?? 0) + n);

/** city key -> area id, and area id -> anchor. */
function areas(rows: Row[], mergeKm: number): { cityArea: Map<string, number>; anchors: Anchor[] } {
  const cities = new Map<string, { n: number; lat: number; lng: number; name: string; cc: string | null }>();
  for (const r of rows) {
    const k = cityKey(r);
    const c = cities.get(k) ?? { n: 0, lat: 0, lng: 0, name: r.city || r.state || countryName(r.cc) || "Somewhere", cc: r.cc };
    c.n++; c.lat += r.lat; c.lng += r.lng;
    cities.set(k, c);
  }
  for (const c of cities.values()) { c.lat /= c.n; c.lng /= c.n; }
  const anchors: Anchor[] = [];
  const cityArea = new Map<string, number>();
  for (const [key, c] of [...cities].sort((a, b) => b[1].n - a[1].n || (a[0] < b[0] ? -1 : 1))) {
    let best: [number, number] | null = null;
    anchors.forEach((a, aid) => { const d = km(c.lat, c.lng, a.lat, a.lng); if (!best || d < best[0]) best = [d, aid]; });
    if (best && best[0] <= mergeKm) cityArea.set(key, best[1]);
    else { cityArea.set(key, anchors.length); anchors.push({ name: c.name, cc: c.cc, lat: c.lat, lng: c.lng }); }
  }
  return { cityArea, anchors };
}

/** month ("YYYY-MM") -> home area id. */
function homes(rows: Row[], cityArea: Map<string, number>, anchors: Anchor[], homeCity?: string | null): Map<string, number | null> {
  const days = new Map<string, Map<number, Set<string>>>();
  for (const r of rows) {
    const d = local(r), m = ym(d), aid = cityArea.get(cityKey(r))!;
    const per = days.get(m) ?? new Map();
    per.set(aid, (per.get(aid) ?? new Set()).add(ymd(d)));
    days.set(m, per);
  }
  if (!days.size) return new Map();
  const ks = [...days.keys()].sort();
  const months: string[] = [];
  let [y, mo] = ks[0].split("-").map(Number);
  for (;;) {
    const s = `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}`;
    if (s > ks.at(-1)!) break;
    months.push(s);
    if (++mo > 12) { y++; mo = 1; }
  }
  const hint = (homeCity ?? "").split(",")[0].trim().toLowerCase();
  const out = new Map<string, number | null>();
  let prev: number | null = null;
  months.forEach((month, i) => {
    const score = new Map<number, number>();
    for (const w of months.slice(Math.max(0, i - HOME_WINDOW), i + HOME_WINDOW + 1))
      for (const [aid, ds] of days.get(w) ?? []) bump(score, aid, ds.size);
    const ranked = mostCommon(score);
    let pick: number | null = null;
    if (ranked.length && ranked[0][1] >= HOME_MIN_DAYS) {
      pick = ranked[0][0];
      if (hint && ranked.length > 1 && ranked[1][1] >= 0.9 * ranked[0][1] && anchors[ranked[1][0]].name.toLowerCase() === hint)
        pick = ranked[1][0];
    }
    if (pick == null) pick = prev;
    out.set(month, pick);
    prev = pick;
  });
  const firstKnown = [...out.values()].find((h) => h != null) ?? null;   // before the first clear month
  for (const [m, h] of out) if (h == null) out.set(m, firstKnown);
  return out;
}

function homePeriods(monthHome: Map<string, number | null>, anchors: Anchor[]) {
  const out: any[] = [];
  for (const month of [...monthHome.keys()].sort()) {
    const aid = monthHome.get(month);
    if (aid == null) continue;
    if (out.length && out.at(-1).area === aid) out.at(-1).to = month;
    else {
      const a = anchors[aid];
      out.push({ area: aid, from: month, to: month, name: a.name, cc: a.cc, country: a.cc ? countryName(a.cc) : null,
        lat: a.lat, lng: a.lng });
    }
  }
  return out;
}

/** Groups of checkin rows, one per trip, before merges. */
function segment(rows: Row[], anchors: Anchor[], monthHome: Map<string, number | null>, s: Settings, e: Edits): Row[][] {
  const splits = new Set(e.splits), gap = s.gap_days * 86400;
  const trips: Row[][] = [];
  let cur: Row[] = [];
  const close = () => { if (cur.length >= MIN_CHECKINS || (cur.length && splits.has(cur[0].id))) trips.push(cur); cur = []; };
  for (const r of rows) {
    const hid = monthHome.get(ym(local(r)));
    const home = hid != null ? anchors[hid] : null;
    const away = home != null && km(r.lat, r.lng, home.lat, home.lng) > s.away_km;
    if (cur.length && (splits.has(r.id) || !away || r.ts - cur.at(-1)!.ts > gap)) close();
    if (away) cur.push(r);
  }
  close();
  return trips;
}

function tripName(stops: any[], countries: string[]): string {
  const by = new Map<string, number>();
  for (const st of stops) bump(by, st.name, st.checkins);
  const top = mostCommon(by).slice(0, 2).map(([n]) => n);
  const places = top.join(" & ") + (by.size > 2 ? ` +${by.size - 2}` : "");
  if (countries.length === 1) return top.includes(countries[0]) ? places : `${places}, ${countries[0]}`;
  if (countries.length === 2) return `${places} · ${countries[0]} & ${countries[1]}`;
  return `${places} · ${countries.length} countries`;
}

const uniq = <T>(xs: T[]) => [...new Set(xs)];

function summarize(group: Row[], cityArea: Map<string, number>, anchors: Anchor[], monthHome: Map<string, number | null>, e: Edits) {
  const tid = group[0].id;
  const start = local(group[0]), end = local(group.at(-1)!);
  const stops: any[] = [];
  let dist = 0;
  group.forEach((r, i) => {
    const aid = cityArea.get(cityKey(r))!;
    if (i) dist += km(group[i - 1].lat, group[i - 1].lng, r.lat, r.lng);
    const day = ymd(local(r));
    if (stops.length && stops.at(-1).area === aid) { stops.at(-1).checkins++; stops.at(-1).last = day; }
    else {
      const a = anchors[aid];
      stops.push({ area: aid, name: a.name, cc: a.cc, checkins: 1, first: day, last: day,
        lat: Math.round(a.lat * 1e4) / 1e4, lng: Math.round(a.lng * 1e4) / 1e4 });
    }
  });
  const hid = monthHome.get(ym(start));
  const home = hid != null ? anchors[hid] : null;
  if (home) { // the legs out and back
    dist += km(home.lat, home.lng, group[0].lat, group[0].lng) + km(group.at(-1)!.lat, group.at(-1)!.lng, home.lat, home.lng);
  }
  const countries = uniq(stops.filter((s) => s.cc).map((s) => countryName(s.cc)));
  const cities = new Map<string, number>();
  for (const r of group) bump(cities, r.city || r.state || "");
  const days = (Date.parse(ymd(end)) - Date.parse(ymd(start))) / 86400000 + 1;
  const auto = tripName(stops, countries);
  return { id: tid, name: e.names[tid] || auto, auto_name: auto, renamed: tid in e.names, hidden: e.hidden.includes(tid),
    merged: e.merge_next.includes(tid), start: ymd(start), end: ymd(end), start_ts: group[0].ts, end_ts: group.at(-1)!.ts,
    year: start.getUTCFullYear(), days, nights: days - 1, checkins: group.length, km: Math.round(dist), countries,
    ccs: uniq(stops.filter((s) => s.cc).map((s) => s.cc)), cities: mostCommon(cities).map(([c]) => c).filter(Boolean).slice(0, 12),
    stops, home: home?.name ?? null };
}
type Trip = ReturnType<typeof summarize>;

function years(trips: Trip[]) {
  const by = new Map<number, any>();
  for (const t of trips) {
    if (t.hidden) continue;
    const y = by.get(t.year) ?? { year: t.year, trips: 0, days: 0, km: 0, countries: new Set<string>(), dest: new Map(), longest: null };
    y.trips++; y.days += t.days; y.km += t.km;
    t.countries.forEach((c) => y.countries.add(c));
    for (const st of t.stops) bump(y.dest, st.name);
    if (!y.longest || t.days > y.longest.days) y.longest = { id: t.id, name: t.name, days: t.days };
    by.set(t.year, y);
  }
  return [...by.values()].sort((a, b) => b.year - a.year).map(({ countries, dest, ...y }) =>
    ({ ...y, countries: [...countries].sort(), top: mostCommon(dest as Map<string, number>).slice(0, 3).map(([n]) => n) }));
}

/** @public (tests) */
export async function compute(tx: Tx) {
  const s = await settings(tx), e = await edits(tx);
  const rows = dropRegionCheckins((await tx.execute(sql.raw(`${ROWS} order by k.created_at, k.id`))).rows as Row[]);
  const { cityArea, anchors } = areas(rows, s.merge_km);
  const monthHome = homes(rows, cityArea, anchors, (await kvGet<any>(tx, "profile"))?.homeCity);
  const merged: Row[][] = [];
  const joins = new Set(e.merge_next);  // "merge with next": the trip that follows joins this one (once per flag)
  for (const g of segment(rows, anchors, monthHome, s, e)) {
    const last = merged.at(-1);
    const flag = last ? [...last].reverse().find((c) => joins.has(c.id))?.id : undefined;
    if (last && flag) { joins.delete(flag); last.push(...g); } else merged.push([...g]);
  }
  const trips = merged.map((g) => summarize(g, cityArea, anchors, monthHome, e)).sort((a, b) => b.start_ts - a.start_ts);
  const visible = trips.filter((t) => !t.hidden);
  return { settings: s, defaults: DEFAULTS, limits: LIMITS, homes: homePeriods(monthHome, anchors), trips, years: years(trips),
    totals: { trips: visible.length, days: visible.reduce((n, t) => n + t.days, 0),
      countries: new Set(visible.flatMap((t) => t.countries)).size } };
}
type TripsData = Awaited<ReturnType<typeof compute>>;

/** Recomputed only when the data, the settings or the edits change (one kv read otherwise). */
export async function cached(tx: Tx): Promise<TripsData> {
  const key = createHash("sha1").update(JSON.stringify([await kvGet(tx, "data_version", 0), await settings(tx), await edits(tx)])).digest("hex");
  const snap = await kvGet<any>(tx, "snap_trips");
  if (snap?.key === key) return snap.data;
  const data = await compute(tx);
  await kvSet(tx, "snap_trips", { key, data });
  return data;
}

/** What a public profile may show: counts per year, nothing about where or when. */
export const publicCounts = (d: TripsData) => ({ total: d.totals.trips, days: d.totals.days,
  years: d.years.map((y) => ({ year: y.year, trips: y.trips, days: y.days })) });

// ------------------------------------------------------------------------------------------------- details ---
export async function checkinsOf(tx: Tx, t: Pick<Trip, "start_ts" | "end_ts">) {
  const rows = (await tx.execute(sql`${sql.raw(ROWS)} and k.created_at between ${t.start_ts} and ${t.end_ts}
    order by k.created_at, k.id`)).rows as Row[];
  return rows.map((r) => { const d = local(r); return { id: r.id, at: `${ymd(d)} ${hm(d)}`, venue: r.venue, category: r.category,
    city: r.city || r.state, cc: r.cc, lat: r.lat, lng: r.lng }; });
}

export class EditError extends Error {}

export async function applyEdit(tx: Tx, tripId: string, action: string, body: any, data: TripsData): Promise<void> {
  const trip = data.trips.find((t) => t.id === tripId);
  if (!trip) throw new EditError("No such trip.");
  const e = await edits(tx);
  if (action === "rename") {
    const name = String(body?.name ?? "").trim().slice(0, 120);
    if (name) e.names[tripId] = name; else delete e.names[tripId];
  } else if (action === "hide") {
    e.hidden = e.hidden.filter((x) => x !== tripId).concat(body?.hidden ?? true ? [tripId] : []);
  } else if (action === "merge_next") {
    const ordered = [...data.trips].sort((a, b) => a.start_ts - b.start_ts);
    if (ordered.at(-1)!.id === tripId) throw new EditError("This is your most recent trip; there's nothing after it to merge.");
    if (!e.merge_next.includes(tripId)) e.merge_next.push(tripId);
  } else if (action === "unmerge") {
    e.merge_next = e.merge_next.filter((x) => x !== tripId);
  } else if (action === "split") {
    const ids = (await checkinsOf(tx, trip)).map((c) => c.id);
    if (!ids.includes(body?.checkin_id) || body.checkin_id === ids[0]) throw new EditError("Pick a checkin after the first one to start the new trip at.");
    e.splits = [...new Set([...e.splits, body.checkin_id])].sort();
    e.merge_next = e.merge_next.filter((x) => x !== tripId);   // a split undoes a merge across it
  } else throw new EditError(`Unknown action '${action}'.`);
  await kvSet(tx, "trip_edits", e);
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Every visible trip (or one) as a folder: its route and its checkins, with timestamps. */
export async function kml(tx: Tx, data: TripsData, tripId?: string): Promise<string> {
  const trips = data.trips.filter((t) => (tripId ? t.id === tripId : !t.hidden));
  const parts = ['<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document>',
    `<name>${esc(tripId && trips.length ? trips[0].name : "My trips")}</name>`,
    '<Style id="route"><LineStyle><color>ffd47a1e</color><width>3</width></LineStyle></Style>',
    '<Style id="stop"><IconStyle><scale>0.7</scale><Icon><href>https://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle></Style>'];
  for (const t of [...trips].sort((a, b) => a.start_ts - b.start_ts)) {
    const cs = await checkinsOf(tx, t);
    const desc = `${t.start} → ${t.end} · ${t.days} days · ${t.checkins} checkins · ${t.countries.join(", ")}`;
    parts.push(`<Folder><name>${esc(t.name)} (${t.start})</name><description>${esc(desc)}</description>`,
      `<TimeSpan><begin>${t.start}</begin><end>${t.end}</end></TimeSpan>`,
      `<Placemark><name>Route</name><styleUrl>#route</styleUrl><LineString><tessellate>1</tessellate><coordinates>${cs.map((c) => `${c.lng},${c.lat}`).join(" ")}</coordinates></LineString></Placemark>`);
    for (const c of cs)
      parts.push(`<Placemark><name>${esc(c.venue ?? "")}</name><styleUrl>#stop</styleUrl><description>${esc([c.category, c.city, c.at].filter(Boolean).join(" · "))}</description>`
        + `<TimeStamp><when>${c.at.replace(" ", "T")}</when></TimeStamp><Point><coordinates>${c.lng},${c.lat}</coordinates></Point></Placemark>`);
    parts.push("</Folder>");
  }
  parts.push("</Document></kml>\n");
  return parts.join("");
}

// ------------------------------------------------------------------------------------------------ journals ---
type PhotoRef = { id: string; checkin_id: string; ts: number; width?: number; height?: number; src: string; thumb: string };

/** Photo references embedded in a checkin (photos stay hosted by Foursquare). */
function photoRefs(raw: any, checkinId: string, ts: number): PhotoRef[] {
  return (raw?.photos?.items ?? []).filter((p: any) => p.id && p.prefix && p.suffix).map((p: any) => ({ id: p.id,
    checkin_id: checkinId, ts: p.createdAt ?? ts, width: p.width, height: p.height,
    src: `${p.prefix}original${p.suffix}`, thumb: `${p.prefix}500x500${p.suffix}` }));
}

/** People tagged on a checkin ("with"). */
function companions(raw: any, firstNamesOnly = false): string[] {
  return (raw?.with ?? []).map((u: any) => {
    const first = String(u.firstName ?? "").trim(), last = String(u.lastName ?? "").trim();
    return firstNamesOnly ? first : [first, last].filter(Boolean).join(" ");
  }).filter(Boolean);
}

const and = (items: (string | null | undefined)[]) => {
  const xs = uniq(items.filter(Boolean) as string[]);
  return xs.length === 1 ? xs[0] : xs.length ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : "";
};

/** A day-by-day write-up of a trip: places, your shouts, who you were with and your photos. */
export async function journal(tx: Tx, t: Trip, isPublic = false) {
  const days = new Map<string, any>();
  const people = new Map<string, number>();
  let photos = 0;
  const rows = (await tx.execute(sql`select k.id, k.created_at ts, coalesce(k.tz_offset, 0) tz, k.shout, k.raw, v.name venue,
      v.category, v.city, v.state, v.cc, v.lat, v.lng, v.id vid from checkins k join venues v on v.id = k.venue_id
    where k.created_at between ${t.start_ts} and ${t.end_ts} order by k.created_at, k.id`)).rows as any[];
  const facts = await places.factsFor(rows.map((r) => r.vid)).catch(() => new Map());   // open-data labels
  for (const r of rows) {
    const raw = JSON.parse(r.raw || "{}"), d = local(r), date = ymd(d);
    const day = days.get(date) ?? { date, weekday: WEEKDAYS[d.getUTCDay()], entries: [], cities: [] };
    days.set(date, day);
    const withs = companions(raw, isPublic);
    withs.forEach((n) => bump(people, n));
    const ph = photoRefs(raw, r.id, r.ts);
    photos += ph.length;
    const city = r.city || r.state;
    if (city && !day.cities.includes(city)) day.cities.push(city);
    const f = facts.get(r.vid);
    day.entries.push({ id: r.id, time: hm(d), venue: r.venue, category: r.category, city, shout: r.shout || null, with: withs,
      landmark: f?.landmark ?? null, neighborhood: f?.neighborhood ?? null,
      photos: ph.map((p) => ({ id: p.id, width: p.width, height: p.height })) });
  }
  // your own Instagram posts from these days (never on a shared journal: they're private to you)
  const posts = isPublic ? [] : await instagram.between(tx, t.start_ts, t.end_ts).catch(() => []);
  for (const p of posts) {
    let day = days.get(p.date);
    if (!day) { const d = new Date(`${p.date}T12:00:00Z`); day = { date: p.date, weekday: WEEKDAYS[d.getUTCDay()], entries: [], cities: [] }; days.set(p.date, day); }
    (day.instagram ??= []).push({ id: p.id, time: p.time, caption: p.caption, media_type: p.media_type, permalink: p.permalink,
      picture: p.picture, width: p.width, height: p.height, venue: p.venue, checkin: p.checkin });
  }
  const outDays = [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1)).map((day, i) => {
    const places = day.entries.map((e: any) => e.venue).filter(Boolean) as string[];
    const who = and(day.entries.flatMap((e: any) => e.with));
    let text = `Day ${i + 1}, ${day.weekday}: ${and(day.cities) || "on the road"}. `;
    if (places.length) text += `Started at ${places[0]}${places.length > 1 ? ` and ended the day at ${places.at(-1)}` : ""}. `;
    if (places.length > 2) text += `${places.length} stops in all. `;
    if (who) text += `With ${who}. `;
    const nPh = day.entries.reduce((n: number, e: any) => n + e.photos.length, 0);
    if (nPh) text += `${nPh} photo${nPh !== 1 ? "s" : ""}. `;
    if (day.instagram?.length) text += `${day.instagram.length} Instagram post${day.instagram.length !== 1 ? "s" : ""}.`;
    return { ...day, instagram: day.instagram ?? [], day: i + 1, text: text.trim() };
  });
  const crew = mostCommon(people).map(([n]) => n);
  let intro = `${t.days} day${t.days !== 1 ? "s" : ""} in ${and(t.countries) || "transit"} (${t.start} to ${t.end}): `
    + `${and(t.stops.map((s: any) => s.name).slice(0, 6))}${crew.length ? `, with ${and(crew.slice(0, 5))}` : ""}. `
    + `${t.checkins} checkins${photos ? `, ${photos} photos` : ""}, about ${t.km.toLocaleString("en-US")} km.`;
  if (!isPublic && t.home) intro = `From ${t.home}: ${intro[0].toLowerCase()}${intro.slice(1)}`;
  const { id, name, start, end, days: nDays, nights, checkins, countries, km: dist, year } = t;
  return { trip: { id, name, start, end, days: nDays, nights, checkins, countries, km: dist, year,
      stops: t.stops.map((s: any) => ({ name: s.name, cc: s.cc, first: s.first, last: s.last, checkins: s.checkins })) },
    intro, people: crew, photos, instagram: posts.length, days: outDays };
}

// -------------------------------------------------------------------------------------------------- photos ---
/** Every photo on the member's checkins, newest first (cached per data version). */
export async function photoIndex(tx: Tx) {
  const ver = await kvGet(tx, "data_version", 0);
  const snap = await kvGet<any>(tx, "snap_photos2");
  if (snap?.v === ver) return snap.data as any[];
  const out: any[] = [];
  for (const r of (await tx.execute(sql`select k.id, k.created_at ts, coalesce(k.tz_offset, 0) tz, k.raw, k.venue_id vid, v.name venue, v.city,
      v.state, v.cc from checkins k left join venues v on v.id = k.venue_id
    where (k.raw::jsonb #>> '{photos,count}')::int > 0 order by k.created_at desc`)).rows as any[]) {
    const d = local(r);
    for (const p of photoRefs(JSON.parse(r.raw || "{}"), r.id, r.ts))
      out.push({ ...p, date: ymd(d), year: d.getUTCFullYear(), vid: r.vid, venue: r.venue, city: r.city || r.state, cc: r.cc });
  }
  await kvSet(tx, "snap_photos2", { v: ver, data: out });
  return out;
}

function photoFilename(p: any): string {
  const place = String(p.venue || p.city || "photo").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "photo";
  return `${p.date}_${place}_${p.id.slice(-6)}${p.src.toLowerCase().endsWith(".png") ? ".png" : ".jpg"}`;
}

/** Your Instagram posts as gallery photos (id "ig-<post>", served by /api/v1/photos/:id from our stored copy). */
async function instagramPhotos(tx: Tx, opts: { year?: number; trip?: Pick<Trip, "start_ts" | "end_ts"> }) {
  const rows = opts.trip ? (await instagram.between(tx, opts.trip.start_ts, opts.trip.end_ts)).filter((p) => p.picture)
    : (await instagram.all(tx)).map((p: any) => { const d = new Date(Number(p.ts) * 1000);
      return { id: p.id, date: ymd(d), venue: null, city: null, checkin: null, width: p.width, height: p.height }; });
  return rows.filter((p) => !opts.year || p.date.startsWith(String(opts.year))).map((p) => ({ id: `ig-${p.id}`, c: p.checkin ?? null,
    date: p.date, venue: p.venue, city: p.city, cc: null, width: p.width, height: p.height, source: "instagram",
    filename: `instagram/${p.date}_${p.id.slice(-8)}.jpg` }));
}

export async function photosFor(tx: Tx, opts: { year?: number; trip?: Trip } = {}) {
  const ig = opts.trip || opts.year ? await instagramPhotos(tx, opts).catch(() => []) : [];
  let ps = await photoIndex(tx);
  if (opts.trip) { const ids = new Set((await checkinsOf(tx, opts.trip)).map((c) => c.id)); ps = ps.filter((p) => ids.has(p.checkin_id)); }
  else if (opts.year) ps = ps.filter((p) => p.year === opts.year);
  // open-data labels (landmark, neighborhood) for the photo's place; never fails the gallery
  const facts = await places.factsFor(ps.map((p) => p.vid)).catch(() => new Map());
  return ps.map((p) => {
    const f = facts.get(p.vid);
    return { id: p.id, c: p.checkin_id, date: p.date, venue: p.venue, city: p.city, cc: p.cc, width: p.width,
      height: p.height, filename: photoFilename(p), ...(f ? { neighborhood: f.neighborhood ?? null, landmark: f.landmark ?? null } : {}) };
  }).concat(ig as any[]).sort((a: any, b: any) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** Every photo for a full backup: checkin photos plus photo-library photos not attached to a checkin. */
export async function allPhotos(tx: Tx) {
  const fromCheckins = [...await photosFor(tx), ...await instagramPhotos(tx, {}).catch(() => [])];
  const seen = new Set(fromCheckins.map((p) => p.id));
  const library = (await tx.execute(sql`select f.id, f.created_at ts, f.raw, v.name venue, v.city, v.state, v.cc
    from fsq_items f left join venues v on v.id = f.venue_id where f.kind = 'photo' order by f.created_at desc`)).rows as any[];
  const extra = library.filter((r) => !seen.has(r.id)).map((r) => {
    const raw = JSON.parse(r.raw || "{}"), d = new Date((r.ts ?? 0) * 1000);
    const p = { id: r.id, date: ymd(d), venue: r.venue, city: r.city || r.state, cc: r.cc,
      src: `${raw.prefix}original${raw.suffix}` };
    return { id: r.id, c: null, date: p.date, venue: p.venue, city: p.city, cc: p.cc, width: raw.width, height: raw.height,
      filename: `library/${photoFilename(p)}` };
  });
  return [...fromCheckins, ...extra];
}

/** One photo's image URLs without scanning the whole photo index: from its checkin, or the photo library. */
export async function photoById(tx: Tx, id: string, checkinId?: string): Promise<{ src: string; thumb: string } | null> {
  if (checkinId) {
    const r = (await tx.execute(sql`select raw, created_at from checkins where id = ${checkinId}`)).rows[0] as any;
    const p = r && photoRefs(JSON.parse(r.raw || "{}"), checkinId, r.created_at).find((x) => x.id === id);
    if (p) return p;
  }
  const lib = (await tx.execute(sql`select raw from fsq_items where kind = 'photo' and id = ${id}`)).rows[0] as any;
  if (lib) { const raw = JSON.parse(lib.raw); return { src: `${raw.prefix}original${raw.suffix}`, thumb: `${raw.prefix}500x500${raw.suffix}` }; }
  return (await photoIndex(tx)).find((x) => x.id === id) ?? null;
}
