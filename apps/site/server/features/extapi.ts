/**
 * The external API: a member's own data for the apps they authorize, and open place data for everyone.
 *
 * Like a library card rather than a house key: a credential does only what its scopes name, at the precision the member
 * chose (exact, or city only with no coordinates or addresses), and never shows anything inside a privacy zone or a
 * private home. Credentials are either keys a member makes for their own app (shown once, kept as a SHA-256 hash) or
 * OAuth access tokens (features/oauth.ts, an hour each). Both stop the moment they are revoked, the app is suspended,
 * or the member's consent is withdrawn. Apps still in development reach only their owner's own data.
 */
import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows, withMember } from "../db/client.js";
import { hide, listZones } from "./points.js";
import * as privacy from "./api-privacy.js";
import * as points from "./points.js";
import * as checkin from "./checkin.js";
import * as trips from "./trips.js";

/** What a credential may do. Reading: places, visits (counts and dates of visits), lists, checkins (your check-in history,
 * with times and notes), trips, stats, location (your GPS trail). Writing: checkin (check in, and remove check-ins made
 * here), location.write (add points to your trail). */
export const SCOPES = ["places", "visits", "lists", "checkins", "trips", "stats", "location", "checkin", "location.write", "lists.write", "trips.write", "proposals", "circles", "privacy", "journeys"] as const;
export const PRECISIONS = ["exact", "city"];
export const HOURLY = 600;
const MAX_KEYS = 10, MAX_APPS = 10;
/** The app guidelines and developer terms (/platform/guidelines). Asking for review means accepting this version. */
const GUIDELINES_VERSION = "2026-11-20";
/** What kind of app it is: the gallery's filter and the consent screen's label. */
const CATEGORIES = ["Personal sites and blogs", "Travel journals", "Maps and visualisation", "Trackers and wearables", "Check-in apps",
  "Trip planning", "AI assistants", "Photos and media", "Games", "Community and clubs", "Research and data", "Productivity and automation", "Developer tools"] as const;
/** A client id says nothing about the app or its owner: 128 random bits. */
const clientId = () => `ia_app_${randomBytes(16).toString("hex")}`;
const now = () => Math.floor(Date.now() / 1000);
const bad = (m: string, s: 400 | 401 | 403 | 404 | 409 | 429 = 400) => new HTTPException(s, { message: m });
export const hash = (t: string) => createHash("sha256").update(t).digest("hex");
const day = (t: number | null) => (t ? new Date(Number(t) * 1000).toISOString().slice(0, 10) : null);
export const cleanScopes = (v: unknown) => [...new Set(Array.isArray(v) ? v.map(String) : String(v ?? "").split(/[\s,]+/))]
  .filter((s) => (SCOPES as readonly string[]).includes(s));

// ------------------------------------------------------------------------------------------ apps and their credentials
const url = (v: unknown, httpOk = true) => {
  const t = String(v ?? "").trim().slice(0, 300); if (!t) return null;
  try { const u = new URL(t); return u.protocol === "https:" || (httpOk && u.protocol === "http:") ? u.href : null; } catch { return null; }
};
/** A redirect URI, as OAuth 2.1 and RFC 8252 (native apps) allow: https; http only on this machine (localhost,
 * 127.0.0.1); a private-use scheme in reverse-domain form for an installed app (com.example.app:/oauth); or, while
 * developing in Expo Go, exp:// on this machine or the local network. */
const LOCAL = ["localhost", "127.0.0.1", "[::1]"];
const PRIVATE_NET = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
const redirect = (v: unknown) => {
  try {
    const u = new URL(String(v ?? "").trim());
    const ok = u.protocol === "https:" || (u.protocol === "http:" && LOCAL.includes(u.hostname))
      || (u.protocol === "exp:" && (LOCAL.includes(u.hostname) || PRIVATE_NET.test(u.hostname)))
      || (/^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+:$/.test(u.protocol) && !["javascript:", "data:", "file:"].includes(u.protocol));
    return ok ? u.href : null;
  } catch { return null; }
};
const VIEW = sql`id, name, description, website, created_at, client_id, secret_hash is not null has_secret, redirect_uris, state, verified, gallery,
  tagline, category, logo_url, case_study, rate_limit, review_note, requested_at, reviewed_at, privacy_url, terms_url, guidelines_accepted_at, guidelines_version`;

