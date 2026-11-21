/**
 * One search box over everything: explorers, your places (with their open-data neighborhoods, aliases and
 * categories), your lists, and the curated landmark collections. Postgres does it all: pg_trgm is the
 * forgiving ear ("colosium" still finds the Colosseum), full-text search over place_facts is the index card
 * ("trastevere" finds the cafés in that neighborhood). Pages and features are searched in the browser.
 */
import { and, sql } from "drizzle-orm";
import { db, queryRows, withMember } from "../db/client.js";
import { PUBLIC_MEMBER } from "../routes/helpers.js";
import { key } from "../env.js";
import * as costs from "./costs.js";

export type Hit = { kind: "explorer" | "place" | "list" | "landmark" | "world"; id: string; title: string; subtitle?: string | null; href: string; score: number };

export async function search(raw: string, uid: string | null): Promise<{ q: string; hits: Record<Hit["kind"], Hit[]> }> {
  const q = raw.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, 80);
  const empty = { explorer: [], place: [], list: [], landmark: [], world: [] } as Record<Hit["kind"], Hit[]>;
  if (q.length < 2) return { q, hits: empty };
  const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  const match = (col: any) => sql`(${col} ilike ${like} or ${col} % ${q})`;
  const rank = (col: any) => sql`(case when ${col} ilike ${q} then 2 when ${col} ilike ${`${q}%`} then 1.5 else 0 end + similarity(${col}, ${q}))`;

  const [explorers, landmarks, mine] = await Promise.all([
    queryRows<any>(db(), sql`select "user".handle, "user".name, "user".home_city, ${rank(sql`"user".name`)} s from "user"
      where ${and(PUBLIC_MEMBER)} and "user".handle is not null and (${match(sql`"user".name`)} or ${match(sql`"user".handle`)})
      order by s desc limit 6`),
    queryRows<any>(db(), sql`select s.collection, s.id, s.name, s.cc, ${rank(sql`s.name`)} sc from sites s
      where ${match(sql`s.name`)} order by sc desc limit 6`),
    uid ? withMember(uid, async (tx) => ({
      places: await queryRows<any>(tx, sql`select v.id, v.name, v.city, v.country, f.neighborhood, f.landmark,
          greatest(${rank(sql`v.name`)}, case when f.venue_id is not null and to_tsvector('simple', coalesce(f.search_text, '')) @@ plainto_tsquery('simple', ${q}) then 0.8 else 0 end) s
        from venues v left join place_facts f on f.venue_id = v.id
        where ${match(sql`v.name`)} or to_tsvector('simple', coalesce(f.search_text, '')) @@ plainto_tsquery('simple', ${q})
        order by s desc nulls last limit 8`),
      lists: await queryRows<any>(tx, sql`select id, name, item_count, ${rank(sql`name`)} s from lists where ${match(sql`name`)} order by s desc limit 6`),
    })) : Promise.resolve({ places: [], lists: [] }),
  ]);
  const world = await mapboxWorld(q, uid);
  const num = (x: unknown) => Math.round(Number(x) * 100) / 100;
  return { q, hits: {
    explorer: explorers.map((r) => ({ kind: "explorer", id: r.handle, title: r.name || r.handle, subtitle: [`@${r.handle}`, r.home_city].filter(Boolean).join(" · "), href: `/users/${r.handle}`, score: num(r.s) })),
    place: mine.places.map((r: any) => ({ kind: "place", id: r.id, title: r.name, subtitle: [r.landmark, r.neighborhood, r.city, r.country].filter(Boolean).join(" · "), href: `https://foursquare.com/v/${r.id}`, score: num(r.s) })),
    list: mine.lists.map((r: any) => ({ kind: "list", id: r.id, title: r.name, subtitle: r.item_count != null ? `${r.item_count} places` : null, href: `/lists/${r.id}`, score: num(r.s) })),
    world,
    landmark: landmarks.map((r) => ({ kind: "landmark", id: `${r.collection}:${r.id}`, title: r.name, subtitle: [String(r.collection).replace(/^(taste|us)_/, "").replace(/_/g, " ").replace(/^./, (c: string) => c.toUpperCase()), r.cc].filter(Boolean).join(" · "), href: `/wonders`, score: num(r.sc) })),
  } };
}

/**
 * Places anywhere in the world, from Mapbox's Temporary Geocoding API: shown live in answer to a person's search and
 * never stored or cached (Mapbox's terms for temporary results). Signed-in members only, never in low-cost or minimal
 * mode, and only with MAPBOX_SECRET_TOKEN (a server-side token; the browser never sees it).
 */
async function mapboxWorld(q: string, uid: string | null): Promise<Hit[]> {
  const token = key("MAPBOX_SECRET_TOKEN");
  if (!token || !uid || q.length < 3 || !costs.effectsNow().paidExtras) return [];
  try {
    const u = new URL("https://api.mapbox.com/search/geocode/v6/forward");
    u.search = new URLSearchParams({ q, limit: "5", language: "en", access_token: token }).toString();
    const r = await fetch(u, { signal: AbortSignal.timeout(3000) });
    if (!r.ok) return [];
    costs.count("mapbox_geocodes");
    const j: any = await r.json();
    return (j.features ?? []).map((f: any, i: number) => {
      const [lng, lat] = f.geometry?.coordinates ?? [];
      return { kind: "world" as const, id: f.id ?? `${lat},${lng}`, title: f.properties?.name ?? q, subtitle: f.properties?.place_formatted ?? null,
        href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`, score: 1 - i * 0.1 };
    });
  } catch { return []; }   // search never fails because Mapbox is slow or down
}
