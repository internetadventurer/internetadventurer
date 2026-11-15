/** Journal share links (unlisted) and the photo proxy. */
import { APPROVED } from "../auth.js";
import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { db } from "../db/client.js";
import { journalShares, user } from "../db/schema.js";

export async function shareToken(uid: string, tripId: string): Promise<string | null> {
  const [r] = await db().select({ t: journalShares.token }).from(journalShares)
    .where(and(eq(journalShares.userId, uid), eq(journalShares.tripId, tripId))).limit(1);
  return r?.t ?? null;
}

export async function setShare(uid: string, tripId: string, shared: boolean): Promise<string | null> {
  if (!shared) {
    await db().delete(journalShares).where(and(eq(journalShares.userId, uid), eq(journalShares.tripId, tripId)));
    return null;
  }
  const tok = (await shareToken(uid, tripId)) ?? randomBytes(16).toString("base64url");
  await db().insert(journalShares).values({ token: tok, userId: uid, tripId, createdAt: Math.floor(Date.now() / 1000) }).onConflictDoNothing();
  return tok;
}

/** (owner id, trip id) for a share link, if its owner is an approved member. */
export async function sharedTrip(token: string): Promise<{ uid: string; tripId: string } | null> {
  const [r] = await db().select({ uid: journalShares.userId, tripId: journalShares.tripId }).from(journalShares)
    .innerJoin(user, eq(user.id, journalShares.userId)).where(and(eq(journalShares.token, token), APPROVED)).limit(1);
  return r ?? null;
}

export async function shares(uid: string): Promise<Record<string, string>> {
  const rs = await db().select({ tripId: journalShares.tripId, token: journalShares.token }).from(journalShares).where(eq(journalShares.userId, uid));
  return Object.fromEntries(rs.map((r) => [r.tripId, r.token]));
}

const PHOTO_HOSTS = new Set(["fastly.4sqi.net", "igx.4sqi.net", "irs0.4sqi.net", "irs1.4sqi.net", "irs2.4sqi.net", "irs3.4sqi.net"]);

/** Stream one of the member's own Foursquare photos through us (no copy is kept), for in-browser ZIPs. */
export async function proxyPhoto(url: string): Promise<Response> {
  if (!PHOTO_HOSTS.has(new URL(url).hostname)) throw new HTTPException(400, { message: "Not a Foursquare photo." });
  const r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(30_000) });
  if (r.status !== 200) throw new HTTPException(r.status >= 500 ? 502 : 404, { message: "Photo unavailable from Foursquare." });
  return new Response(r.body, { headers: { "Content-Type": r.headers.get("content-type") ?? "image/jpeg",
    "Cache-Control": "private, max-age=86400" } });
}
