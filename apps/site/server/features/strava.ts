/**
 * Strava activities as points. A member links their Strava account (Better Auth's link-social, the "strava" provider
 * in auth.ts, registered only when STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET are set); each linked account gets one
 * import (kind "strava", id "st_<athlete>_<random>") and a sync reads activities oldest first, then each one's GPS
 * stream (latlng, time, altitude, velocity), into that import in numbered batches like a file import. Where it got to
 * is kept in the member's kv (strava_after:<import>), so syncs pick up after the last activity read. Unlinking deletes
 * the connection and removes the import, which hides its points at once and purges its months at the next compaction.
 *
 * Addresses come from Admin › Settings (services.strava_oauth, services.strava_api); the activity count per sync from
 * limits.strava_activities. Tokens are stored encrypted by Better Auth and refreshed here when they expire.
 */
import { randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows, withMember } from "../db/client.js";
import { kvDel, kvGet, kvSet } from "../db/kv.js";
import { account } from "../db/schema.js";
import { key, secret } from "../env.js";
import { setting } from "../config.js";
import * as imports from "./imports.js";

export const PROVIDER = "strava";
const BATCH = 5000;
const now = () => Math.floor(Date.now() / 1000);
const oauth = () => String(setting<string>("services.strava_oauth")).replace(/\/+$/, "");
const api = () => String(setting<string>("services.strava_api")).replace(/\/+$/, "");
export const configured = () => Boolean(key("STRAVA_CLIENT_ID") && key("STRAVA_CLIENT_SECRET"));
/** Where the member is sent to approve: Better Auth builds the request, the address is the admin's setting. */
export const authorizeUrl = () => `${oauth()}/authorize`;

// ------------------------------------------------------------------------------------------- linking (auth.ts)
const athletes = new Map<string, any>();   // access token → the athlete Strava returned with it (read once)
const names = new Map<string, string>();   // athlete id → name, for the import made when the link is saved

/** The code exchange: Strava wants the client credentials in the form body, and returns the athlete with the tokens. */
export async function exchange(code: string) {
  const r = await fetch(`${oauth()}/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: key("STRAVA_CLIENT_ID") ?? "", client_secret: key("STRAVA_CLIENT_SECRET") ?? "", code, grant_type: "authorization_code" }) });
  const j = (await r.json().catch(() => ({}))) as any;
  if (!r.ok || !j.access_token) throw new Error(`Strava token exchange failed (${r.status} ${String(j.message ?? "no token").slice(0, 80)})`);
  if (j.athlete) athletes.set(j.access_token, j.athlete);
  return { accessToken: String(j.access_token), refreshToken: j.refresh_token ? String(j.refresh_token) : undefined, tokenType: "Bearer",
    accessTokenExpiresAt: j.expires_at ? new Date(Number(j.expires_at) * 1000) : undefined, scopes: ["read", "activity:read_all"] };
}

/** Who linked: the athlete from the exchange, or GET /athlete. A placeholder address keeps it from matching anyone. */
export async function userInfo(token: string) {
  let a = athletes.get(token);
  athletes.delete(token);
  if (!a) a = await fetch(`${api()}/athlete`, { headers: { authorization: `Bearer ${token}` } }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!a?.id) throw new Error("Strava didn't say which athlete this is.");
  const name = [a.firstname, a.lastname].filter(Boolean).join(" ") || `Athlete ${a.id}`;
  names.set(String(a.id), name);
  return { id: String(a.id), name, email: `strava-${a.id}@members.internetadventurer.invalid`, emailVerified: false };
}

/** A Strava account was linked: give it its import (auth.ts calls this from the account hook). */
export async function linked(uid: string, accountId: string) {
  const name = names.get(accountId); names.delete(accountId);
  await importOf(uid, accountId, name);
}

// -------------------------------------------------------------------------------------------------- imports
const prefix = (accountId: string) => `st_${accountId}_`;
async function importOf(uid: string, accountId: string, name?: string): Promise<string> {
  return withMember(uid, async (tx) => {
    const r = await queryOne<{ id: string }>(tx, sql`select id from imports where kind = 'strava' and starts_with(id, ${prefix(accountId)})
      and state in ('running', 'done') order by created_at desc limit 1`);
    if (r) return r.id;
    const id = `${prefix(accountId)}${randomBytes(4).toString("hex")}`;
    await tx.execute(sql`insert into imports(id, kind, name, state, created_at) values (${id}, 'strava', ${`Strava${name ? ` (${name})` : ""}`}, 'done', ${now()})`);
    return id;
  });
}

type Acc = { id: string; account_id: string; access_token: string | null; refresh_token: string | null; expires: Date | string | null };
const accounts = (uid: string) => queryRows<Acc>(db(), sql`select id, account_id, access_token, refresh_token, access_token_expires_at expires
  from account where user_id = ${uid} and provider_id = ${PROVIDER} order by created_at`);
const open = async (v: string | null) => { if (!v) return null; try { return await symmetricDecrypt({ key: secret(), data: v }); } catch { return null; } };

/** A working access token, refreshed (and saved, encrypted) when it's about to expire. */
async function tokenFor(a: Acc): Promise<string | null> {
  const access = await open(a.access_token);
  const exp = a.expires ? new Date(a.expires).getTime() / 1000 : Infinity;
  if (access && exp > now() + 120) return access;
  const refresh = await open(a.refresh_token);
  if (!refresh) return access;
  const r = await fetch(`${oauth()}/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: key("STRAVA_CLIENT_ID") ?? "", client_secret: key("STRAVA_CLIENT_SECRET") ?? "", grant_type: "refresh_token", refresh_token: refresh }) });
  const j = (await r.json().catch(() => ({}))) as any;
  if (!r.ok || !j.access_token) return null;
  await db().update(account).set({ accessToken: await symmetricEncrypt({ key: secret(), data: j.access_token }),
    refreshToken: j.refresh_token ? await symmetricEncrypt({ key: secret(), data: j.refresh_token }) : undefined,
    accessTokenExpiresAt: j.expires_at ? new Date(Number(j.expires_at) * 1000) : null, updatedAt: new Date() }).where(eq(account.id, a.id));
  return String(j.access_token);
}

