/**
 * @purpose The Foursquare rescue import: check-ins and liked places from the data export file Foursquare gives every
 *   member, stored like synced ones, each with a snapshot of its venue so the history reads without Foursquare.
 * @why Swarm changed owners in September 2026; the export is the copy a member keeps whatever happens next. Its
 *   check-in ids are Foursquare's own, so a check-in the sync already holds is kept as is and never doubled. The
 *   export has no venue address or category: the snapshot is the venue's name and the position the phone reported
 *   (marked approximate), and a later sync or place match fills the rest. Removing the import removes only what it
 *   added and nothing the sync has since refreshed.
 */
import { sql } from "drizzle-orm";
import type { Tx } from "../db/client.js";
import { LIKED_LIST } from "../fsq/lists.js";
import { countryAt, majorCityAt } from "../geo/where.js";

const ID = /^[0-9A-Za-z_-]{6,40}$/;
const now = () => Math.floor(Date.now() / 1000);

// rows are ExportRow from web/src/lib/foursquare-export.ts, checked field by field here: they come from a browser
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.slice(0, max) : null);

/** Store one batch; returns how many check-ins and liked places were new. */
export async function storeExport(tx: Tx, importId: string, rows: unknown[]): Promise<{ added: number; likes: number; first: number | null; last: number | null }> {
  const src = `import:${importId}`;
  const checkins: any[] = [], venues = new Map<string, any>(), likes: string[] = [];
  let first: number | null = null, last: number | null = null;
  for (const r of rows as any[]) {
    const v = r?.venue && ID.test(String(r.venue.id)) ? { id: String(r.venue.id), name: text(r.venue.name, 300) ?? "Unnamed place", canonicalName: text(r.venue.canonicalName, 300) } : null;
    if (r?.k === "like") {
      if (!v) continue;
      likes.push(v.id);
      if (!venues.has(v.id)) venues.set(v.id, { ...v, lat: null, lng: null, hacc: null });
      continue;
    }
    if (r?.k !== "checkin" || !ID.test(String(r.id))) continue;
    const t = num(r.t);
    if (t == null || t < 1230768000 || t > now() + 86400) continue;      // Foursquare began in 2009
    const lat = num(r.lat), lng = num(r.lng), ok = lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
    const hacc = num(r.hacc);
    if (v) {
      const seen = venues.get(v.id);
      // the venue's position: where the phone was, from the most accurate check-in in this batch
      if (ok && (!seen || seen.lat == null || (hacc ?? 1e9) < (seen.hacc ?? 1e9))) venues.set(v.id, { ...v, lat, lng, hacc });
      else if (!seen) venues.set(v.id, { ...v, lat: null, lng: null, hacc: null });
    }
    const tz = num(r.tz);
    checkins.push({
      id: String(r.id), t: Math.round(t), tz: tz == null ? null : Math.round(tz), venue_id: v?.id ?? null, shout: text(r.shout, 2000),
      raw: JSON.stringify({
        id: String(r.id), createdAt: Math.round(t), type: v ? "checkin" : "venueless", timeZoneOffset: tz,
        venue: v ? { id: v.id, name: v.name, ...(v.canonicalName ? { canonicalName: v.canonicalName } : {}) } : undefined,
        shout: text(r.shout, 2000) ?? undefined, private: r.private === true ? true : undefined, visibility: text(r.visibility, 40) ?? undefined,
        event: r.event?.name ? { id: text(r.event.id, 40), name: text(r.event.name, 300) } : undefined,
        position: ok ? { lat, lng, hacc } : undefined, src,
      }),
    });
    first = first == null ? t : Math.min(first, t); last = last == null ? t : Math.max(last, t);
  }

  // venues first: a new one gets the snapshot; one the sync already knows keeps everything it has
  const vrows = [...venues.values()].map((v) => {
    const at = v.lat != null ? countryAt(v.lat, v.lng) : null, city = v.lat != null ? majorCityAt(v.lat, v.lng) : null;
    return { id: v.id, name: v.name, lat: v.lat, lng: v.lng, cc: at?.cc ?? null, country: at?.country ?? null, state: at?.region ?? null,
      city: city && city.cc === at?.cc ? city.city : null,
      raw: JSON.stringify({ id: v.id, name: v.name, canonicalName: v.canonicalName ?? undefined, src, approximate: v.lat != null }) };
  });
  if (vrows.length) await tx.execute(sql`insert into venues(id, name, lat, lng, cc, country, state, city, raw, updated_at)
    select id, name, lat, lng, cc, country, state, city, raw, ${now()} from jsonb_to_recordset(${JSON.stringify(vrows)}::jsonb)
      as x(id text, name text, lat float8, lng float8, cc text, country text, state text, city text, raw text)
    on conflict (user_id, id) do update set lat = coalesce(venues.lat, excluded.lat), lng = coalesce(venues.lng, excluded.lng),
      cc = coalesce(venues.cc, excluded.cc), country = coalesce(venues.country, excluded.country), state = coalesce(venues.state, excluded.state),
      city = coalesce(venues.city, excluded.city), name = coalesce(venues.name, excluded.name)`);

  let added = 0;
  if (checkins.length) {
    const r = await tx.execute(sql`insert into checkins(id, created_at, tz_offset, venue_id, shout, raw)
      select id, t, tz, venue_id, shout, raw from jsonb_to_recordset(${JSON.stringify(checkins)}::jsonb)
        as x(id text, t bigint, tz int, venue_id text, shout text, raw text)
      on conflict (user_id, id) do nothing returning id`);
    added = r.rows.length;
  }

  let liked = 0;
  if (likes.length) {
    await tx.execute(sql`insert into lists(id, name, kind) values (${LIKED_LIST}, 'My Liked Places', 'liked') on conflict do nothing`);
    const r = await tx.execute(sql`insert into list_items(list_id, venue_id, note)
      select ${LIKED_LIST}, v, null from unnest(${sql.param(likes)}::text[]) v on conflict do nothing returning venue_id`);
    liked = r.rows.length;
    await tx.execute(sql`update lists set item_count = (select count(*) from list_items i where i.list_id = lists.id) where id = ${LIKED_LIST}`);
  }
  return { added, likes: liked, first, last };
}

/** Undo an import: the check-ins still as it left them (a synced one has fresh raw without `src`), then the venues it
 * made that nothing else uses. Liked places stay: the sync keeps the same list. */
export async function removeExport(tx: Tx, importId: string): Promise<void> {
  const src = `import:${importId}`;
  await tx.execute(sql`delete from checkins where raw::jsonb->>'src' = ${src}`);
  await tx.execute(sql`delete from venues v where v.raw::jsonb->>'src' = ${src}
    and not exists (select 1 from checkins k where k.venue_id = v.id) and not exists (select 1 from list_items i where i.venue_id = v.id)`);
}
