/**
 * Webhooks: an app's endpoints are told when something happens to a member who connected it, instead of asking over and
 * over. Signed the Standard Webhooks way (webhook-id, webhook-timestamp, webhook-signature: v1,<HMAC-SHA256 base64> of
 * "id.timestamp.body" under the endpoint's whsec_ secret), so any Standard Webhooks library verifies them.
 *
 * Events are thin: they say what changed and where to read it (checkin.created carries the check-in's id and time, not the
 * whole record), so an app always reads the current data through the API with its own scopes.
 *
 * Delivery: tried at once, then after 1 minute, 5, 30, 2 hours, 6 and 24 (the cron sweeps due retries); after 7 failed
 * attempts a delivery is marked failed. An endpoint that fails 50 times in a row is switched off and its developer sees
 * why. Deliveries are kept 30 days for the dashboard's log, with the response code and the first 500 characters back.
 */
import { createHmac, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows } from "../db/client.js";
import { seal, unseal } from "./seal.js";
import { publicRequest, whyNotPublic } from "../security/outbound.js";

/** Each event and the scope a connection needs to receive it. */
export const EVENTS: Record<string, { scope: string; about: string }> = {
  "checkin.created": { scope: "checkins", about: "A check-in was made here (on the site, through the API, or with a friend's approval)." },
  "checkin.deleted": { scope: "checkins", about: "A check-in made here was removed." },
  "checkins.synced": { scope: "checkins", about: "A sync brought in check-ins from Foursquare; read GET /checkins?after= for them." },
  "location.added": { scope: "location", about: "Points were added to the member's trail (a device or an app)." },
  "proposal.decided": { scope: "", about: "The member accepted or declined a change your app proposed; accepted changes are already applied." },
  "app.disconnected": { scope: "", about: "The member disconnected your app: its tokens no longer work. Delete what you keep for them." },
};
const RETRY = [60, 300, 1800, 7200, 21600, 86400];
const now = () => Math.floor(Date.now() / 1000);
const bad = (m: string, s: 400 | 404 | 409 = 400) => new HTTPException(s, { message: m });
const purpose = "webhook";

function sign(secret: string, id: string, ts: number, body: string) {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  return `v1,${createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest("base64")}`;
}

// ------------------------------------------------------------------------------------------ an app's endpoints
async function ownApp(uid: string, appId: string) {
  const a = await queryOne<any>(db(), sql`select id, state from apps where id = ${appId} and owner_id = ${uid}`);
  if (!a) throw bad("No such app.", 404);
  return a;
}
export async function list(uid: string, appId: string) {
  await ownApp(uid, appId);
  const hooks = await queryRows<any>(db(), sql`select id, url, events, active, created_at, last_status, last_at, failures from webhooks where app_id = ${appId} order by created_at`);
  return { webhooks: hooks, events: EVENTS };
}
/** An endpoint on the public internet: https, a public host name (see security/outbound.ts). Local addresses work only
 * while developing. Throws with the reason. */
