/**
 * Foursquare/Swarm integration endpoints, both registered with the Foursquare app:
 *  - callback: the OAuth redirect URI; Better Auth's generic-OAuth callback does the sign-in.
 *  - webhook: the real-time push URL. Foursquare POSTs each new checkin as form fields
 *    `checkin` (JSON), `user` (JSON) and `secret` (the app's webhook secret, FOURSQUARE_WEBHOOK_SECRET). We store it for the member right
 *    away and wake their sync to fill in the rest (venue details, areas, lists).
 */
import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { APPROVED, PROVIDER, auth, safeEqual, signInContext } from "../auth.js";
import { db, withMember } from "../db/client.js";
import { kvDel, kvGet, kvSet, nowInt } from "../db/kv.js";
import { user } from "../db/schema.js";
import { env, OAUTH_CALLBACK_PATH, WEBHOOK_PATH } from "../env.js";
import { wake } from "../sync/queue.js";
import { indexPeople, indexStickers, storeCheckin } from "../sync/venues.js";

/** Debounce: a burst of checkins shares one sync pass a minute later. */
const WAKE_DELAY = 60;

const parse = (v: unknown): any => {
  try { return typeof v === "string" ? JSON.parse(v) : null; } catch { return null; }
};

export function swarmRoutes() {
  const app = new Hono();

  // Better Auth reports any failed code exchange as error=invalid_code. When Foursquare refused the token outright
  // (access_denied: the app isn't open to this account yet), say so instead of suggesting a retry would help.
  app.get(OAUTH_CALLBACK_PATH, async (c) => {
    const url = new URL(c.req.url);
    url.pathname = `/api/authentication/callback/${PROVIDER}`;
    const store: { refused?: string } = {};
    const res = await signInContext.run(store, () => auth.handler(new Request(url, c.req.raw)));
    const to = res.headers.get("location");
    if (store.refused && to?.includes("error=invalid_code")) {
      const h = new Headers(res.headers);
      h.set("location", to.replace("error=invalid_code", "error=foursquare_access_denied"));
      return new Response(res.body, { status: res.status, headers: h });
    }
    return res;
  });

  app.post(WEBHOOK_PATH, async (c) => {
    const want = env("FOURSQUARE_WEBHOOK_SECRET");
    const form = await c.req.parseBody();
    if (!want || !safeEqual(String(form.secret ?? ""), want)) return c.text("bad webhook secret", 401);
    const checkin = parse(form.checkin), pusher = parse(form.user);
    const fsqId = String(pusher?.id ?? checkin?.user?.id ?? "");
    if (!checkin?.id || !fsqId) return c.text("bad payload", 400);
    // Unknown or not-yet-approved members: acknowledge so Foursquare doesn't retry; their sync picks it up later.
    const [m] = await db().select({ id: user.id }).from(user)
      .where(and(eq(user.fsqId, fsqId), APPROVED)).limit(1);
    if (!m) return c.body(null, 200);
    await withMember(m.id, async (tx) => {
      await storeCheckin(tx, checkin);
      await indexPeople(tx, sql`k.id = ${checkin.id}`);
      await indexStickers(tx, sql`k.id = ${checkin.id}`);
      await kvDel(tx, "snap_overview");   // the next sync pass (woken below) re-snapshots the headline
      await kvSet(tx, "data_version", ((await kvGet<number>(tx, "data_version", 0)) ?? 0) + 1);   // views revalidate
      await kvSet(tx, "last_push", { at: nowInt(), checkin: String(checkin.id) });
    });
    await wake(m.id, WAKE_DELAY);
    return c.body(null, 200);
  });

  return app;
}
