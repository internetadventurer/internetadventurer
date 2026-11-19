/**
 * Check-ins with friends. The author adds people from their circles (or a plain name for someone without an account)
 * to a check-in made here. Each member added decides, through their own settings:
 *
 * - overall (`user.tag_approval`): ask me first (the default), accept automatically, or don't let anyone add me;
 * - per circle of theirs (`circles.tag_approval`): the same choices, or "use my overall setting". When the author sits
 *   in several of their circles, "don't" wins over "accept", which wins over "ask".
 *
 * Once approved (by them, or automatically), the check-in is copied into their own history, the author shows on the
 * copy as the person they were with, and their name shows to the audience of the author's check-in. Declined,
 * pending and removed tags show nobody's name. A member can remove themselves later: the copy leaves their history.
 */
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows, withMember } from "../db/client.js";
import { indexPeople, storeCheckin } from "../sync/venues.js";

const now = () => Math.floor(Date.now() / 1000);
const bad = (m: string, s: 400 | 403 | 404 | 409 = 400) => new HTTPException(s, { message: m });
const newId = () => randomBytes(9).toString("base64url");
const CHOICES = ["ask", "auto", "never"] as const;
const CIRCLE_CHOICES = ["default", "ask", "auto", "never"] as const;
const MAX_WITH = 10;
type Choice = (typeof CHOICES)[number];

/** How `member` takes being added by `author`: their circles holding the author override their overall choice. */
async function choiceFor(member: string, author: string): Promise<Choice> {
  const r = await queryOne<{ overall: string; circles: string[] }>(db(), sql`select u.tag_approval overall,
      coalesce((select array_agg(c.tag_approval) from circle_members m join circles c on c.id = m.circle_id
        where m.owner_id = ${member} and m.member_id = ${author} and c.tag_approval <> 'default'), '{}') circles
    from "user" u where u.id = ${member}`);
  if (!r) return "never";
  const c = r.circles ?? [];
  if (c.includes("never")) return "never";
  if (c.includes("auto")) return "auto";
  if (c.includes("ask")) return "ask";
  return (CHOICES as readonly string[]).includes(r.overall) ? (r.overall as Choice) : "ask";
}

/** People the author can add: connected members in any of the author's circles who take being added. */
export async function candidates(uid: string, q = "") {
  const name = q.trim().slice(0, 40);
  const rows = await queryRows<any>(db(), sql`select distinct u.id, u.handle, u.name, u.image from circle_members m join "user" u on u.id = m.member_id
    where m.owner_id = ${uid} and u.role in ('member', 'admin') and u.banned is not true
      and exists (select 1 from connections c where c.state = 'accepted'
        and ((c.from_id = ${uid} and c.to_id = u.id) or (c.from_id = u.id and c.to_id = ${uid})))
      and ${name ? sql`(u.name ilike ${`%${name}%`} or u.handle ilike ${`%${name}%`})` : sql`true`}
    order by u.name limit 30`);
  const out = [];
  for (const r of rows) {
    const choice = await choiceFor(r.id, uid);
    if (choice !== "never") out.push({ id: r.id, handle: r.handle, name: r.name, photo: r.image ?? null, asks: choice === "ask" });
  }
  return { people: out };
}