/** What Account › Strava shows. */
export async function status(uid: string) {
  if (!configured()) return { configured: false, accounts: [] };
  const accs = await accounts(uid);
  const out = [];
  for (const a of accs) {
    const imp = await importOf(uid, a.account_id);
    const row = await withMember(uid, async (tx) => ({
      imp: await queryOne(tx, sql`select id, name, state, added, first_t, last_t, finished_at, error from imports where id = ${imp}`),
      activities: await kvGet<number>(tx, `strava_activities:${imp}`, 0), synced_at: await kvGet<number>(tx, `strava_synced:${imp}`, null) }));
    out.push({ account_id: a.account_id, name: String(row.imp?.name ?? "Strava").replace(/^Strava \((.*)\)$/, "$1"), added: Number(row.imp?.added ?? 0),
      first_t: row.imp?.first_t == null ? null : Number(row.imp.first_t), last_t: row.imp?.last_t == null ? null : Number(row.imp.last_t),
      activities: row.activities ?? 0, synced_at: row.synced_at, error: row.imp?.error ?? null });
  }
  return { configured: true, accounts: out };
}

const get = async (token: string, path: string) => {
  const r = await fetch(`${api()}${path}`, { headers: { authorization: `Bearer ${token}`, accept: "application/json" } });
  return { status: r.status, body: r.ok ? ((await r.json().catch(() => null)) as any) : null };
};

/**
 * Read new activities for every linked Strava account, oldest first, within a time budget and the per-sync cap. Each
 * activity with a GPS stream becomes points (start time + the stream's seconds), sent as numbered batches into the
 * account's import. Activities without GPS (treadmill, manual) are counted and skipped.
 */
