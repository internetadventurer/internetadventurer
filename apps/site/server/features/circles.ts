/**
 * Circles: our own social graph. Two people connect only when both say yes (an invitation accepted, a request approved,
 * or an invite link the member shared themselves and the other person opened). Each member then places each
 * connection in their own circles; the other person never sees which. A circle decides how much it sees of you:
 * your history at none, country, city or exact-place precision, your lists and your trips.
 *
 * Foursquare is only ever a suggestion source: friends who are already members can be asked, others can be sent a link
 * you share yourself. Nothing here reads Foursquare data after the ask, so turning the friend graph off or purging it
 * leaves every connection and circle as it is.
 */
import { createHash, randomBytes } from "node:crypto";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { APPROVED } from "../auth.js";
import { db, queryOne, queryRows, withMember } from "../db/client.js";
import { circleMembers, circles, connections, inviteLinks, user } from "../db/schema.js";
import { hide, listZones } from "./points.js";
import { friendsOn } from "./switches.js";
import * as trips from "./trips.js";

const PRECISIONS = ["none", "country", "city", "place"] as const;
export type Precision = (typeof PRECISIONS)[number];
const KINDS = ["friends", "close", "family", "custom", "safety"] as const;
const DEFAULTS = [
  { kind: "friends", name: "Friends", precision: "city" },
  { kind: "close", name: "Close friends", precision: "place" },
  { kind: "family", name: "Family", precision: "place" },
] as const;
const MAX_CIRCLES = 30;

const now = () => Math.floor(Date.now() / 1000);
const newId = () => randomBytes(9).toString("base64url");
const hash = (t: string) => createHash("sha256").update(t).digest("hex");
export const rank = (p: string) => Math.max(0, PRECISIONS.indexOf(p as Precision));
const bad = (message: string, status: 400 | 403 | 404 | 409 = 400) => new HTTPException(status, { message });
const person = (u: any) => u && ({ id: u.id, handle: u.handle ?? null, name: u.name, photo: u.image ?? u.photo ?? null });

/** Every member starts with Friends, Close friends and Family, so accepting someone always has a place to land. */
async function ensureDefaults(uid: string) {
  const [{ n }] = await queryRows<{ n: number }>(db(), sql`select count(*)::int n from circles where owner_id = ${uid}`);
  if (n) return;
  await db().insert(circles).values(DEFAULTS.map((d, i) => ({ id: newId(), ownerId: uid, name: d.name, kind: d.kind, precision: d.precision, position: i, createdAt: now() })))
    .onConflictDoNothing();
}
async function defaultCircle(uid: string) {
  await ensureDefaults(uid);
  const [c] = await queryRows<{ id: string }>(db(), sql`select id from circles where owner_id = ${uid} order by (kind = 'friends') desc, position, created_at limit 1`);
  return c?.id ?? null;
}
async function ownCircle(uid: string, id: string | null | undefined) {
  if (!id) return null;
  const [c] = await db().select().from(circles).where(and(eq(circles.id, id), eq(circles.ownerId, uid))).limit(1);
  if (!c) throw bad("That circle isn't one of yours.", 404);
  return c;
}
export async function connected(a: string, b: string) {
  const r = await queryOne<{ n: number }>(db(), sql`select count(*)::int n from connections where state = 'accepted'
    and ((from_id = ${a} and to_id = ${b}) or (from_id = ${b} and to_id = ${a}))`);
  return r.n > 0;
}
async function memberByHandle(handle: string) {
  const [u] = await db().select().from(user).where(and(eq(user.handle, handle.replace(/^@/, "").trim()), APPROVED)).limit(1);
  return u ?? null;
}
async function place(owner: string, circleId: string | null, memberId: string) {
  if (!circleId) return;
  await db().insert(circleMembers).values({ circleId, memberId, ownerId: owner, addedAt: now() }).onConflictDoNothing();
}

