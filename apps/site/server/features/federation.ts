/**
 * ActivityPub, built on Fedify. Opt-in per member, and only members with a public name: they become
 * @name@internetadventurer.com. Follows need the member's approval; approved remote followers can be placed in circles.
 *
 * - Public check-ins go to all followers as posts (Mastodon shows them as ordinary posts).
 * - A circle check-in goes only to the approved remote followers in that circle, addressed to them alone (never
 *   public, never "all followers"), so it is delivered only to their servers.
 * - Members can follow people on other servers; their posts appear under "From your circles".
 * Nothing else of a member's history leaves this server.
 */
import { randomBytes } from "node:crypto";
import { createFederation, type Context, type Federation } from "@fedify/fedify";
import { Accept, Create, Delete, Endpoints, Follow, Image, Note, Person, Place, PUBLIC_COLLECTION, Reject, Tombstone, Undo, Update,
  getActorHandle, isActor, type Actor, type Recipient } from "@fedify/fedify/vocab";
import { and, eq, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { Temporal } from "temporal-polyfill";
import { APPROVED } from "../auth.js";
import { setting } from "../config.js";
import { db, queryOne, queryRows } from "../db/client.js";
import { circleRemoteMembers, circles, fedAccounts, fedFollows, fedPosts, remoteActors, sharedCheckins, user } from "../db/schema.js";
import { env, siteUrl } from "../env.js";
import { keyPairs } from "./fed/keys.js";
import { PgKvStore } from "./fed/kv.js";

const now = () => Math.floor(Date.now() / 1000);
const newId = () => randomBytes(9).toString("base64url");
const bad = (m: string, s: 400 | 403 | 404 | 409 = 400) => new HTTPException(s, { message: m });
const origin = () => env("FED_ORIGIN") || siteUrl();
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Plain text from a remote post's HTML: tags dropped, entities decoded, kept short. */
const plain = (html: string) => html.replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>\s*<p>/gi, "\n\n").replace(/<[^>]+>/g, "")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim().slice(0, 2000);

/** A member who may be seen by other servers: approved, with a public name, federation switched on. */
async function local(identifier: string) {
  const [u] = await db().select({ id: user.id, handle: user.handle, name: user.name, image: user.image, isPublic: user.isPublic, homeCity: user.homeCity })
    .from(user).innerJoin(fedAccounts, eq(fedAccounts.userId, user.id))
    .where(and(eq(user.id, identifier), APPROVED, eq(fedAccounts.enabled, true), sql`${user.handle} is not null`)).limit(1);
  return u ?? null;
}
async function saveActor(a: Actor) {
  if (!a.id) return null;
  const icon = await a.getIcon().catch(() => null);
  const row = { id: a.id.href, handle: await getActorHandle(a).catch(() => null), name: a.name?.toString() ?? a.preferredUsername?.toString() ?? null,
    icon: icon?.url instanceof URL ? icon.url.href : null, url: a.url instanceof URL ? a.url.href : null, summary: a.summary ? plain(a.summary.toString()).slice(0, 300) : null,
    inbox: a.inboxId?.href ?? null, sharedInbox: a.endpoints?.sharedInbox?.href ?? null, fetchedAt: now() };
  await db().insert(remoteActors).values(row).onConflictDoUpdate({ target: remoteActors.id, set: row });
  return row;
}
const recipient = (r: { id: string; inbox: string | null; shared_inbox?: string | null }): Recipient =>
  ({ id: new URL(r.id), inboxId: r.inbox ? new URL(r.inbox) : null, endpoints: r.shared_inbox ? { sharedInbox: new URL(r.shared_inbox) } : null });

