/**
 * The planner: a planned trip is a destination and dates, an agenda of days (stops, notes and travel, plus "ideas" not
 * yet placed on a day) and a checklist (packing, bookings, anything else). Start one from scratch, from a saved route
 * plan (/journeys) or from a tour.
 *
 * Group trips: the planner shares a trip with people from their circles (only people they're connected with, which
 * took both people's yes). Everyone on the trip edits the agenda and the checklist and votes on stops; only the planner
 * changes the trip itself and who's on it. Each traveller sees the others at the precision the others' own circles
 * give them (circles.grantFor): nothing, the countries of the trip they've been to, their home city, or which stops.
 * Someone who shares nothing is planned around, never inferred.
 *
 * Shared between members, so the tables are server-owned: every read and write here checks the member is on the trip.
 */
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows, withMember } from "../db/client.js";
import { kvGet } from "../db/kv.js";
import { countryName, km } from "../geo/taxonomy.js";
import { connected, grantFor, rank } from "./circles.js";
import { matchSites } from "./collections.js";
import * as seasons from "./seasons.js";
import * as tours from "./tours.js";

const MAX_TRIPS = 50, MAX_DAYS = 183, MAX_ITEMS = 600, MAX_CHECKS = 300, MAX_PEOPLE = 20;
const LISTS = ["packing", "bookings", "todo"] as const;
const PACKING = ["Passport or ID", "Travel insurance details", "Chargers and plug adapters", "Medications", "Offline maps and copies of bookings"];
const now = () => Math.floor(Date.now() / 1000);
const newId = () => randomBytes(8).toString("base64url");
const bad = (message: string, status: 400 | 403 | 404 | 409 = 400) => new HTTPException(status, { message });
const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
const person = (u: any) => ({ id: u.id, name: u.name, handle: u.handle ?? null, photo: u.image ?? null });

// ---------------------------------------------------------------------------------------------------- access
export async function access(uid: string, id: string) {
  const r = await queryOne<any>(db(), sql`select t.*, m.role from planned_trips t join trip_members m on m.trip_id = t.id and m.member_id = ${uid} where t.id = ${id}`);
  if (!r) throw bad("No trip with that id is shared with you.", 404);
  return r;
}
export async function owner(uid: string, id: string) {
  const r = await access(uid, id);
  if (r.role !== "owner") throw bad("Only the trip's planner can change that.", 403);
  return r;
}
const touch = (id: string) => db().execute(sql`update planned_trips set updated_at = ${now()} where id = ${id}`);

// --------------------------------------------------------------------------------------------------- creating
type TripInput = { title?: string; destination?: string | null; place?: string | null; start_date?: string | null; end_date?: string | null; days?: number;
  from_plan?: string | null; from_tour?: string | null };
type Item = { day: number; kind: string; name: string; lat?: number | null; lng?: number | null; note?: string | null; ref?: string | null; time?: string | null };

function span(b: TripInput, fallback: number) {
  if (b.start_date != null && b.start_date !== "" && !isDate(b.start_date)) throw bad("Dates look like 2027-05-14.");
  if (b.end_date != null && b.end_date !== "" && !isDate(b.end_date)) throw bad("Dates look like 2027-05-14.");
  const start = isDate(b.start_date) ? b.start_date : null, end = isDate(b.end_date) && start ? b.end_date : null;
  if (start && end && end < start) throw bad("The trip ends before it starts.");
  const days = start && end ? Math.round((Date.parse(end) - Date.parse(start)) / 86400_000) + 1 : Math.round(Number(b.days) || fallback);
  if (days < 1 || days > MAX_DAYS) throw bad(`A trip is 1 to ${MAX_DAYS} days.`);
  return { start, end: start ? (end ?? addDays(start, days - 1)) : null, days };
}