// ----------------------------------------------------------------------------------------------------- circles
export async function overview(uid: string) {
  await ensureDefaults(uid);
  const mine = await queryRows(db(), sql`select id, name, kind, precision, sees_lists, sees_trips, location, position from circles where owner_id = ${uid} order by position, created_at`);
  const members = await queryRows(db(), sql`select m.circle_id, u.id, u.handle, u.name, u.image from circle_members m join "user" u on u.id = m.member_id where m.owner_id = ${uid} order by u.name`);
  const people = await queryRows(db(), sql`select c.id conn, c.decided_at, c.via, u.id, u.handle, u.name, u.image from connections c
    join "user" u on u.id = case when c.from_id = ${uid} then c.to_id else c.from_id end
    where c.state = 'accepted' and (c.from_id = ${uid} or c.to_id = ${uid}) order by u.name`);
  const incoming = await queryRows(db(), sql`select c.id, c.kind, c.via, c.note, c.created_at, u.id uid, u.handle, u.name, u.image from connections c join "user" u on u.id = c.from_id
    where c.to_id = ${uid} and c.state = 'pending' order by c.created_at desc`);
  const outgoing = await queryRows(db(), sql`select c.id, c.kind, c.via, c.created_at, u.id uid, u.handle, u.name, u.image from connections c join "user" u on u.id = c.to_id
    where c.from_id = ${uid} and c.state = 'pending' order by c.created_at desc`);
  const links = await queryRows(db(), sql`select id, circle_id, label, created_at, expires_at, max_uses, uses from invite_links
    where owner_id = ${uid} and revoked_at is null and expires_at > ${now()} and uses < max_uses order by created_at desc`);
  const placed = new Map<string, string[]>();
  for (const m of members) placed.set(m.id, [...(placed.get(m.id) ?? []), m.circle_id]);
  return {
    precisions: PRECISIONS, kinds: KINDS,
    circles: mine.map((c) => ({ ...c, members: members.filter((m) => m.circle_id === c.id).map(person) })),
    people: people.map((p) => ({ ...person(p), since: p.decided_at, via: p.via, circles: placed.get(p.id) ?? [] })),
    incoming: incoming.map((r) => ({ id: r.id, kind: r.kind, via: r.via, note: r.note, at: r.created_at, from: person({ ...r, id: r.uid }) })),
    outgoing: outgoing.map((r) => ({ id: r.id, kind: r.kind, via: r.via, at: r.created_at, to: person({ ...r, id: r.uid }) })),
    links,
    suggestions: await suggestions(uid),
  };
}