/** A member's apps, each with its live credentials (never the keys themselves) and how many members connected it. */
export async function apps(uid: string) {
  const rows = await queryRows<any>(db(), sql`select ${VIEW},
      (select count(*)::int from oauth_grants g where g.app_id = apps.id and g.revoked_at is null) members
    from apps where owner_id = ${uid} order by created_at`);
  const ks = await queryRows<any>(db(), sql`select id, app_id, name, hint, scopes, precision, created_at, last_used_at from api_keys
    where user_id = ${uid} and kind = 'key' and revoked_at is null order by created_at desc`);
  const hour = new Date().toISOString().slice(0, 13);
  const used = new Map((await queryRows<any>(db(), sql`select name, used from service_quota where period = ${hour} and name like 'extapi:%'`)).map((r) => [r.name.slice(7), Number(r.used)]));
  return { apps: rows.map(({ has_secret, ...a }) => ({ ...a, has_secret, limit: a.rate_limit ?? HOURLY,
      keys: ks.filter((k) => k.app_id === a.id).map(({ app_id: _a, ...k }) => ({ ...k, used_this_hour: used.get(k.id) ?? 0 })) })),
    scopes: SCOPES, categories: CATEGORIES, guidelines_version: GUIDELINES_VERSION, limits: { requests_per_hour: HOURLY } };
}
async function mine(uid: string, id: string) {
  const a = await queryOne<any>(db(), sql`select * from apps where id = ${id} and owner_id = ${uid}`);
  if (!a) throw bad("No such app.", 404);
  return a;
}
/** A new app, from the wizard: its name, then what members will see, then where it sends them back. Only the name is required
 * to start; the rest is needed before review. Returns the new app's id with the list. */
export async function createApp(uid: string, b: Record<string, unknown>) {
  const name = String(b.name ?? "").trim().slice(0, 60);
  if (!name) throw bad("Name your app.");
  const n = await queryOne<{ n: number }>(db(), sql`select count(*)::int n from apps where owner_id = ${uid}`);
  if (Number(n?.n ?? 0) >= MAX_APPS) throw bad(`Up to ${MAX_APPS} apps.`);
  const id = randomBytes(8).toString("hex");
  await db().execute(sql`insert into apps(id, owner_id, name, created_at, client_id) values (${id}, ${uid}, ${name}, ${now()}, ${clientId()})`);
  try { await updateApp(uid, id, b); }
  catch (e) { await db().execute(sql`delete from apps where id = ${id}`); throw e; }
  return { id, ...(await apps(uid)) };
}
/** Edit an app's details and listing. Redirect URIs must be https (or http on localhost). */
export async function updateApp(uid: string, id: string, b: Record<string, unknown>) {
  const a = await mine(uid, id);
  const name = b.name !== undefined ? String(b.name ?? "").trim().slice(0, 60) : a.name;
  if (!name) throw bad("Name your app.");
  if (b.website && !url(b.website)) throw bad("The website isn't a web address.");
  if (b.logo_url && !url(b.logo_url, false)) throw bad("The logo must be an https address.");
  if (b.privacy_url && !url(b.privacy_url, false)) throw bad("The privacy policy must be an https address.");
  if (b.terms_url && !url(b.terms_url, false)) throw bad("The terms of service must be an https address.");
  if (b.category && !(CATEGORIES as readonly string[]).includes(String(b.category))) throw bad(`Pick a category: ${CATEGORIES.join(", ")}.`);
  let uris: string[] = a.redirect_uris ?? [];
  if (b.redirect_uris !== undefined) {
    const raw = (Array.isArray(b.redirect_uris) ? b.redirect_uris : String(b.redirect_uris ?? "").split(/\s+/)).map(String).filter(Boolean).slice(0, 10);
    const bads = raw.filter((u) => !redirect(u));
    if (bads.length) throw bad(`A redirect URI must be https, http on localhost, or an app scheme like com.example.app:/oauth: ${bads[0].slice(0, 80)}`);
    uris = raw.map((u) => redirect(u)!);
  }
  const pick = (k: string, n: number) => (b[k] !== undefined ? String(b[k] ?? "").trim().slice(0, n) || null : a[k]);
  await db().execute(sql`update apps set name = ${name}, description = ${pick("description", 600)}, website = ${b.website !== undefined ? url(b.website) : a.website},
    tagline = ${pick("tagline", 140)}, category = ${pick("category", 40)}, logo_url = ${b.logo_url !== undefined ? url(b.logo_url, false) : a.logo_url},
    privacy_url = ${b.privacy_url !== undefined ? url(b.privacy_url, false) : a.privacy_url}, terms_url = ${b.terms_url !== undefined ? url(b.terms_url, false) : a.terms_url},
    redirect_uris = array(select jsonb_array_elements_text(${JSON.stringify(uris)}::jsonb)),
    gallery = ${b.gallery !== undefined ? Boolean(b.gallery) && a.state === "approved" : a.gallery}
    where id = ${id}`);
  return apps(uid);
}
/** Ask for review (development or rejected → review), or withdraw it. Review is how an app reaches the public and the gallery:
 * it needs the details members will see, a privacy policy and terms of service, and the developer's acceptance of the app
 * guidelines and terms (this version). */