/** A saved route plan (from /journeys) as days: each leg's travel, then its stops, each taking the time it needs. */
function fromPlan(p: any): { items: Item[]; bookings: string[]; countries: string[]; days: number } {
  const items: Item[] = [], bookings: string[] = [];
  let t = 0;
  for (const l of p.legs ?? []) {
    if (l.arrive) {
      items.push({ day: Math.floor(t) + 1, kind: "travel", name: `${l.arrive.by === "drive" ? "Drive" : l.arrive.by === "flight" ? "Fly" : "Train or short flight"} to ${l.where}`,
        note: `About ${Math.round(l.arrive.km).toLocaleString("en-US")} km from ${l.arrive.from}` });
      if (l.arrive.by !== "drive") bookings.push(`Book the ${l.arrive.by === "flight" ? "flight" : "train or flight"} from ${l.arrive.from} to ${l.where}`);
      t += l.arrive.days ?? 0;
    }
    const legStart = t;
    for (const s of l.stops ?? []) {
      items.push({ day: Math.floor(t) + 1, kind: "stop", name: s.name, lat: s.lat, lng: s.lng, note: (s.why ?? []).join("; ") || null });
      t += Math.max(0.5, Number(s.days) || 0.5);
    }
    bookings.push(`Book somewhere to stay in ${l.where}`);
    t = Math.max(t, legStart + (l.days ?? 0));
  }
  const countries = [...new Set((p.legs ?? []).flatMap((l: any) => (l.stops ?? []).map((s: any) => s.cc)).filter(Boolean))] as string[];
  return { items, bookings, countries, days: Math.max(1, Math.ceil(t)) };
}

export async function create(uid: string, b: TripInput) {
  const n = await queryOne<{ n: number }>(db(), sql`select count(*)::int n from planned_trips where owner_id = ${uid}`);
  if (n.n >= MAX_TRIPS) throw bad(`You're planning ${MAX_TRIPS} trips; delete one first.`, 409);
  let items: Item[] = [], bookings: string[] = [], countries: string[] = [], title = String(b.title ?? "").trim().slice(0, 100), fallback = 3;
  const origin: Record<string, unknown> = {};
  if (b.from_plan) {
    const p = (await withMember(uid, (tx) => kvGet<Record<string, any>>(tx, "trip_plans")))?.[b.from_plan];
    if (!p) throw bad("No saved plan with that id.", 404);
    const x = fromPlan(p.plan);
    ({ items, bookings, countries } = x);
    fallback = Math.max(x.days, p.plan.days ?? 0);
    title ||= p.plan.title;
    Object.assign(origin, { plan: b.from_plan });
  }
  if (b.from_tour) {
    const t = await tours.resolve(b.from_tour, uid);
    if (!t) throw bad("No such tour.", 404);
    const stops = await tours.stopsOf(t);
    const prog = await withMember(uid, (tx) => tours.progress(tx, t, stops, null));
    const order = prog.order ? prog.order.map((id) => stops.find((s) => s.id === id)!).filter(Boolean) : stops.filter((s) => !prog.stops[s.id]);
    items.push(...order.slice(0, 100).map((s) => ({ day: 0, kind: "stop", name: s.name, lat: s.lat, lng: s.lng, ref: `tour:${t.id}:${s.id}`, note: s.note })));
    countries = [...new Set([...countries, ...order.slice(0, 100).map((s) => s.cc).filter(Boolean) as string[]])];
    title ||= tours.meta(t, stops.length).title;
    Object.assign(origin, { tour: b.from_tour });
  }
  let place: any = null;
  if (b.place) {
    place = await queryOne<any>(db(), sql`select id, name, cc, kind, lat, lng from places where id = ${b.place} or slug = ${b.place} limit 1`);
    if (!place) throw bad("We don't know that place.", 404);
    if (place.cc) countries = [...new Set([place.cc, ...countries])];
  }
  const destination = b.destination ? String(b.destination).trim().slice(0, 100) : place?.name ?? null;
  title ||= destination ? `Trip to ${destination}` : "New trip";
  const { start, end, days } = span(b, fallback);
  const id = newId(), t0 = now();
  await db().transaction(async (tx) => {
    await tx.execute(sql`insert into planned_trips(id, owner_id, title, destination, place_id, start_date, end_date, days, origin, created_at, updated_at)
      values (${id}, ${uid}, ${title}, ${destination}, ${place?.id ?? null}, ${start}, ${end}, ${days}, ${JSON.stringify({ ...origin, countries: countries.slice(0, 10) })}::jsonb, ${t0}, ${t0})`);
    await tx.execute(sql`insert into trip_members(trip_id, member_id, role, added_by, added_at) values (${id}, ${uid}, 'owner', ${uid}, ${t0})`);
    const rows = items.slice(0, MAX_ITEMS).map((x, i) => ({ id: newId(), trip_id: id, day: Math.min(x.day, days), position: i, kind: x.kind, name: x.name.slice(0, 160),
      lat: x.lat ?? null, lng: x.lng ?? null, note: x.note ? String(x.note).slice(0, 500) : null, ref: x.ref ?? null, added_by: uid, updated_at: t0 }));
    if (rows.length) await tx.execute(sql`insert into trip_items(id, trip_id, day, position, kind, name, lat, lng, note, ref, added_by, updated_by, updated_at)
      select id, trip_id, day, position, kind, name, lat, lng, note, ref, added_by, added_by, updated_at from json_to_recordset(${JSON.stringify(rows)}::json)
        as x(id text, trip_id text, day int, position int, kind text, name text, lat float8, lng float8, note text, ref text, added_by text, updated_at bigint)`);
    const checks = [...PACKING.map((text) => ({ list: "packing", text })), ...bookings.map((text) => ({ list: "bookings", text }))]
      .map((c, i) => ({ id: newId(), trip_id: id, list: c.list, text: c.text, position: i, added_by: uid, updated_at: t0 }));
    await tx.execute(sql`insert into trip_checks(id, trip_id, list, text, position, added_by, updated_at)
      select id, trip_id, list, text, position, added_by, updated_at from json_to_recordset(${JSON.stringify(checks)}::json)
        as x(id text, trip_id text, list text, text text, position int, added_by text, updated_at bigint)`);
  });
  if (place) await seasons.want(place.id).catch(() => {});
  return { id };
}

