/**
 * Our own check-ins: made here, from the web now and the apps later. Each is an ordinary row in the member's own
 * history (id "ia_…", venue "ia:…" for a new place), so the atlas, trips, stats and exports count it like any other.
 * Sharing is a separate, explicit choice: the circles it goes to (and, with federation, public), copied into
 * shared_checkins for exactly those people. "Only me" shares nothing.
 */
import { randomBytes } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows, withMember } from "../db/client.js";
import { circles, sharedCheckins } from "../db/schema.js";
import { storeCheckin } from "../sync/venues.js";
import * as together from "./together.js";

const now = () => Math.floor(Date.now() / 1000);
const bad = (m: string, s: 400 | 404 = 400) => new HTTPException(s, { message: m });
const okCoord = (lat: unknown, lng: unknown) => typeof lat === "number" && typeof lng === "number" && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
// a cheap distance for ordering (km), fine within a city
const near = (lat: number, lng: number) => sql`(111.2 * sqrt(power(lat - ${lat}, 2) + power((lng - ${lng}) * cos(radians(${lat})), 2)))`;

/** The nearest city we know (from the place reference), so a new place gets its city and country. */
export async function cityAt(lat: number, lng: number) {
  return queryOne<{ name: string; cc: string } | undefined>(db(), sql`select name, cc from places where kind = 'city' and lat is not null
    and lat between ${lat - 0.6} and ${lat + 0.6} order by ${near(lat, lng)} limit 1`);
}

/** Places to check in at: yours near here (or matching a name), then notable places from the reference. */
export async function nearby(uid: string, q: { lat?: number; lng?: number; q?: string }) {
  const name = (q.q ?? "").trim().slice(0, 60);
  const hasCoord = okCoord(q.lat, q.lng);
  if (!hasCoord && name.length < 2) return { yours: [], reference: [], city: null };
  const yours = await withMember(uid, (tx) => queryRows(tx, hasCoord
    ? sql`select id, name, city, cc, lat, lng, category, round(${near(q.lat!, q.lng!)}::numeric, 2)::float km from venues
        where lat between ${q.lat! - 0.03} and ${q.lat! + 0.03} and ${name ? sql`name ilike ${`%${name}%`}` : sql`true`}
        order by ${near(q.lat!, q.lng!)} limit 15`
    : sql`select v.id, v.name, v.city, v.cc, v.lat, v.lng, v.category, null::float km from venues v
        where v.name ilike ${`%${name}%`} order by (select count(*) from checkins k where k.venue_id = v.id) desc limit 15`));
  const reference = hasCoord ? await queryRows(db(), sql`select id, name, kind, cc, lat, lng, round(${near(q.lat!, q.lng!)}::numeric, 2)::float km from places
    where kind in ('place', 'neighbourhood') and lat between ${q.lat! - 0.03} and ${q.lat! + 0.03}
      and ${name ? sql`name ilike ${`%${name}%`}` : sql`true`} order by ${near(q.lat!, q.lng!)} limit 10`) : [];
  return { yours, reference, city: hasCoord ? (await cityAt(q.lat!, q.lng!)) ?? null : null };
}

type In = { venue_id?: string; place_id?: string; name?: string; lat?: number; lng?: number; note?: string; circles?: string[]; tz?: number; public?: boolean; with?: unknown };

