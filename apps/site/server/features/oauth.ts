/**
 * OAuth 2.1 with PKCE: how an app asks a member for access, the way "Sign in with Foursquare" used to work, but with
 * scopes and precision the member chooses and can take back.
 *
 *   1. The app sends the member to /oauth/authorize?response_type=code&client_id&redirect_uri&scope&state
 *      &code_challenge&code_challenge_method=S256 (every client uses PKCE; apps with a server may also send a secret).
 *   2. The member sees the consent screen (web/src/routes/Authorize.tsx): who the app is, whether it's verified, what it
 *      asks for; they may untick scopes and choose cities only. Approving returns a one-time code (10 minutes).
 *   3. The app swaps the code and its verifier at POST /api/oauth/token for an access token (an hour) and a refresh token
 *      (rotated on every use). A reused refresh token ends the whole grant, as OAuth 2.1 recommends.
 *
 * Apps still in development can be connected only by their owner. Everything is server-owned and hashed.
 */
import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows } from "../db/client.js";
import { cleanScopes, hash, PRECISIONS, SCOPES } from "./extapi.js";

const now = () => Math.floor(Date.now() / 1000);
const ACCESS_S = 3600, CODE_S = 600;
/** OAuth's own error shape (RFC 6749 §5.2), so standard client libraries understand it. */
export class OAuthError extends Error {
  readonly error: string; readonly description: string; readonly status: 400 | 401;
  constructor(error: string, description: string, status: 400 | 401 = 400) { super(description); this.error = error; this.description = description; this.status = status; }
}
const bad = (m: string, s: 400 | 403 | 404 = 400) => new HTTPException(s, { message: m });

/** Check an authorization request and say what the consent screen shows. Never redirects: errors are shown to the member. */
export async function describe(uid: string, q: Record<string, string | undefined>) {
  if (q.response_type !== "code") throw bad("This app asked in a way we don't support (response_type must be code).");
  const app = await queryOne<any>(db(), sql`select a.id, a.name, a.description, a.website, a.logo_url, a.verified, a.state, a.owner_id, a.redirect_uris, a.privacy_url, a.terms_url, a.category,
      u.name owner, u.handle owner_handle from apps a join "user" u on u.id = a.owner_id where a.client_id = ${q.client_id ?? ""}`);
  if (!app) throw bad("We don't know this app (its client_id is wrong).", 404);
  if (!q.redirect_uri || !(app.redirect_uris ?? []).includes(q.redirect_uri)) throw bad("This app asked to send you back to an address it hasn't registered.");
  if (app.state === "suspended") throw bad(`${app.name} is suspended.`, 403);
  if (app.state !== "approved" && app.owner_id !== uid) throw bad(`${app.name} is still in development, so only its developer can connect it.`, 403);
  if (!q.code_challenge || q.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(q.code_challenge)) throw bad("This app didn't send a PKCE challenge (S256), which every app must.");
  const scopes = cleanScopes(q.scope);
  if (!scopes.length) throw bad("This app didn't say what it wants to do.");
  const existing = await queryOne<any>(db(), sql`select scopes, precision from oauth_grants where app_id = ${app.id} and user_id = ${uid} and revoked_at is null order by created_at desc limit 1`);
  return { app: { name: app.name, description: app.description, website: app.website, logo_url: app.logo_url, verified: app.verified,
      privacy_url: app.privacy_url, terms_url: app.terms_url, category: app.category, in_development: app.state !== "approved", owner: app.owner, owner_handle: app.owner_handle },
    scopes, precision: PRECISIONS.includes(String(q.precision)) ? q.precision : "exact", redirect_host: ((u) => u.host || `${u.protocol}/`)(new URL(q.redirect_uri)),
    already: existing ? { scopes: existing.scopes, precision: existing.precision } : null };
}

