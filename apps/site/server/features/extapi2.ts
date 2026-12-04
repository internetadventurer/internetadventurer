/**
 * The external API's second half: everything a member can do in the site, for the apps they authorize, each behind its
 * own scope. One check-in by id and editing check-ins made here; one place, and proposing changes to it (or to a
 * check-in) for the member to accept; creating and editing lists; one trip and renaming it; circles; privacy zones;
 * journeys; days per country; visits. Proposals are the safe path for apps: nothing changes until the member says yes
 * in Account › Suggestions, and the app hears the answer (proposal.decided). Read through the member's own RLS.
 */
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows, withMember } from "../db/client.js";
import type { Caller } from "./extapi.js";
import * as myplaces from "./myplaces.js";
import * as trips from "./trips.js";
import * as circles from "./circles.js";
import * as points from "./points.js";
import * as publishing from "./publishing.js";
import * as countrydays from "./countrydays.js";
import * as visits from "./visits.js";

const now = () => Math.floor(Date.now() / 1000);
const bad = (m: string, s: 400 | 403 | 404 | 409 = 400) => new HTTPException(s, { message: m });
const need = (c: Caller, scope: string) => { if (!c.scopes.includes(scope)) throw bad(`This credential can't use ${scope}.`, 403); };
const str = (v: unknown, max: number) => { const s = v == null ? "" : String(v).trim(); return s ? s.slice(0, max) : null; };
const time = (v: unknown) => { if (v == null || v === "") return null; const n = Number(v); if (Number.isFinite(n)) return Math.round(n > 1e11 ? n / 1000 : n); const t = Date.parse(String(v)); return Number.isFinite(t) ? Math.round(t / 1000) : NaN; };

// ------------------------------------------------------------------------------------------------------- check-ins
const CHECKIN = sql`k.id, k.created_at, k.tz_offset, k.shout, k.raw, v.id venue_id, v.name, v.category, v.city, v.state, v.cc, v.country, v.lat, v.lng, v.address`;
function shapeCheckin(c: Caller, r: any) {
  let withWhom: string[] = [];
  try { withWhom = (JSON.parse(r.raw ?? "{}").with ?? []).map((w: any) => [w.firstName, w.lastName].filter(Boolean).join(" ")).filter(Boolean); } catch { /* none */ }
  const exact = c.precision === "exact";
  return { id: r.id, at: Number(r.created_at), at_iso: new Date(Number(r.created_at) * 1000).toISOString(), utc_offset_minutes: r.tz_offset ?? 0,
    note: r.shout ?? null, with: withWhom, source: String(r.id).startsWith("ia_") ? "internetadventurer" : "foursquare", editable: String(r.id).startsWith("ia_"),
    place: { id: r.venue_id, name: r.name, category: r.category, city: r.city, region: r.state, country: r.country, cc: r.cc,
      ...(exact ? { lat: r.lat, lng: r.lng, address: r.address } : {}) } };
}
async function oneCheckin(c: Caller, id: string) {
  const zones = await points.listZones(c.uid) as any[];
  const r = await withMember(c.uid, (tx) => queryOne<any>(tx, sql`select ${CHECKIN} from checkins k join venues v on v.id = k.venue_id where k.id = ${id}`));
  if (!r || (r.lat != null && !points.hide([r], zones).length) || r.category === "Home (private)") throw bad("No such check-in.", 404);
  return r;
}
export async function getCheckin(c: Caller, id: string) {
  need(c, "checkins");
  return { checkin: shapeCheckin(c, await oneCheckin(c, id)) };
}
/** Change a check-in made here: its note, its time (and UTC offset) or its place. Check-ins from Foursquare are its
 * records: edit those on Foursquare, or propose a change. */
export async function updateCheckin(c: Caller, id: string, b: Record<string, unknown>) {
  need(c, "checkin");
  await oneCheckin(c, id);
  return { checkin: shapeCheckin(c, await applyCheckin(c.uid, id, b)) };
}
async function applyCheckin(uid: string, id: string, b: Record<string, unknown>) {
  if (!id.startsWith("ia_")) throw bad("This check-in came from Foursquare; change it there (it syncs back), or propose a change.", 409);
  const at = b.at !== undefined ? time(b.at) : undefined;
  if (Number.isNaN(at) || (at != null && (at < 946684800 || at > now() + 86400))) throw bad("at is a Unix time or an ISO 8601 date, after 2000 and not in the future.");
  const tz = b.utc_offset_minutes !== undefined ? Math.round(Number(b.utc_offset_minutes)) : undefined;
  if (tz !== undefined && (!Number.isFinite(tz) || Math.abs(tz) > 14 * 60)) throw bad("utc_offset_minutes is between -840 and 840.");
  const venue = b.venue_id !== undefined ? str(b.venue_id, 80) : undefined;
  return withMember(uid, async (tx) => {
    if (venue && !(await queryOne(tx, sql`select 1 from venues where id = ${venue}`))) throw bad("venue_id isn't one of your places.", 404);
    await tx.execute(sql`update checkins set
      shout = ${b.note !== undefined ? str(b.note, 280) : sql`shout`},
      created_at = ${at !== undefined && at !== null ? at : sql`created_at`},
      tz_offset = ${tz !== undefined ? tz : sql`tz_offset`},
      venue_id = ${venue ?? sql`venue_id`}
      where id = ${id}`);
    return queryOne<any>(tx, sql`select ${CHECKIN} from checkins k join venues v on v.id = k.venue_id where k.id = ${id}`);
  });
}

