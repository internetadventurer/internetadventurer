/**
 * Safety: an emergency circle, "back by" plans, SOS and a last-seen page. Off until the member sets up their emergency
 * circle and puts someone in it. Alerts go by email to that circle with an expiring link; every view of the page is
 * logged for the member to see. We never call emergency services, and every message says so.
 */
import { createHash, randomBytes } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { APPROVED, contactEmail } from "../auth.js";
import { db, queryOne, queryRows, withMember } from "../db/client.js";
import { circleMembers, circles, safetyLinks, safetyPlans, safetyReports, safetyViews, user } from "../db/schema.js";
import { siteUrl } from "../env.js";
import { safetyAlert } from "./mailer.js";

const now = () => Math.floor(Date.now() / 1000);
const newId = () => randomBytes(9).toString("base64url");
const hash = (t: string) => createHash("sha256").update(t).digest("hex");
const bad = (m: string, s: 400 | 403 | 404 | 409 = 400) => new HTTPException(s, { message: m });
const NOT_911 = "Internet Adventurer never contacts emergency services. If you think they're in danger, call your local emergency number.";

async function safetyCircle(uid: string) {
  const [c] = await db().select().from(circles).where(and(eq(circles.ownerId, uid), eq(circles.kind, "safety"))).limit(1);
  return c ?? null;
}
/** Create the emergency circle (sees nothing of your history by itself; it only receives alerts and the last-seen page). */
export async function setup(uid: string) {
  const c = await safetyCircle(uid);
  if (c) return { id: c.id };
  const id = newId();
  await db().insert(circles).values({ id, ownerId: uid, name: "Emergency", kind: "safety", precision: "none", position: 99, createdAt: now() });
  return { id };
}
async function responders(uid: string) {
  const c = await safetyCircle(uid);
  if (!c) return { circle: null, people: [] as any[] };
  const people = await db().select({ id: user.id, name: user.name, handle: user.handle, image: user.image, email: user.email })
    .from(circleMembers).innerJoin(user, eq(user.id, circleMembers.memberId)).where(and(eq(circleMembers.circleId, c.id), APPROVED));
  return { circle: c, people };
}
async function isResponder(owner: string, viewer: string) {
  const r = await queryOne<{ n: number }>(db(), sql`select count(*)::int n from circle_members m join circles c on c.id = m.circle_id
    where c.owner_id = ${owner} and c.kind = 'safety' and m.member_id = ${viewer}`);
  return r.n > 0;
}

// ---------------------------------------------------------------------------------------------------- overview
export async function status(uid: string) {
  const { circle, people } = await responders(uid);
  const plans = await queryRows(db(), sql`select id, what, place, back_by, grace_min, state, created_at, alerted_at from safety_plans
    where owner_id = ${uid} order by (state = 'open') desc, created_at desc limit 20`);
  const links = await queryRows(db(), sql`select id, reason, created_at, expires_at from safety_links where owner_id = ${uid}
    and revoked_at is null and expires_at > ${now()} order by created_at desc`);
  const views = await queryRows(db(), sql`select v.at, v.link_id is not null via_link, u.name viewer from safety_views v
    left join "user" u on u.id = v.viewer_id where v.owner_id = ${uid} order by v.at desc limit 50`);
  const reports = await queryRows(db(), sql`select r.id, r.text, r.seen_at, r.created_at, u.name by from safety_reports r join "user" u on u.id = r.by_id
    where r.owner_id = ${uid} order by r.created_at desc limit 20`);
  // the people you're the emergency contact for
  const forOthers = await queryRows(db(), sql`select u.handle, u.id, u.name from circle_members m join circles c on c.id = m.circle_id join "user" u on u.id = c.owner_id
    where c.kind = 'safety' and m.member_id = ${uid} order by u.name`);
  return { on: Boolean(circle && people.length), circle: circle ? { id: circle.id, name: circle.name } : null,
    people: people.map(({ email: _e, ...p }) => p), plans, links, views, reports, for_others: forOthers, note: NOT_911 };
}