export async function requestReview(uid: string, id: string, withdraw = false, b: Record<string, unknown> = {}) {
  const a = await mine(uid, id);
  if (withdraw) {
    if (a.state !== "review") throw bad("It isn't waiting for review.", 409);
    await db().execute(sql`update apps set state = 'development' where id = ${id}`);
    return apps(uid);
  }
  if (!["development", "rejected"].includes(a.state)) throw bad(a.state === "suspended" ? "A suspended app can't ask for review." : "It's already in review or approved.", 409);
  const missing = [!a.description && "a description", !a.website && "a website", !a.category && "a category", !a.logo_url && "a logo",
    !a.privacy_url && "a privacy policy", !a.terms_url && "terms of service", !(a.redirect_uris?.length) && "a redirect URI"].filter(Boolean);
  if (missing.length) throw bad(`Add ${missing.join(", ")} first.`);
  if (b.accept_guidelines !== GUIDELINES_VERSION) throw bad(`Accept the app guidelines and developer terms (version ${GUIDELINES_VERSION}) to ask for review.`);
  await db().execute(sql`update apps set state = 'review', requested_at = ${now()}, review_note = null, guidelines_accepted_at = ${now()},
    guidelines_version = ${GUIDELINES_VERSION} where id = ${id}`);
  return apps(uid);
}
/** A new client secret for an app with a server (shown once). Apps that run in a browser or on a device use PKCE alone. */
export async function rotateSecret(uid: string, id: string) {
  await mine(uid, id);
  const secret = `ia_cs_${randomBytes(30).toString("base64url")}`;
  await db().execute(sql`update apps set secret_hash = ${hash(secret)} where id = ${id}`);
  return { client_secret: secret, ...(await apps(uid)) };
}
/** Deleting an app ends every credential, consent and webhook it had. */
export async function removeApp(uid: string, id: string) {
  await mine(uid, id);
  await db().execute(sql`delete from api_keys where app_id = ${id}`);
  await db().execute(sql`delete from apps where id = ${id}`);
  return apps(uid);
}

export async function createKey(uid: string, appId: string, b: { name?: unknown; scopes?: unknown; precision?: unknown }) {
  const a = await mine(uid, appId);
  if (a.state === "suspended") throw bad("This app is suspended.", 403);
  const name = String(b.name ?? "").trim().slice(0, 60) || "Credential";
  const scopes = cleanScopes(b.scopes);
  if (!scopes.length) throw bad(`Choose what it may do: ${SCOPES.join(", ")}.`);
  const precision = PRECISIONS.includes(String(b.precision)) ? String(b.precision) : "exact";
  const n = await queryOne<{ n: number }>(db(), sql`select count(*)::int n from api_keys where app_id = ${appId} and kind = 'key' and revoked_at is null`);
  if (Number(n?.n ?? 0) >= MAX_KEYS) throw bad(`Up to ${MAX_KEYS} credentials an app. Revoke one first.`);
  const key = `ia_key_${randomBytes(30).toString("base64url")}`;
  await db().execute(sql`insert into api_keys(id, user_id, app_id, name, hash, hint, scopes, precision, created_at)
    values (${randomBytes(8).toString("hex")}, ${uid}, ${appId}, ${name}, ${hash(key)}, ${key.slice(-4)},
      array(select jsonb_array_elements_text(${JSON.stringify(scopes)}::jsonb)), ${precision}, ${now()})`);
  return { key, ...(await apps(uid)) };
}
export async function revokeKey(uid: string, id: string) {
  const r = await queryOne(db(), sql`update api_keys set revoked_at = ${now()} where id = ${id} and user_id = ${uid} and revoked_at is null returning id`);
  if (!r) throw bad("No such credential.", 404);
  return apps(uid);
}

// ------------------------------------------------------------------------------------------------- a request's key
export type Caller = { view?: privacy.View; id: string; uid: string; scopes: string[]; precision: string; handle: string | null; name: string; app: string | null; appId: string | null;
  rate?: Rate };
