/**
 * @purpose "The best of here" for any place page, from country to neighbourhood: the top sights, the top parks and
 *   gardens, and the best places to eat, ten each with why they're listed, opening to the top 100.
 * @why People come to a place page asking what's worth their time. Every list is built from what we store with a
 *   source: places inside this one, ranked by how widely they're written about (Wikipedia language editions, from
 *   Wikidata), World Heritage and park designations, Michelin stars, and the community's favourites once enough
 *   explorers have been (never reviews, never paid data). A list with nothing says so.
 */
import { sql } from "drizzle-orm";
import { db, queryRows } from "../db/client.js";

export const BEST_LISTS = ["sights", "parks", "eat"] as const;
export type BestList = (typeof BEST_LISTS)[number];
type P = { id: string; kind: string; cc: string | null; lat: number | null; lng: number | null };

const SIGHT_TYPES = ["monument", "castle", "palace", "fortification", "bridge", "tower", "skyscraper", "lighthouse", "fountain", "archaeological site", "historic site",
  "attraction", "square", "museum", "theatre", "library", "place of worship", "stadium", "World Heritage Site"];
const PARK_TYPES = ["park", "garden", "national park", "nature reserve", "protected area", "botanical garden"];
/** How far around a place without children of its own we look (km), as on the rest of the page. */
const AROUND: Record<string, number> = { city: 25, neighbourhood: 4, street: 2, place: 15 };

/** Places inside this one: its descendants (five levels down), or for a city or smaller, also anything within reach. */
function inside(p: P) {
  const below = sql`with recursive d(id, depth) as (select id, 0 from places where id = ${p.id}
    union all select c.id, d.depth + 1 from places c join d on c.parent_id = d.id where d.depth < 5) select id from d where depth > 0`;
  const r = AROUND[p.kind];
  if (r && p.lat != null && p.lng != null) {
    const dLat = r / 111, dLng = r / (111 * Math.max(0.2, Math.cos((p.lat * Math.PI) / 180)));
    return sql`(x.id in (${below}) or (x.lat between ${p.lat - dLat} and ${p.lat + dLat} and x.lng between ${p.lng - dLng} and ${p.lng + dLng}))`;
  }
  return p.kind === "country" && p.cc ? sql`(x.cc = ${p.cc} or x.id in (${below}))` : sql`x.id in (${below})`;
}

const claim = (prop: string) => sql`(select value from claims k where k.place_id = x.id and k.property = ${prop} and k.superseded_at is null and k.status = 'live' limit 1)`;

/** One list, ranked, with a reason per row. */
export async function bestList(p: P, list: BestList, limit = 10, offset = 0) {
  const lim = Math.max(1, Math.min(100, Math.floor(limit))), off = Math.max(0, Math.min(1900, Math.floor(offset)));
  const within = inside(p);
  let rows: any[];
  if (list === "eat") {
    rows = await queryRows<any>(db(), sql`select x.id, x.name, x.slug, x.lat, x.lng, ${claim("michelin_stars")} michelin, count(*) over() total
      from places x where x.kind = 'place' and x.id <> ${p.id} and ${within} and exists (select 1 from claims k where k.place_id = x.id and k.property = 'michelin_stars' and k.superseded_at is null and k.status = 'live')
      order by (${claim("michelin_stars")}->>'stars')::int desc nulls last, x.name limit ${lim} offset ${off}`);
    return shape(rows, (r) => `${r.michelin?.stars ? `${r.michelin.stars} Michelin star${r.michelin.stars > 1 ? "s" : ""}` : "Michelin-starred"}${r.michelin?.year ? ` (${r.michelin.year})` : ""}`, "Michelin stars, as recorded in Wikidata");
  }
  const types = list === "sights" ? SIGHT_TYPES : PARK_TYPES;
  // a park designation (national parks and their equivalents) counts even when its place has no type of its own
  rows = await queryRows<any>(db(), sql`select x.id, x.name, x.slug, x.lat, x.lng, ${claim("type")} #>> '{}' type, (${claim("notability")} #>> '{}')::int notability,
      d.kind designation, d.meta->>'system' system, count(*) over() total
    from places x left join lateral (select kind, meta from designations where place_id = x.id order by (kind = 'unesco') desc limit 1) d on true
    where x.kind = 'place' and x.id <> ${p.id} and ${within}
      and (${claim("type")} #>> '{}' in (${sql.join(types.map((t) => sql`${t}`), sql`, `)})
        ${list === "parks" ? sql`or d.kind = 'park'` : sql`or d.kind = 'unesco'`})
    order by (d.kind = 'unesco') desc nulls last, (${claim("notability")} #>> '{}')::int desc nulls last, x.name limit ${lim} offset ${off}`);
  return shape(rows, (r) => [r.designation === "unesco" ? "World Heritage Site" : r.designation === "park" && r.system ? r.system : r.type ? cap(r.type) : null,
    r.notability ? `written about in ${r.notability} Wikipedia${r.notability > 1 ? "s" : ""}` : null].filter(Boolean).join(", "),
    "Ranked by World Heritage status, then by how many Wikipedia language editions have an article (Wikidata)");
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
function shape(rows: any[], why: (r: any) => string, method: string) {
  return { total: Number(rows[0]?.total ?? 0), method, rows: rows.map((r) => ({ id: r.id, name: r.name, slug: r.slug, lat: r.lat, lng: r.lng, why: why(r) || null })) };
}

/** The three lists' top 10s for a page. */
export async function bestOf(p: P) {
  const [sights, parks, eat] = await Promise.all(BEST_LISTS.map((l) => bestList(p, l, 10)));
  return { sights, parks, eat };
}