// ---------------------------------------------------------------------------------------------------- server
let fed: Federation<void> | null = null;
export function federation(): Federation<void> {
  if (fed) return fed;
  const f = createFederation<void>({ kv: new PgKvStore(), origin: origin(), allowPrivateAddress: env("FED_ALLOW_PRIVATE") === "1" });

  f.setActorDispatcher("/ap/users/{identifier}", async (ctx, identifier) => {
    const u = await local(identifier);
    if (!u) return null;
    const keys = await ctx.getActorKeyPairs(identifier);
    let icon: Image | null = null;
    try { if (u.image) icon = new Image({ url: new URL(u.image, origin()) }); } catch { icon = null; }
    return new Person({
      id: ctx.getActorUri(identifier), preferredUsername: u.handle, name: u.name, icon,
      summary: u.homeCity ? `Explorer from ${esc(u.homeCity)} on Internet Adventurer.` : "Explorer on Internet Adventurer.",
      url: new URL(u.isPublic ? `/users/${u.handle}` : "/", origin()),
      inbox: ctx.getInboxUri(identifier), outbox: ctx.getOutboxUri(identifier),
      followers: ctx.getFollowersUri(identifier), following: ctx.getFollowingUri(identifier),
      endpoints: new Endpoints({ sharedInbox: ctx.getInboxUri() }),
      manuallyApprovesFollowers: true, discoverable: false, indexable: false,
      publicKey: keys[0]?.cryptographicKey, assertionMethods: keys.map((k) => k.multikey),
    });
  })
    .setKeyPairsDispatcher(async (_ctx, identifier) => ((await local(identifier)) ? keyPairs(identifier) : []))
    .mapHandle(async (_ctx, username) => {
      const [u] = await db().select({ id: user.id }).from(user).innerJoin(fedAccounts, eq(fedAccounts.userId, user.id))
        .where(and(eq(user.handle, username), APPROVED, eq(fedAccounts.enabled, true))).limit(1);
      return u?.id ?? null;
    });

  f.setFollowersDispatcher("/ap/users/{identifier}/followers", async (_ctx, identifier) => {
    if (!(await local(identifier))) return null;
    const rows = await queryRows(db(), sql`select a.id, a.inbox, a.shared_inbox from fed_follows f join remote_actors a on a.id = f.remote_id
      where f.local_id = ${identifier} and f.direction = 'in' and f.state = 'accepted'`);
    return { items: rows.map(recipient) };
  }).setCounter(async (_ctx, identifier) => (await queryOne<{ n: number }>(db(), sql`select count(*)::int n from fed_follows
    where local_id = ${identifier} and direction = 'in' and state = 'accepted'`)).n);

  f.setFollowingDispatcher("/ap/users/{identifier}/following", async (_ctx, identifier) => {
    if (!(await local(identifier))) return null;
    const rows = await queryRows<{ remote_id: string }>(db(), sql`select remote_id from fed_follows where local_id = ${identifier} and direction = 'out' and state = 'accepted'`);
    return { items: rows.map((r) => new URL(r.remote_id)) };
  });

  // the outbox and note pages show public check-ins only; circle check-ins can't be fetched, only delivered
  f.setOutboxDispatcher("/ap/users/{identifier}/outbox", async (ctx, identifier) => {
    if (!(await local(identifier))) return null;
    const rows = await queryRows(db(), sql`select * from shared_checkins where owner_id = ${identifier} and public order by t desc limit 20`);
    return { items: rows.map((r) => new Create({ id: new URL(`/ap/notes/${r.id}#create`, origin()), actor: ctx.getActorUri(identifier), object: noteOf(ctx, identifier, r, true),
      published: Temporal.Instant.fromEpochMilliseconds(r.t * 1000), tos: [PUBLIC_COLLECTION], ccs: [ctx.getFollowersUri(identifier)] })) };
  });
  f.setObjectDispatcher(Note, "/ap/notes/{id}", async (ctx, { id }) => {
    const [r] = await queryRows(db(), sql`select * from shared_checkins where id = ${id} and public`);
    if (!r || !(await local(r.owner_id))) return null;
    return noteOf(ctx, r.owner_id, r, true);
  });

  // our follow requests can be fetched, so a server answering one can check it really came from us
  f.setObjectDispatcher(Follow, "/ap/follows/{id}", async (ctx, { id }) => {
    const [r] = await queryRows(db(), sql`select local_id, remote_id from fed_follows where id = ${id} and direction = 'out'`);
    if (!r || !(await local(r.local_id))) return null;
    return new Follow({ id: ctx.getObjectUri(Follow, { id }), actor: ctx.getActorUri(r.local_id), object: new URL(r.remote_id) });
  });

  f.setInboxListeners("/ap/users/{identifier}/inbox", "/ap/inbox")
    .onError((_ctx, e) => { console.error("[federation] inbox:", String((e as any)?.stack ?? e).slice(0, 600)); })
    .setSharedKeyDispatcher(async () => {
      // the shared inbox fetches as the site's instance actor: the first administrator who has federation on
      const [a] = await queryRows<{ id: string }>(db(), sql`select u.id from "user" u join fed_accounts f on f.user_id = u.id where f.enabled and u.role = 'admin' limit 1`);
      return a ? { identifier: a.id } : null;
    })
    .on(Follow, async (ctx, follow) => {
      if (!follow.id || !follow.actorId || !follow.objectId) return;
      const target = ctx.parseUri(follow.objectId);
      if (target?.type !== "actor") return;
      const u = await local(target.identifier);
      if (!u) return;
      const actor = await follow.getActor(ctx);
      if (!actor || !isActor(actor) || !actor.id) return;
      await saveActor(actor);
      const [prev] = await db().select().from(fedFollows).where(and(eq(fedFollows.localId, u.id), eq(fedFollows.remoteId, actor.id.href), eq(fedFollows.direction, "in"))).limit(1);
      if (prev?.state === "accepted") {   // already approved: confirm again
        await ctx.sendActivity({ identifier: u.id }, actor, new Accept({ id: new URL(`/ap/accepts/${newId()}`, origin()), actor: ctx.getActorUri(u.id), object: follow }));
        return;
      }
      await db().insert(fedFollows).values({ id: newId(), localId: u.id, remoteId: actor.id.href, direction: "in", state: "pending", activityId: follow.id.href, createdAt: now() })
        .onConflictDoUpdate({ target: [fedFollows.localId, fedFollows.remoteId, fedFollows.direction], set: { state: "pending", activityId: follow.id.href, createdAt: now(), decidedAt: null } });
    })
    .on(Undo, async (ctx, undo) => {
      const obj = await undo.getObject(ctx);
      if (!(obj instanceof Follow) || !undo.actorId || !obj.objectId) return;
      const target = ctx.parseUri(obj.objectId);
      if (target?.type !== "actor") return;
      await db().delete(fedFollows).where(and(eq(fedFollows.localId, target.identifier), eq(fedFollows.remoteId, undo.actorId.href), eq(fedFollows.direction, "in")));
      await db().delete(circleRemoteMembers).where(and(eq(circleRemoteMembers.ownerId, target.identifier), eq(circleRemoteMembers.actorId, undo.actorId.href)));
    })
    .on(Accept, async (ctx, accept) => {
      const obj = await accept.getObject(ctx);
      if (!(obj instanceof Follow) || !accept.actorId || !obj.actorId) return;
      const me = ctx.parseUri(obj.actorId);
      if (me?.type !== "actor") return;
      await db().update(fedFollows).set({ state: "accepted", decidedAt: now() })
        .where(and(eq(fedFollows.localId, me.identifier), eq(fedFollows.remoteId, accept.actorId.href), eq(fedFollows.direction, "out")));
    })
    .on(Reject, async (ctx, reject) => {
      const obj = await reject.getObject(ctx);
      if (!(obj instanceof Follow) || !reject.actorId || !obj.actorId) return;
      const me = ctx.parseUri(obj.actorId);
      if (me?.type !== "actor") return;
      await db().update(fedFollows).set({ state: "rejected", decidedAt: now() })
        .where(and(eq(fedFollows.localId, me.identifier), eq(fedFollows.remoteId, reject.actorId.href), eq(fedFollows.direction, "out")));
    })
    .on(Create, async (ctx, create) => {
      const obj = await create.getObject(ctx);
      if (!(obj instanceof Note) || !obj.id || !create.actorId) return;
      const actorId = create.actorId.href;
      // only from people our members follow, or addressed to a member by name
      const followers = (await queryRows<{ local_id: string }>(db(), sql`select local_id from fed_follows where remote_id = ${actorId} and direction = 'out' and state = 'accepted'`)).map((r) => r.local_id);
      const addressed = [...obj.toIds, ...obj.ccIds].map((u) => ctx.parseUri(u)).filter((p) => p?.type === "actor").map((p) => (p as { identifier: string }).identifier);
      const isPublic = [...obj.toIds, ...obj.ccIds].some((u) => u.href === PUBLIC_COLLECTION.href);
      const toFollowers = isPublic || [...obj.toIds, ...obj.ccIds].some((u) => u.href.endsWith("/followers"));
      const recipients = [...new Set([...(toFollowers ? followers : []), ...addressed.filter((id) => followers.includes(id))])];
      if (!recipients.length) return;
      const actor = await create.getActor(ctx);
      if (actor && isActor(actor)) await saveActor(actor);
      const loc = await obj.getLocation().catch(() => null);
      const place = loc instanceof Place ? loc : null;
      const row = { id: obj.id.href, actorId, published: obj.published ? Math.floor(obj.published.epochMilliseconds / 1000) : now(),
        text: plain(obj.content?.toString() ?? ""), url: obj.url instanceof URL ? obj.url.href : obj.id.href,
        placeName: place?.name?.toString() ?? null, lat: place?.latitude ?? null, lng: place?.longitude ?? null, isPublic, recipients, receivedAt: now() };
      await db().insert(fedPosts).values(row).onConflictDoUpdate({ target: fedPosts.id, set: { text: row.text, recipients: row.recipients } });
    })
    .on(Delete, async (_ctx, del) => {
      if (!del.objectId || !del.actorId) return;
      await db().delete(fedPosts).where(and(eq(fedPosts.id, del.objectId.href), eq(fedPosts.actorId, del.actorId.href)));
    })
    .on(Update, async (ctx, upd) => {
      const obj = await upd.getObject(ctx);
      if (obj && isActor(obj) && obj.id && upd.actorId?.href === obj.id.href) await saveActor(obj);
    });

  fed = f;
  return f;
}
const ctxOut = (): Context<void> => federation().createContext(new URL(origin()), undefined);