export async function sync(uid: string, budgetMs = 40_000) {
  if (!configured()) throw new HTTPException(404, { message: "Strava isn't set up on this site." });
  const end = Date.now() + budgetMs, cap = Number(setting<number>("limits.strava_activities")) || 30;
  const out = { activities: 0, points: 0, more: false, error: null as string | null };
  const accs = await accounts(uid);
  if (!accs.length) throw new HTTPException(404, { message: "Link your Strava account first." });
  for (const a of accs) {
    const imp = await importOf(uid, a.account_id);
    const token = await tokenFor(a);
    const fail = async (msg: string) => { out.error = msg; await withMember(uid, (tx) => tx.execute(sql`update imports set error = ${msg} where id = ${imp}`)); };
    if (!token) { await fail("Strava no longer accepts this link. Unlink and link Strava again."); continue; }
    let after = (await withMember(uid, (tx) => kvGet<number>(tx, `strava_after:${imp}`, 0))) ?? 0;
    const [row] = await withMember(uid, (tx) => queryRows<{ cursor: number }>(tx, sql`update imports set state = 'running', error = null
      where id = ${imp} and state in ('running', 'done') returning cursor`));
    if (!row) continue;   // being removed
    let seq = Number(row.cursor) + 1, read = 0;
    pages: while (read < cap && Date.now() < end) {
      const list = await get(token, `/athlete/activities?after=${after}&per_page=${cap}&page=1`);
      if (list.status === 401) { await fail("Strava no longer accepts this link. Unlink and link Strava again."); break; }
      if (list.status === 429) { out.more = true; out.error = "Strava's rate limit was reached: the rest follows at the next sync."; break; }
      if (list.status !== 200 || !Array.isArray(list.body)) { await fail(`Strava answered ${list.status}. Try again later.`); break; }
      const acts = list.body.map((x: any) => ({ ...x, t: Math.floor(Date.parse(x.start_date) / 1000) }))
        .filter((x: any) => Number.isFinite(x.t) && x.t > after).sort((x: any, y: any) => x.t - y.t);
      if (!acts.length) break;
      for (const act of acts) {
        if (read >= cap || Date.now() > end) { out.more = true; break pages; }
        if (act.start_latlng?.length === 2 || act.map?.summary_polyline) {
          const s = await get(token, `/activities/${encodeURIComponent(String(act.id))}/streams?keys=latlng,time,altitude,velocity_smooth&key_by_type=true`);
          if (s.status === 429) { out.more = true; out.error = "Strava's rate limit was reached: the rest follows at the next sync."; break pages; }
          const ll: number[][] = s.body?.latlng?.data ?? [], tm: number[] = s.body?.time?.data ?? [];
          const alt: number[] = s.body?.altitude?.data ?? [], v: number[] = s.body?.velocity_smooth?.data ?? [];
          const rows = ll.map((p, i) => [act.t + Number(tm[i] ?? 0), p[0], p[1], null, alt[i] ?? null, v[i] ?? null]);
          for (let i = 0; i < rows.length; i += BATCH) { await imports.batch(uid, imp, seq++, rows.slice(i, i + BATCH)); }
          out.points += rows.length;
        }
        after = act.t; read++; out.activities++;
        await withMember(uid, async (tx) => { await kvSet(tx, `strava_after:${imp}`, after);
          await kvSet(tx, `strava_activities:${imp}`, ((await kvGet<number>(tx, `strava_activities:${imp}`, 0)) ?? 0) + 1); });
      }
      if (acts.length < cap) break;
    }
    if (read >= cap) out.more = true;
    await imports.finish(uid, imp).catch(() => null);
    await withMember(uid, (tx) => kvSet(tx, `strava_synced:${imp}`, now()));
  }
  return out;
}

/** Unlink: the connection goes now, and with it the import (its points are hidden at once and purged nightly). */
export async function unlink(uid: string, accountId: string) {
  const r = await db().delete(account).where(and(eq(account.userId, uid), eq(account.providerId, PROVIDER), eq(account.accountId, accountId))).returning({ id: account.id });
  if (!r.length) throw new HTTPException(404, { message: "No such Strava link." });
  const imps = await withMember(uid, (tx) => queryRows<{ id: string }>(tx, sql`select id from imports where kind = 'strava' and starts_with(id, ${prefix(accountId)}) and state in ('running', 'done')`));
  for (const i of imps) {
    await imports.remove(uid, i.id);
    await withMember(uid, async (tx) => { for (const k of ["after", "activities", "synced"]) await kvDel(tx, `strava_${k}:${i.id}`); });
  }
  return { unlinked: true, removed: imps.length };
}