type CircleInput = { name?: string; kind?: string; precision?: string; sees_lists?: boolean; sees_trips?: boolean; location?: string; tag_approval?: string };
function clean(b: CircleInput) {
  const out: Partial<typeof circles.$inferInsert> = {};
  if (b.name != null) { const n = String(b.name).trim().slice(0, 40); if (!n) throw bad("Give the circle a name."); out.name = n; }
  if (b.kind != null) {
    if (b.kind === "safety") throw bad("Set up your emergency circle on the Safety page.");
    if (!(KINDS as readonly string[]).includes(b.kind)) throw bad(`Kind is one of ${KINDS.join(", ")}.`);
    out.kind = b.kind;
  }
  if (b.precision != null) { if (!(PRECISIONS as readonly string[]).includes(b.precision)) throw bad(`Precision is one of ${PRECISIONS.join(", ")}.`); out.precision = b.precision; }
  if (b.sees_lists != null) out.seesLists = Boolean(b.sees_lists);
  if (b.sees_trips != null) out.seesTrips = Boolean(b.sees_trips);
  if (b.location != null) { if (!["off", "latest"].includes(b.location)) throw bad("Location is off or latest."); out.location = b.location; }
  if (b.tag_approval != null) {   // when someone in this circle adds you to a check-in (features/together.ts)
    if (!["default", "ask", "auto", "never"].includes(b.tag_approval)) throw bad("When they add you: default, ask, auto or never.");
    out.tagApproval = b.tag_approval;
  }
  return out;
}
export async function createCircle(uid: string, b: CircleInput) {
  const [{ n }] = await queryRows<{ n: number }>(db(), sql`select count(*)::int n from circles where owner_id = ${uid}`);
  if (n >= MAX_CIRCLES) throw bad(`Up to ${MAX_CIRCLES} circles.`, 409);
  const v = clean({ kind: "custom", precision: "city", ...b });
  if (!v.name) throw bad("Give the circle a name.");
  const id = newId();
  await db().insert(circles).values({ id, ownerId: uid, name: v.name, kind: v.kind!, precision: v.precision!, seesLists: v.seesLists ?? false,
    seesTrips: v.seesTrips ?? false, location: v.location ?? "off", position: n, createdAt: now() });
  return { id };
}
export async function updateCircle(uid: string, id: string, b: CircleInput) {
  await ownCircle(uid, id);
  const v = clean(b);
  if (Object.keys(v).length) await db().update(circles).set(v).where(and(eq(circles.id, id), eq(circles.ownerId, uid)));
  return { ok: true };
}
export async function removeCircle(uid: string, id: string) {
  await ownCircle(uid, id);
  await db().delete(circles).where(and(eq(circles.id, id), eq(circles.ownerId, uid)));
  return { ok: true };
}
export async function addToCircle(uid: string, id: string, memberId: string) {
  await ownCircle(uid, id);
  if (!(await connected(uid, memberId))) throw bad("You can only add people you're connected with.", 403);
  await place(uid, id, memberId);
  return { ok: true };
}
export async function removeFromCircle(uid: string, id: string, memberId: string) {
  await ownCircle(uid, id);
  await db().delete(circleMembers).where(and(eq(circleMembers.circleId, id), eq(circleMembers.memberId, memberId), eq(circleMembers.ownerId, uid)));
  return { ok: true };
}

// ------------------------------------------------------------------------------------------------- connecting
/** Invite someone into one of your circles, or ask to see theirs. If they already asked you, this accepts. */
export async function ask(uid: string, b: { handle?: string; member_id?: string; kind?: string; circle_id?: string | null; via?: string | null; note?: string | null }) {
  const kind = b.kind === "request" ? "request" : "invite";
  const target = b.member_id
    ? (await db().select().from(user).where(and(eq(user.id, b.member_id), APPROVED)).limit(1))[0]
    : b.handle ? await memberByHandle(String(b.handle)) : null;
  if (!target) throw bad("No member with that name. Members without a public name can join through an invite link.", 404);
  if (target.id === uid) throw bad("That's you.");
  if (await connected(uid, target.id)) throw bad("You're already connected.", 409);
  const circle = await ownCircle(uid, b.circle_id ?? null) ?? (kind === "invite" ? { id: await defaultCircle(uid) } : null);
  const [theirs] = await db().select().from(connections).where(and(eq(connections.fromId, target.id), eq(connections.toId, uid), eq(connections.state, "pending"))).limit(1);
  if (theirs) return respond(uid, theirs.id, true, circle?.id ?? null);
  const via = b.via === "foursquare" ? "foursquare" : null, note = b.note ? String(b.note).slice(0, 200) : null;
  const id = newId();
  await db().insert(connections).values({ id, fromId: uid, toId: target.id, kind, via, circleId: circle?.id ?? null, state: "pending", note, createdAt: now() })
    .onConflictDoUpdate({ target: [connections.fromId, connections.toId],
      set: { kind, via, circleId: circle?.id ?? null, state: "pending", note, createdAt: now(), decidedAt: null } });
  return { pending: true, to: person(target) };
}
export async function respond(uid: string, id: string, accept: boolean, circleId: string | null = null) {
  const [c] = await db().select().from(connections).where(and(eq(connections.id, id), eq(connections.toId, uid), eq(connections.state, "pending"))).limit(1);
  if (!c) throw bad("That request isn't waiting for you.", 404);
  if (!accept) { await db().update(connections).set({ state: "declined", decidedAt: now() }).where(eq(connections.id, id)); return { declined: true }; }
  const mine = (await ownCircle(uid, circleId))?.id ?? await defaultCircle(uid);
  await db().transaction(async (tx) => {
    await tx.update(connections).set({ state: "accepted", decidedAt: now() }).where(eq(connections.id, id));
    // one accepted row per pair: a crossing request the other way is folded in
    await tx.delete(connections).where(and(eq(connections.fromId, uid), eq(connections.toId, c.fromId)));
  });
  await place(c.fromId, c.circleId ?? await defaultCircle(c.fromId), uid);   // the asker's circle for you
  await place(uid, mine, c.fromId);                                            // yours for them
  return { connected: true };
}
export async function cancel(uid: string, id: string) {
  await db().delete(connections).where(and(eq(connections.id, id), eq(connections.fromId, uid), eq(connections.state, "pending")));
  return { ok: true };
}
/** Disconnect: the pair's connection and every placement either way go. */
export async function disconnect(uid: string, other: string) {
  await db().transaction(async (tx) => {
    await tx.delete(connections).where(or(and(eq(connections.fromId, uid), eq(connections.toId, other)), and(eq(connections.fromId, other), eq(connections.toId, uid))));
    await tx.delete(circleMembers).where(or(and(eq(circleMembers.ownerId, uid), eq(circleMembers.memberId, other)), and(eq(circleMembers.ownerId, other), eq(circleMembers.memberId, uid))));
  });
  return { ok: true };
}

