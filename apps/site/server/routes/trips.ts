/** Trips: list, settings, details, edits (rename, hide, merge, share), KML, and the photo library. */
import * as archive from "../features/archive.js";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Tx } from "../db/client.js";
import { publishStats } from "../features/snapshots.js";
import * as trips from "../features/trips.js";
import { download, exportRoute } from "./downloads.js";
import { member } from "./helpers.js";
import { proxyPhoto, setShare, shares, shareToken } from "./shared.js";
import type { Env } from "./types.js";

export function tripRoutes() {
  const app = new Hono<Env>();
  // ------------------------------------------------------------------------------- trips, journals, photos
  const tripOr404 = async (tx: Tx, id: string) => {
    const t = (await trips.cached(tx)).trips.find((x) => x.id === id);
    if (!t) throw new HTTPException(404, { message: "No such trip (it may have changed after an edit or a settings change)." });
    return t;
  };
  // ?view=summary: the homes, the latest trip and the totals, for the home page and the atlas, without every trip (a member
  // with decades of travel has thousands, megabytes of them)
  app.get("/api/v1/trips", (c) => member(c, async (tx, uid) => {
    const data = await trips.cached(tx);
    if (c.req.query("view") === "summary") {
      const latest = data.trips.filter((t: any) => !t.hidden).reduce((a: any, t: any) => (!a || t.start_ts > a.start_ts ? t : a), null);
      return c.json({ homes: data.homes, totals: data.totals, years: data.years, count: data.trips.length,
        latest: latest ? { id: latest.id, name: latest.name, start: latest.start, end: latest.end, start_ts: latest.start_ts, days: latest.days,
          countries: latest.countries, cities: latest.cities } : null });
    }
    const shared = await shares(uid);
    return c.json({ ...data, trips: data.trips.map((t) => ({ ...t, shared: t.id in shared })) });
  }));
  app.post("/api/v1/trips/settings", async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const out = await member(c, async (tx) => {
      await trips.saveSettings(tx, "settings" in body ? body.settings : body);
      return trips.cached(tx);
    });
    await publishStats(c.get("user").id).catch(() => {});
    return c.json(out);
  });
  app.get("/api/v1/trips/:id", (c) => member(c, async (tx, uid) => {
    const t = await tripOr404(tx, c.req.param("id"));
    const tok = await shareToken(uid, t.id);
    return c.json({ trip: t, checkins: await trips.checkinsOf(tx, t), journal: await trips.journal(tx, t), share: tok ? `/j/${tok}` : null });
  }));
  app.post("/api/v1/trips/:id/:action", async (c) => {
    const id = c.req.param("id"), action = c.req.param("action"), uid = c.get("user").id;
    const body = await c.req.json().catch(() => ({}));
    if (action === "share") {
      await member(c, async (tx) => trips.remember(tx, await tripOr404(tx, id)));   // a shared trip keeps its id through reruns
      const tok = await setShare(uid, id, body.shared ?? true);
      return c.json({ share: tok ? `/j/${tok}` : null });
    }
    const out = await member(c, async (tx) => {
      try { await trips.applyEdit(tx, id, action, body, await trips.cached(tx)); }
      catch (e) { if (e instanceof trips.EditError) throw new HTTPException(e.message === "No such trip." ? 404 : 400, { message: e.message }); throw e; }
      return trips.cached(tx);
    });
    await publishStats(uid).catch(() => {});
    return c.json(out);
  });
  app.get(exportRoute("trips", "kml"), (c) => member(c, async (tx) => {
    const id = c.req.query("id") ?? "";
    const data = await trips.cached(tx);
    const name = id ? `trip-${(await tripOr404(tx, id)).start}` : "my-trips";
    return download(c, await trips.kml(tx, data, id || undefined), "application/vnd.google-earth.kml+xml", `${name}.kml`);
  }));

  app.get("/api/v1/photos", (c) => member(c, async (tx) => {
    const { year, trip, all } = c.req.query();
    if (all) return c.json({ photos: await trips.allPhotos(tx) });
    if (trip) return c.json({ photos: await trips.photosFor(tx, { trip: await tripOr404(tx, trip) }) });
    if (year) return c.json({ photos: await trips.photosFor(tx, { year: Number(year) }) });
    const by = new Map<number, number>();
    for (const p of await trips.photoIndex(tx)) by.set(p.year, (by.get(p.year) ?? 0) + 1);
    return c.json({ years: [...by].sort((a, b) => b[0] - a[0]).map(([y, n]) => ({ year: y, photos: n })),
      total: [...by.values()].reduce((a, b) => a + b, 0) });
  }));
  app.get("/api/v1/photos/:id", async (c) => {
    const id = c.req.param("id"), uid = c.get("user").id;
    // the archived original first (it outlives Foursquare's CDN), then Foursquare, then the archive again for thumbnails
    if (!c.req.query("thumb")) { const a = await archive.archived("photo", id, uid); if (a) return a; }
    const p = await member(c, (tx) => trips.photoById(tx, id, c.req.query("c") || undefined));
    if (!p) throw new HTTPException(404);
    try { return await proxyPhoto(c.req.query("thumb") ? p.thumb : p.src); }
    catch (e) { const a = await archive.archived("photo", id, uid); if (a) return a; throw e; }
  });

  return app;
}