/** This hour's budget for a credential, for the RateLimit headers (IETF draft-ietf-httpapi-ratelimit-headers). */
export type Rate = { limit: number; remaining: number; reset: number };
const rate = (limit: number, used: number): Rate => ({ limit, remaining: Math.max(0, limit - used), reset: 3600 - (now() % 3600) });
/** The credential behind a request: a member's key (ia_key_) or an OAuth access token (ia_at_). Counts the hour's use. */
export async function caller(authorization: string | undefined): Promise<Caller> {
  const m = /^Bearer\s+(ia_(?:key|at)_[A-Za-z0-9_-]{20,80})$/.exec(authorization ?? "");
  if (!m) throw bad("Send a credential as: Authorization: Bearer ia_key_… (or an OAuth access token).", 401);
  const r = await queryOne<any>(db(), sql`select k.id, k.user_id uid, k.scopes, k.precision, k.kind, k.expires_at, k.grant_id, u.handle, u.name,
      a.id app_id, a.name app, a.state, a.owner_id, a.rate_limit
    from api_keys k join "user" u on u.id = k.user_id left join apps a on a.id = k.app_id
    where k.hash = ${hash(m[1])} and k.revoked_at is null and u.banned is not true and u.role in ('member', 'admin')`);
  if (!r) throw bad("That credential isn't valid, or was revoked.", 401);
  if (r.expires_at && Number(r.expires_at) < now()) throw bad("That access token has expired. Use the refresh token for a new one.", 401);
  if (r.state === "suspended") throw bad("This app is suspended.", 403);
  if (r.state !== "approved" && r.owner_id && r.owner_id !== r.uid) throw bad("This app isn't approved yet, so it can reach only its developer's own data.", 403);
  if (r.grant_id) {
    const g = await queryOne(db(), sql`select 1 from oauth_grants where id = ${r.grant_id} and revoked_at is null`);
    if (!g) throw bad("The member disconnected this app.", 401);
  }
  const limit = Number(r.rate_limit ?? HOURLY);
  const hour = new Date().toISOString().slice(0, 13);
  const q = (await db().execute(sql`insert into service_quota(name, period, used) values (${`extapi:${r.id}`}, ${hour}, 1)
    on conflict (name, period) do update set used = service_quota.used + 1 returning used`)).rows[0] as any;
  if (Number(q.used) > limit) throw Object.assign(bad(`This credential has made ${limit} requests this hour. Try again next hour.`, 429), { caller: r, rate: rate(limit, Number(q.used)) });
  if (Number(q.used) === 1) await db().execute(sql`update api_keys set last_used_at = ${now()} where id = ${r.id}`);
  return { id: r.id, uid: r.uid, scopes: r.scopes, precision: r.precision, handle: r.handle, name: r.name, app: r.app ?? null, appId: r.app_id ?? null,
    rate: rate(limit, Number(q.used)) };
}
const need = (c: Caller, scope: string) => { if (!c.scopes.includes(scope)) throw bad(`This credential can't use ${scope}.`, 403); };

// ------------------------------------------------------------------------------------------------------ usage records
/** One request, counted by day, app, operation and status, and kept in the app's request log for 7 days. Never fails a request. */
export async function record(r: { appId: string | null; keyId: string | null; op: string; method: string; path: string; status: number; ms: number; error?: string }) {
  try {
    const d = new Date().toISOString().slice(0, 10), app = r.appId ?? "";
    await db().execute(sql`insert into api_usage(day, app_id, op, status, n, ms) values (${d}, ${app}, ${r.op}, ${r.status}, 1, ${Math.round(r.ms)})
      on conflict (day, app_id, op, status) do update set n = api_usage.n + 1, ms = api_usage.ms + excluded.ms`);
    if (r.appId) await db().execute(sql`insert into api_requests(app_id, key_id, at, method, path, op, status, ms, error)
      values (${r.appId}, ${r.keyId}, ${now()}, ${r.method}, ${r.path.slice(0, 200)}, ${r.op}, ${r.status}, ${Math.round(r.ms)}, ${r.error?.slice(0, 300) ?? null})`);
  } catch { /* analytics never break the API */ }
}
/** Usage for some apps over the last `days`: totals by day, by operation and by status, and the request log. */
export async function usage(appIds: string[] | null, days = 30, log = true) {
  const from = new Date(Date.now() - (days - 1) * 86400_000).toISOString().slice(0, 10);
  const scope = appIds ? sql`app_id in (${sql.join((appIds.length ? appIds : ["-"]).map((a) => sql`${a}`), sql`, `)})` : sql`true`;
  const byDay = await queryRows<any>(db(), sql`select day, sum(n)::int requests, sum(n) filter (where status >= 400)::int errors,
      sum(n) filter (where status = 429)::int limited, round(sum(ms)::numeric / nullif(sum(n), 0))::int avg_ms
    from api_usage where day >= ${from} and ${scope} group by day order by day`);
  const byOp = await queryRows<any>(db(), sql`select op, sum(n)::int requests, sum(n) filter (where status >= 400)::int errors,
      round(sum(ms)::numeric / nullif(sum(n), 0))::int avg_ms from api_usage where day >= ${from} and ${scope} group by op order by 2 desc`);
  const byStatus = await queryRows<any>(db(), sql`select status, sum(n)::int requests from api_usage where day >= ${from} and ${scope} group by status order by status`);
  const recent = log && appIds?.length ? await queryRows<any>(db(), sql`select id, app_id, key_id, at, method, path, op, status, ms, error
    from api_requests where ${scope} order by at desc, id desc limit 100`) : [];
  const total = byDay.reduce((n, d) => n + Number(d.requests), 0), errors = byDay.reduce((n, d) => n + Number(d.errors ?? 0), 0);
  return { days, total, errors, error_rate: total ? Math.round((1000 * errors) / total) / 10 : 0, by_day: byDay, by_op: byOp, by_status: byStatus, recent };
}
export async function appUsage(uid: string, id: string, days = 30) {
  await mine(uid, id);
  return usage([id], Math.min(90, Math.max(1, days)));
}
/** Old request logs and webhook deliveries go after 7 and 30 days. */
export async function sweep() {
  await db().execute(sql`delete from api_requests where at < ${now() - 7 * 86400}`);
  await db().execute(sql`delete from oauth_codes where expires_at < ${now() - 86400}`);
  await db().execute(sql`delete from api_keys where kind = 'oauth' and expires_at < ${now() - 86400}`);
  await db().execute(sql`delete from webhook_deliveries where created_at < ${now() - 30 * 86400}`);
  await db().execute(sql`delete from api_idempotency where created_at < ${now() - 86400}`);
}