/** A check-in as a note. A public note says the city and country only, no place name or coordinates (public views are cities
 * and up); a note for followers in the member's circles keeps the place they chose to share with them. */
function noteOf(ctx: Context<void>, owner: string, r: any, isPublic: boolean, to: URL[] = []) {
  if (isPublic) r = { ...r, name: null, lat: null, lng: null };
  const where = [r.name, r.city, isPublic ? r.cc?.toUpperCase() : null].filter(Boolean).join(", ");
  return new Note({
    id: new URL(`/ap/notes/${r.id}`, origin()), attribution: ctx.getActorUri(owner),
    content: `<p>📍 ${esc(where)}</p>${r.note ? `<p>${esc(r.note)}</p>` : ""}`,
    published: Temporal.Instant.fromEpochMilliseconds(r.t * 1000),
    location: r.lat != null ? new Place({ name: r.name, latitude: r.lat, longitude: r.lng }) : null,
    tos: isPublic ? [PUBLIC_COLLECTION] : to, ccs: isPublic ? [ctx.getFollowersUri(owner)] : [],
    url: isPublic ? new URL(`/ap/notes/${r.id}`, origin()) : null,
  });
}

// ------------------------------------------------------------------------------------------ member actions
export async function status(uid: string) {
  const [u] = await db().select().from(user).where(eq(user.id, uid)).limit(1);
  const [a] = await db().select().from(fedAccounts).where(eq(fedAccounts.userId, uid)).limit(1);
  const host = new URL(origin()).host;
  const followers = await queryRows(db(), sql`select f.id, f.state, f.created_at, a.id actor, a.handle, a.name, a.icon, a.url,
    (select coalesce(array_agg(m.circle_id), '{}') from circle_remote_members m where m.owner_id = ${uid} and m.actor_id = a.id) circles
    from fed_follows f join remote_actors a on a.id = f.remote_id where f.local_id = ${uid} and f.direction = 'in' and f.state <> 'rejected' order by f.created_at desc`);
  const following = await queryRows(db(), sql`select f.id, f.state, f.created_at, a.id actor, a.handle, a.name, a.icon, a.url
    from fed_follows f join remote_actors a on a.id = f.remote_id where f.local_id = ${uid} and f.direction = 'out' order by f.created_at desc`);
  return { enabled: Boolean(a?.enabled), can_enable: Boolean(u?.handle), address: u?.handle ? `@${u.handle}@${host}` : null, followers, following };
}

