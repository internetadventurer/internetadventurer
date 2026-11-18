/**
 * Trust: imports, trackers and check-ins are trusted by default, so the member's own history always has every record.
 * Only blatant abuse is held out of community counts (leaderboards, place counts, community favourites and published
 * stats), and nothing is ever deleted:
 *  - impossible travel: a point (flagged at ingest, points.ts) or a check-in that would need a faster-than-flight trip
 *    from the record before it and to the record after it, while those two are possible from each other;
 *  - mass check-ins at one moment: five or more check-ins less than a minute apart from each other.
 * Late offline batches keep their own times and pass whenever the travel between them is possible.
 *
 * Held records are listed in held_out with the reason, so the member sees each one and why on their own Account page.
 * Community figures are computed with the held check-ins left out: a temporary view named `checkins` shadows the table
 * for the rest of the transaction (temporary objects are searched first), so every published aggregate (overview,
 * countries, cities, collections, stickers, seasons, favourites) leaves them out without each query knowing about it.
 */
import { sql } from "drizzle-orm";
import { queryRows, withMember, type Tx } from "../db/client.js";

const MAX_KMH = 1200, MIN_KM = 50;
const MASS_GAP_S = 60, MASS_MIN = 5;

type C = { id: string; t: number; lat: number | null; lng: number | null };
export type Held = { id: string; t: number; reason: "mass_checkins" | "impossible_travel"; detail: string };

const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
};
const impossible = (a: C, b: C) => {
  const d = km(a as any, b as any);
  return d > MIN_KM && d / (Math.max(Math.abs(b.t - a.t), 1) / 3600) > MAX_KMH;
};

/** Which check-ins to hold out, and why. Pure, so it can be tested on its own. */
export function heldCheckins(all: C[]): Held[] {
  const cs = [...all].sort((a, b) => a.t - b.t || a.id.localeCompare(b.id));
  const out = new Map<string, Held>();
  // bursts: runs of check-ins each less than a minute after the one before
  for (let i = 0; i < cs.length;) {
    let j = i;
    while (j + 1 < cs.length && cs[j + 1].t - cs[j].t < MASS_GAP_S) j++;
    const n = j - i + 1;
    if (n >= MASS_MIN) for (let k = i; k <= j; k++)
      out.set(cs[k].id, { id: cs[k].id, t: cs[k].t, reason: "mass_checkins", detail: `${n} check-ins within ${Math.max(1, Math.round((cs[j].t - cs[i].t) / 60))} min` });
    i = j + 1;
  }
  // spikes: a check-in impossibly far from both neighbours, which are possible from each other
  const geo = cs.filter((c) => c.lat != null && c.lng != null && !out.has(c.id));
  for (let i = 1; i < geo.length - 1; i++) {
    const a = geo[i - 1], b = geo[i], c = geo[i + 1];
    if (impossible(a, b) && impossible(b, c) && !impossible(a, c))
      out.set(b.id, { id: b.id, t: b.t, reason: "impossible_travel", detail: `${Math.round(km(a as any, b as any))} km from the check-in before in ${Math.max(1, Math.round((b.t - a.t) / 60))} min` });
  }
  return [...out.values()].sort((a, b) => a.t - b.t);
}

/** Recompute the member's held check-ins (inside their transaction) and return them. */
async function refreshCheckins(tx: Tx): Promise<Held[]> {
  const rows = await queryRows<{ id: string; t: number; lat: number | null; lng: number | null }>(tx, sql`select k.id, k.created_at::float8 t, v.lat, v.lng
    from checkins k left join venues v on v.id = k.venue_id where k.created_at is not null`);
  const held = heldCheckins(rows.map((r) => ({ ...r, t: Number(r.t) })));
  await tx.execute(sql`delete from held_out where kind = 'checkin'`);
  const now = Math.floor(Date.now() / 1000);
  for (let i = 0; i < held.length; i += 500) {
    const part = held.slice(i, i + 500);
    await tx.execute(sql`insert into held_out(kind, ref, reason, n, at, detail, updated_at) values ${sql.join(part.map((h) =>
      sql`('checkin', ${h.id}, ${h.reason}, 1, ${h.t}, ${h.detail}, ${now})`), sql`, `)} on conflict do nothing`);
  }
  return held;
}

/**
 * Run `fn` with the held check-ins left out of every unqualified `checkins` read in this transaction. With nothing held
 * it just runs. The view is dropped before the transaction ends (and a failed transaction rolls it back), so a pooled
 * connection never keeps it.
 */
export async function forCommunity<T>(tx: Tx, fn: (held: boolean) => Promise<T>): Promise<T> {
  const held = await refreshCheckins(tx);
  if (!held.length) return fn(false);
  await tx.execute(sql`create temp table if not exists ia_held_checkins (id text primary key) on commit drop`);
  await tx.execute(sql`truncate ia_held_checkins`);
  for (let i = 0; i < held.length; i += 1000)
    await tx.execute(sql`insert into ia_held_checkins(id) values ${sql.join(held.slice(i, i + 1000).map((h) => sql`(${h.id})`), sql`, `)} on conflict do nothing`);
  await tx.execute(sql`create temp view checkins as select * from public.checkins c where not exists (select 1 from ia_held_checkins h where h.id = c.id)`);
  const out = await fn(true);
  await tx.execute(sql`drop view pg_temp.checkins`);
  return out;
}

/** Points held for impossible travel at ingest, counted per source and day (points.ts calls this). */
export async function recordPoints(tx: Tx, src: string, flagged: number[]) {
  if (!flagged.length) return;
  const byDay = new Map<string, { n: number; t: number }>();
  for (const t of flagged) {
    const d = new Date(t * 1000).toISOString().slice(0, 10), cur = byDay.get(d);
    byDay.set(d, { n: (cur?.n ?? 0) + 1, t: Math.min(cur?.t ?? t, t) });
  }
  const now = Math.floor(Date.now() / 1000);
  for (const [day, v] of byDay)
    await tx.execute(sql`insert into held_out(kind, ref, reason, n, at, detail, updated_at)
      values ('point', ${`${src}@${day}`}, 'impossible_travel', ${v.n}, ${v.t}, ${"faster than any flight from the point before"}, ${now})
      on conflict (user_id, kind, ref, reason) do update set n = held_out.n + excluded.n, at = least(held_out.at, excluded.at), updated_at = excluded.updated_at`);
}

/** What the member sees on their Account page: every held check-in and the held points per source and day. */
export async function list(uid: string) {
  return withMember(uid, async (tx) => {
    const checkins = await queryRows(tx, sql`select h.ref id, h.reason, h.detail, h.at t, v.name venue, v.city, v.cc
      from held_out h left join checkins k on k.id = h.ref left join venues v on v.id = k.venue_id
      where h.kind = 'checkin' order by h.at desc limit 500`);
    const points = await queryRows(tx, sql`select split_part(ref, '@', 1) src, split_part(ref, '@', 2) "day", reason, n, detail, at t
      from held_out where kind = 'point' order by at desc limit 500`);
    const totals = await queryRows(tx, sql`select kind, reason, sum(n)::int n from held_out group by 1, 2 order by 1, 2`);
    return { checkins: checkins.map((c) => ({ ...c, t: Number(c.t) })), points: points.map((p) => ({ ...p, t: Number(p.t) })), totals };
  });
}
