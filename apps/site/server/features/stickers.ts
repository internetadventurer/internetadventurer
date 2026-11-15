/**
 * Swarm stickers: the ones you've used (from your checkins), how often and since when, and how rare each is among
 * explorers. Community boards: most stickers collected, and the rarest stickers with the (public) explorers who have them.
 */
import { sql } from "drizzle-orm";
import { db, queryRows, type Tx } from "../db/client.js";
import { kvGet } from "../db/kv.js";

const APPROVED = sql`u.role in ('admin', 'member') and coalesce(u.banned, false) = false`;

/** Stickers Foursquare lists as unlocked for the member (null when the account's API doesn't offer the list).
 * An item counts as unlocked unless it is flagged locked. */
export async function unlockedIds(tx: Tx): Promise<Set<string> | null> {
  if (!(await kvGet(tx, "collection_count:sticker")) && (await kvGet(tx, "collection_unsupported:sticker"))) return null;
  const rows = await queryRows(tx, sql`select id, raw from fsq_items where kind = 'sticker'`);
  if (!rows.length) return null;
  return new Set(rows.filter((r) => { const x = typeof r.raw === "string" ? JSON.parse(r.raw) : r.raw;
    return !(x?.locked === true || x?.unlocked === false || x?.isLocked === true); }).map((r) => r.id));
}

/** What a member publishes: every sticker they have (used on checkins, or unlocked per Foursquare), with use counts. */
export async function usage(tx: Tx) {
  const used = await queryRows(tx, sql`select sticker_id, count(*)::int uses, min(created_at) first_at, max(created_at) last_at
    from checkin_stickers group by sticker_id`);
  const have = new Set(used.map((u) => u.sticker_id));
  for (const id of (await unlockedIds(tx)) ?? []) if (!have.has(id)) used.push({ sticker_id: id, uses: 0, first_at: null, last_at: null });
  return used;
}

/** How many approved explorers have each sticker, and how many approved explorers have any. */
async function rarity() {
  const rows = (await db().execute(sql`select us.sticker_id, count(*)::int holders, sum(us.uses)::int uses from user_stickers us
    join "user" u on u.id = us.user_id where ${APPROVED} group by us.sticker_id`)).rows as any[];
  const [{ n }] = (await db().execute(sql`select count(distinct us.user_id)::int n from user_stickers us join "user" u on u.id = us.user_id
    where ${APPROVED}`)).rows as any[];
  return { by: new Map(rows.map((r) => [r.sticker_id, r])), collectors: n as number };
}

const catalog = async () => new Map(((await db().execute(sql`select id, name, image, type, grp, unlock, tease, bonus from stickers`)).rows as any[])
  .map((r) => [r.id, r]));

/** Your stickers: used ones with counts and rarity, plus every known sticker you haven't used yet. */
export async function mine(tx: Tx) {
  const [used, cat, rar, unlocked] = await Promise.all([usage(tx), catalog(), rarity(), unlockedIds(tx)]);
  const have = new Set(used.map((u) => u.sticker_id));
  const row = (id: string, u?: any) => { const c = cat.get(id) ?? {}, r = rar.by.get(id);
    return { id, name: c.name ?? id, image: c.image ?? null, type: c.type ?? null, group: c.grp ?? null, unlock: c.unlock ?? null,
      tease: c.tease ?? null, bonus: c.bonus ?? null, uses: u?.uses ?? 0, first_at: u?.first_at ?? null, last_at: u?.last_at ?? null,
      holders: r?.holders ?? 0, rarity: rar.collectors ? Math.round((1000 * (r?.holders ?? 0)) / rar.collectors) / 10 : null }; };
  const stickers = used.map((u) => row(u.sticker_id, u)).sort((a, b) => b.uses - a.uses);
  return { total: stickers.length, uses: stickers.reduce((a, s) => a + s.uses, 0), collectors: rar.collectors,
    used: stickers.filter((x) => x.uses > 0).length, unlocked_from: unlocked ? "foursquare" : "checkins",
    stickers, rarest: [...stickers].sort((a, b) => a.holders - b.holders || a.uses - b.uses).slice(0, 8),
    missing: [...cat.keys()].filter((id) => !have.has(id)).map((id) => row(id)).sort((a, b) => b.holders - a.holders) };
}

/** Community: the rarest stickers (fewest explorers) and the most collected, with public holders of the rarest. */
export async function community() {
  const [cat, rar] = await Promise.all([catalog(), rarity()]);
  const all = [...rar.by.values()].map((r) => ({ id: r.sticker_id, name: cat.get(r.sticker_id)?.name ?? r.sticker_id,
    image: cat.get(r.sticker_id)?.image ?? null, holders: r.holders, uses: r.uses,
    pct: rar.collectors ? Math.round((1000 * r.holders) / rar.collectors) / 10 : 0 }));
  const rarest = [...all].sort((a, b) => a.holders - b.holders || a.uses - b.uses).slice(0, 24);
  const ids = rarest.map((s) => s.id);
  const holders = ids.length ? (await db().execute(sql`select us.sticker_id, u.handle, u.name, u.image photo from user_stickers us
    join "user" u on u.id = us.user_id where ${APPROVED} and u.is_public = true and us.sticker_id = any(${sql.param(ids)})
    order by us.first_at`)).rows as any[] : [];
  return { collectors: rar.collectors, known: cat.size,
    rarest: rarest.map((s) => ({ ...s, explorers: holders.filter((h) => h.sticker_id === s.id).slice(0, 5)
      .map((h) => ({ handle: h.handle, name: h.name, photo: h.photo })) })),
    popular: [...all].sort((a, b) => b.holders - a.holders || b.uses - a.uses).slice(0, 24) };
}

/** A public profile's stickers: favourites by use and the rarest they have. */
export async function profile(uid: string) {
  const [cat, rar] = await Promise.all([catalog(), rarity()]);
  const rows = (await db().execute(sql`select sticker_id, uses, first_at from user_stickers where user_id = ${uid}`)).rows as any[];
  const one = (r: any) => ({ id: r.sticker_id, name: cat.get(r.sticker_id)?.name ?? r.sticker_id, image: cat.get(r.sticker_id)?.image ?? null,
    uses: r.uses, holders: rar.by.get(r.sticker_id)?.holders ?? 1 });
  return { total: rows.length, used: rows.filter((r) => r.uses > 0).length,
    unlocked: [...rows].map(one).sort((a, b) => a.name.localeCompare(b.name)),
    favourites: rows.filter((r) => r.uses > 0).sort((a, b) => b.uses - a.uses).slice(0, 24).map(one),
    rarest: [...rows].map(one).sort((a, b) => a.holders - b.holders || a.uses - b.uses).slice(0, 8) };
}