/** The member's answer: a code for the app (approve), or an access_denied error (deny). Returns where to send them. */
export async function decide(uid: string, q: Record<string, string | undefined>, b: { approve?: boolean; scopes?: unknown; precision?: unknown }) {
  const d = await describe(uid, q);
  const back = new URL(q.redirect_uri!);
  if (q.state) back.searchParams.set("state", q.state);
  if (!b.approve) { back.searchParams.set("error", "access_denied"); return { redirect: back.href }; }
  // the member may give less than asked, never more
  const scopes = cleanScopes(b.scopes ?? d.scopes).filter((s) => d.scopes.includes(s));
  if (!scopes.length) throw bad("Leave at least one thing ticked, or choose Don't allow.");
  const precision = PRECISIONS.includes(String(b.precision)) ? String(b.precision) : d.precision;
  const app = await queryOne<{ id: string }>(db(), sql`select id from apps where client_id = ${q.client_id}`);
  const code = `ia_code_${randomBytes(24).toString("base64url")}`;
  await db().execute(sql`insert into oauth_codes(hash, app_id, user_id, redirect_uri, challenge, scopes, precision, expires_at)
    values (${hash(code)}, ${app!.id}, ${uid}, ${q.redirect_uri}, ${q.code_challenge}, array(select jsonb_array_elements_text(${JSON.stringify(scopes)}::jsonb)),
      ${precision}, ${now() + CODE_S})`);
  back.searchParams.set("code", code);
  return { redirect: back.href };
}

const s256 = (v: string) => createHash("sha256").update(v).digest("base64url");
async function client(b: Record<string, string | undefined>, basic?: string) {
  let id = b.client_id, secret = b.client_secret;
  const m = /^Basic\s+(.+)$/.exec(basic ?? "");
  if (m) { const [i, s] = Buffer.from(m[1], "base64").toString().split(":"); id = decodeURIComponent(i ?? ""); secret = decodeURIComponent(s ?? ""); }
  const app = await queryOne<any>(db(), sql`select id, secret_hash, state, owner_id from apps where client_id = ${id ?? ""}`);
  if (!app) throw new OAuthError("invalid_client", "Unknown client_id.", 401);
  if (app.state === "suspended") throw new OAuthError("invalid_client", "This app is suspended.", 401);
  // an app with a secret must always send it; one without (a browser or device app) relies on PKCE alone
  if (app.secret_hash && hash(secret ?? "") !== app.secret_hash) throw new OAuthError("invalid_client", "Wrong client_secret.", 401);
  return app;
}
async function issue(appId: string, userId: string, scopes: string[], precision: string, grantId: string) {
  const access = `ia_at_${randomBytes(30).toString("base64url")}`, refresh = `ia_rt_${randomBytes(30).toString("base64url")}`;
  await db().execute(sql`insert into api_keys(id, user_id, app_id, name, hash, hint, scopes, precision, created_at, kind, grant_id, expires_at)
    values (${randomBytes(8).toString("hex")}, ${userId}, ${appId}, 'OAuth access token', ${hash(access)}, ${access.slice(-4)},
      array(select jsonb_array_elements_text(${JSON.stringify(scopes)}::jsonb)), ${precision}, ${now()}, 'oauth', ${grantId}, ${now() + ACCESS_S})`);
  await db().execute(sql`update oauth_grants set refresh_hash = ${hash(refresh)}, last_used_at = ${now()} where id = ${grantId}`);
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_S, refresh_token: refresh, scope: scopes.join(" "), precision };
}