// ------------------------------------------------------------------------------------------------------ idempotency
/** A POST sent again with the same Idempotency-Key (within 24 hours) gets the first answer back instead of acting twice.
 * The same key with a different body is a mistake, answered 422. */
export async function replay(credentialId: string, key: string, fingerprint: string) {
  const r = await queryOne<any>(db(), sql`select status, body, fingerprint from api_idempotency where credential_id = ${credentialId} and key = ${key}
    and created_at > ${now() - 86400}`);
  if (r && r.fingerprint !== fingerprint) throw new HTTPException(422, { message: "This Idempotency-Key was already used with a different request body." });
  return r ? { status: Number(r.status), body: r.body } : null;
}
export async function remember(credentialId: string, key: string, fingerprint: string, status: number, body: unknown) {
  await db().execute(sql`insert into api_idempotency(credential_id, key, status, body, fingerprint, created_at)
    values (${credentialId}, ${key}, ${status}, ${JSON.stringify(body ?? null)}::jsonb, ${fingerprint}, ${now()}) on conflict do nothing`);
}

// ---------------------------------------------------------------------------------------------------- what it reads
type Row = { id: string; name: string | null; lat: number | null; lng: number | null; address: string | null; city: string | null; state: string | null;
  cc: string | null; country: string | null; category: string | null; visits: number; first: number | null; last: number | null };
/** One place as the key may see it: no coordinates or address at city precision, visit facts only with the visits scope. */
function shape(c: Caller, r: Row) {
  const exact = c.precision === "exact";
  return { id: r.id, name: r.name, category: r.category, city: r.city, region: r.state, country: r.country, cc: r.cc,
    ...(exact ? { lat: r.lat, lng: r.lng, address: r.address } : {}),
    ...(c.scopes.includes("visits") ? { visits: Number(r.visits), first_visit: day(r.first), last_visit: day(r.last) } : {}) };
}
/** The rows this caller may see: the member's privacy view (Privacy Center), raw only when they allow it (api-privacy.ts). */
const visible = async (c: Caller, rows: Row[]) => {
  const v = c.view ?? await privacy.viewFor(c.uid, undefined, false);
  return rows.filter((r) => privacy.keeps(v, r));
};
const PLACE = sql`v.id, v.name, v.lat, v.lng, v.address, v.city, v.state, v.cc, v.country, v.category`;

/** Places the member has checked in at, by id; filter by country (cc), category or name; `cursor` is the last id seen. */
export async function places(c: Caller, q: { cc?: string; category?: string; q?: string; since?: string; limit?: string; cursor?: string }) {
  need(c, "places");
  const limit = Math.min(500, Math.max(1, Number(q.limit) || 100));
  const since = q.since && /^\d{4}-\d{2}-\d{2}$/.test(q.since) ? Math.floor(Date.parse(q.since) / 1000) : null;
  const rows = await withMember(c.uid, (tx) => queryRows<Row>(tx, sql`select ${PLACE}, count(k.id)::int visits, min(k.created_at) first, max(k.created_at) last
    from venues v join checkins k on k.venue_id = v.id
    where ${q.cursor ? sql`v.id > ${String(q.cursor).slice(0, 80)}` : sql`true`}
      and ${q.cc ? sql`upper(v.cc) = ${String(q.cc).toUpperCase().slice(0, 2)}` : sql`true`}
      and ${q.category ? sql`v.category ilike ${String(q.category).slice(0, 60)}` : sql`true`}
      and ${q.q ? sql`v.name ilike ${`%${String(q.q).slice(0, 60)}%`}` : sql`true`}
    group by v.id, v.name, v.lat, v.lng, v.address, v.city, v.state, v.cc, v.country, v.category
    having ${since ? sql`max(k.created_at) >= ${since}` : sql`true`}
    order by v.id limit ${limit + 1}`));
  const page = rows.slice(0, limit);
  return { places: (await visible(c, page)).map((r) => shape(c, r)), next_cursor: rows.length > limit ? page.at(-1)!.id : null };
}