export async function enable(uid: string, on: boolean) {
  const [u] = await db().select().from(user).where(eq(user.id, uid)).limit(1);
  if (on && !u?.handle) throw bad("Choose a public name in Account first: it becomes your address on other servers.", 409);
  if (on) await keyPairs(uid);   // creates the account row and keys on first use
  await db().update(fedAccounts).set({ enabled: on, enabledAt: on ? now() : null }).where(eq(fedAccounts.userId, uid));
  return status(uid);
}

async function inFollow(uid: string, id: string) {
  const [r] = await queryRows(db(), sql`select f.*, a.inbox, a.shared_inbox from fed_follows f join remote_actors a on a.id = f.remote_id
    where f.id = ${id} and f.local_id = ${uid} and f.direction = 'in'`);
  if (!r) throw bad("No such follower.", 404);
  return r;
}
async function on(uid: string) {
  if (!(await local(uid))) throw bad("Turn on federation first.", 409);
}

export async function decide(uid: string, id: string, accept: boolean, circleId: string | null = null) {
  await on(uid);
  const r = await inFollow(uid, id);
  const ctx = ctxOut();
  const follow = new Follow({ id: r.activity_id ? new URL(r.activity_id) : null, actor: new URL(r.remote_id), object: ctx.getActorUri(uid) });
  const Kind = accept ? Accept : Reject;
  await ctx.sendActivity({ identifier: uid }, recipient({ id: r.remote_id, inbox: r.inbox }), new Kind({ id: new URL(`/ap/${accept ? "accepts" : "rejects"}/${newId()}`, origin()),
    actor: ctx.getActorUri(uid), object: follow }));
  await db().update(fedFollows).set({ state: accept ? "accepted" : "rejected", decidedAt: now() }).where(eq(fedFollows.id, id));
  if (accept && circleId) await place(uid, circleId, id, true);
  return { ok: true };
}

