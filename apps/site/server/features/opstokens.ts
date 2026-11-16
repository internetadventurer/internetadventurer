/**
 * Ops tokens: how the `ia` command line talks to the live admin API.
 *
 * Like a valet key, an ops token opens only the admin API (/api/v1/admin/*), never a member's session or the sign-in
 * flow. An administrator creates one in Admin › Operations (shown once, then only its SHA-256 hash is kept) and
 * `ia login` puts it in the macOS keychain. Every call is made as that administrator; revoking the token or the
 * administrator's role stops it at once.
 *
 * `ia --direct` runs the same routes in-process against DATABASE_URL (for when the app itself is down): it registers a
 * one-time secret here that only code in that process can know.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { user } from "../db/schema.js";
import { nowInt } from "../db/kv.js";
import { stateGet, stateSet } from "./settings.js";
import type { Member } from "../auth.js";

type Token = { id: string; name: string; hash: string; user_id: string; created: number; last_used: number | null };
const KEY = "ops_tokens";
const hash = (t: string) => createHash("sha256").update(t).digest("hex");
const list = () => stateGet<Token[]>(KEY, []);

export async function create(u: Pick<Member, "id">, name: string) {
  const token = `ia_${randomBytes(32).toString("base64url")}`;
  const t: Token = { id: randomBytes(6).toString("hex"), name: name.slice(0, 60) || "ia CLI", hash: hash(token), user_id: u.id, created: nowInt(), last_used: null };
  await stateSet(KEY, [...(await list()), t]);
  return { token, ...view(t) };
}
const view = ({ hash: _h, ...t }: Token) => t;
export const all = async () => (await list()).map(view);
export async function revoke(id: string) { const ts = await list(); await stateSet(KEY, ts.filter((t) => t.id !== id)); return ts.length !== (await list()).length; }

let direct: { uid: string; secret: string } | null = null;
/** `ia --direct`: let this process act as an administrator with a secret only it knows. */
export function allowDirect(uid: string) { direct = { uid, secret: randomBytes(24).toString("base64url") }; return direct.secret; }

/** The administrator behind a bearer token, or null. */
export async function member(bearer: string | undefined): Promise<Member | null> {
  const t = bearer?.match(/^Bearer (ia_[A-Za-z0-9_-]{20,})$/)?.[1] ?? bearer?.match(/^Bearer (direct_[A-Za-z0-9_-]{20,})$/)?.[1];
  if (!t) return null;
  let uid: string | null = null;
  if (t.startsWith("direct_")) {
    const a = Buffer.from(t.slice(7)), b = Buffer.from(direct?.secret ?? "");
    if (direct && a.length === b.length && timingSafeEqual(a, b)) uid = direct.uid;
  } else {
    const ts = await list(), h = hash(t), hit = ts.find((x) => x.hash === h);
    if (hit) {
      uid = hit.user_id;
      if (!hit.last_used || nowInt() - hit.last_used > 3600) await stateSet(KEY, ts.map((x) => (x.id === hit.id ? { ...x, last_used: nowInt() } : x)));
    }
  }
  if (!uid) return null;
  const u = (await db().select().from(user).where(eq(user.id, uid)).limit(1))[0] as Member | undefined;
  return u && u.role === "admin" && !u.banned ? u : null;
}