/** The same places as GeoJSON points (exact precision only, since a city-precision key has no coordinates). */
export async function geojson(c: Caller, q: Parameters<typeof places>[1]) {
  if (c.precision !== "exact") throw bad("This key reads cities only, so it has no map points.", 403);
  const r = await places(c, q);
  return { type: "FeatureCollection", next_cursor: r.next_cursor, features: r.places.filter((p: any) => p.lat != null).map((p: any) => {
    const { lat, lng, ...properties } = p;
    return { type: "Feature", id: p.id, geometry: { type: "Point", coordinates: [lng, lat] }, properties };
  }) };
}

export async function lists(c: Caller) {
  need(c, "lists");
  return { lists: await withMember(c.uid, (tx) => queryRows(tx, sql`select l.id, l.name, l.description, l.kind,
    (select count(*)::int from list_items i where i.list_id = l.id) places from lists l order by l.name`)) };
}
export async function list(c: Caller, id: string) {
  need(c, "lists");
  const got = await withMember(c.uid, async (tx) => {
    const l = await queryOne<any>(tx, sql`select id, name, description, kind from lists where id = ${id}`);
    if (!l) return null;
    const rows = await queryRows<Row & { note: string | null }>(tx, sql`select ${PLACE}, i.note,
      (select count(*)::int from checkins k where k.venue_id = v.id) visits,
      (select min(created_at) from checkins k where k.venue_id = v.id) first, (select max(created_at) from checkins k where k.venue_id = v.id) last
      from list_items i join venues v on v.id = i.venue_id where i.list_id = ${id} order by v.name limit 2000`);
    return { l, rows };
  });
  if (!got) throw bad("No such list.", 404);
  const shown = await visible(c, got.rows);
  return { list: got.l, places: shown.map((r) => ({ ...shape(c, r), note: (r as any).note ?? null })) };
}

export const me = (c: Caller) => ({ handle: c.handle, name: c.name, app: c.app, scopes: c.scopes, precision: c.precision,
  limits: { requests_per_hour: c.rate?.limit ?? HOURLY, remaining_this_hour: c.rate?.remaining ?? null, page_size: 500 } });

// ------------------------------------------------------------------------------------------- check-ins, trips, stats
/** Your check-in history, newest first: when (with your UTC offset in minutes), where, your note and who you were with.
 * `before` is the previous page's `next_before`. Check-ins inside a privacy zone are left out. */
type CheckinQuery = { limit?: string; before?: string; after?: string; cc?: string; q?: string; city?: string; category?: string; from?: string; to?: string;
  near?: string; radius_km?: string; source?: string; with?: string };
/** Your check-ins, newest first, filtered and searched: q matches the note or the place's name; city, category and cc
 * narrow by place; from and to are days (YYYY-MM-DD, inclusive); near "lat,lng" with radius_km (default 5) finds those
 * within that distance; source is internetadventurer or foursquare; with is a companion's name. */