/** Put an approved remote follower in one of your circles (or take them out). */
export async function place(uid: string, circleId: string, followId: string, add: boolean) {
  const [c] = await db().select().from(circles).where(and(eq(circles.id, circleId), eq(circles.ownerId, uid))).limit(1);
  if (!c) throw bad("That circle isn't one of yours.", 404);
  const r = await inFollow(uid, followId);
  if (add && r.state !== "accepted") throw bad("Approve them first.", 409);
  if (add) await db().insert(circleRemoteMembers).values({ circleId, actorId: r.remote_id, ownerId: uid, addedAt: now() }).onConflictDoNothing();
  else await db().delete(circleRemoteMembers).where(and(eq(circleRemoteMembers.circleId, circleId), eq(circleRemoteMembers.actorId, r.remote_id)));
  return { ok: true };
}

/** Remove a remote follower (they're told with a Reject, as Mastodon expects). */
export async function removeFollower(uid: string, id: string) {
  const r = await inFollow(uid, id);
  if (r.state === "accepted" && (await local(uid))) await decide(uid, id, false).catch(() => null);
  await db().delete(fedFollows).where(eq(fedFollows.id, id));
  await db().delete(circleRemoteMembers).where(and(eq(circleRemoteMembers.ownerId, uid), eq(circleRemoteMembers.actorId, r.remote_id)));
  return { ok: true };
}

export async function follow(uid: string, handle: string) {
  await on(uid);
  const ctx = ctxOut();
  // a full address (@name@server) or a link to their profile
  const raw = handle.trim(), isUrl = /^https?:\/\//.test(raw);
  const h = isUrl ? raw : raw.replace(/^@?/, "@");
  if (!isUrl && !/^@[^@\s]+@[^@\s]+$/.test(h)) throw bad("Use the full address, like @name@mastodon.social, or a link to their profile.");
  const actor = await ctx.lookupObject(h).catch(() => null);
  if (!actor || !isActor(actor) || !actor.id) throw bad(`We couldn't find ${h}.`, 404);
  const a = await saveActor(actor);
  if (a?.id === ctx.getActorUri(uid).href) throw bad("That's you.");
  // the row first (with the id we send), so the other server can fetch the follow while it answers
  const [row] = await db().insert(fedFollows).values({ id: newId(), localId: uid, remoteId: actor.id.href, direction: "out", state: "pending", createdAt: now() })
    .onConflictDoUpdate({ target: [fedFollows.localId, fedFollows.remoteId, fedFollows.direction], set: { state: "pending", createdAt: now() } }).returning({ id: fedFollows.id });
  const activity = new URL(`/ap/follows/${row.id}`, origin());
  await db().update(fedFollows).set({ activityId: activity.href }).where(eq(fedFollows.id, row.id));
  await ctx.sendActivity({ identifier: uid }, actor, new Follow({ id: activity, actor: ctx.getActorUri(uid), object: actor.id }));
  return { pending: true, actor: { id: a!.id, handle: a!.handle, name: a!.name } };
}