// ------------------------------------------------------------------------------------------------- alerts
async function alert(uid: string, reason: "sos" | "overdue", planId: string | null, hours: number) {
  const { people } = await responders(uid);
  if (!people.length) throw bad("Put someone in your emergency circle first.", 409);
  const token = `ias_${randomBytes(18).toString("base64url")}`, id = newId();
  await db().insert(safetyLinks).values({ id, ownerId: uid, tokenHash: hash(token), reason, planId, createdAt: now(), expiresAt: now() + hours * 3600 });
  const [me] = await db().select().from(user).where(eq(user.id, uid)).limit(1);
  const plan = planId ? (await db().select().from(safetyPlans).where(eq(safetyPlans.id, planId)).limit(1))[0] : null;
  const url = `${siteUrl()}/seen/${token}`;
  let sent = 0;
  for (const p of people) {
    const r = await safetyAlert(contactEmail(p as any), { from: me.name, to: p.name, reason, plan: plan ? { what: plan.what, place: plan.place, backBy: plan.backBy } : null,
      url, hours, note: NOT_911 });
    if (r.sent) sent++;
  }
  return { sent, of: people.length, expires_at: now() + hours * 3600 };
}

export async function sos(uid: string) { return alert(uid, "sos", null, 24); }

export async function revokeLink(uid: string, id: string) {
  await db().update(safetyLinks).set({ revokedAt: now() }).where(and(eq(safetyLinks.id, id), eq(safetyLinks.ownerId, uid)));
  return { ok: true };
}

// --------------------------------------------------------------------------------------------------- plans
export async function plan(uid: string, b: { what?: string; place?: string; back_by?: number; grace_min?: number }) {
  const what = String(b.what ?? "").trim().slice(0, 200), backBy = Math.round(Number(b.back_by));
  if (!what) throw bad("Say what you're doing.");
  if (!Number.isFinite(backBy) || backBy <= now() || backBy > now() + 14 * 86400) throw bad("Pick a time to be back by within the next two weeks.");
  if (!(await responders(uid)).people.length) throw bad("Put someone in your emergency circle first.", 409);
  const id = newId(), grace = Math.min(240, Math.max(0, Math.round(Number(b.grace_min ?? 30)) || 0));
  await db().insert(safetyPlans).values({ id, ownerId: uid, what, place: b.place ? String(b.place).slice(0, 120) : null, backBy, graceMin: grace, createdAt: now() });
  return { id };
}
async function closePlan(uid: string, id: string, state: "safe" | "cancelled") {
  const r = await db().update(safetyPlans).set({ state, closedAt: now() })
    .where(and(eq(safetyPlans.id, id), eq(safetyPlans.ownerId, uid), inArray(safetyPlans.state, ["open", "alerted"]))).returning({ id: safetyPlans.id });
  if (!r.length) throw bad("That plan isn't open.", 404);
  // a link sent for an overdue plan stops working once you're safe
  await db().update(safetyLinks).set({ revokedAt: now() }).where(and(eq(safetyLinks.planId, id), sql`${safetyLinks.revokedAt} is null`));
  return { ok: true };
}
export const safe = (uid: string, id: string) => closePlan(uid, id, "safe");
export const cancel = (uid: string, id: string) => closePlan(uid, id, "cancelled");

/** Scheduler: plans past their time and grace, not marked safe, alert the emergency circle once. */
export async function sweep() {
  const due = await queryRows<{ id: string; owner_id: string }>(db(), sql`select id, owner_id from safety_plans
    where state = 'open' and back_by + grace_min * 60 < ${now()} order by back_by limit 50`);
  let alerted = 0;
  for (const p of due) {
    const claimed = await db().update(safetyPlans).set({ state: "alerted", alertedAt: now() })
      .where(and(eq(safetyPlans.id, p.id), eq(safetyPlans.state, "open"))).returning({ id: safetyPlans.id });
    if (!claimed.length) continue;   // another tick took it
    await alert(p.owner_id, "overdue", p.id, 48).catch(() => null);
    alerted++;
  }
  return { alerted };
}

