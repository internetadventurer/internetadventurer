/** Venue upsert: merge a compact or full Foursquare venue without clobbering known values with nulls. */
import { sql, type SQL } from "drizzle-orm";
import type { Tx } from "../db/client.js";
import { nowInt } from "../db/kv.js";
import { stateOf } from "../geo/admin1.js";

/** Store one Foursquare checkin (from the history pager or the push webhook) with its venue. */
export async function storeCheckin(tx: Tx, c: any): Promise<void> {
  const vid = await upsertVenue(tx, c.venue ?? {});
  await tx.execute(sql`insert into checkins(id, created_at, tz_offset, venue_id, shout, raw)
    values (${c.id}, ${c.createdAt ?? null}, ${c.timeZoneOffset ?? null}, ${vid}, ${c.shout ?? null}, ${JSON.stringify(c)})
    on conflict (user_id, id) do update set created_at = excluded.created_at, tz_offset = excluded.tz_offset,
      venue_id = excluded.venue_id, shout = excluded.shout, raw = excluded.raw`);
}

/** (Re)index the sticker on each checkin matching `where` (k = checkins), and learn new stickers for the catalog. */
export async function indexStickers(tx: Tx, where: SQL): Promise<void> {
  await tx.execute(sql`delete from checkin_stickers s using checkins k where s.checkin_id = k.id and ${where}`);
  await tx.execute(sql`insert into checkin_stickers(checkin_id, sticker_id, created_at)
    select k.id, k.raw::jsonb #>> '{sticker,id}', k.created_at from checkins k
    where ${where} and k.raw::jsonb #>> '{sticker,id}' is not null on conflict do nothing`);
  await learnStickers(tx, sql`select k.raw::jsonb->'sticker' s from checkins k where ${where} and k.raw::jsonb #>> '{sticker,id}' is not null`);
}

/** Add stickers (rows of a jsonb column `s`) to the shared catalog; a real sticker replaces a researched one by name. */
export async function learnStickers(tx: Tx, rows: SQL): Promise<void> {
  await tx.execute(sql`insert into stickers(id, name, image, type, grp, unlock, tease, bonus, seen_at)
    select distinct on (s->>'id') s->>'id', s->>'name', (s#>>'{image,prefix}') || '94' || (s#>>'{image,name}'), s->>'stickerType',
      s#>>'{group,name}', s->>'unlockText', s->>'teaseText', s->>'bonusText', ${nowInt()}
    from (${rows}) x where s->>'id' is not null
    on conflict (id) do update set name = excluded.name, image = coalesce(excluded.image, stickers.image), type = excluded.type,
      grp = excluded.grp, unlock = coalesce(excluded.unlock, stickers.unlock), tease = coalesce(excluded.tease, stickers.tease),
      bonus = coalesce(excluded.bonus, stickers.bonus)`);
  await tx.execute(sql`delete from stickers r where r.id like 'fc:%'
    and exists (select 1 from stickers s where s.id not like 'fc:%' and lower(s.name) = lower(r.name))`);
}

/** (Re)build checkin_people for the checkins matching `where` (k = checkins) straight from their raw JSON. */
export async function indexPeople(tx: Tx, where: SQL): Promise<void> {
  await tx.execute(sql`delete from checkin_people p using checkins k where p.checkin_id = k.id and ${where}`);
  await tx.execute(sql`insert into checkin_people(checkin_id, kind, person_id, first, last, created_at, n)
    select id, kind, pid, max(first), max(last), max(created_at), count(*)::int from (
      select k.id, 'with' kind, e->>'id' pid, e->>'firstName' first, e->>'lastName' last, k.created_at
        from checkins k, jsonb_array_elements(coalesce(k.raw::jsonb->'with', '[]'::jsonb)) e where ${where}
      union all
      select k.id, 'like', e->>'id', e->>'firstName', e->>'lastName', k.created_at
        from checkins k, jsonb_path_query(k.raw::jsonb, '$.likes.groups[*].items[*]') e where ${where}
      union all
      select k.id, 'comment', e->'user'->>'id', e->'user'->>'firstName', e->'user'->>'lastName', k.created_at
        from checkins k, jsonb_path_query(k.raw::jsonb, '$.comments.items[*]') e where ${where}) x
    where pid is not null group by id, kind, pid`);
}

/** Rank = Bayesian rating (pulled toward 8.8 when there are few ratings) + a popularity bonus.
 * 9.9 with 15 ratings ranks below 9.6 with 5,000; ties go to the more popular place. */
function score(rating?: number | null, signals?: number | null): number | null {
  if (rating == null || signals == null) return null;
  const m = 50, prior = 8.8;
  return Math.round(((signals * rating + m * prior) / (signals + m) + 0.1 * Math.log10(signals + 1)) * 1e4) / 1e4;
}

const PRIVATE_CATEGORY_HINTS = ["home (private)", "private home"];
/** The columns a member can correct (venue_edits): their correction is kept through every re-sync. */
export const EDITABLE = new Set(["name", "lat", "lng", "address", "city", "postal_code", "cc", "category", "category_id", "url"]);

export async function upsertVenue(tx: Tx, v: any): Promise<string | null> {
  if (!v?.id) return null;
  const loc = v.location ?? {};
  const cats: any[] = v.categories ?? [];
  const primary = cats.find((c) => c.primary) ?? cats[0] ?? {};
  const catName: string | null = primary.name ?? null;
  const stats = v.stats ?? {};
  const row = {
    id: v.id, name: v.name ?? null, lat: loc.lat ?? null, lng: loc.lng ?? null, address: loc.address ?? null,
    city: loc.city ?? null, state_raw: loc.state ?? null, state: stateOf(loc.cc, loc.lat, loc.lng, loc.state),
    state_norm_at: nowInt(), postal_code: loc.postalCode ?? null, cc: loc.cc || null, country: loc.country ?? null,
    category_id: primary.id ?? null, category: catName, rating: v.rating ?? null, rating_signals: v.ratingSignals ?? null,
    score: score(v.rating, v.ratingSignals), price_tier: v.price?.tier ?? null,
    checkins_count: stats.checkinsCount ?? null, users_count: stats.usersCount ?? null, tip_count: stats.tipCount ?? null,
    url: v.url ?? null,
    is_private: Number(Boolean(loc.isFuzzed) || PRIVATE_CATEGORY_HINTS.includes((catName ?? "").toLowerCase())),
    closed: v.closed ? 1 : null, raw: JSON.stringify(v), updated_at: nowInt(),
  };
  const cols = Object.keys(row) as (keyof typeof row)[];
  const keepNew = new Set(["is_private", "updated_at", "state_norm_at"]);
  const sets = cols.filter((c) => c !== "id").map((c) => {
    if (keepNew.has(c)) return `${c} = excluded.${c}`;
    // a boundary-polygon region (atlas) beats the nearest-town guess on every re-sync
    if (c === "state") return `state = coalesce((select region from venue_areas where venue_id = venues.id), excluded.state, venues.state)`;
    // the member's own corrections (venue_edits) win over every source, on every re-sync
    if (EDITABLE.has(c)) return `${c} = coalesce((select e.${c} from venue_edits e where e.user_id = venues.user_id and e.venue_id = venues.id), excluded.${c}, venues.${c})`;
    return `${c} = coalesce(excluded.${c}, venues.${c})`;
  }).join(", ");
  await tx.execute(sql`insert into venues(${sql.raw(cols.join(", "))})
    values (${sql.join(cols.map((c) => sql`${row[c]}`), sql`, `)})
    on conflict (user_id, id) do update set ${sql.raw(sets)}`);
  return v.id;
}