// ------------------------------------------------------------------------------------------------ invite links
export async function createLink(uid: string, b: { circle_id?: string | null; days?: number; uses?: number; label?: string | null }) {
  const circleId = (await ownCircle(uid, b.circle_id ?? null))?.id ?? await defaultCircle(uid);
  const days = Math.min(30, Math.max(1, Math.round(Number(b.days) || 14))), uses = Math.min(50, Math.max(1, Math.round(Number(b.uses) || 1)));
  const token = `iai_${randomBytes(18).toString("base64url")}`;
  await db().insert(inviteLinks).values({ id: newId(), ownerId: uid, tokenHash: hash(token), circleId, label: b.label ? String(b.label).slice(0, 60) : null,
    createdAt: now(), expiresAt: now() + days * 86400, maxUses: uses });
  return { token, path: `/invite/${token}`, expires_at: now() + days * 86400, uses };
}
export async function revokeLink(uid: string, id: string) {
  await db().update(inviteLinks).set({ revokedAt: now() }).where(and(eq(inviteLinks.id, id), eq(inviteLinks.ownerId, uid)));
  return { ok: true };
}
async function liveLink(token: string) {
  const [l] = await db().select().from(inviteLinks).where(eq(inviteLinks.tokenHash, hash(token))).limit(1);
  if (!l || l.revokedAt || l.expiresAt <= now() || l.uses >= l.maxUses) return null;
  return l;
}
/** What an invite link says before you accept it: who sent it, nothing else. */
export async function peekLink(token: string) {
  const l = await liveLink(token);
  if (!l) return { valid: false };
  const [u] = await db().select().from(user).where(eq(user.id, l.ownerId)).limit(1);
  return { valid: true, from: person(u), expires_at: l.expiresAt };
}
export async function acceptLink(uid: string, token: string, circleId: string | null = null) {
  const l = await liveLink(token);
  if (!l) throw bad("This invite link has expired or been used.", 404);
  if (l.ownerId === uid) throw bad("That's your own link.");
  // count the use first, so a link can't be accepted more times than it allows
  const used = await db().update(inviteLinks).set({ uses: sql`${inviteLinks.uses} + 1` })
    .where(and(eq(inviteLinks.id, l.id), sql`${inviteLinks.uses} < ${inviteLinks.maxUses}`)).returning({ id: inviteLinks.id });
  if (!used.length) throw bad("This invite link has just been used up.", 409);
  if (!(await connected(uid, l.ownerId))) {
    const mine = (await ownCircle(uid, circleId))?.id ?? await defaultCircle(uid);
    await db().insert(connections).values({ id: newId(), fromId: l.ownerId, toId: uid, kind: "link", circleId: l.circleId, state: "accepted", createdAt: now(), decidedAt: now() })
      .onConflictDoUpdate({ target: [connections.fromId, connections.toId], set: { kind: "link", state: "accepted", decidedAt: now(), circleId: l.circleId } });
    await db().delete(connections).where(and(eq(connections.fromId, uid), eq(connections.toId, l.ownerId)));
    await place(l.ownerId, l.circleId ?? await defaultCircle(l.ownerId), uid);
    await place(uid, mine, l.ownerId);
  }
  const [u] = await db().select().from(user).where(eq(user.id, l.ownerId)).limit(1);
  return { connected: true, with: person(u) };
}