export async function checkIn(uid: string, b: In) {
  const note = b.note ? String(b.note).trim().slice(0, 280) || null : null;
  const tz = Number.isFinite(b.tz) ? Math.max(-840, Math.min(840, Math.round(b.tz!))) : 0;
  const id = `ia_${randomBytes(9).toString("base64url")}`, t = now();
  // the circles must be the member's own
  const wanted = [...new Set((b.circles ?? []).map(String))];
  const own = wanted.length ? (await db().select({ id: circles.id }).from(circles).where(and(eq(circles.ownerId, uid), inArray(circles.id, wanted)))).map((c) => c.id) : [];
  if (own.length !== wanted.length) throw bad("Share only with your own circles.");
  // who you were with: checked before anything is stored (features/together.ts)
  const company = await together.validate(uid, b.with);

  const place = await withMember(uid, async (tx) => {
    let v: any;
    if (b.venue_id) {
      v = await queryOne(tx, sql`select id, name, lat, lng, city, cc from venues where id = ${b.venue_id}`);
      if (!v) throw bad("That isn't one of your places.", 404);
      await tx.execute(sql`insert into checkins(id, created_at, tz_offset, venue_id, shout, raw)
        values (${id}, ${t}, ${tz}, ${v.id}, ${note}, ${JSON.stringify({ id, createdAt: t, timeZoneOffset: tz, source: "internetadventurer", venue: { id: v.id, name: v.name } })})`);
    } else {
      let name = String(b.name ?? "").trim().slice(0, 120), lat = b.lat, lng = b.lng, ref: any = null;
      if (b.place_id) {
        ref = await queryOne(tx, sql`select id, name, lat, lng, cc from places where id = ${b.place_id}`);
        if (!ref) throw bad("We don't know that place.", 404);
        name ||= ref.name; lat = ref.lat; lng = ref.lng;
      }
      if (!name) throw bad("Name the place.");
      if (!okCoord(lat, lng)) throw bad("Share your location or pick a place.");
      const city = await cityAt(lat!, lng!);
      const vid = ref ? `ia:${ref.id}` : `ia:${randomBytes(6).toString("base64url")}`;
      await storeCheckin(tx, { id, createdAt: t, timeZoneOffset: tz, shout: note, source: "internetadventurer",
        venue: { id: vid, name, location: { lat, lng, city: city?.name ?? null, cc: ref?.cc ?? city?.cc ?? null }, ...(ref ? { wikidata: ref.id } : {}) } });
      v = { id: vid, name, lat, lng, city: city?.name ?? null, cc: ref?.cc ?? city?.cc ?? null };
    }
    // the member's dashboards rebuild from their data version
    await tx.execute(sql`insert into kv(k, v) values ('data_version', '1') on conflict (user_id, k) do update set v = (coalesce(nullif(kv.v, ''), '0')::numeric + 1)::text`);
    return v;
  });
  const isPublic = b.public === true;
  let federated = 0;
  if (own.length || isPublic) {
    await db().insert(sharedCheckins).values({ id, ownerId: uid, t, tz, venueId: place.id, name: place.name, lat: place.lat, lng: place.lng,
      city: place.city, cc: place.cc, note, circleIds: own, public: isPublic, createdAt: t });
    // to followers on other servers: everyone (public) or the approved ones in those circles; never fails the check-in
  }
  const withWhom = await together.attach(uid, id, t, tz, place, company);
  if (own.length || isPublic)   // after the names of anyone who accepts automatically are on it
    federated = (await import("./federation.js").then((f) => f.deliverCheckin(uid, id)).catch(() => ({ sent: 0 }))).sent;
  await import("./webhooks.js").then((w) => w.emit(uid, "checkin.created", { id, at: t, place_id: place.id })).catch(() => 0);
  // live on the map at once (if this member is counted in community activity)
  await import("./map.js").then((m) => m.publishActivity(uid)).catch(() => 0);
  return { id, place: { id: place.id, name: place.name, city: place.city, cc: place.cc }, shared_with: own.length, public: isPublic, federated,
    with: withWhom };
}

/**
 * Who new check-ins go to unless you choose otherwise: nobody, until you ask the check-in page to remember a choice.
 * Circles that no longer exist drop out on read.
 */
export async function audience(uid: string) {
  const raw = await withMember(uid, (tx) => queryOne<{ v: string } | undefined>(tx, sql`select v from kv where k = 'checkin_audience'`));
  let a: { circles: string[]; public: boolean } = { circles: [], public: false };
  try { const j = JSON.parse(raw?.v ?? "null"); if (j) a = { circles: Array.isArray(j.circles) ? j.circles.map(String) : [], public: j.public === true }; } catch { /* default */ }
  const own = a.circles.length ? (await db().select({ id: circles.id }).from(circles).where(and(eq(circles.ownerId, uid), inArray(circles.id, a.circles)))).map((c) => c.id) : [];
  return { circles: a.circles.filter((c) => own.includes(c)), public: a.public, remembered: Boolean(raw) };
}
export async function setAudience(uid: string, b: { circles?: string[]; public?: boolean; forget?: boolean }) {
  if (b.forget) { await withMember(uid, (tx) => tx.execute(sql`delete from kv where k = 'checkin_audience'`)); return audience(uid); }
  const wanted = [...new Set((b.circles ?? []).map(String))].slice(0, 30);
  const own = wanted.length ? (await db().select({ id: circles.id }).from(circles).where(and(eq(circles.ownerId, uid), inArray(circles.id, wanted)))).map((c) => c.id) : [];
  if (own.length !== wanted.length) throw bad("Share only with your own circles.");
  const v = JSON.stringify({ circles: own, public: b.public === true });
  await withMember(uid, (tx) => tx.execute(sql`insert into kv(k, v) values ('checkin_audience', ${v}) on conflict (user_id, k) do update set v = excluded.v`));
  return audience(uid);
}