const httpsUrl = (v: unknown) => {
  const raw = String(v ?? "").trim();
  const why = whyNotPublic(raw, { path: true });
  if (why) throw bad(`The endpoint ${why}.`);
  return new URL(raw).href;
};
export async function create(uid: string, appId: string, b: { url?: unknown; events?: unknown }) {
  await ownApp(uid, appId);
  const url = httpsUrl(b.url);
  const events = [...new Set(Array.isArray(b.events) ? b.events.map(String) : [])].filter((e) => e in EVENTS);
  if (!events.length) throw bad(`Choose events: ${Object.keys(EVENTS).join(", ")}.`);
  const n = await queryOne<{ n: number }>(db(), sql`select count(*)::int n from webhooks where app_id = ${appId}`);
  if (Number(n?.n ?? 0) >= 5) throw bad("Up to 5 endpoints an app.");
  const secret = `whsec_${randomBytes(24).toString("base64")}`;
  const id = `wh_${randomBytes(8).toString("hex")}`;
  await db().execute(sql`insert into webhooks(id, app_id, url, secret, events, created_at)
    values (${id}, ${appId}, ${url}, ${seal(purpose, secret)}, array(select jsonb_array_elements_text(${JSON.stringify(events)}::jsonb)), ${now()})`);
  return { id, secret, ...(await list(uid, appId)) };
}
async function ownHook(uid: string, id: string) {
  const h = await queryOne<any>(db(), sql`select w.* from webhooks w join apps a on a.id = w.app_id where w.id = ${id} and a.owner_id = ${uid}`);
  if (!h) throw bad("No such endpoint.", 404);
  return h;
}
export async function update(uid: string, id: string, b: { events?: unknown; active?: unknown; url?: unknown }) {
  const h = await ownHook(uid, id);
  const events = b.events !== undefined ? [...new Set(Array.isArray(b.events) ? b.events.map(String) : [])].filter((e) => e in EVENTS) : h.events;
  if (!events.length) throw bad("Leave at least one event.");
  const url = b.url !== undefined ? httpsUrl(b.url) : h.url;
  const active = b.active !== undefined ? Boolean(b.active) : h.active;
  await db().execute(sql`update webhooks set events = array(select jsonb_array_elements_text(${JSON.stringify(events)}::jsonb)), url = ${url}, active = ${active},
    failures = ${active && !h.active ? 0 : h.failures} where id = ${id}`);
  return list(uid, h.app_id);
}
export async function remove(uid: string, id: string) {
  const h = await ownHook(uid, id);
  await db().execute(sql`delete from webhooks where id = ${id}`);
  return list(uid, h.app_id);
}
export async function rotate(uid: string, id: string) {
  const h = await ownHook(uid, id);
  const secret = `whsec_${randomBytes(24).toString("base64")}`;
  await db().execute(sql`update webhooks set secret = ${seal(purpose, secret)} where id = ${id}`);
  return { secret, ...(await list(uid, h.app_id)) };
}
/** The endpoint's signing secret, for its developer to copy into their server (it's kept sealed, not hashed, because we sign with it). */
export async function reveal(uid: string, id: string) {
  const h = await ownHook(uid, id);
  return { secret: unseal(purpose, h.secret) };
}
export async function deliveries(uid: string, id: string) {
  await ownHook(uid, id);
  return { deliveries: await queryRows(db(), sql`select id, event, payload, attempts, state, response_code, response_body, ms, next_at, created_at, delivered_at
    from webhook_deliveries where webhook_id = ${id} order by created_at desc limit 50`) };
}
/** Debug: send a `ping` event now and show exactly what came back. */
export async function test(uid: string, id: string) {
  const h = await ownHook(uid, id);
  const d = await enqueue(h, null, "ping", { message: "A test from Internet Adventurer. Verify the signature, then answer 2xx." });
  return { delivery: await attempt(d) };
}
/** Debug: send a past delivery again (a new attempt, same id, so receivers can de-duplicate). */
export async function redeliver(uid: string, deliveryId: string) {
  const d = await queryOne<any>(db(), sql`select d.* from webhook_deliveries d join apps a on a.id = d.app_id where d.id = ${deliveryId} and a.owner_id = ${uid}`);
  if (!d) throw bad("No such delivery.", 404);
  await db().execute(sql`update webhook_deliveries set state = 'pending', next_at = ${now()} where id = ${deliveryId}`);
  return { delivery: await attempt(deliveryId) };
}

// -------------------------------------------------------------------------------------------------- delivering
async function enqueue(h: { id: string; app_id: string }, userId: string | null, event: string, data: unknown) {
  const id = `msg_${randomBytes(12).toString("base64url")}`;
  // who it's about: the member's handle, the same one GET /me answers, so an app serving many members can tell them apart
  const who = userId ? await queryOne<{ handle: string | null }>(db(), sql`select handle from "user" where id = ${userId}`) : null;
  const payload = { type: event, timestamp: new Date().toISOString(), ...(userId ? { member: { handle: who?.handle ?? null } } : {}), data };
  await db().execute(sql`insert into webhook_deliveries(id, webhook_id, app_id, user_id, event, payload, created_at, next_at)
    values (${id}, ${h.id}, ${h.app_id}, ${userId}, ${event}, ${JSON.stringify(payload)}::jsonb, ${now()}, ${now()})`);
  return id;
}