// ------------------------------------------------------------------------------------------------ suggestions
/** From the Foursquare friend graph, only while it's on: friends who are members (ask them) and friends who aren't
 * (share a link yourself). Read live from your own synced list; nothing is copied into circles. */
async function suggestions(uid: string) {
  if (!friendsOn()) return { foursquare: null };
  const friends = await withMember(uid, (tx) => queryRows<{ id: string; raw: string }>(tx, sql`select id, raw from fsq_items where kind = 'friend' order by id`));
  if (!friends.length) return { foursquare: { members: [], others: [] } };
  const ids = friends.map((f) => f.id);
  const members = await db().select({ id: user.id, handle: user.handle, name: user.name, image: user.image, fsqId: user.fsqId })
    .from(user).where(and(inArray(user.fsqId, ids), APPROVED));
  const linked = new Set((await queryRows<{ id: string }>(db(), sql`select case when from_id = ${uid} then to_id else from_id end id from connections
    where (from_id = ${uid} or to_id = ${uid}) and state in ('accepted', 'pending')`)).map((r) => r.id));
  const isMember = new Set(members.map((m) => m.fsqId));
  return {
    foursquare: {
      members: members.filter((m) => m.id !== uid && !linked.has(m.id)).map(person),
      others: friends.filter((f) => !isMember.has(f.id)).slice(0, 200).map((f) => { const u = JSON.parse(f.raw);
        return { name: [u.firstName, u.lastName].filter(Boolean).join(" ") || "A friend", home_city: u.homeCity ?? null }; }),
    },
  };
}

// ---------------------------------------------------------------------------------------------- what they see
/** What `viewer` may see of `owner`: the widest grant across the owner's circles that hold the viewer. */
export async function grantFor(owner: string, viewer: string) {
  const rows = await queryRows<{ precision: string; sees_lists: boolean; sees_trips: boolean; location: string; name: string }>(db(), sql`
    select c.precision, c.sees_lists, c.sees_trips, c.location, c.name from circle_members m join circles c on c.id = m.circle_id
    where m.owner_id = ${owner} and m.member_id = ${viewer}`);
  return {
    precision: rows.reduce<Precision>((p, r) => (rank(r.precision) > rank(p) ? (r.precision as Precision) : p), "none"),
    lists: rows.some((r) => r.sees_lists), trips: rows.some((r) => r.sees_trips), location: rows.some((r) => r.location === "latest"),
  };
}

/** A connection's page: only what their circles for you allow, read under their own row security. */
export async function view(viewer: string, handle: string) {
  const [owner] = await db().select().from(user).where(and(or(eq(user.handle, handle), eq(user.id, handle)), APPROVED)).limit(1);
  if (!owner || !(await connected(owner.id, viewer))) throw bad("You're not connected with that member.", 404);
  const g = await grantFor(owner.id, viewer);
  return { member: { ...person(owner), home_city: rank(g.precision) >= rank("city") ? owner.homeCity : null }, grant: g, ...(await seen(owner.id, g)) };
}