export async function checkins(c: Caller, q: CheckinQuery) {
  need(c, "checkins");
  const limit = Math.min(500, Math.max(1, Number(q.limit) || 100));
  const before = Number(q.before) || null, after = Number(q.after) || null;
  const like = (v: string) => `%${v.replace(/[\\%_]/g, (x) => `\\${x}`).slice(0, 100)}%`;
  const day = (v: unknown, end = false) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? Math.floor(Date.parse(`${v}T00:00:00Z`) / 1000) + (end ? 86400 : 0) : null);
  const from = day(q.from), to = day(q.to, true);
  const near = String(q.near ?? "").split(",").map(Number);
  const hasNear = near.length === 2 && near.every(Number.isFinite) && Math.abs(near[0]) <= 90 && Math.abs(near[1]) <= 180;
  const km = Math.min(500, Math.max(0.05, Number(q.radius_km) || 5));
  if (hasNear && c.precision !== "exact") throw bad("near needs exact precision.", 403);
  const rows = await withMember(c.uid, (tx) => queryRows<any>(tx, sql`select k.id checkin_id, k.created_at, k.tz_offset, k.shout, k.raw, ${PLACE}, 0 visits, null first, null last
    from checkins k join venues v on v.id = k.venue_id
    where ${before ? sql`k.created_at < ${before}` : sql`true`} and ${after ? sql`k.created_at > ${after}` : sql`true`}
      and ${q.cc ? sql`upper(v.cc) = ${String(q.cc).toUpperCase().slice(0, 2)}` : sql`true`}
      and ${q.q ? sql`(k.shout ilike ${like(String(q.q))} or v.name ilike ${like(String(q.q))})` : sql`true`}
      and ${q.city ? sql`v.city ilike ${like(String(q.city))}` : sql`true`}
      and ${q.category ? sql`v.category ilike ${like(String(q.category))}` : sql`true`}
      and ${from ? sql`k.created_at >= ${from}` : sql`true`} and ${to ? sql`k.created_at < ${to}` : sql`true`}
      and ${q.source === "internetadventurer" ? sql`left(k.id, 3) = 'ia_'` : q.source === "foursquare" ? sql`left(k.id, 3) <> 'ia_'` : sql`true`}
      and ${q.with ? sql`k.raw ilike ${like(String(q.with))}` : sql`true`}
      and ${hasNear ? sql`v.lat is not null and 2 * 6371 * asin(sqrt(power(sin(radians(v.lat - ${near[0]}) / 2), 2) + cos(radians(${near[0]})) * cos(radians(v.lat)) * power(sin(radians(v.lng - ${near[1]}) / 2), 2))) <= ${km}` : sql`true`}
    order by k.created_at desc, k.id desc limit ${limit + 1}`));
  const page = rows.slice(0, limit);
  const out = [];
  for (const r of page) {
    const [shown] = await visible(c, [r]);
    if (!shown) continue;
    let withWhom: string[] = [];
    try { withWhom = (JSON.parse(r.raw ?? "{}").with ?? []).map((w: any) => [w.firstName, w.lastName].filter(Boolean).join(" ")).filter(Boolean); } catch { /* no company */ }
    const place = shape({ ...c, scopes: c.scopes.filter((s) => s !== "visits") }, r) as any;
    out.push({ id: r.checkin_id, at: Number(r.created_at), at_iso: new Date(Number(r.created_at) * 1000).toISOString(), utc_offset_minutes: r.tz_offset ?? 0,
      note: r.shout ?? null, with: withWhom, source: String(r.checkin_id).startsWith("ia_") ? "internetadventurer" : "foursquare", place });
  }
  return { checkins: out, next_before: rows.length > limit ? Number(page.at(-1)!.created_at) : null };
}

/** Places near a point (or by name) to check in at: yours first, then open places. */
export async function nearby(c: Caller, q: { lat?: string; lng?: string; q?: string }) {
  need(c, "checkin");
  const lat = q.lat != null ? Number(q.lat) : undefined, lng = q.lng != null ? Number(q.lng) : undefined;
  return checkin.nearby(c.uid, { lat, lng, q: q.q });
}
/** Check in: at a place you know (`venue_id`), an open place (`place_id`), or a new one (`name`, `lat`, `lng`). It joins your
 * history and is shared with nobody unless `circles` lists your circle ids. */
export async function checkIn(c: Caller, b: Record<string, unknown>) {
  need(c, "checkin");
  const r = await checkin.checkIn(c.uid, { venue_id: b.venue_id as any, place_id: b.place_id as any, name: b.name as any, lat: b.lat as any, lng: b.lng as any,
    note: b.note as any, circles: Array.isArray(b.circles) ? (b.circles as any[]).map(String) : [], tz: Number(b.utc_offset_minutes) || 0, public: false, with: b.with });
  return { id: r.id, place: r.place, shared_with: r.shared_with, with: r.with };
}
export async function removeCheckin(c: Caller, id: string) {
  need(c, "checkin");
  return checkin.remove(c.uid, id);
}