/** One attempt at one delivery. Returns what the dashboard shows. */
async function attempt(id: string) {
  const d = await queryOne<any>(db(), sql`select d.*, w.url, w.secret, w.active from webhook_deliveries d join webhooks w on w.id = d.webhook_id where d.id = ${id}`);
  if (!d) return null;
  const body = JSON.stringify(d.payload), ts = now(), started = Date.now();
  let code: number | null = null, text = "";
  try {
    // the address is checked as it connects, so a name pointed somewhere private later still can't be reached
    const r = await publicRequest(d.url, { method: "POST", timeoutMs: 10_000,
      headers: { "content-type": "application/json", "user-agent": "InternetAdventurer-Webhooks/1.0",
        "webhook-id": d.id, "webhook-timestamp": String(ts), "webhook-signature": sign(unseal(purpose, d.secret), d.id, ts, body) }, body });
    code = r.status;
    text = r.text.slice(0, 500);
  } catch (e: any) { text = String(e?.code === "EPRIVATE" ? e.message : e?.cause?.code ?? e?.code ?? e?.message ?? "failed").slice(0, 200); }
  const ok = code != null && code >= 200 && code < 300, tries = Number(d.attempts) + 1;
  const state = ok ? "delivered" : tries > RETRY.length ? "failed" : "pending";
  await db().execute(sql`update webhook_deliveries set attempts = ${tries}, state = ${state}, response_code = ${code}, response_body = ${text},
    ms = ${Date.now() - started}, delivered_at = ${ok ? now() : null}, next_at = ${state === "pending" ? now() + RETRY[tries - 1] : null} where id = ${id}`);
  await db().execute(sql`update webhooks set last_status = ${code ?? 0}, last_at = ${now()},
    failures = ${ok ? sql`0` : sql`failures + 1`}, active = ${ok ? sql`active` : sql`active and failures + 1 < 50`} where id = ${d.webhook_id}`);
  return { id, event: d.event, state, attempts: tries, response_code: code, response_body: text, ms: Date.now() - started };
}

/**
 * Something happened to a member: queue it for every active endpoint of every app the member connected (a key they made,
 * or a live OAuth consent) whose credential has the event's scope, and of apps still in development only for their owner.
 */
export async function emit(userId: string, event: string, data: Record<string, unknown>) {
  const scope = EVENTS[event]?.scope;
  if (!scope) return 0;
  try {
    const hooks = await queryRows<any>(db(), sql`select distinct w.id, w.app_id from webhooks w join apps a on a.id = w.app_id
      where w.active and ${event} = any(w.events) and a.state <> 'suspended' and (a.state = 'approved' or a.owner_id = ${userId})
        and (exists (select 1 from api_keys k where k.app_id = w.app_id and k.user_id = ${userId} and k.kind = 'key' and k.revoked_at is null and ${scope} = any(k.scopes))
          or exists (select 1 from oauth_grants g where g.app_id = w.app_id and g.user_id = ${userId} and g.revoked_at is null and ${scope} = any(g.scopes)))`);
    const ids: string[] = [];
    for (const h of hooks) ids.push(await enqueue(h, userId, event, data));
    if (ids.length) {
      const send = Promise.all(ids.map((i) => attempt(i).catch(() => null)));
      try { (await import("@vercel/functions")).waitUntil(send); } catch { /* not on Vercel: it simply runs */ }
    }
    return ids.length;
  } catch { return 0; }   // telling apps never breaks what the member did
}

/** Something happened between a member and one app (it was disconnected): tell that app's endpoints that listen for it,
 * whatever scopes the connection had. */
export async function emitApp(appId: string, userId: string, event: string, data: Record<string, unknown>) {
  if (!(event in EVENTS)) return 0;
  try {
    const hooks = await queryRows<any>(db(), sql`select w.id, w.app_id from webhooks w join apps a on a.id = w.app_id
      where w.app_id = ${appId} and w.active and ${event} = any(w.events) and a.state <> 'suspended'`);
    const ids: string[] = [];
    for (const h of hooks) ids.push(await enqueue(h, userId, event, data));
    const send = Promise.all(ids.map((i) => attempt(i).catch(() => null)));
    try { (await import("@vercel/functions")).waitUntil(send); } catch { /* not on Vercel: it simply runs */ }
    return ids.length;
  } catch { return 0; }
}

/** The cron's share: retries that are due, within a time budget. */
export async function sweep(budgetMs = 10_000) {
  const end = Date.now() + budgetMs;
  const due = await queryRows<{ id: string }>(db(), sql`select id from webhook_deliveries where state = 'pending' and next_at <= ${now()} order by next_at limit 50`);
  let sent = 0;
  for (const d of due) { if (Date.now() > end) break; await attempt(d.id).catch(() => null); sent++; }
  return { sent };
}