/** Remove one of your own check-ins made here (synced Foursquare ones stay as they are). */
export async function remove(uid: string, id: string) {
  if (!id.startsWith("ia_")) throw bad("Only check-ins made here can be removed here.");
  await withMember(uid, (tx) => tx.execute(sql`delete from checkins where id = ${id}`));
  const [s] = await queryRows(db(), sql`select id, public, circle_ids, ap_id from shared_checkins where id = ${id} and owner_id = ${uid}`);
  if (s) await import("./federation.js").then((f) => f.retractCheckin(uid, s as any)).catch(() => null);
  await db().delete(sharedCheckins).where(and(eq(sharedCheckins.id, id), eq(sharedCheckins.ownerId, uid)));
  await together.dropFor(uid, id);
  await together.copyGone(uid, id);
  await import("./webhooks.js").then((w) => w.emit(uid, "checkin.deleted", { id })).catch(() => 0);
  return { ok: true };
}

/** The social timeline, newest first: check-ins shared with a circle of theirs that you're in, in full, and every public
 * member's public check-ins at city level only (the place and its position hidden: public views are cities and up). */
export async function feed(viewer: string, days = 60) {
  const rows = await queryRows(db(), sql`with s as (select s.*, exists (select 1 from circle_members m where m.owner_id = s.owner_id
        and m.member_id = ${viewer} and m.circle_id = any(s.circle_ids)) in_circle from shared_checkins s)
    select s.id, s.t, s.tz, s.city, s.cc, s.note, s.in_circle,
      case when s.in_circle then s.name end name, case when s.in_circle then s.lat end lat, case when s.in_circle then s.lng end lng,
      case when s.in_circle then s.with_names end with_names, u.id uid, u.handle, u.name who, u.image
    from s join "user" u on u.id = s.owner_id
    where s.t > ${now() - days * 86400} and s.owner_id <> ${viewer} and (s.public or s.in_circle) and coalesce(u.banned, false) = false
    order by s.t desc limit 100`);
  const local = rows.map((r) => ({ id: r.id, at: r.t, tz: r.tz, name: r.name, city: r.city, cc: r.cc, lat: r.lat, lng: r.lng, note: r.note, with: r.with_names ?? [],
    by: { id: r.uid, handle: r.handle, name: r.who, photo: r.image } }));
  // and posts from people you follow on other servers
  const remote = await import("./federation.js").then((f) => f.inbound(viewer, days)).catch(() => []);
  return { checkins: [...local, ...remote].sort((a: any, b: any) => b.at - a.at).slice(0, 100) };
}

/** Your own recent check-ins made here, with who they went to and who you were with (and where each stands). */
export async function mine(uid: string) {
  const shared = await queryRows<any>(db(), sql`select s.id, s.t at, s.name, s.city, s.cc, s.note, s.public,
    (select coalesce(array_agg(c.name order by c.position), '{}') from circles c where c.id = any(s.circle_ids)) circles
    from shared_checkins s where s.owner_id = ${uid} order by s.t desc limit 20`);
  // check-ins shared with nobody but made with someone are yours to see too
  const known = new Set(shared.map((s) => s.id));
  const extra = (await queryRows<{ checkin_id: string }>(db(), sql`select distinct checkin_id from checkin_tags where owner_id = ${uid}
    and state <> 'removed' order by checkin_id desc limit 20`)).map((r) => r.checkin_id).filter((i) => !known.has(i));
  const own = extra.length ? await withMember(uid, (tx) => queryRows<any>(tx, sql`select k.id, k.created_at at, v.name, v.city, v.cc, k.shout note
    from checkins k left join venues v on v.id = k.venue_id where k.id in (${sql.join(extra.map((i) => sql`${i}`), sql`, `)})`)) : [];
  const all = [...shared, ...own.map((r) => ({ ...r, public: false, circles: [] }))].sort((a, b) => Number(b.at) - Number(a.at)).slice(0, 20);
  const tags = await together.onCheckins(uid, all.map((r) => r.id));
  return all.map((r) => ({ ...r, with: tags.get(r.id) ?? [] }));
}