/** POST /api/oauth/token: authorization_code (with the PKCE verifier) or refresh_token. */
export async function token(b: Record<string, string | undefined>, basic?: string) {
  const app = await client(b, basic);
  if (b.grant_type === "authorization_code") {
    const c = await queryOne<any>(db(), sql`update oauth_codes set used_at = ${now()} where hash = ${hash(b.code ?? "")} and used_at is null returning *`);
    if (!c || c.app_id !== app.id) throw new OAuthError("invalid_grant", "That code is wrong, expired or already used.");
    if (Number(c.expires_at) < now()) throw new OAuthError("invalid_grant", "That code has expired.");
    if (c.redirect_uri !== b.redirect_uri) throw new OAuthError("invalid_grant", "redirect_uri doesn't match the one used to ask.");
    if (!b.code_verifier || s256(b.code_verifier) !== c.challenge) throw new OAuthError("invalid_grant", "The PKCE code_verifier doesn't match.");
    // one live grant per app and member: a new consent replaces the old one
    await db().execute(sql`update oauth_grants set revoked_at = ${now()} where app_id = ${app.id} and user_id = ${c.user_id} and revoked_at is null`);
    const grantId = randomBytes(8).toString("hex");
    await db().execute(sql`insert into oauth_grants(id, app_id, user_id, scopes, precision, refresh_hash, created_at)
      values (${grantId}, ${app.id}, ${c.user_id}, ${sql.param(c.scopes)}::text[], ${c.precision}, ${`pending:${grantId}`}, ${now()})`);
    return issue(app.id, c.user_id, c.scopes, c.precision, grantId);
  }
  if (b.grant_type === "refresh_token") {
    const h = hash(b.refresh_token ?? "");
    const g = await queryOne<any>(db(), sql`select * from oauth_grants where refresh_hash = ${h} and app_id = ${app.id}`);
    if (!g) {
      // a refresh token used twice: someone copied it, so the whole grant ends (OAuth 2.1 §4.3.1)
      const old = await queryOne<any>(db(), sql`select grant_id from oauth_refresh_used where hash = ${h}`).catch(() => null);
      if (old) await db().execute(sql`update oauth_grants set revoked_at = ${now()} where id = ${old.grant_id}`);
      throw new OAuthError("invalid_grant", "That refresh token is wrong or was already used.");
    }
    if (g.revoked_at) throw new OAuthError("invalid_grant", "The member disconnected this app.");
    await db().execute(sql`insert into oauth_refresh_used(hash, grant_id, at) values (${h}, ${g.id}, ${now()}) on conflict do nothing`);
    await db().execute(sql`update api_keys set revoked_at = ${now()} where grant_id = ${g.id} and revoked_at is null and expires_at < ${now() + 60}`);
    return issue(app.id, g.user_id, g.scopes, g.precision, g.id);
  }
  throw new OAuthError("unsupported_grant_type", "Use authorization_code or refresh_token.");
}

/** POST /api/oauth/revoke (RFC 7009): an app ends its own access or refresh token. Always answers 200. */
export async function revoke(b: Record<string, string | undefined>, basic?: string) {
  const app = await client(b, basic);
  const h = hash(b.token ?? "");
  await db().execute(sql`update api_keys set revoked_at = ${now()} where hash = ${h} and app_id = ${app.id}`);
  await db().execute(sql`update oauth_grants set revoked_at = ${now()} where refresh_hash = ${h} and app_id = ${app.id}`);
  return {};
}

// --------------------------------------------------------------------------------------- the member's connected apps
export async function connected(uid: string) {
  return { apps: await queryRows(db(), sql`select g.id, g.scopes, g.precision, g.created_at, g.last_used_at, a.name, a.website, a.verified, a.logo_url, a.privacy_url, a.terms_url, a.category
    from oauth_grants g join apps a on a.id = g.app_id where g.user_id = ${uid} and g.revoked_at is null order by g.created_at desc`) };
}
/** The member disconnects an app: its tokens stop working at once, and the app hears it as an app.disconnected webhook. */
export async function disconnect(uid: string, id: string) {
  const r = await queryOne<{ id: string; app_id: string }>(db(), sql`update oauth_grants set revoked_at = ${now()} where id = ${id} and user_id = ${uid}
    and revoked_at is null returning id, app_id`);
  if (!r) throw bad("No such connection.", 404);
  await db().execute(sql`update api_keys set revoked_at = ${now()} where grant_id = ${id} and revoked_at is null`);
  await import("./webhooks.js").then((w) => w.emitApp(r.app_id, uid, "app.disconnected", { connection_id: id, by: "member", at: new Date().toISOString() })).catch(() => 0);
  return connected(uid);
}

/** RFC 8414 metadata, so OAuth libraries and MCP clients can find everything from the issuer. */
export const metadata = (origin: string) => ({
  issuer: origin, authorization_endpoint: `${origin}/oauth/authorize`, token_endpoint: `${origin}/api/oauth/token`,
  revocation_endpoint: `${origin}/api/oauth/revoke`, response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"],
  code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none", "client_secret_basic", "client_secret_post"],
  scopes_supported: [...SCOPES], service_documentation: `${origin}/platform/documentation`,
});
/** RFC 9728: the API and MCP server say which authorization server issues their tokens. */
export const resource = (origin: string) => ({ resource: `${origin}/api/external`, authorization_servers: [origin], scopes_supported: [...SCOPES],
  bearer_methods_supported: ["header"], resource_documentation: `${origin}/platform/documentation` });
