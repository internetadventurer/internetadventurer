/**
 * The privacy center's summary: who can see what of a member's, in one call. Only the member's own rows, never a
 * token (links are listed by what they open and when they end), and each section names where it's changed.
 */
import { sql } from "drizzle-orm";
import { db, queryOne, queryRows, withMember } from "../db/client.js";
import { audience } from "./checkin.js";

const now = () => Math.floor(Date.now() / 1000);

export async function summary(uid: string) {
  const u = await queryOne<any>(db(), sql`select u.handle, u.is_public, u.show_level, u.allow_writes, coalesce(a.enabled, false) fed
    from "user" u left join fed_accounts a on a.user_id = u.id where u.id = ${uid}`);
  const circles = await queryRows<any>(db(), sql`select c.id, c.name, c.kind, c.precision, c.sees_lists, c.sees_trips, c.location,
      (select count(*)::int from circle_members m where m.circle_id = c.id and m.owner_id = ${uid}) people,
      (select count(*)::int from circle_remote_members r join fed_follows f on f.remote_id = r.actor_id and f.local_id = ${uid}
         and f.direction = 'in' and f.state = 'accepted' where r.circle_id = c.id and r.owner_id = ${uid}) followers
    from circles c where c.owner_id = ${uid} order by c.position, c.created_at`);
  const connections = await queryOne<{ n: number }>(db(), sql`select count(*)::int n from connections
    where state = 'accepted' and (from_id = ${uid} or to_id = ${uid})`);
  const fed = await queryOne<any>(db(), sql`select
      count(*) filter (where direction = 'in' and state = 'accepted')::int followers,
      count(*) filter (where direction = 'in' and state = 'pending')::int waiting,
      count(*) filter (where direction = 'out')::int following
    from fed_follows where local_id = ${uid}`);
  const t = now();
  const invites = await queryRows(db(), sql`select l.id, l.label, l.created_at, l.expires_at, l.uses, l.max_uses, c.name circle
    from invite_links l left join circles c on c.id = l.circle_id
    where l.owner_id = ${uid} and l.revoked_at is null and l.expires_at > ${t} and l.uses < l.max_uses order by l.created_at desc`);
  const journals = await queryRows(db(), sql`select trip_id, created_at from journal_shares where user_id = ${uid} order by created_at desc`);
  const plans = await queryRows(db(), sql`select p.id, p.title, l.created_at from trip_links l join planned_trips p on p.id = l.trip_id
    where l.created_by = ${uid} and l.revoked_at is null order by l.created_at desc`);
  const alerts = await queryRows(db(), sql`select id, reason, created_at, expires_at from safety_links
    where owner_id = ${uid} and revoked_at is null and expires_at > ${t} order by created_at desc`);
  const shared = await queryOne<{ n: number }>(db(), sql`select count(*)::int n from shared_checkins where owner_id = ${uid} and t > ${t - 60 * 86_400}`);
  const own = await withMember(uid, async (tx) => ({
    zones: (await queryOne<{ n: number }>(tx, sql`select count(*)::int n from privacy_zones`))?.n ?? 0,
    devices: (await queryOne<{ n: number }>(tx, sql`select count(*)::int n from devices where revoked_at is null`))?.n ?? 0,
  }));
  return {
    profile: { public: Boolean(u?.is_public), level: Boolean(u?.show_level), handle: u?.handle ?? null, where: "/account" },
    circles: circles.map((c) => ({ id: c.id, name: c.name, kind: c.kind, precision: c.precision, lists: c.sees_lists, trips: c.sees_trips,
      latest: c.location === "latest", people: c.people, followers: u?.fed ? c.followers : 0 })),
    connections: connections?.n ?? 0,
    checkins: { audience: await audience(uid), shared_recently: shared?.n ?? 0 },
    zones: { count: own.zones, where: "/account#devices" },
    devices: own.devices,
    federation: { enabled: Boolean(u?.fed), can_enable: Boolean(u?.handle),
      ...(u?.fed ? { followers: fed?.followers ?? 0, waiting: fed?.waiting ?? 0, following: fed?.following ?? 0 } : {}) },
    links: { invites, journals, plans, alerts },
    writes: { foursquare: Boolean(u?.allow_writes), where: "/account" },
  };
}
