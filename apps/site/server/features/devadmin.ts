/**
 * Admin › Developers: every app on the platform, the review queue, and the levers: approve, reject (with a note to the
 * developer), suspend and restore, the allowlist (verified), each app's hourly limit, and the platform's usage. And the
 * public side of approved apps: the gallery.
 */
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows } from "../db/client.js";
import { HOURLY, usage } from "./extapi.js";

const now = () => Math.floor(Date.now() / 1000);
const bad = (m: string, s: 400 | 404 | 409 = 400) => new HTTPException(s, { message: m });

export async function overview() {
  const apps = await queryRows<any>(db(), sql`select a.id, a.name, a.website, a.state, a.verified, a.gallery, a.category, a.rate_limit, a.created_at,
      a.requested_at, a.reviewed_at, a.review_note, a.description, a.redirect_uris, a.logo_url, a.privacy_url, a.terms_url, a.guidelines_version, a.guidelines_accepted_at,
      u.name owner, u.handle owner_handle,
      (select count(*)::int from oauth_grants g where g.app_id = a.id and g.revoked_at is null) members,
      (select count(*)::int from api_keys k where k.app_id = a.id and k.kind = 'key' and k.revoked_at is null) keys,
      (select count(*)::int from webhooks w where w.app_id = a.id and w.active) webhooks,
      (select coalesce(sum(n), 0)::int from api_usage s where s.app_id = a.id and s.day >= ${new Date(Date.now() - 29 * 86400_000).toISOString().slice(0, 10)}) requests_30d
    from apps a join "user" u on u.id = a.owner_id order by (a.state = 'review') desc, a.requested_at desc nulls last, a.created_at desc`);
  const developers = await queryOne<{ n: number }>(db(), sql`select count(distinct owner_id)::int n from apps`);
  return { apps, developers: developers?.n ?? 0, waiting: apps.filter((a) => a.state === "review").length, default_limit: HOURLY,
    usage: await usage(null, 30, false), open: await usage([""], 30, false) };
}

/** What waits for the administrator, for the badges on Admin's menu: members asking to join, apps asking for review. */
export async function queue() {
  const r = await queryOne<any>(db(), sql`select (select count(*)::int from "user" where role = 'pending' and banned is not true) members,
    (select count(*)::int from apps where state = 'review') apps`);
  return { members: Number(r?.members ?? 0), developers: Number(r?.apps ?? 0) };
}

/** One lever on one app. Approving needs what members will read: a privacy policy, terms of service and the accepted guidelines. */
export async function act(adminId: string, id: string, b: { action?: string; note?: unknown; limit?: unknown; verified?: unknown }) {
  const a = await queryOne<any>(db(), sql`select id, state, privacy_url, terms_url, guidelines_version from apps where id = ${id}`);
  if (!a) throw bad("No such app.", 404);
  const note = String(b.note ?? "").trim().slice(0, 600) || null;
  switch (b.action) {
    case "approve":
      if (!a.privacy_url || !a.terms_url) throw bad("It needs a privacy policy and terms of service before it can be approved.", 409);
      if (!a.guidelines_version) throw bad("The developer hasn't accepted the app guidelines yet; ask them to request review again.", 409);
      await db().execute(sql`update apps set state = 'approved', review_note = ${note}, reviewed_at = ${now()}, reviewed_by = ${adminId} where id = ${id}`); break;
    case "reject":
      if (!note) throw bad("Tell the developer why, so they can fix it.");
      await db().execute(sql`update apps set state = 'rejected', gallery = false, review_note = ${note}, reviewed_at = ${now()}, reviewed_by = ${adminId} where id = ${id}`); break;
    case "suspend":
      if (!note) throw bad("Say why it's suspended; the developer sees it.");
      await db().execute(sql`update apps set state = 'suspended', gallery = false, review_note = ${note}, reviewed_at = ${now()}, reviewed_by = ${adminId} where id = ${id}`); break;
    case "restore":
      if (a.state !== "suspended") throw bad("It isn't suspended.", 409);
      await db().execute(sql`update apps set state = 'development', review_note = ${note}, reviewed_at = ${now()}, reviewed_by = ${adminId} where id = ${id}`); break;
    case "verify":
      await db().execute(sql`update apps set verified = ${Boolean(b.verified)} where id = ${id}`); break;
    case "limit": {
      const n = b.limit === null || b.limit === "" ? null : Number(b.limit);
      if (n !== null && (!Number.isInteger(n) || n < 10 || n > 100_000)) throw bad("A limit between 10 and 100,000 requests an hour, or empty for the default.");
      await db().execute(sql`update apps set rate_limit = ${n} where id = ${id}`); break;
    }
    case "gallery":
      if (a.state !== "approved") throw bad("Only approved apps can be listed.", 409);
      await db().execute(sql`update apps set gallery = not gallery where id = ${id}`); break;
    default: throw bad("Approve, reject, suspend, restore, verify, limit or gallery.");
  }
  return overview();
}

/** The gallery: approved apps whose developers chose to list them. Member counts only from ten up (fewer would point at people). */
export async function gallery() {
  const rows = await queryRows<any>(db(), sql`select a.id, a.name, a.tagline, a.description, a.website, a.logo_url, a.category, a.verified, a.case_study,
      u.name developer, u.handle developer_handle,
      (select count(*)::int from oauth_grants g where g.app_id = a.id and g.revoked_at is null) members
    from apps a join "user" u on u.id = a.owner_id where a.state = 'approved' and a.gallery order by a.verified desc, members desc, a.name`);
  return { apps: rows.map(({ members, developer_handle, ...r }) => ({ ...r, developer_handle, members: members >= 10 ? members : null })) };
}