// ---------------------------------------------------------------------------------------------------------- places
export async function getPlace(c: Caller, id: string) {
  need(c, "places");
  const zones = await points.listZones(c.uid) as any[];
  const r = await withMember(c.uid, (tx) => queryOne<any>(tx, sql`select v.id, v.name, v.category, v.city, v.state, v.cc, v.country, v.lat, v.lng, v.address, v.url,
      (select count(*)::int from checkins k where k.venue_id = v.id) visits, (select min(created_at) from checkins k where k.venue_id = v.id) first,
      (select max(created_at) from checkins k where k.venue_id = v.id) last, exists (select 1 from venue_edits e where e.venue_id = v.id) corrected
    from venues v where v.id = ${id}`));
  if (!r || r.category === "Home (private)" || (r.lat != null && !points.hide([r], zones).length)) throw bad("No such place.", 404);
  const day = (t: unknown) => (t ? new Date(Number(t) * 1000).toISOString().slice(0, 10) : null);
  return { place: { id: r.id, name: r.name, category: r.category, city: r.city, region: r.state, country: r.country, cc: r.cc, url: r.url, corrected: r.corrected,
    ...(c.precision === "exact" ? { lat: r.lat, lng: r.lng, address: r.address } : {}),
    ...(c.scopes.includes("visits") ? { visits: r.visits, first_visit: day(r.first), last_visit: day(r.last) } : {}) } };
}