type Grant = Awaited<ReturnType<typeof grantFor>>;
/** Exactly what a grant shows of `owner`: the same code serves a connection's page and the owner's own preview. */
async function seen(ownerId: string, g: Grant) {
  const zones = rank(g.precision) >= rank("place") || g.location ? await listZones(ownerId) : [];
  const out: any = {};
  await withMember(ownerId, async (tx) => {
    if (rank(g.precision) >= rank("country")) {
      out.countries = await queryRows(tx, sql`select v.cc, max(v.country) country, count(*)::int checkins, max(k.created_at) last
        from checkins k join venues v on v.id = k.venue_id where v.cc is not null group by v.cc order by checkins desc`);
    }
    if (rank(g.precision) >= rank("city")) {
      out.cities = await queryRows(tx, sql`select v.city, v.cc, count(*)::int checkins, max(k.created_at) last
        from checkins k join venues v on v.id = k.venue_id where v.city is not null group by v.city, v.cc order by checkins desc limit 500`);
    }
    if (rank(g.precision) >= rank("place")) {
      const ps = await queryRows(tx, sql`select v.id, v.name, v.city, v.cc, v.lat, v.lng, v.category, count(*)::int checkins, max(k.created_at) last
        from checkins k join venues v on v.id = k.venue_id where v.lat is not null group by v.user_id, v.id order by last desc limit 500`);
      out.places = hide(ps, zones);   // never inside a privacy zone
    }
    if (g.lists) {
      out.lists = await queryRows(tx, sql`select id, name, description, item_count from lists order by name`);
    }
    if (g.trips) {
      const t = await trips.cached(tx);
      out.trips = t.trips.filter((x) => !x.hidden).slice(0, 200).map((x) => ({ name: x.name, start: x.start, end: x.end, days: x.days,
        countries: x.countries, cities: rank(g.precision) >= rank("city") ? x.cities : [] }));
    }
    if (g.location) {
      const [last] = await queryRows(tx, sql`select v.name, v.city, v.cc, v.lat, v.lng, k.created_at at from checkins k join venues v on v.id = k.venue_id
        where v.lat is not null order by k.created_at desc limit 1`);
      // the latest check-in, at this circle's precision: the exact place only for place-level circles
      out.latest = !last || !hide([last], zones).length ? null
        : rank(g.precision) >= rank("place") ? last : { city: rank(g.precision) >= rank("city") ? last.city : null, cc: last.cc, at: last.at };
    }
  });
  return out;
}

/**
 * One of your circles, for its own page: who's in it, who you could add, what it sees (a live preview, exactly what
 * someone only in this circle would see), invite links into it and your recent check-ins shared with it.
 */