// ----------------------------------------------------------------------------------------------- last seen
/** Every recent signal we hold, each with its time, source and accuracy. Exact by design: this is for finding you. */
async function lastSeen(owner: string) {
  const [u] = await db().select().from(user).where(eq(user.id, owner)).limit(1);
  const signals: any[] = [];
  await withMember(owner, async (tx) => {
    const [k] = await queryRows(tx, sql`select k.id, k.created_at at, v.name, v.city, v.cc, v.lat, v.lng from checkins k join venues v on v.id = k.venue_id
      order by k.created_at desc nulls last limit 1`);
    if (k) signals.push({ kind: "checkin", source: k.id.startsWith("ia_") ? "Internet Adventurer" : "Foursquare", at: k.at,
      where: [k.name, k.city, k.cc].filter(Boolean).join(", "), lat: k.lat, lng: k.lng, accuracy: "the place checked in at" });
    const [p] = await queryRows(tx, sql`select t at, lat, lng, acc, src, device from points order by t desc limit 1`);
    if (p) signals.push({ kind: "location", source: `tracker (${p.src})`, at: p.at, lat: p.lat, lng: p.lng, accuracy: p.acc != null ? `±${Math.round(p.acc)} m` : "unknown" });
  });
  if (u.lastSeen) signals.push({ kind: "app", source: "Internet Adventurer", at: u.lastSeen, accuracy: "last time they used the site" });
  if (u.lastTick) signals.push({ kind: "import", source: "Foursquare sync", at: u.lastTick, accuracy: "last import" });
  const plans = await queryRows(db(), sql`select what, place, back_by, state, created_at from safety_plans where owner_id = ${owner}
    and state in ('open', 'alerted') order by back_by`);
  const reports = await queryRows(db(), sql`select r.text, r.seen_at, r.lat, r.lng, r.created_at, b.name by from safety_reports r join "user" b on b.id = r.by_id
    where r.owner_id = ${owner} order by r.created_at desc limit 20`);
  signals.sort((a, b) => b.at - a.at);
  return { member: { id: u.id, name: u.name, handle: u.handle, photo: u.image }, signals, plans, reports, note: NOT_911, generated_at: now() };
}
const logView = (owner: string, viewer: string | null, linkId: string | null) =>
  db().insert(safetyViews).values({ ownerId: owner, viewerId: viewer, linkId, at: now() });

export async function viewAsMember(viewer: string, handle: string) {
  const [o] = await db().select({ id: user.id }).from(user).where(sql`${user.handle} = ${handle} or ${user.id} = ${handle}`).limit(1);
  if (!o || !(await isResponder(o.id, viewer))) throw bad("You're not in their emergency circle.", 404);
  await logView(o.id, viewer, null);
  return lastSeen(o.id);
}
export async function viewByLink(token: string, viewer: string | null) {
  const [l] = await db().select().from(safetyLinks).where(eq(safetyLinks.tokenHash, hash(token))).limit(1);
  if (!l || l.revokedAt || l.expiresAt <= now()) throw bad("This link has expired or been turned off.", 404);
  await logView(l.ownerId, viewer, l.id);
  return { ...(await lastSeen(l.ownerId)), reason: l.reason, expires_at: l.expiresAt };
}
export async function report(viewer: string, handle: string, b: { text?: string; seen_at?: number; lat?: number; lng?: number }) {
  const [o] = await db().select({ id: user.id }).from(user).where(sql`${user.handle} = ${handle} or ${user.id} = ${handle}`).limit(1);
  if (!o || !(await isResponder(o.id, viewer))) throw bad("You're not in their emergency circle.", 404);
  const text = String(b.text ?? "").trim().slice(0, 300);
  if (!text) throw bad("Say what you saw.");
  const seen = Number.isFinite(b.seen_at) ? Math.round(b.seen_at!) : null;
  await db().insert(safetyReports).values({ id: newId(), ownerId: o.id, byId: viewer, text, seenAt: seen,
    lat: typeof b.lat === "number" ? b.lat : null, lng: typeof b.lng === "number" ? b.lng : null, createdAt: now() });
  return { ok: true };
}