// ------------------------------------------------------------------------------------------------------- proposals
const PLACE_FIELDS = ["name", "category", "address", "city", "postal_code", "cc", "lat", "lng", "url"] as const;
const CHECKIN_FIELDS = ["note", "at", "utc_offset_minutes", "venue_id"] as const;
/** An app proposes a change to one of the member's places or check-ins. It waits for the member. */
export async function propose(c: Caller, kind: "place" | "checkin", target: string, b: Record<string, unknown>) {
  need(c, "proposals");
  const allowed: readonly string[] = kind === "place" ? PLACE_FIELDS : CHECKIN_FIELDS;
  const raw = (b.changes && typeof b.changes === "object" ? b.changes : b) as Record<string, unknown>;
  const changes = Object.fromEntries(Object.entries(raw).filter(([k]) => allowed.includes(k)));
  if (!Object.keys(changes).length) throw bad(`Propose at least one of: ${allowed.join(", ")}.`);
  // check the values now, so a member never sees a proposal that can't be applied
  const num = (k: string, lo: number, hi: number) => {
    const v = changes[k];
    if (k in changes && !((typeof v === "number" || (typeof v === "string" && v.trim() !== "")) && Number.isFinite(Number(v)) && Number(v) >= lo && Number(v) <= hi))
      throw bad(`${k} must be a number from ${lo} to ${hi}.`);
  };
  num("lat", -90, 90); num("lng", -180, 180); num("utc_offset_minutes", -720, 840);
  if ("url" in changes && changes.url != null && !/^https?:\/\/[^\s]{1,500}$/.test(String(changes.url))) throw bad("url must be a web address (http or https).");
  if ("at" in changes && !Number.isFinite(typeof changes.at === "number" ? changes.at : Date.parse(String(changes.at)))) throw bad("at must be a time (seconds or an ISO date).");
  for (const [k, v] of Object.entries(changes)) if (typeof v === "string" && v.length > 2000) throw bad(`${k} is too long (2,000 characters at most).`);
  if (kind === "place") await getPlace({ ...c, scopes: [...c.scopes, "places"] }, target); else await oneCheckin(c, target);
  const open = await queryOne<{ n: number }>(db(), sql`select count(*)::int n from proposals where user_id = ${c.uid} and app_id is not distinct from ${c.appId} and state = 'pending'`);
  if (Number(open?.n ?? 0) >= 100) throw bad("This app has 100 proposals waiting for this member; wait for answers first.", 409);
  const id = `prop_${randomBytes(8).toString("hex")}`;
  await db().execute(sql`insert into proposals(id, user_id, app_id, kind, target_id, changes, note, created_at)
    values (${id}, ${c.uid}, ${c.appId}, ${kind}, ${target}, ${JSON.stringify(changes)}::jsonb, ${str(b.note, 500)}, ${now()})`);
  return { proposal: { id, kind, target_id: target, changes, note: str(b.note, 500), state: "pending" } };
}
export async function myProposals(c: Caller, q: { state?: string }) {
  need(c, "proposals");
  const rows = await queryRows<any>(db(), sql`select id, kind, target_id, changes, note, state, created_at, decided_at from proposals
    where user_id = ${c.uid} and app_id is not distinct from ${c.appId} and ${q.state ? sql`state = ${q.state}` : sql`true`} order by created_at desc limit 200`);
  return { proposals: rows.map((r) => ({ ...r, created_at: Number(r.created_at), decided_at: r.decided_at ? Number(r.decided_at) : null })) };
}
/** The member's side: what apps have proposed, with the app's name, waiting first. */
export async function inbox(uid: string) {
  return { proposals: await queryRows(db(), sql`select p.id, p.kind, p.target_id, p.changes, p.note, p.state, p.created_at, p.decided_at, a.name app, a.logo_url,
      case when p.kind = 'place' then (select name from venues v where v.user_id = ${uid} and v.id = p.target_id) else
        (select v.name from checkins k join venues v on v.user_id = k.user_id and v.id = k.venue_id where k.user_id = ${uid} and k.id = p.target_id) end target_name
    from proposals p left join apps a on a.id = p.app_id where p.user_id = ${uid} order by (p.state = 'pending') desc, p.created_at desc limit 200`) };
}
export async function decide(uid: string, id: string, accept: boolean) {
  const p = await queryOne<any>(db(), sql`select * from proposals where id = ${id} and user_id = ${uid}`);
  if (!p) throw bad("No such suggestion.", 404);
  if (p.state !== "pending") throw bad("It was already answered.", 409);
  if (accept) {
    if (p.kind === "place") {
      const cur = (await myplaces.get(uid, p.target_id)) as any;
      const base = cur?.place ?? cur;
      await myplaces.edit(uid, p.target_id, { name: base.name, lat: base.lat, lng: base.lng, address: base.address, city: base.city, postal_code: base.postal_code,
        cc: base.cc, category: base.category, category_id: base.category_id, url: base.url, ...p.changes });
    } else await applyCheckin(uid, p.target_id, p.changes);
  }
  await db().execute(sql`update proposals set state = ${accept ? "accepted" : "declined"}, decided_at = ${now()} where id = ${id}`);
  if (p.app_id) await import("./webhooks.js").then((w) => w.emitApp(p.app_id, uid, "proposal.decided", { proposal_id: id, kind: p.kind, target_id: p.target_id, state: accept ? "accepted" : "declined" })).catch(() => 0);
  return inbox(uid);
}

