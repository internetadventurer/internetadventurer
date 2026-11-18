/**
 * Google saved lists into the member's own lists: Takeout's "Saved Places.json" (starred places, GeoJSON) and the
 * saved-list CSVs (one file per list: Title, Note, URL, …). The browser reads the files and shows a preview
 * (web/src/lib/saved-lists.ts); each list then arrives in numbered parts, the first replacing what an earlier import of
 * the same list left. Lists are kept like Foursquare's (lists, list_items, venues) with kind "google": places get ids
 * "g:<hash>" so they never collide with Foursquare venues, and a place without coordinates stays on its list but off maps.
 * Nothing here calls Google.
 */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { queryOne, queryRows, withMember } from "../db/client.js";
import { countryAt, majorCityAt } from "../geo/where.js";
import { countryName } from "../geo/taxonomy.js";

const MAX_ITEMS = 1000, MAX_LISTS = 200;
const now = () => Math.floor(Date.now() / 1000);
const sha = (s: string) => createHash("sha1").update(s).digest("hex");
const bad = (m: string, s: 400 | 404 | 409 = 400) => new HTTPException(s, { message: m });
const clean = (v: unknown, max: number) => (v == null ? null : String(v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) || null);
const num = (v: unknown) => (v == null || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);

const listIdOf = (name: string) => `google:${sha(name.trim().toLowerCase()).slice(0, 16)}`;
/** A stable id for a Google place: its cid or feature id when the link has one, else its name and position. */
function placeIdOf(it: { name: string; url?: string | null; lat?: number | null; lng?: number | null }) {
  const u = it.url ?? "";
  const key = u.match(/[?&]cid=(\d+)/)?.[1] ?? u.match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i)?.[1] ?? u.match(/[?&]ftid=(0x[0-9a-f]+:0x[0-9a-f]+)/i)?.[1]
    ?? u.match(/[?&]query_place_id=([\w-]+)/)?.[1]
    ?? `${it.name.toLowerCase()}|${it.lat?.toFixed(5) ?? ""}|${it.lng?.toFixed(5) ?? ""}`;
  return `g:${sha(key).slice(0, 20)}`;
}

type Item = { name?: unknown; lat?: unknown; lng?: unknown; address?: unknown; cc?: unknown; url?: unknown; note?: unknown; at?: unknown };

/** One part of one list. Part 0 starts the list afresh; `last` counts it and tidies places no list holds any more. */
export async function importPart(uid: string, b: { name?: unknown; source?: unknown; part?: unknown; last?: unknown; items?: unknown }) {
  const name = clean(b.name, 120);
  if (!name) throw bad("Give the list a name.");
  const part = Number(b.part ?? 0);
  if (!Number.isInteger(part) || part < 0) throw bad("part is the part number, from 0.");
  if (!Array.isArray(b.items) || b.items.length > MAX_ITEMS) throw bad(`Send up to ${MAX_ITEMS} places a part.`);
  const source = b.source === "csv" ? "csv" : "takeout";
  const id = listIdOf(name);
  const items = (b.items as Item[]).map((x) => {
    const n = clean(x?.name, 200), lat = num(x?.lat), lng = num(x?.lng);
    const ok = lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
    return n ? { name: n, lat: ok ? lat : null, lng: ok ? lng : null, address: clean(x.address, 300), cc: clean(x.cc, 2)?.toUpperCase() ?? null,
      url: clean(x.url, 1000)?.startsWith("http") ? clean(x.url, 1000) : null, note: clean(x.note, 1000), at: num(x.at) } : null;
  }).filter((x): x is NonNullable<typeof x> => x != null);
  return withMember(uid, async (tx) => {
    if (part === 0) {
      const have = await queryOne<{ n: number }>(tx, sql`select count(*)::int n from lists where kind = 'google' and id <> ${id}`);
      if ((have?.n ?? 0) >= MAX_LISTS) throw bad(`You can keep up to ${MAX_LISTS} Google lists. Remove one first.`, 409);
      await tx.execute(sql`delete from list_items where list_id = ${id}`);
      await tx.execute(sql`insert into lists(id, name, description, owner, kind, item_count, raw, synced_at)
        values (${id}, ${name}, ${"Imported from Google Maps"}, ${"Google Maps"}, 'google', 0, ${JSON.stringify({ source, imported_at: now() })}, ${now()})
        on conflict (user_id, id) do update set name = excluded.name, kind = 'google', raw = excluded.raw, synced_at = excluded.synced_at`);
    } else if (!(await queryOne(tx, sql`select 1 x from lists where id = ${id} and kind = 'google'`))) throw bad("Send part 0 of this list first.", 409);
    for (const it of items) {
      const vid = placeIdOf(it);
      const where = it.lat != null ? countryAt(it.lat, it.lng!) : null;
      const cc = it.cc ?? where?.cc ?? null;
      const city = it.lat != null ? majorCityAt(it.lat, it.lng!)?.city ?? null : null;
      await tx.execute(sql`insert into venues(id, name, lat, lng, address, city, state, cc, country, url, raw, updated_at, is_private)
        values (${vid}, ${it.name}, ${it.lat}, ${it.lng}, ${it.address}, ${city}, ${where?.cc === cc ? where?.region ?? null : null}, ${cc}, ${cc ? countryName(cc) : null},
          ${it.url}, ${JSON.stringify({ source: "google", saved_at: it.at })}, ${now()}, 0)
        on conflict (user_id, id) do update set name = excluded.name, lat = coalesce(excluded.lat, venues.lat), lng = coalesce(excluded.lng, venues.lng),
          address = coalesce(excluded.address, venues.address), city = coalesce(excluded.city, venues.city), state = coalesce(excluded.state, venues.state),
          cc = coalesce(excluded.cc, venues.cc), country = coalesce(excluded.country, venues.country), url = coalesce(excluded.url, venues.url), updated_at = excluded.updated_at`);
      await tx.execute(sql`insert into list_items(list_id, venue_id, note) values (${id}, ${vid}, ${it.note})
        on conflict (user_id, list_id, venue_id) do update set note = coalesce(excluded.note, list_items.note)`);
    }
    if (b.last !== false) {
      await tx.execute(sql`update lists set item_count = (select count(*) from list_items where list_id = ${id}) where id = ${id}`);
      await tx.execute(sql`delete from venues where id like 'g:%' and id not in (select venue_id from list_items)`);
    }
    return { id, part, received: items.length, placed: items.filter((i) => i.lat != null).length };
  });
}

/** The member's Google lists with how many places each holds and how many are on the map. */
export const lists = (uid: string) => withMember(uid, (tx) => queryRows(tx, sql`select l.id, l.name, l.item_count, l.synced_at,
    (select count(*) from list_items li join venues v on v.id = li.venue_id where li.list_id = l.id and v.lat is not null)::int placed
  from lists l where l.kind = 'google' order by l.name`));

export async function remove(uid: string, id: string) {
  return withMember(uid, async (tx) => {
    const r = await tx.execute(sql`delete from lists where id = ${id} and kind = 'google' returning id`);
    if (!r.rows.length) throw bad("No such Google list.", 404);
    await tx.execute(sql`delete from list_items where list_id = ${id}`);
    await tx.execute(sql`delete from venues where id like 'g:%' and id not in (select venue_id from list_items)`);
    return { removed: true };
  });
}
