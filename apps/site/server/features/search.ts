/**
 * One search box over everything: explorers, your places (with their open-data neighborhoods, aliases and
 * categories), your lists, and the curated landmark collections. Postgres does it all: pg_trgm is the
 * forgiving ear ("colosium" still finds the Colosseum), full-text search over place_facts is the index card
 * ("trastevere" finds the cafés in that neighborhood). Pages and features are searched in the browser.
 */
import { and, sql } from "drizzle-orm";
import { db, queryRows, withMember } from "../db/client.js";
import { PUBLIC_MEMBER } from "../routes/helpers.js";

export type Hit = { kind: "explorer" | "place" | "list" | "landmark"; id: string; title: string; subtitle?: string | null; href: string; score: number };

export async function search(raw: string, uid: string | null): Promise<{ q: string; hits: Record<Hit["kind"], Hit[]> }> {
  const q = raw.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, 80);
  const empty = { explorer: [], place: [], list: [], landmark: [] } as Record<Hit["kind"], Hit[]>;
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
  const num = (x: unknown) => Math.round(Number(x) * 100) / 100;
  return { q, hits: {
    explorer: explorers.map((r) => ({ kind: "explorer", id: r.handle, title: r.name || r.handle, subtitle: [`@${r.handle}`, r.home_city].filter(Boolean).join(" · "), href: `/u/${r.handle}`, score: num(r.s) })),
    place: mine.places.map((r: any) => ({ kind: "place", id: r.id, title: r.name, subtitle: [r.landmark, r.neighborhood, r.city, r.country].filter(Boolean).join(" · "), href: `https://foursquare.com/v/${r.id}`, score: num(r.s) })),
    list: mine.lists.map((r: any) => ({ kind: "list", id: r.id, title: r.name, subtitle: r.item_count != null ? `${r.item_count} places` : null, href: `/lists/${r.id}`, score: num(r.s) })),
    landmark: landmarks.map((r) => ({ kind: "landmark", id: `${r.collection}:${r.id}`, title: r.name, subtitle: [String(r.collection).replace(/^(taste|us)_/, "").replace(/_/g, " ").replace(/^./, (c: string) => c.toUpperCase()), r.cc].filter(Boolean).join(" · "), href: `/wonders`, score: num(r.sc) })),
  } };
}