// ---------------------------------------------------------------------------------------------------------- lists
const myList = async (uid: string, id: string) => {
  const l = await withMember(uid, (tx) => queryOne<any>(tx, sql`select id, kind from lists where id = ${id}`));
  if (!l) throw bad("No such list.", 404);
  if (!String(l.id).startsWith("ia_l_")) throw bad("This list came from Foursquare; change it there. Lists made here (ids ia_l_…) can be edited.", 409);
  return l;
};
export async function createList(c: Caller, b: Record<string, unknown>) {
  need(c, "lists.write");
  const name = str(b.name, 100);
  if (!name) throw bad("Name the list.");
  const id = `ia_l_${randomBytes(6).toString("hex")}`;
  await withMember(c.uid, (tx) => tx.execute(sql`insert into lists(id, name, description, kind, item_count) values (${id}, ${name}, ${str(b.description, 500)}, 'created', 0)`));
  return { list: { id, name, description: str(b.description, 500), kind: "created", places: 0 } };
}
export async function updateList(c: Caller, id: string, b: Record<string, unknown>) {
  need(c, "lists.write");
  await myList(c.uid, id);
  await withMember(c.uid, (tx) => tx.execute(sql`update lists set name = ${b.name !== undefined ? (str(b.name, 100) ?? sql`name`) : sql`name`},
    description = ${b.description !== undefined ? str(b.description, 500) : sql`description`} where id = ${id}`));
  return { list: await withMember(c.uid, (tx) => queryOne(tx, sql`select id, name, description, kind, (select count(*)::int from list_items i where i.list_id = lists.id) places from lists where id = ${id}`)) };
}
export async function deleteList(c: Caller, id: string) {
  need(c, "lists.write");
  await myList(c.uid, id);
  await withMember(c.uid, async (tx) => { await tx.execute(sql`delete from list_items where list_id = ${id}`); await tx.execute(sql`delete from lists where id = ${id}`); });
  return { ok: true };
}
export async function addToList(c: Caller, id: string, b: Record<string, unknown>) {
  need(c, "lists.write");
  await myList(c.uid, id);
  const venue = str(b.place_id ?? b.venue_id, 80);
  if (!venue) throw bad("Give place_id: one of your places.");
  await withMember(c.uid, async (tx) => {
    if (!(await queryOne(tx, sql`select 1 from venues where id = ${venue}`))) throw bad("place_id isn't one of your places.", 404);
    await tx.execute(sql`insert into list_items(list_id, venue_id, note) values (${id}, ${venue}, ${str(b.note, 280)}) on conflict (user_id, list_id, venue_id) do update set note = excluded.note`);
    await tx.execute(sql`update lists set item_count = (select count(*) from list_items where list_id = ${id}) where id = ${id}`);
  });
  return { ok: true, list_id: id, place_id: venue };
}
export async function removeFromList(c: Caller, id: string, place: string) {
  need(c, "lists.write");
  await myList(c.uid, id);
  await withMember(c.uid, async (tx) => {
    await tx.execute(sql`delete from list_items where list_id = ${id} and venue_id = ${place}`);
    await tx.execute(sql`update lists set item_count = (select count(*) from list_items where list_id = ${id}) where id = ${id}`);
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------------------- trips
export async function getTrip(c: Caller, id: string) {
  need(c, "trips");
  return withMember(c.uid, async (tx) => {
    const t = (await trips.cached(tx)).trips.find((x: any) => x.id === id && !x.hidden) as any;
    if (!t) throw bad("No such trip.", 404);
    const ks = c.scopes.includes("checkins") ? await trips.checkinsOf(tx, t) : [];
    return { trip: { id: t.id, name: t.name, start: t.start, end: t.end, days: t.days, countries: t.countries ?? [], ...(c.precision === "exact" ? { cities: t.cities ?? [] } : {}),
      checkin_ids: ks.map((k: any) => k.id) } };
  });
}
export async function renameTrip(c: Caller, id: string, b: Record<string, unknown>) {
  need(c, "trips.write");
  await withMember(c.uid, async (tx) => trips.applyEdit(tx, id, "rename", { name: b.name ?? "" }, await trips.cached(tx)));
  return getTrip({ ...c, scopes: [...c.scopes, "trips"] }, id);
}

// --------------------------------------------------------------------------------------------- circles and privacy
export async function myCircles(c: Caller) {
  need(c, "circles");
  const o: any = await circles.overview(c.uid);
  return { circles: (o.circles ?? o.mine ?? []).map((x: any) => ({ id: x.id, name: x.name, kind: x.kind, precision: x.precision, sees_lists: x.sees_lists, sees_trips: x.sees_trips,
    location: x.location, members: (x.members ?? []).map((m: any) => ({ handle: m.handle, name: m.name })) })) };
}
export async function zones(c: Caller) {
  need(c, "privacy");
  return { privacy_zones: await points.listZones(c.uid) };
}
export async function addZone(c: Caller, b: Record<string, unknown>) {
  need(c, "privacy");
  const lat = Number(b.lat), lng = Number(b.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw bad("Give lat and lng.");
  return { privacy_zone: await points.addZone(c.uid, { name: String(b.name ?? "Private place"), lat, lng, radius_m: b.radius_m == null ? undefined : Number(b.radius_m) }) };
}
export async function removeZone(c: Caller, id: string) {
  need(c, "privacy");
  await points.removeZone(c.uid, id);
  return { ok: true };
}

// -------------------------------------------------------------------------------------- journeys, days and visits
export async function myJourneys(c: Caller) {
  need(c, "journeys");
  return { journeys: (await publishing.mine(c.uid)).map((j: any) => ({ id: j.id, title: j.title, state: j.state, slug: j.slug ?? null, updated_at: j.updated_at ?? null })) };
}
export async function countryDays(c: Caller) {
  need(c, "stats");
  return withMember(c.uid, (tx) => countrydays.byYear(tx));
}
export async function myVisits(c: Caller, q: { month?: string }) {
  need(c, "location");
  if (c.precision !== "exact") throw bad("Visits need exact precision.", 403);
  const m = /^\d{4}-\d{2}$/.test(String(q.month ?? "")) ? String(q.month) : new Date().toISOString().slice(0, 7);
  return { month: m, ...(await visits.month(c.uid, m) as any) };
}