export async function unfollow(uid: string, id: string) {
  const [r] = await queryRows(db(), sql`select f.*, a.inbox from fed_follows f join remote_actors a on a.id = f.remote_id where f.id = ${id} and f.local_id = ${uid} and f.direction = 'out'`);
  if (!r) throw bad("You don't follow them.", 404);
  if (await local(uid)) {
    const ctx = ctxOut();
    await ctx.sendActivity({ identifier: uid }, recipient({ id: r.remote_id, inbox: r.inbox }), new Undo({ id: new URL(`/ap/undos/${newId()}`, origin()), actor: ctx.getActorUri(uid),
      object: new Follow({ id: r.activity_id ? new URL(r.activity_id) : null, actor: ctx.getActorUri(uid), object: new URL(r.remote_id) }) })).catch(() => null);
  }
  await db().delete(fedFollows).where(eq(fedFollows.id, id));
  return { ok: true };
}

// --------------------------------------------------------------------------------------- check-ins out
/** Who a check-in goes to on other servers: everyone following you (public), or only the approved remote followers in
 * the circles it was shared with. */
async function audience(uid: string, s: { public: boolean; circle_ids: string[] }) {
  const ids = s.circle_ids ?? [];
  if (!s.public && !ids.length) return [];
  const inCircles = ids.length ? sql`m.circle_id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})` : sql`false`;
  return queryRows(db(), sql`select distinct a.id, a.inbox, a.shared_inbox from fed_follows f join remote_actors a on a.id = f.remote_id
    where f.local_id = ${uid} and f.direction = 'in' and f.state = 'accepted'
      and (${s.public} or exists (select 1 from circle_remote_members m where m.owner_id = ${uid} and m.actor_id = a.id and ${inCircles}))`);
}

export async function deliverCheckin(uid: string, checkinId: string) {
  if (!(await local(uid))) return { sent: 0 };
  const [s] = await queryRows(db(), sql`select * from shared_checkins where id = ${checkinId} and owner_id = ${uid}`);
  if (!s) return { sent: 0 };
  const to = await audience(uid, s);
  if (!to.length) return { sent: 0 };
  const ctx = ctxOut();
  const note = noteOf(ctx, uid, s, s.public, s.public ? [] : to.map((r) => new URL(r.id)));
  await ctx.sendActivity({ identifier: uid }, to.map(recipient), new Create({ id: new URL(`/ap/notes/${s.id}#create`, origin()), actor: ctx.getActorUri(uid), object: note,
    published: note.published, tos: note.toIds, ccs: note.ccIds }), { preferSharedInbox: s.public });
  await db().update(sharedCheckins).set({ apId: note.id!.href }).where(eq(sharedCheckins.id, s.id));
  return { sent: to.length };
}

export async function retractCheckin(uid: string, s: { id: string; public: boolean; circle_ids: string[]; ap_id: string | null }) {
  if (!s.ap_id || !(await local(uid))) return;
  const to = await audience(uid, s);
  if (!to.length) return;
  const ctx = ctxOut();
  await ctx.sendActivity({ identifier: uid }, to.map(recipient), new Delete({ id: new URL(`/ap/notes/${s.id}#delete`, origin()), actor: ctx.getActorUri(uid),
    object: new Tombstone({ id: new URL(s.ap_id) }), tos: s.public ? [PUBLIC_COLLECTION] : to.map((r) => new URL(r.id)) })).catch(() => null);
}

/** Posts from people you follow on other servers, for "From your circles". */
export async function inbound(uid: string, days = 60) {
  const rows = await queryRows(db(), sql`select p.id, p.published at, p.text, p.url, p.place_name, p.lat, p.lng, a.id actor, a.handle, a.name, a.icon
    from fed_posts p join remote_actors a on a.id = p.actor_id where ${uid} = any(p.recipients) and p.published > ${now() - days * 86400}
    order by p.published desc limit 100`);
  return rows.map((r) => ({ id: r.id, at: r.at, name: r.place_name ?? null, note: r.text, url: r.url, lat: r.lat, lng: r.lng, remote: true,
    by: { id: r.actor, handle: r.handle, name: r.name ?? r.handle, photo: r.icon } }));
}

/** Is this a request for the federation (WebFinger, actors, inboxes)? */
export const isFedPath = (p: string) => p === "/.well-known/webfinger" || p.startsWith("/ap/");
export const fedOn = () => !setting<boolean>("site.disabled");