export async function detail(uid: string, id: string) {
  const c = await ownCircle(uid, id);
  if (!c) throw bad("That circle isn't one of yours.", 404);
  const members = await queryRows(db(), sql`select u.id, u.handle, u.name, u.image, m.added_at from circle_members m join "user" u on u.id = m.member_id
    where m.circle_id = ${id} and m.owner_id = ${uid} order by u.name`);
  const inIt = new Set(members.map((m: any) => m.id));
  const people = await queryRows(db(), sql`select u.id, u.handle, u.name, u.image from connections c
    join "user" u on u.id = case when c.from_id = ${uid} then c.to_id else c.from_id end
    where c.state = 'accepted' and (c.from_id = ${uid} or c.to_id = ${uid}) order by u.name`);
  const links = await queryRows(db(), sql`select id, label, created_at, expires_at, max_uses, uses from invite_links
    where owner_id = ${uid} and circle_id = ${id} and revoked_at is null and expires_at > ${now()} and uses < max_uses order by created_at desc`);
  const pending = await queryRows(db(), sql`select c.id, c.created_at, u.id uid, u.handle, u.name, u.image from connections c join "user" u on u.id = c.to_id
    where c.from_id = ${uid} and c.circle_id = ${id} and c.state = 'pending' order by c.created_at desc`);
  const checkins = await queryRows(db(), sql`select id, t at, name, city, cc, note from shared_checkins
    where owner_id = ${uid} and ${id} = any(circle_ids) order by t desc limit 10`);
  // with federation on, approved followers from other servers can sit in a circle like anyone else
  const fedOn = Boolean((await queryOne<{ enabled: boolean }>(db(), sql`select enabled from fed_accounts where user_id = ${uid}`))?.enabled);
  const followers = fedOn ? await queryRows<any>(db(), sql`select f.id, a.handle, a.name, a.icon, a.url,
      exists(select 1 from circle_remote_members m where m.circle_id = ${id} and m.owner_id = ${uid} and m.actor_id = a.id) in_it
    from fed_follows f join remote_actors a on a.id = f.remote_id
    where f.local_id = ${uid} and f.direction = 'in' and f.state = 'accepted' order by coalesce(a.name, a.handle)`) : [];
  const follower = (f: any) => ({ id: f.id, handle: f.handle, name: f.name ?? f.handle, photo: f.icon ?? null, url: f.url ?? null });
  const g: Grant = { precision: c.precision as Precision, lists: c.seesLists, trips: c.seesTrips, location: c.location === "latest" };
  const s = await seen(uid, g);
  const all = await queryRows<{ id: string; name: string }>(db(), sql`select id, name from circles where owner_id = ${uid} order by position, created_at`);
  return {
    circle: { id: c.id, name: c.name, kind: c.kind, precision: c.precision, sees_lists: c.seesLists, sees_trips: c.seesTrips, location: c.location,
      tag_approval: c.tagApproval,
      position: all.findIndex((x) => x.id === c.id), of: all.length },
    precisions: PRECISIONS,
    members: members.map((m: any) => ({ ...person(m), added: m.added_at })),
    addable: people.filter((p: any) => !inIt.has(p.id)).map(person),
    pending: pending.map((r: any) => ({ id: r.id, at: r.created_at, to: person({ ...r, id: r.uid }) })),
    links, checkins,
    remote: fedOn ? { members: followers.filter((f) => f.in_it).map(follower), addable: followers.filter((f) => !f.in_it).map(follower) } : null,
    // counts and a few examples: what someone in only this circle sees (in several circles, they see the widest)
    preview: {
      countries: s.countries?.length ?? null, cities: s.cities?.length ?? null, places: s.places?.length ?? null,
      lists: s.lists?.length ?? null, trips: s.trips?.length ?? null,
      latest: g.location ? s.latest ?? null : undefined,
      examples: { countries: (s.countries ?? []).slice(0, 5).map((x: any) => x.country ?? x.cc), cities: (s.cities ?? []).slice(0, 5).map((x: any) => x.city),
        places: (s.places ?? []).slice(0, 5).map((x: any) => x.name), lists: (s.lists ?? []).slice(0, 5).map((x: any) => x.name),
        trips: (s.trips ?? []).slice(0, 5).map((x: any) => x.name) },
    },
  };
}

/** Put your circles in this order (the order they're listed everywhere, the check-in page included). */
export async function reorder(uid: string, ids: unknown) {
  if (!Array.isArray(ids) || !ids.length) throw bad("Give the circles' ids in order.");
  const mine = await queryRows<{ id: string }>(db(), sql`select id from circles where owner_id = ${uid}`);
  const own = new Set(mine.map((c) => c.id)), order = [...new Set(ids.map(String))];
  if (order.length !== own.size || !order.every((i) => own.has(i))) throw bad("List every one of your circles, once each.");
  await db().transaction(async (tx) => {
    for (const [i, cid] of order.entries()) await tx.update(circles).set({ position: i }).where(and(eq(circles.id, cid), eq(circles.ownerId, uid)));
  });
  return { ok: true };
}