type With = { member_id?: unknown; name?: unknown };
/** Check what the author asked for before anything is stored: members they may add, and plain names. */
export async function validate(uid: string, wanted: unknown) {
  if (wanted == null) return [];
  if (!Array.isArray(wanted)) throw bad("List who you were with.");
  if (wanted.length > MAX_WITH) throw bad(`Up to ${MAX_WITH} people on a check-in.`);
  const out: { memberId: string | null; name: string; choice: Choice | null }[] = [];
  const seen = new Set<string>();
  for (const w of wanted as With[]) {
    if (w?.member_id) {
      const id = String(w.member_id);
      if (id === uid || seen.has(id)) continue;
      seen.add(id);
      const r = await queryOne<{ name: string } | undefined>(db(), sql`select u.name from circle_members m join "user" u on u.id = m.member_id
        where m.owner_id = ${uid} and m.member_id = ${id} and u.role in ('member', 'admin') and u.banned is not true
          and exists (select 1 from connections c where c.state = 'accepted' and ((c.from_id = ${uid} and c.to_id = ${id}) or (c.from_id = ${id} and c.to_id = ${uid})))
        limit 1`);
      if (!r) throw bad("Add people from your circles.", 403);
      const choice = await choiceFor(id, uid);
      if (choice === "never") throw bad(`${r.name} isn't taking check-ins from others.`, 409);
      out.push({ memberId: id, name: r.name, choice });
    } else {
      const name = String(w?.name ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
      if (!name || seen.has(`n:${name.toLowerCase()}`)) continue;
      seen.add(`n:${name.toLowerCase()}`);
      out.push({ memberId: null, name, choice: null });
    }
  }
  return out;
}

type Place = { id: string; name: string; lat: number | null; lng: number | null; city: string | null; cc: string | null };

/** Store the tags of a new check-in; members who accept automatically get their copy now. */
export async function attach(uid: string, checkinId: string, t: number, tz: number, place: Place, list: Awaited<ReturnType<typeof validate>>) {
  if (!list.length) return { pending: 0, added: 0 };
  let pending = 0, added = 0;
  for (const w of list) {
    const id = newId();
    const state = w.memberId ? (w.choice === "auto" ? "approved" : "pending") : "approved";
    await db().execute(sql`insert into checkin_tags(id, checkin_id, owner_id, member_id, name, state, auto, created_at, decided_at)
      values (${id}, ${checkinId}, ${uid}, ${w.memberId}, ${w.memberId ? null : w.name}, ${state}, ${w.choice === "auto"}, ${t},
        ${state === "approved" ? t : null})`);
    if (w.memberId && state === "approved") { await copyTo(id, uid, w.memberId, checkinId, t, tz, place); added++; }
    else if (w.memberId) pending++;
    else added++;
  }
  await refresh(uid, checkinId);
  return { pending, added };
}

/** The approved member's own copy: the same place and time, with the author as the person they were with. */
async function copyTo(tagId: string, author: string, member: string, checkinId: string, t: number, tz: number, place: Place) {
  const a = await queryOne<{ name: string; fsq_id: string | null; handle: string | null }>(db(), sql`select name, fsq_id, handle from "user" where id = ${author}`);
  const copyId = `ia_w${randomBytes(8).toString("base64url")}`;
  const [first, ...rest] = String(a?.name ?? "").split(" ");
  await withMember(member, async (tx) => {
    await storeCheckin(tx, { id: copyId, createdAt: t, timeZoneOffset: tz, source: "internetadventurer", with_of: checkinId,
      with: [{ id: a?.fsq_id ?? `ia:${author}`, firstName: first, lastName: rest.join(" ") || undefined, handle: a?.handle ?? undefined }],
      venue: { id: place.id, name: place.name, location: { lat: place.lat, lng: place.lng, city: place.city, cc: place.cc } } });
    await indexPeople(tx, sql`k.id = ${copyId}`);
    await tx.execute(sql`insert into kv(k, v) values ('data_version', '1') on conflict (user_id, k) do update set v = (coalesce(nullif(kv.v, ''), '0')::numeric + 1)::text`);
  });
  await db().execute(sql`update checkin_tags set copy_id = ${copyId} where id = ${tagId}`);
}

/** Bring the author's check-in up to date with its approved people: its "with" (for their Friends stats) and the names
 * its audience sees. */
async function refresh(author: string, checkinId: string) {
  const rows = await queryRows<any>(db(), sql`select t.member_id, t.name plain, u.name, u.fsq_id from checkin_tags t left join "user" u on u.id = t.member_id
    where t.owner_id = ${author} and t.checkin_id = ${checkinId} and t.state = 'approved' order by t.created_at`);
  const names = rows.map((r) => (r.member_id ? r.name : r.plain)).filter(Boolean);
  const people = rows.map((r) => {
    const n = String(r.member_id ? r.name : r.plain), [first, ...rest] = n.split(" ");
    return { id: r.member_id ? (r.fsq_id ?? `ia:${r.member_id}`) : `name:${n.toLowerCase()}`, firstName: first, lastName: rest.join(" ") || undefined };
  });
  await withMember(author, async (tx) => {
    await tx.execute(sql`update checkins set raw = jsonb_set(raw::jsonb, '{with}', ${JSON.stringify(people)}::jsonb)::text where id = ${checkinId}`);
    await indexPeople(tx, sql`k.id = ${checkinId}`);
  });
  await db().execute(sql`update shared_checkins set with_names = array(select jsonb_array_elements_text(${JSON.stringify(names)}::jsonb)) where id = ${checkinId} and owner_id = ${author}`);
}

async function placeOf(author: string, checkinId: string) {
  return withMember(author, (tx) => queryOne<any>(tx, sql`select k.created_at t, k.tz_offset tz, v.id, v.name, v.lat, v.lng, v.city, v.cc
    from checkins k join venues v on v.id = k.venue_id where k.id = ${checkinId}`));
}

async function tagFor(uid: string, id: string) {
  const r = await queryOne<any>(db(), sql`select * from checkin_tags where id = ${id} and (member_id = ${uid} or owner_id = ${uid})`);
  if (!r) throw bad("No such check-in with you.", 404);
  return r;
}

/** The member answers: approve (the copy goes into their history) or decline (nothing changes for anyone else). */
export async function decide(uid: string, id: string, approve: boolean) {
  const r = await tagFor(uid, id);
  if (r.member_id !== uid) throw bad("Only the person added can answer.", 403);
  if (r.state !== "pending") throw bad("This was already answered.", 409);
  if (approve) {
    const p = await placeOf(r.owner_id, r.checkin_id);
    if (!p) { await db().execute(sql`update checkin_tags set state = 'removed', decided_at = ${now()} where id = ${id}`); throw bad("That check-in was removed.", 404); }
    await db().execute(sql`update checkin_tags set state = 'approved', decided_at = ${now()} where id = ${id} and state = 'pending'`);
    await copyTo(id, r.owner_id, uid, r.checkin_id, Number(p.t), Number(p.tz ?? 0), p);
  } else {
    await db().execute(sql`update checkin_tags set state = 'declined', decided_at = ${now()} where id = ${id} and state = 'pending'`);
  }
  await refresh(r.owner_id, r.checkin_id);
  return inbox(uid);
}

/** Take a tag off: the member removes themselves (their copy leaves their history), or the author takes someone off. */
export async function untag(uid: string, id: string) {
  const r = await tagFor(uid, id);
  if (r.state === "removed" || r.state === "declined") return inbox(uid);
  await db().execute(sql`update checkin_tags set state = 'removed', decided_at = ${now()} where id = ${id}`);
  // the copy is the member's: it goes when they remove themselves; the author taking them off leaves it with them
  if (r.member_id === uid && r.copy_id) await withMember(uid, (tx) => tx.execute(sql`delete from checkins where id = ${r.copy_id}`));
  await refresh(r.owner_id, r.checkin_id);
  return inbox(uid);
}

/** The author removed the check-in: its tags go (members' approved copies are theirs and stay). */
export async function dropFor(author: string, checkinId: string) {
  await db().execute(sql`delete from checkin_tags where owner_id = ${author} and checkin_id = ${checkinId}`);
}

/** The member deleted their copy from their history: they're off the author's check-in too. */
export async function copyGone(member: string, copyId: string) {
  const r = await queryOne<any>(db(), sql`update checkin_tags set state = 'removed', decided_at = ${now()}
    where member_id = ${member} and copy_id = ${copyId} and state = 'approved' returning owner_id, checkin_id`);
  if (r) await refresh(r.owner_id, r.checkin_id);
}

/** Who was on each of the author's check-ins, with where each stands (for their own list). */
export async function onCheckins(author: string, ids: string[]) {
  if (!ids.length) return new Map<string, any[]>();
  const rows = await queryRows<any>(db(), sql`select t.id, t.checkin_id, t.state, t.member_id, coalesce(u.name, t.name) name, u.handle
    from checkin_tags t left join "user" u on u.id = t.member_id
    where t.owner_id = ${author} and t.checkin_id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)}) and t.state <> 'removed' order by t.created_at`);
  const m = new Map<string, any[]>();
  for (const r of rows) m.set(r.checkin_id, [...(m.get(r.checkin_id) ?? []),
    { id: r.id, name: r.name, handle: r.handle ?? null, member: Boolean(r.member_id), state: r.state === "declined" ? "not added" : r.state }]);
  return m;
}

/** What waits for the member, what they joined lately, and their settings. */
export async function inbox(uid: string) {
  const rows = await queryRows<any>(db(), sql`select t.id, t.checkin_id, t.state, t.auto, t.created_at, t.decided_at, u.id uid, u.handle, u.name, u.image
    from checkin_tags t join "user" u on u.id = t.owner_id
    where t.member_id = ${uid} and t.state in ('pending', 'approved') order by t.created_at desc limit 60`);
  const out = [];
  for (const r of rows) {
    const p = await placeOf(r.uid, r.checkin_id).catch(() => null);
    out.push({ id: r.id, state: r.state, auto: r.auto, at: p?.t ?? r.created_at, place: p ? { name: p.name, city: p.city, cc: p.cc } : null,
      by: { id: r.uid, handle: r.handle, name: r.name, photo: r.image ?? null } });
  }
  return { waiting: out.filter((x) => x.state === "pending"), joined: out.filter((x) => x.state === "approved").slice(0, 20), settings: await settings(uid) };
}

async function settings(uid: string) {
  const u = await queryOne<{ tag_approval: string }>(db(), sql`select tag_approval from "user" where id = ${uid}`);
  const circles = await queryRows<any>(db(), sql`select id, name, tag_approval from circles where owner_id = ${uid} and kind <> 'safety' order by position, created_at`);
  return { overall: u?.tag_approval ?? "ask", choices: CHOICES, circles: circles.map((c) => ({ id: c.id, name: c.name, choice: c.tag_approval })) };
}
export async function setSettings(uid: string, b: { overall?: unknown; circles?: unknown }) {
  if (b.overall != null) {
    if (!(CHOICES as readonly string[]).includes(String(b.overall))) throw bad(`Choose ${CHOICES.join(", ")}.`);
    await db().execute(sql`update "user" set tag_approval = ${String(b.overall)} where id = ${uid}`);
  }
  if (b.circles != null) {
    if (typeof b.circles !== "object") throw bad("Give each circle's choice.");
    for (const [id, v] of Object.entries(b.circles as Record<string, unknown>)) {
      if (!(CIRCLE_CHOICES as readonly string[]).includes(String(v))) throw bad(`Choose ${CIRCLE_CHOICES.join(", ")}.`);
      const r = await queryOne(db(), sql`update circles set tag_approval = ${String(v)} where id = ${id} and owner_id = ${uid} returning id`);
      if (!r) throw bad("That circle isn't one of yours.", 404);
    }
  }
  return settings(uid);
}
