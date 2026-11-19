/**
 * One day, replayed: every place you went, in that day's own local time, grouped by city.
 *
 * A "day" here is a waking day, not a calendar day: like reading a diary by the page rather than the clock, a day
 * starts with your first checkin after a sleep (no checkins for SLEEP_GAP_H hours) and ends with your last checkin
 * before the next one. So the 2 am bar belongs to the night before, and a day's length is first to last checkin.
 * Times use each checkin's own UTC offset from Foursquare, so a day in Tokyo reads in Tokyo time.
 */
import { sql } from "drizzle-orm";
import type { Tx } from "../db/client.js";
import { km } from "../geo/taxonomy.js";
import { companions, photoRefs } from "./trips.js";

export const SLEEP_GAP_H = 5;
const WINDOW = 2 * 86400;   // look this far either side of the date for the edges of its waking day

type Row = { id: string; ts: number; tz: number; shout: string | null; raw: string | null; vid: string | null; venue: string | null;
  category: string | null; city: string | null; state: string | null; cc: string | null; lat: number | null; lng: number | null };
const pad = (n: number) => String(n).padStart(2, "0");
const localDate = (r: { ts: number; tz: number }) => new Date((Number(r.ts) + Number(r.tz) * 60) * 1000);
const ymd = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const hm = (d: Date) => `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
const utcLabel = (tz: number) => `UTC${tz >= 0 ? "+" : "−"}${Math.floor(Math.abs(tz) / 60)}${Math.abs(tz) % 60 ? `:${pad(Math.abs(tz) % 60)}` : ""}`;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const valid = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/**
 * Split rows (in time order) into waking days: a new day starts after a gap of at least `gapH` hours. A stretch with no
 * such gap (a long trip, a red-eye, hourly test data) that runs past 24 hours is cut again at each local midnight, so
 * every day stays a day and the split never depends on where a query window happens to start.
 */
function blocks<T extends { ts: number; tz: number }>(rows: T[], gapH: number): T[][] {
  const gapped: T[][] = [];
  for (const r of rows) {
    const cur = gapped.at(-1);
    if (!cur || Number(r.ts) - Number(cur.at(-1)!.ts) >= gapH * 3600) gapped.push([r]);
    else cur.push(r);
  }
  return gapped.flatMap((b) => {
    if (Number(b.at(-1)!.ts) - Number(b[0].ts) <= 86400) return [b];
    const out: T[][] = [];
    for (const r of b) { const cur = out.at(-1); if (cur && ymd(localDate(cur[0])) === ymd(localDate(r))) cur.push(r); else out.push([r]); }
    return out;
  });
}

const rowsBetween = async (tx: Tx, from: number, to: number) => (await tx.execute(sql`select k.id, k.created_at ts,
    coalesce(k.tz_offset, 0) tz, k.shout, k.raw, v.id vid, v.name venue, v.category, v.city, v.state, v.cc, v.lat, v.lng
  from checkins k left join venues v on v.id = k.venue_id where k.created_at between ${from} and ${to} order by k.created_at, k.id`)).rows as Row[];

/** The waking days around a local date, from a window wide enough that the ones touching the date are whole. */
const daysAround = async (tx: Tx, date: string, gap: number) => {
  const mid = Date.parse(`${date}T12:00:00Z`) / 1000;
  return blocks(await rowsBetween(tx, mid - WINDOW, mid + WINDOW), gap);
};
const startOf = (b: { ts: number; tz: number }[]) => ymd(localDate(b[0]));

/** The start date of the waking day holding checkin `r`. */
async function dayOf(tx: Tx, r: { id: string; ts: number; tz: number }, gap: number): Promise<string> {
  const b = (await daysAround(tx, ymd(localDate(r)), gap)).find((x) => x.some((y) => y.id === r.id));
  return b ? startOf(b) : ymd(localDate(r));
}
const nearest = async (tx: Tx, ts: number, dir: "before" | "after") => (await tx.execute(dir === "before"
  ? sql`select id, created_at ts, coalesce(tz_offset, 0) tz from checkins where created_at < ${ts} order by created_at desc, id desc limit 1`
  : sql`select id, created_at ts, coalesce(tz_offset, 0) tz from checkins where created_at > ${ts} order by created_at, id limit 1`)).rows[0] as
  { id: string; ts: number; tz: number } | undefined;

/** The waking day that starts on `date` (local), with its agenda by city, route and neighbours. */
export async function day(tx: Tx, date: string, gapH = SLEEP_GAP_H) {
  if (!valid(date)) throw Object.assign(new Error("Use a date like 2024-05-17."), { status: 400 });
  const gap = Math.min(12, Math.max(2, Number.isFinite(gapH) ? gapH : SLEEP_GAP_H));
  const all = await daysAround(tx, date, gap);
  // a waking day belongs to the local date it started on; a few blocks can start the same date (a nap, a red-eye)
  const mine = all.filter((b) => startOf(b) === date);
  const list = mine.flat();
  const before = all.filter((b) => startOf(b) < date).at(-1), after = all.find((b) => startOf(b) > date);
  const mid = Date.parse(`${date}T12:00:00Z`) / 1000;
  const edgePrev = before ? null : await nearest(tx, mid - WINDOW, "before"), edgeNext = after ? null : await nearest(tx, mid + WINDOW, "after");
  const prev = before ? (before === all[0] ? await dayOf(tx, before[0], gap) : startOf(before)) : edgePrev ? await dayOf(tx, edgePrev, gap) : null;
  const next = after ? startOf(after) : edgeNext ? await dayOf(tx, edgeNext, gap) : null;
  const d0 = new Date(`${date}T00:00:00Z`);
  const base = { date, weekday: WEEKDAYS[d0.getUTCDay()], gap_hours: gap,
    prev, next };
  if (!list.length) return { ...base, entries: [], cities: [], start: null, end: null, minutes: 0, km: 0, utc: null };

  let dist = 0, last: Row | null = null;
  const entries = list.map((r, i) => {
    const raw = (() => { try { return JSON.parse(r.raw || "{}"); } catch { return {}; } })();
    const t = localDate(r);
    const step = last && last.lat != null && r.lat != null ? km(Number(last.lat), Number(last.lng), Number(r.lat), Number(r.lng)) : 0;
    dist += step;
    const gapMin = last ? Math.round((Number(r.ts) - Number(last.ts)) / 60) : 0;
    last = r;
    return { n: i + 1, id: r.id, ts: Number(r.ts), time: hm(t), local_date: ymd(t), utc: utcLabel(Number(r.tz)), venue_id: r.vid, venue: r.venue,
      category: r.category, city: r.city || r.state || null, cc: r.cc, lat: r.lat == null ? null : Number(r.lat), lng: r.lng == null ? null : Number(r.lng),
      shout: r.shout || null, with: companions(raw), photos: photoRefs(raw, r.id, Number(r.ts)).length,
      after_min: gapMin, km_from_prev: Math.round(step * 10) / 10 };
  });
  // the agenda: consecutive stops in the same city form one stretch
  const cities: { city: string | null; cc: string | null; from: string; to: string; stops: number[] }[] = [];
  for (const e of entries) {
    const cur = cities.at(-1);
    if (cur && cur.city === e.city) { cur.to = e.time; cur.stops.push(e.n); }
    else cities.push({ city: e.city, cc: e.cc, from: e.time, to: e.time, stops: [e.n] });
  }
  const first = entries[0], end = entries.at(-1)!;
  return { ...base, entries, cities, start: first.time, end: end.time, utc: first.utc,
    minutes: Math.round((end.ts - first.ts) / 60), km: Math.round(dist * 10) / 10 };
}

/** "On this day": every year with checkins on this month and day (local dates), newest first. */
export async function years(tx: Tx, md: string) {
  if (!/^\d{2}-\d{2}$/.test(md)) throw Object.assign(new Error("Use a month and day like 05-17."), { status: 400 });
  return (await tx.execute(sql`select to_char(to_timestamp(created_at + coalesce(tz_offset, 0) * 60) at time zone 'UTC', 'YYYY-MM-DD') date,
      count(*)::int checkins, count(distinct v.city)::int cities, min(v.city) city
    from checkins k left join venues v on v.id = k.venue_id
    where to_char(to_timestamp(created_at + coalesce(tz_offset, 0) * 60) at time zone 'UTC', 'MM-DD') = ${md}
    group by 1 order by 1 desc`)).rows as { date: string; checkins: number; cities: number; city: string | null }[];
}

/**
 * "Surprise me": a random day from the member's own history, preferring days with a few check-ins (a day worth
 * replaying), else any day at all. Only ever the member's own rows (called inside withMember).
 */
export async function random(tx: Tx): Promise<string | null> {
  const pick = async (min: number) => ((await tx.execute(sql`select d from (
      select to_char(to_timestamp(created_at + coalesce(tz_offset, 0) * 60) at time zone 'UTC', 'YYYY-MM-DD') d, count(*) n
      from checkins group by 1) x where n >= ${min} order by random() limit 1`)).rows[0] as { d: string } | undefined)?.d ?? null;
  return (await pick(3)) ?? (await pick(1));
}

/** The newest waking day with checkins, for opening the page somewhere real. */
export async function latest(tx: Tx): Promise<string | null> {
  const r = await nearest(tx, Number.MAX_SAFE_INTEGER, "before");
  return r ? dayOf(tx, r, SLEEP_GAP_H) : null;
}