export async function update(uid: string, id: string, b: TripInput) {
  const t = await owner(uid, id);
  const title = b.title != null ? String(b.title).trim().slice(0, 100) : t.title;
  if (!title) throw bad("Give the trip a name.");
  const dates = b.start_date !== undefined || b.end_date !== undefined || b.days !== undefined
    ? span({ start_date: b.start_date === undefined ? t.start_date : b.start_date, end_date: b.end_date === undefined ? (b.days !== undefined ? null : t.end_date) : b.end_date,
      days: b.days ?? t.days }, t.days) : { start: t.start_date, end: t.end_date, days: t.days };
  await db().transaction(async (tx) => {
    await tx.execute(sql`update planned_trips set title = ${title}, destination = ${b.destination !== undefined ? (b.destination ? String(b.destination).slice(0, 100) : null) : t.destination},
      start_date = ${dates.start}, end_date = ${dates.end}, days = ${dates.days}, updated_at = ${now()} where id = ${id}`);
    // a shorter trip keeps every stop: the days that fell off go back to ideas
    await tx.execute(sql`update trip_items set day = 0 where trip_id = ${id} and day > ${dates.days}`);
  });
  return { ok: true, days: dates.days };
}

export async function remove(uid: string, id: string) {
  await owner(uid, id);
  await db().execute(sql`delete from planned_trips where id = ${id}`);
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------------- reading
export async function list(uid: string) {
  const rows = await queryRows<any>(db(), sql`select t.id, t.title, t.destination, t.start_date, t.end_date, t.days, t.updated_at, m.role,
      u.id owner_id, u.name owner_name, u.handle owner_handle, u.image owner_image,
      (select count(*)::int from trip_members x where x.trip_id = t.id) people,
      (select count(*)::int from trip_items i where i.trip_id = t.id and i.kind = 'stop') stops,
      (select count(*)::int from trip_checks c where c.trip_id = t.id) checks, (select count(*)::int from trip_checks c where c.trip_id = t.id and c.done) checked
    from trip_members m join planned_trips t on t.id = m.trip_id join "user" u on u.id = t.owner_id
    where m.member_id = ${uid} order by coalesce(t.start_date, '9999') , t.updated_at desc`);
  return { trips: rows.map((r) => ({ id: r.id, title: r.title, destination: r.destination, start_date: r.start_date, end_date: r.end_date, days: r.days,
    role: r.role, owner: person({ id: r.owner_id, name: r.owner_name, handle: r.owner_handle, image: r.owner_image }), people: r.people, stops: r.stops,
    checklist: { done: r.checked, total: r.checks }, updated_at: Number(r.updated_at) })) };
}

/** What one traveller shows another: only what the traveller's own circles give the viewer. */
async function profile(other: any, viewer: string, items: any[], countries: string[]) {
  const g = await grantFor(other.id, viewer);
  const out: any = { precision: g.precision };
  if (rank(g.precision) < rank("country")) return out;
  await withMember(other.id, async (tx) => {
    if (countries.length) {
      const been = await queryRows<{ cc: string }>(tx, sql`select distinct v.cc from venues v join checkins k on k.venue_id = v.id
        where v.cc in (${sql.join(countries.map((c) => sql`${c}`), sql`, `)})`);
      out.countries = been.map((r) => ({ cc: r.cc, name: countryName(r.cc) ?? r.cc }));
    } else out.countries = [];
    if (rank(g.precision) >= rank("city")) out.home_city = other.home_city ?? null;
    if (rank(g.precision) >= rank("place")) {
      const stops = items.filter((i) => i.lat != null);
      const m = matchSites(await tours.visitedFor(tx), stops.map((i) => ({ collection: "i", id: i.id, lat: i.lat, lng: i.lng, r: 0.5 }))).visits.get("i");
      out.been = [...(m?.keys() ?? [])];
    }
  });
  return out;
}

export async function get(uid: string, id: string) {
  const t = await access(uid, id);
  const members = await queryRows<any>(db(), sql`select m.role, m.added_at, u.id, u.name, u.handle, u.image, u.home_city from trip_members m
    join "user" u on u.id = m.member_id where m.trip_id = ${id} order by (m.role = 'owner') desc, m.added_at`);
  const items = await queryRows<any>(db(), sql`select id, day, position, kind, name, lat, lng, time, note, ref, votes, added_by, updated_by, updated_at
    from trip_items where trip_id = ${id} order by day, position, updated_at`);
  const checks = await queryRows<any>(db(), sql`select id, list, text, done, done_by, done_at, position, added_by, updated_at
    from trip_checks where trip_id = ${id} order by list, position, updated_at`);
  const countries: string[] = t.origin?.countries ?? [];
  // you: which stops you've been to (your own history, always at full precision)
  const mine = await withMember(uid, async (tx) => matchSites(await tours.visitedFor(tx),
    items.filter((i) => i.lat != null).map((i) => ({ collection: "i", id: i.id, lat: i.lat, lng: i.lng, r: 0.5 }))).visits.get("i"));
  const people = [];
  for (const m of members) people.push({ ...person(m), role: m.role, me: m.id === uid,
    profile: m.id === uid ? null : await profile(m, uid, items, countries) });
  const names = new Map(members.map((m) => [m.id, m.name]));
  // when to go: the destination's best time, else the best time near the first stop
  const place = t.place_id ? await queryOne<any>(db(), sql`select id, kind, name, cc from places where id = ${t.place_id}`) : null;
  const first = items.find((i) => i.lat != null);
  const season = place ? await seasons.forPlace(place) : first ? await seasons.near(first.lat, first.lng) : null;
  const days = Array.from({ length: t.days }, (_, i) => ({ n: i + 1, date: t.start_date ? addDays(t.start_date, i) : null }));
  // public holidays in the trip's countries that fall on its days (crowds, closures)
  const hols: { date: string; name: string; cc: string }[] = [];
  if (t.start_date && t.end_date) {
    const years = [...new Set([t.start_date.slice(0, 4), t.end_date.slice(0, 4)])].map(Number);
    for (const cc of countries.slice(0, 5)) for (const y of years)
      for (const h of (await seasons.holidays(cc, y)) ?? []) if (h.date >= t.start_date && h.date <= t.end_date) hols.push({ ...h, cc });
  }
  const months = t.start_date ? [...new Set(days.map((d) => Number(d.date!.slice(5, 7)) - 1))] : [];
  const fit = season?.best && months.length ? {
    good: months.filter((m) => season.best!.months.includes(m)), peak: season.community ? months.filter((m) => season.community!.peak.includes(m)) : [],
    avoid: season.best.avoid ? months.filter((m) => season.best!.avoid!.months.includes(m)) : [] } : null;
  // the group: your settings on the trip, stops ticked by check-ins, the recap after, school holidays on the dates
  const g = await (await import("./groupplan.js")).extras(uid, t, members, items, checks);
  return {
    ...g,
    trip: { id: t.id, title: t.title, destination: t.destination, place: place ? { id: place.id, name: place.name } : null, start_date: t.start_date,
      end_date: t.end_date, days: t.days, origin: t.origin ?? null, updated_at: Number(t.updated_at) },
    role: t.role, people, days,
    items: items.map((i) => ({ id: i.id, day: i.day, position: i.position, kind: i.kind, name: i.name, lat: i.lat, lng: i.lng, time: i.time, note: i.note,
      ref: i.ref, votes: i.votes.length, voted: i.votes.includes(uid), you_been: Boolean(mine?.has(i.id)), ticked_by: g.ticks[i.id]?.who ?? [],
      added_by: names.get(i.added_by) ?? null, updated_at: Number(i.updated_at) })),
    checks: checks.map((c) => ({ id: c.id, list: c.list, text: c.text, done: c.done, done_by: c.done_by ? names.get(c.done_by) ?? null : null,
      done_at: c.done_at ? Number(c.done_at) : null, position: c.position })),
    lists: LISTS, season, fit, holidays: hols,
  };
}

// --------------------------------------------------------------------------------------------- the agenda
type ItemInput = { day?: number; position?: number; kind?: string; name?: string; lat?: number | null; lng?: number | null; time?: string | null; note?: string | null; ref?: string | null };
function cleanItem(b: ItemInput, days: number, partial = false) {
  const out: Record<string, any> = {};
  if (b.name !== undefined || !partial) { const n = String(b.name ?? "").trim().slice(0, 160); if (!n) throw bad("Give it a name."); out.name = n; }
  if (b.day !== undefined || !partial) { const d = Math.round(Number(b.day ?? 0)); if (!(d >= 0 && d <= days)) throw bad(`Day is 0 (ideas) to ${days}.`); out.day = d; }
  if (b.kind !== undefined || !partial) { const k = b.kind ?? "stop"; if (!["stop", "note", "travel"].includes(k)) throw bad("Kind is stop, note or travel."); out.kind = k; }
  if (b.time !== undefined) { const tm = b.time ? String(b.time).trim() : null; if (tm && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(tm)) throw bad("Times look like 09:30."); out.time = tm; }
  if (b.note !== undefined) out.note = b.note ? String(b.note).slice(0, 500) : null;
  if (b.ref !== undefined) out.ref = b.ref ? String(b.ref).slice(0, 120) : null;
  if (b.lat !== undefined || b.lng !== undefined) {
    const has = b.lat != null && b.lng != null, lat = Number(b.lat), lng = Number(b.lng);
    if (has && (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)) throw bad("That location isn't valid.");
    out.lat = has ? lat : null; out.lng = has ? lng : null;
  }
  if (b.position !== undefined) out.position = Math.max(0, Math.round(Number(b.position) || 0));
  return out;
}

export async function addItem(uid: string, id: string, b: ItemInput) {
  const t = await access(uid, id);
  const n = await queryOne<{ n: number }>(db(), sql`select count(*)::int n from trip_items where trip_id = ${id}`);
  if (n.n >= MAX_ITEMS) throw bad(`Up to ${MAX_ITEMS} things on one trip.`, 409);
  const v = cleanItem(b, t.days);
  const pos = await queryOne<{ p: number }>(db(), sql`select coalesce(max(position), -1)::int + 1 p from trip_items where trip_id = ${id} and day = ${v.day}`);
  const iid = newId();
  await db().execute(sql`insert into trip_items(id, trip_id, day, position, kind, name, lat, lng, time, note, ref, added_by, updated_by, updated_at)
    values (${iid}, ${id}, ${v.day}, ${pos.p}, ${v.kind}, ${v.name}, ${v.lat ?? null}, ${v.lng ?? null}, ${v.time ?? null}, ${v.note ?? null}, ${v.ref ?? null}, ${uid}, ${uid}, ${now()})`);
  await touch(id);
  return { id: iid };
}

/** Edit or move an item. Moving to (day, position) shifts the others in that day to make room. */
export async function editItem(uid: string, id: string, itemId: string, b: ItemInput) {
  const t = await access(uid, id);
  const cur = await queryOne<any>(db(), sql`select day, position from trip_items where id = ${itemId} and trip_id = ${id}`);
  if (!cur) throw bad("No such item on this trip.", 404);
  const v = cleanItem(b, t.days, true);
  await db().transaction(async (tx) => {
    if (v.day !== undefined || v.position !== undefined) {
      const day = v.day ?? cur.day;
      const ids = (await queryRows<{ id: string }>(tx, sql`select id from trip_items where trip_id = ${id} and day = ${day} and id <> ${itemId} order by position, updated_at`)).map((r) => r.id);
      ids.splice(Math.min(v.position ?? ids.length, ids.length), 0, itemId);
      for (const [i, x] of ids.entries()) await tx.execute(sql`update trip_items set day = ${day}, position = ${i} where id = ${x}`);
    }
    const set = Object.entries(v).filter(([k]) => k !== "day" && k !== "position");
    if (set.length) await tx.execute(sql`update trip_items set ${sql.join(set.map(([k, x]) => sql`${sql.identifier(k)} = ${x}`), sql`, `)} where id = ${itemId}`);
    await tx.execute(sql`update trip_items set updated_by = ${uid}, updated_at = ${now()} where id = ${itemId}`);
  });
  await touch(id);
  return { ok: true };
}
export async function removeItem(uid: string, id: string, itemId: string) {
  await access(uid, id);
  await db().execute(sql`delete from trip_items where id = ${itemId} and trip_id = ${id}`);
  await touch(id);
  return { ok: true };
}
export async function vote(uid: string, id: string, itemId: string) {
  await access(uid, id);
  const r = await db().execute(sql`update trip_items set votes = case when ${uid} = any(votes) then array_remove(votes, ${uid}) else array_append(votes, ${uid}) end
    where id = ${itemId} and trip_id = ${id} returning ${uid} = any(votes) voted, cardinality(votes) n`);
  const row = r.rows[0] as any;
  if (!row) throw bad("No such item on this trip.", 404);
  return { voted: row.voted, votes: row.n };
}

/** Put a day's stops in walking or driving order: nearest next, starting from where the day before ended. */
export async function orderDay(uid: string, id: string, day: number) {
  const t = await access(uid, id);
  if (!(day >= 1 && day <= t.days)) throw bad(`Day is 1 to ${t.days}.`);
  const all = await queryRows<any>(db(), sql`select id, day, lat, lng, kind, position from trip_items where trip_id = ${id} and day between ${day - 1} and ${day} order by day, position`);
  const today = all.filter((i) => i.day === day), placed = today.filter((i) => i.lat != null && i.kind === "stop");
  const before = all.filter((i) => i.day === day - 1 && i.lat != null).at(-1);
  let cur = before ?? placed[0];
  const left = [...placed], order: any[] = [];
  while (left.length && cur) {
    let bi = 0, bd = Infinity;
    left.forEach((s, i) => { const d = km(cur.lat, cur.lng, s.lat, s.lng); if (d < bd) { bd = d; bi = i; } });
    cur = left[bi]; order.push(left.splice(bi, 1)[0]);
  }
  // travel first, the stops in route order, notes after
  const final = [...today.filter((i) => i.kind === "travel"), ...order, ...today.filter((i) => !(i.kind === "travel") && !order.includes(i))];
  await db().transaction(async (tx) => { for (const [i, x] of final.entries()) await tx.execute(sql`update trip_items set position = ${i} where id = ${x.id}`); });
  await touch(id);
  const legs = order.slice(1).reduce((a: number, s: any, i: number) => a + km(order[i].lat, order[i].lng, s.lat, s.lng), 0);
  return { ok: true, km: Math.round(legs * 10) / 10 };
}

// ------------------------------------------------------------------------------------------- the checklist
export async function addCheck(uid: string, id: string, b: { list?: string; text?: string }) {
  await access(uid, id);
  const list = b.list ?? "todo", text = String(b.text ?? "").trim().slice(0, 200);
  if (!(LISTS as readonly string[]).includes(list)) throw bad(`List is one of ${LISTS.join(", ")}.`);
  if (!text) throw bad("Write what needs doing.");
  const n = await queryOne<{ n: number; p: number }>(db(), sql`select count(*)::int n, coalesce(max(position), -1)::int + 1 p from trip_checks where trip_id = ${id}`);
  if (n.n >= MAX_CHECKS) throw bad(`Up to ${MAX_CHECKS} checklist items.`, 409);
  const cid = newId();
  await db().execute(sql`insert into trip_checks(id, trip_id, list, text, position, added_by, updated_at) values (${cid}, ${id}, ${list}, ${text}, ${n.p}, ${uid}, ${now()})`);
  await touch(id);
  return { id: cid };
}
export async function editCheck(uid: string, id: string, cid: string, b: { done?: boolean; text?: string }) {
  await access(uid, id);
  const text = b.text !== undefined ? String(b.text).trim().slice(0, 200) : undefined;
  if (text === "") throw bad("Write what needs doing.");
  const r = await db().execute(sql`update trip_checks set
      done = ${b.done === undefined ? sql`done` : Boolean(b.done)},
      done_by = ${b.done === undefined ? sql`done_by` : b.done ? uid : null}, done_at = ${b.done === undefined ? sql`done_at` : b.done ? now() : null},
      text = ${text === undefined ? sql`text` : text}, updated_at = ${now()}
    where id = ${cid} and trip_id = ${id}`);
  if (!r.rowCount) throw bad("No such checklist item on this trip.", 404);
  await touch(id);
  return { ok: true };
}
export async function removeCheck(uid: string, id: string, cid: string) {
  await access(uid, id);
  await db().execute(sql`delete from trip_checks where id = ${cid} and trip_id = ${id}`);
  await touch(id);
  return { ok: true };
}

// ------------------------------------------------------------------------------------------------- sharing
/** Who the planner can bring: their circles (with the people in each) and every connection. */
export async function shareOptions(uid: string, id: string) {
  await owner(uid, id);
  const on = new Set((await queryRows<{ member_id: string }>(db(), sql`select member_id from trip_members where trip_id = ${id}`)).map((r) => r.member_id));
  const circles = await queryRows<any>(db(), sql`select c.id, c.name, c.kind from circles c where c.owner_id = ${uid} and c.kind <> 'safety' order by c.position, c.created_at`);
  const placed = await queryRows<any>(db(), sql`select m.circle_id, u.id, u.name, u.handle, u.image from circle_members m join "user" u on u.id = m.member_id
    where m.owner_id = ${uid} order by u.name`);
  const gp = await import("./groupplan.js");
  return { circles: circles.map((c) => ({ ...c, people: placed.filter((p) => p.circle_id === c.id).map((p) => ({ ...person(p), on_trip: on.has(p.id) })) })),
    // friends on other servers can't join; the planner can send them the read-only link
    remote: await gp.remoteFriends(uid), link: await gp.linkState(id) };
}
export async function share(uid: string, id: string, b: { member_ids?: string[]; circle_ids?: string[] }) {
  await owner(uid, id);
  const fromCircles = (b.circle_ids ?? []).length ? (await queryRows<{ member_id: string }>(db(), sql`select distinct member_id from circle_members
    where owner_id = ${uid} and circle_id in (${sql.join((b.circle_ids ?? []).map((c) => sql`${String(c)}`), sql`, `)})`)).map((r) => r.member_id) : [];
  const want = [...new Set([...(b.member_ids ?? []).map(String), ...fromCircles])].filter((m) => m !== uid);
  if (!want.length) throw bad("Pick people or circles to share with.");
  const on = await queryOne<{ n: number }>(db(), sql`select count(*)::int n from trip_members where trip_id = ${id}`);
  const added: string[] = [], skipped: string[] = [];
  for (const m of want) {
    // only connections (both said yes) who are approved members
    const ok = await connected(uid, m) && await queryOne(db(), sql`select 1 from "user" where id = ${m} and role in ('admin', 'member') and not coalesce(banned, false)`);
    if (!ok) { skipped.push(m); continue; }
    if (on.n + added.length >= MAX_PEOPLE) throw bad(`Up to ${MAX_PEOPLE} people on one trip.`, 409);
    const r = await db().execute(sql`insert into trip_members(trip_id, member_id, role, added_by, added_at) values (${id}, ${m}, 'editor', ${uid}, ${now()})
      on conflict do nothing`);
    if (r.rowCount) added.push(m);
  }
  await touch(id);
  return { added: added.length, skipped: skipped.length };
}
/** The planner removes someone, or anyone leaves. The planner can't leave their own trip (they delete it). */
export async function unshare(uid: string, id: string, memberId: string) {
  const t = await access(uid, id);
  const who = memberId === "me" ? uid : memberId;
  if (who !== uid && t.role !== "owner") throw bad("Only the trip's planner can remove people.", 403);
  if (who === t.owner_id) throw bad("The planner can't leave their own trip; delete it instead.", 409);
  await db().execute(sql`delete from trip_members where trip_id = ${id} and member_id = ${who}`);
  return { ok: true };
}

// ------------------------------------------------------------------------------------------------- export
export async function exportRows(uid: string, id: string) {
  const g = await get(uid, id);
  return { title: g.trip.title, rows: g.items.filter((i) => i.lat != null).map((i) => ({ name: i.name, lat: i.lat as number, lng: i.lng as number,
    extra: { Day: i.day || "Ideas", Date: i.day ? g.days[i.day - 1]?.date ?? "" : "", Time: i.time ?? "", Kind: i.kind, Note: i.note ?? "",
      Status: i.you_been ? "Visited" : "To go" } })) };
}
