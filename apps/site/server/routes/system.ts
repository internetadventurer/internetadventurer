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
import * as places from "../features/places.js";

const GONE = "This journal isn't shared (any more).";

export function systemRoutes() {
  const app = new Hono<Env>();
  const cronOnly = (c: { req: { header: (k: string) => string | undefined } }) => {
    const secret = env("CRON_SECRET");
    if (!secret || !safeEqual(c.req.header("authorization") ?? "", `Bearer ${secret}`)) throw new HTTPException(401, { message: "bad cron secret" });
  };
  // open places enrichment (the operations repository's ops/jobs/places/enrich.py): the venue list out, facts back in; cron secret only
  app.get("/api/v1/system/places/pending", async (c) => {
    cronOnly(c);
    const q = c.req.query("source"), source = q === "nominatim" || q === "mapbox" ? q : "open";
    return c.json(await places.pending(source, Number(c.req.query("limit")) || 5000, Number(c.req.query("max_age_days")) || 180));
  });
  app.post("/api/v1/system/places/facts", async (c) => {
    cronOnly(c);
    const body = await c.req.json().catch(() => null);
    if (!Array.isArray(body?.facts)) return c.json({ detail: "Send {facts: [...]}" }, 400);
    return c.json({ saved: await places.save(body.facts) });
  });
  // the monthly data jobs (Vercel Cron): each starts a Vercel Sandbox and returns; the script reports back to jobs/done
  app.get("/api/v1/vercel/jobs/:job", async (c) => {
    cronOnly(c);
    return c.json(await (await import("../features/jobs.js")).start(c.req.param("job"), {}, c.req.header("x-vercel-oidc-token")));
  });
  app.post("/api/v1/system/jobs/done", async (c) => {
    cronOnly(c);
    const b = await c.req.json().catch(() => ({}));
    if (typeof b.job !== "string" || !Number.isInteger(b.code)) return c.json({ detail: "Send {job, code, tail}." }, 400);
    return c.json(await (await import("../features/jobs.js")).done(b.job, b.code, String(b.tail ?? ""), c.req.header("x-vercel-oidc-token"), b.final !== false));
  });
  // the long reference refresh (api/v1/vercel/reference.ts, up to 300 s, hourly): the world's designated places, then the rest
  app.get("/api/v1/vercel/reference", async (c) => {
    cronOnly(c);
    return c.json(await (await import("../features/reference.js")).longTick(240_000));
  });
  app.get("/api/v1/vercel/cron/schedule", async (c) => {
    cronOnly(c);
    // one deadline for the whole tick (the function stops at 60 s): each step gets what's left, capped at its own
    // budget, and a step with under 5 s left waits for the next tick
    const end = Date.now() + 48_000, left = (cap: number) => Math.min(cap, end - Date.now());
    const skipped = { skipped: "next tick" };
    // crons run on the live production deployment: record it, so sync wakes from older deployments come here
    await import("../sync/queue.js").then((q) => q.markLive()).catch(() => null);
    const woke = await schedule();
    // weekly Firecrawl research (one job per tick, within budget); never fails the scheduler
    const r = left(20_000) > 5_000 ? await research.tick(left(20_000)).catch((e) => ({ ran: [], error: String(e?.message ?? e).slice(0, 200) })) : skipped;
    await security.sweep().catch(() => {});
    // safety plans past their time alert their emergency circle
    const safe = await import("../features/safety.js").then((m) => m.sweep()).catch((e) => ({ error: String(e?.message ?? e).slice(0, 200) }));
    // federation's expired cache entries
    await import("../features/fed/kv.js").then((m) => m.sweepKv()).catch(() => {});
    // backups on schedule, the daily master copy and media archive, and the Foursquare health probe
    const a = left(25_000) > 5_000 ? await archive.tick(left(25_000)).catch((e) => ({ error: String(e?.message ?? e).slice(0, 200) })) : skipped;
    // members' backups to their own buckets that are due, a slice each
    const mine = left(12_000) > 5_000 ? await import("../features/own-backup.js").then((m) => m.tick(left(12_000))).catch((e) => ({ error: String(e?.message ?? e).slice(0, 200) })) : skipped;
    // the place reference: countries, regions and cities from open data, a slice a tick
    const refx = left(20_000) > 6_000 ? await import("../features/reference.js").then((m) => m.tick(left(20_000))).catch((e) => ({ error: String(e?.message ?? e).slice(0, 200) })) : skipped;
    // the developer platform: webhook retries that are due, and old request logs, codes and tokens
    const hooks = left(10_000) > 4_000 ? await import("../features/webhooks.js").then((m) => m.sweep(left(10_000))).catch((e) => ({ error: String(e?.message ?? e).slice(0, 200) })) : skipped;
    await import("../features/extapi.js").then((m) => m.sweep()).catch(() => {});
    await costs.flush().catch(() => {});
    // weekly safe clean-up (logs, counters, expired tokens) and the 30-day backup scrub of deleted accounts
    const clean = left(15_000) > 5_000 ? await import("../features/storage-audit.js").then((m) => m.weekly(left(15_000))).catch(() => null) : skipped;
    // the storage layout move (long-term backups to the backup bucket once it passes its check, the rest to the primary),
    // a slice a tick
    const moved = left(10_000) > 4_000 ? await import("../features/layout.js").then((l) => l.step(left(10_000))).then((x) => ({ status: x.status, moved: x.moved }))
      .catch((e) => ({ error: String(e?.message ?? e).slice(0, 200) })) : skipped;
    // the monthly ops clean-up (stale deployments, backups, caches, CI runs, branches), a slice a tick until done
    const ops = left(15_000) > 5_000 ? await import("../cleanup/index.js").then((x) => x.tick(left(15_000))).then((x) => x && { id: x.id, finished: x.finished })
      .catch((e) => ({ error: String(e?.message ?? e).slice(0, 200) })) : skipped;
    const m = await costs.mode().catch(() => null);
    return c.json({ ...woke, research: r, archive: a, own_backups: mine, reference: refx, safety: safe, mode: m, cleanup: clean, ops_cleanup: ops, storage: moved, webhooks: hooks });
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