export async function myTrips(c: Caller) {
  need(c, "trips");
  const ts = await withMember(c.uid, async (tx) => (await trips.cached(tx)).trips);
  return { trips: ts.filter((t: any) => !t.hidden).map((t: any) => ({ id: t.id, name: t.name, start: t.start, end: t.end, days: t.days, countries: t.countries ?? [],
    ...(c.precision === "exact" ? { cities: t.cities ?? [] } : {}) })) };
}
/** Your totals. With a privacy filter on (the default), they're counted from the check-ins it keeps; raw, the published totals. */
export async function stats(c: Caller) {
  need(c, "stats");
  const v = c.view ?? await privacy.viewFor(c.uid, undefined, false);
  if (v.raw) {
    const s = await queryOne<any>(db(), sql`select countries, regions, continents, cities, checkins, places, km, streak, years, trips, us_parks, world_parks, unesco, wonders
      from user_stats where user_id = ${c.uid}`);
    return { stats: s ?? {}, ...privacy.describe(v) };
  }
  const s = await withMember(c.uid, (tx) => privacy.stats(tx, v));
  return { stats: { ...s, trips: (await queryOne<any>(db(), sql`select trips from user_stats where user_id = ${c.uid}`))?.trips ?? null }, ...privacy.describe(v) };
}
/** The map around a box: your layers through your privacy view (places scope), the community's for anyone. */
export async function mapLayers(c: Caller, q: { bbox?: string; layers?: string }) {
  need(c, "places");
  const m = await import("./map.js");
  const box = m.parseBox(q.bbox);
  if (!box) throw bad("Send bbox=west,south,east,north in degrees.");
  if (c.precision !== "exact") throw bad("The map needs exact precision.", 403);
  const v = c.view ?? await privacy.viewFor(c.uid, undefined, false);
  return { ...(await m.layers(c.uid, box, String(q.layers ?? "visited,saved,todo,discover").split(",").filter(Boolean) as any, v)), ...privacy.describe(v) };
}
/** The most popular places this week, month or year: with everyone, or yours (through your privacy view). */
export async function popular(c: Caller, q: { period?: string; scope?: string; limit?: string; offset?: string }) {
  need(c, "stats");
  const m = await import("./map.js");
  const period = (q.period ?? "week") as any;
  if (!(period in m.PERIODS)) throw bad("period is week, month or year.");
  const v = c.view ?? await privacy.viewFor(c.uid, undefined, false);
  return m.popular(c.uid, period, q.scope === "me" ? "me" : "community", Number(q.limit) || 10, Number(q.offset) || 0, v);
}
/** The social timeline: your circles' check-ins in full, public members' at city level. */
export async function feed(c: Caller) {
  need(c, "circles");
  return checkin.feed(c.uid);
}
/** Your haunts: most common places and when you go, through the same privacy view. */
export async function haunts(c: Caller, q: { days?: string; limit?: string }) {
  need(c, "stats");
  const v = c.view ?? await privacy.viewFor(c.uid, undefined, false);
  const h = await (await import("./haunts.js")).haunts(c.uid, v, { days: Number(q.days) || undefined, limit: Number(q.limit) || 10 });
  return c.precision === "exact" ? h : { ...h, places: h.places.map((p) => ({ ...p, name: null, id: null })) };
}

// ------------------------------------------------------------------------------------------------- location trail
const okT = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : null; };
/** Your recent GPS trail (exact precision only): points between `from` and `to` (Unix times, up to 31 days apart), outside
 * your privacy zones. Months already archived are in your full export. */
export async function trail(c: Caller, q: { from?: string; to?: string; limit?: string }) {
  need(c, "location");
  if (c.precision !== "exact") throw bad("This credential reads cities only, so it has no trail.", 403);
  const to = okT(q.to) ?? now(), from = okT(q.from) ?? to - 86400;
  if (to - from > 31 * 86400 || to < from) throw bad("Ask for up to 31 days at a time (from and to are Unix times).");
  const limit = Math.min(5000, Math.max(1, Number(q.limit) || 1000));
  const rows = await points.recent(c.uid, from, to, limit + 1);
  const shown = hide(rows.filter((p) => !p.flag), await listZones(c.uid) as any[]);
  return { points: shown.slice(0, limit).map((p) => ({ t: Number(p.t), lat: p.lat, lng: p.lng, acc: p.acc ?? null, alt: p.alt ?? null, speed: p.speed ?? null, source: p.src })),
    next_from: rows.length > limit ? Number(rows[limit - 1].t) + 1 : null };
}
/** Add points to your trail from an app (a phone shortcut, a satellite messenger). Duplicates by time are ignored. */
export async function addTrail(c: Caller, b: Record<string, unknown>) {
  need(c, "location.write");
  const list = Array.isArray(b.points) ? b.points : [];
  if (!list.length) throw bad("Send points: [{ t, lat, lng, acc?, alt?, speed? }].");
  if (list.length > 5000) throw bad("Up to 5,000 points a request.");
  const ps = points.parse("points", {}, { points: list });
  if (!ps.length) throw bad("None of those points were valid (t in Unix seconds or ISO 8601, lat and lng in degrees).");
  const src = `app:${String(b.source ?? c.app ?? "api").toLowerCase().replace(/[^a-z0-9._-]+/g, "-").slice(0, 40)}`;
  const r = await points.ingest(c.uid, src, null, ps);
  return { received: list.length, added: r.added, flagged: r.flagged };
}

// ------------------------------------------------------------------------------------------------------------ export
/** Everything a credential may read, one JSON object a line (NDJSON): every check-in or every place, outside privacy zones. */
export async function* exportAll(c: Caller, what: "checkins" | "places") {
  if (what === "checkins") {
    let before: string | undefined;
    do {
      const page = await checkins(c, { limit: "500", before });
      for (const x of page.checkins) yield x;
      before = page.next_before ? String(page.next_before) : undefined;
    } while (before);
  } else {
    let cursor: string | undefined;
    do {
      const page = await places(c, { limit: "500", cursor });
      for (const x of page.places) yield x;
      cursor = page.next_cursor ?? undefined;
    } while (cursor);
  }
}
