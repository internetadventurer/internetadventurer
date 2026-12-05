/**
 * @purpose Your haunts: the places you return to most, when you usually go (day of the week and time of day, in local
 *   time), your favourite kinds of place, and your regular cities, from the same privacy view as the API.
 * @why Swarm's "your most visited" was the stat people loved; patterns are what make it yours. Computed from your own
 *   check-ins with the filter you chose for apps (or raw on your own pages), so "your usual park" can leave home out.
 */
import { sql } from "drizzle-orm";
import { queryRows, withMember } from "../db/client.js";
import { describe, sqlKeeps, type View } from "./api-privacy.js";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const PARTS: [number, number, string][] = [[5, 12, "morning"], [12, 17, "afternoon"], [17, 22, "evening"], [22, 29, "late night"]];
const partOf = (h: number) => (PARTS.find(([a, b]) => (h >= a && h < b) || (h + 24 >= a && h + 24 < b))?.[2] ?? "late night");

/** A pattern in words, from counts by local weekday and hour: "Usually Saturday mornings", or null when there's none. */
export function pattern(byDay: number[], byPart: Record<string, number>, total: number): string | null {
  if (total < 4) return null;
  const d = byDay.indexOf(Math.max(...byDay)), dayShare = byDay[d] / total;
  const [part, partN] = Object.entries(byPart).sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
  const partShare = partN / total;
  const weekend = (byDay[0] + byDay[6]) / total, weekday = 1 - weekend;
  if (dayShare >= 0.4 && partShare >= 0.5) return `Usually ${DAYS[d]} ${part}s`;
  if (dayShare >= 0.4) return `Usually on ${DAYS[d]}s`;
  if (weekday >= 0.85 && partShare >= 0.5) return `Weekday ${part}s`;
  if (weekend >= 0.7) return `Weekends${partShare >= 0.5 ? `, in the ${part}` : ""}`;
  if (partShare >= 0.6) return `Mostly in the ${part}`;
  return null;
}

export async function haunts(uid: string, v: View, opts: { days?: number; limit?: number } = {}) {
  const since = opts.days ? Math.floor(Date.now() / 1000) - opts.days * 86_400 : 0, limit = Math.max(1, Math.min(100, opts.limit ?? 10));
  return withMember(uid, async (tx) => {
    const keep = sqlKeeps(v);
    // local time: the check-in's own UTC offset
    const local = sql`to_timestamp(k.created_at + coalesce(k.tz_offset, 0) * 60) at time zone 'UTC'`;
    const places = await queryRows<any>(tx, sql`select v.id, v.name, v.category, v.city, v.cc, count(*)::int n, min(k.created_at) first, max(k.created_at) last,
        array_agg(extract(dow from ${local})::int) dows, array_agg(extract(hour from ${local})::int) hours, count(*) over()::int total_places
      from checkins k join venues v on v.id = k.venue_id where k.created_at > ${since} and ${keep}
      group by v.user_id, v.id order by n desc, max(k.created_at) desc limit ${limit}`);
    const [all] = await queryRows<any>(tx, sql`select count(*)::int n from checkins k join venues v on v.id = k.venue_id where k.created_at > ${since} and ${keep}`);
    const kinds = await queryRows<any>(tx, sql`select v.category, count(*)::int n, count(distinct v.id)::int places from checkins k join venues v on v.id = k.venue_id
      where k.created_at > ${since} and ${keep} and v.category is not null group by v.category order by n desc limit 10`);
    const cities = await queryRows<any>(tx, sql`select v.city, v.cc, count(*)::int n, count(distinct to_char(${local}, 'YYYY-MM'))::int months
      from checkins k join venues v on v.id = k.venue_id where k.created_at > ${since} and ${keep} and v.city is not null
      group by v.city, v.cc order by n desc limit 10`);
    const clock = await queryRows<any>(tx, sql`select extract(dow from ${local})::int d, extract(hour from ${local})::int h, count(*)::int n
      from checkins k join venues v on v.id = k.venue_id where k.created_at > ${since} and ${keep} group by 1, 2`);
    const week = Array.from({ length: 7 }, (_, d) => Array.from({ length: 24 }, (_, h) => clock.find((c) => c.d === d && c.h === h)?.n ?? 0));
    return {
      ...describe(v), checkins: all?.n ?? 0, total_places: places[0]?.total_places ?? 0,
      places: places.map((p) => {
        const byDay = Array.from({ length: 7 }, (_, d) => p.dows.filter((x: number) => x === d).length);
        const byPart: Record<string, number> = {};
        for (const h of p.hours as number[]) byPart[partOf(h)] = (byPart[partOf(h)] ?? 0) + 1;
        return { id: p.id, name: p.name, category: p.category, city: p.city, cc: p.cc, visits: p.n, first: Number(p.first), last: Number(p.last),
          share: all?.n ? Math.round((1000 * p.n) / all.n) / 10 : 0, pattern: pattern(byDay, byPart, p.n), by_day: byDay };
      }),
      kinds, cities, week,
    };
  });
}
