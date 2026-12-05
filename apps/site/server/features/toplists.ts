/**
 * @purpose A member's ranked lists (places, cities, countries, categories, chains), in pages, up to the top 2,000.
 * @why Every list shows its top 10 at a glance (the overview snapshot keeps just those, so the home stays light), the top
 *   100 on request, and more in pages of 100 up to 2,000, the most any screen shows; the full list is in the export.
 *   Read inside the member's transaction (row-level security), so it's only ever their own.
 */
import { sql } from "drizzle-orm";
import type { Tx } from "../db/client.js";
import { countryName } from "../geo/taxonomy.js";

const TOP_MAX = 2000;
const QUERIES = {
  places: `select v.id, v.name, v.city, v.cc, v.category, count(*) n, min(k.created_at) first, max(k.created_at) last
    from checkins k join venues v on v.id = k.venue_id where v.is_private = 0 group by v.user_id, v.id order by n desc, v.id`,
  cities: `select v.city, min(v.state) state, v.cc, count(*) n, count(distinct v.id) venues from checkins k
    join venues v on v.id = k.venue_id where v.city is not null group by v.cc, v.city order by n desc, v.city`,
  countries: `select v.cc, count(*) n, count(distinct v.id) venues, count(distinct v.city) cities
    from checkins k join venues v on v.id = k.venue_id where v.cc is not null group by v.cc order by n desc, v.cc`,
  categories: `select v.category, count(*) n, count(distinct v.id) venues from checkins k
    join venues v on v.id = k.venue_id where v.category is not null and v.is_private = 0 group by v.category order by n desc, v.category`,
  chains: `select v.name, count(*) n, count(distinct v.id) locations, count(distinct v.cc) countries
    from checkins k join venues v on v.id = k.venue_id where v.is_private = 0 group by v.name
    having count(distinct v.id) >= 3 order by locations desc, n desc, v.name`,
} as const;
export type TopKind = keyof typeof QUERIES;
export const TOP_KINDS = Object.keys(QUERIES) as TopKind[];

/** One page of a ranked list: rows offset..offset+limit, never past the top 2,000. Rows carry their rank. */
export async function topList(tx: Tx, kind: TopKind, offset = 0, limit = 100) {
  const from = Math.max(0, Math.floor(offset)), size = Math.max(1, Math.min(Math.floor(limit), TOP_MAX - from));
  if (from >= TOP_MAX) return { kind, offset: from, rows: [], more: false };
  // the queries are fixed text and the numbers are clamped integers: nothing from the request reaches the SQL as text
  const res = await tx.execute(sql.raw(`${QUERIES[kind]} limit ${size + 1} offset ${from}`));
  const all: any[] = (res.rows as any[]).map((r: any) => ({ ...r, n: Number(r.n) }));
  const rows = all.slice(0, size).map((r, i) => ({ rank: from + i + 1, ...r,
    ...(r.cc ? { country: countryName(r.cc) } : {}), ...(kind === "countries" ? { name: countryName(r.cc) } : {}) }));
  return { kind, offset: from, rows, more: all.length > size && from + size < TOP_MAX };
}
