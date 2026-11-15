/** The scheduler (Vercel Cron) and shared trip journals (unlisted links). */
import * as security from "../features/security.js";
import * as archive from "../features/archive.js";
import * as costs from "../features/costs.js";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { safeEqual } from "../auth.js";
import { withMember } from "../db/client.js";
import { env } from "../env.js";
import * as research from "../features/research.js";
import * as trips from "../features/trips.js";
import { schedule } from "../sync/worker.js";
import { getUser } from "./helpers.js";
import { proxyPhoto, sharedTrip } from "./shared.js";
import type { Env } from "./types.js";

const GONE = "This journal isn't shared (any more).";

export function systemRoutes() {
  const app = new Hono<Env>();
  app.get("/api/v1/vercel/cron/schedule", async (c) => {
    const secret = env("CRON_SECRET");
    if (!secret || !safeEqual(c.req.header("authorization") ?? "", `Bearer ${secret}`)) throw new HTTPException(401, { message: "bad cron secret" });
    const woke = await schedule();
    // weekly Firecrawl research (one job per tick, within budget); never fails the scheduler
    const r = await research.tick(20_000).catch((e) => ({ ran: [], error: String(e?.message ?? e).slice(0, 200) }));
    await security.sweep().catch(() => {});
    // backups on schedule, the daily master copy and media archive, and the Foursquare health probe
    const a = await archive.tick(25_000).catch((e) => ({ error: String(e?.message ?? e).slice(0, 200) }));
    await costs.flush().catch(() => {});
    const m = await costs.mode().catch(() => null);
    return c.json({ ...woke, research: r, archive: a, mode: m });
  });

  /** The shared trip behind a token, read as its owner (row-level security). */
  const sharedTripOf = async (token: string) => {
    const hit = await sharedTrip(token);
    if (!hit) throw new HTTPException(404, { message: GONE });
    return hit;
  };
  app.get("/api/v1/public/journals/:token", async (c) => {
    const hit = await sharedTripOf(c.req.param("token"));
    const [u, journal] = await Promise.all([getUser(hit.uid), withMember(hit.uid, async (tx) => {
      const t = (await trips.cached(tx)).trips.find((x) => x.id === hit.tripId);
      if (!t) throw new HTTPException(404, { message: GONE });
      return trips.journal(tx, t, true);
    })]);
    return c.json({ author: { name: (u?.name ?? "").split(" ")[0], photo: u?.image ?? null, handle: u?.isPublic ? u.handle : null }, journal });
  });
  app.get("/api/v1/public/journals/:token/photos/:photo", async (c) => {
    const hit = await sharedTripOf(c.req.param("token"));
    const p = await withMember(hit.uid, async (tx) => {
      const t = (await trips.cached(tx)).trips.find((x) => x.id === hit.tripId);
      if (!t) return null;
      const ids = new Set((await trips.checkinsOf(tx, t)).map((k) => k.id));
      return (await trips.photoIndex(tx)).find((x) => x.id === c.req.param("photo") && ids.has(x.checkin_id)) ?? null;
    });
    if (!p) throw new HTTPException(404);
    return proxyPhoto(c.req.query("thumb") ? p.thumb : p.src);
  });
  return app;
}
