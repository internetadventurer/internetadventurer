/**
 * The location layer in the main API: trackers send points here (token auth, no session), and members manage their
 * devices and privacy zones. History, heatmaps, exports and compaction live in the points function
 * (routes/points-history.ts), which carries DuckDB.
 */
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import * as imports from "../features/imports.js";
import * as visits from "../features/visits.js";
import * as photos from "../features/photos.js";
import * as points from "../features/points.js";
import type { Env } from "./types.js";

const isKind = (k: string): k is points.Kind => (points.KINDS as readonly string[]).includes(k);

export function pointRoutes() {
  const app = new Hono<Env>();

  // ---------------------------------------------------------------------------------------- trackers (token)
  const ingest = async (c: any) => {
    const kind = c.req.param("kind");
    if (!isKind(kind)) throw new HTTPException(404, { message: `Unknown tracker "${kind}". Use one of: ${points.KINDS.join(", ")}.` });
    const q = c.req.query() as Record<string, string>;
    const d = await points.deviceFor(points.tokenOf((k) => c.req.header(k), q));
    if (!d) return c.json({ detail: "Unknown or revoked device token. Add the device again from Account › Devices." }, 401);
    let b: any = null;
    if (c.req.method === "POST") {
      const type = c.req.header("content-type") ?? "";
      b = type.includes("json") ? await c.req.json().catch(() => null)
        : type.includes("form") ? Object.fromEntries((await c.req.formData().catch(() => new FormData())).entries()) : null;
    }
    const ps = points.parse(kind, q, b);
    const r = await points.ingest(d.user_id, kind, d.id, ps);
    c.header("X-IA-Points", `${r.added} added, ${r.flagged} flagged`);
    return c.json(points.reply(kind));
  };
  app.post("/api/v1/ingest/:kind", ingest);
  app.get("/api/v1/ingest/:kind", ingest);   // GPSLogger and Traccar can send by GET

  // ------------------------------------------------------------------------------------------- file imports
  const body = (c: any) => c.req.json().catch(() => ({}));
  app.get("/api/v1/imports", async (c) => c.json({ imports: await imports.list(c.get("user").id), kinds: imports.IMPORT_KINDS }));
  app.post("/api/v1/imports", async (c) => c.json(await imports.start(c.get("user").id, await body(c)), 201));
  app.post("/api/v1/imports/:id/batch", async (c) => { const b = await body(c); return c.json(await imports.batch(c.get("user").id, c.req.param("id"), Number(b.seq), b.points)); });
  app.post("/api/v1/imports/:id/done", async (c) => c.json(await imports.finish(c.get("user").id, c.req.param("id"))));
  app.delete("/api/v1/imports/:id", async (c) => c.json(await imports.remove(c.get("user").id, c.req.param("id"))));

  // ------------------------------------------------------------------------------------------- visits, timeline
  const span = (c: any) => {
    const now = Math.floor(Date.now() / 1000), from = Number(c.req.query("from") ?? now - 7 * 86400), to = Number(c.req.query("to") ?? now);
    if (!Number.isFinite(from) || !Number.isFinite(to) || to < from || to - from > 400 * 86400) throw new HTTPException(400, { message: "from and to are seconds, at most 400 days apart." });
    return { from, to };
  };
  app.get("/api/v1/visits", async (c) => { const { from, to } = span(c); return c.json({ visits: await visits.list(c.get("user").id, from, to) }); });
  app.post("/api/v1/visits", async (c) => c.json(await visits.add(c.get("user").id, await body(c)), 201));
  app.patch("/api/v1/visits/:id", async (c) => c.json(await visits.correct(c.get("user").id, c.req.param("id"), await body(c))));
  app.delete("/api/v1/visits/:id", async (c) => c.json(await visits.remove(c.get("user").id, c.req.param("id"))));
  // linked photo libraries
  app.get("/api/v1/photo-libraries", async (c) => c.json({ sources: await photos.sources(c.get("user").id), kinds: photos.PHOTO_KINDS }));
  app.post("/api/v1/photo-libraries", async (c) => c.json(await photos.connect(c.get("user").id, await body(c)), 201));
  app.post("/api/v1/photo-libraries/:id/sync", async (c) => c.json(await photos.sync(c.get("user").id, c.req.param("id"), 40_000)));
  app.delete("/api/v1/photo-libraries/:id", async (c) => c.json(await photos.disconnect(c.get("user").id, c.req.param("id"))));
  app.get("/api/v1/photo-libraries/photos", async (c) => { const { from, to } = span(c); return c.json({ photos: await photos.list(c.get("user").id, from, to) }); });
  app.post("/api/v1/photo-libraries/uploads", async (c) => c.json(await photos.addUploads(c.get("user").id, (await body(c)).items), 201));
  app.put("/api/v1/photo-libraries/uploads/:remote/thumb", async (c) => {
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    return c.json(await photos.putThumb(c.get("user").id, c.req.param("remote"), bytes, (c.req.header("content-type") ?? "").split(";")[0].trim()));
  });
  app.get("/api/v1/photo-libraries/memories", async (c) => c.json(await photos.memories(c.get("user").id)));
  app.get("/api/v1/photo-libraries/near", async (c) => c.json({ photos: await photos.near(c.get("user").id, Number(c.req.query("lat")), Number(c.req.query("lng")), Number(c.req.query("radius") ?? 500)) }));
  app.get("/api/v1/photo-libraries/search", async (c) => c.json(await photos.search(c.get("user").id, String(c.req.query("q") ?? ""))));
  app.get("/api/v1/photo-libraries/thumb/:source/:remote", async (c) => {
    const r = await photos.thumb(c.get("user").id, c.req.param("source"), decodeURIComponent(c.req.param("remote")));
    if (!r) return c.json({ detail: "No thumbnail." }, 404);
    return new Response(r.body, { headers: { "Content-Type": r.headers.get("content-type") ?? "image/jpeg", "Cache-Control": "private, max-age=86400" } });
  });
  app.get("/api/v1/ask", async (c) => c.json(await (await import("../features/ask.js")).ask(c.get("user").id, String(c.req.query("q") ?? ""))));
  app.get("/api/v1/timeline", async (c) => c.json(await visits.month(c.get("user").id, String(c.req.query("month") ?? ""))));

  // ----------------------------------------------------------------------------------------- devices (member)
  app.get("/api/v1/devices", async (c) => c.json({ devices: await points.listDevices(c.get("user").id), kinds: points.KINDS }));
  app.post("/api/v1/devices", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    if (!isKind(b.kind)) throw new HTTPException(400, { message: `Choose a tracker: ${points.KINDS.join(", ")}.` });
    return c.json(await points.addDevice(c.get("user").id, String(b.name ?? ""), b.kind), 201);
  });
  app.delete("/api/v1/devices/:id", async (c) => {
    const r = await points.revokeDevice(c.get("user").id, c.req.param("id"));
    if (!r.length) throw new HTTPException(404, { message: "No such device (or it's already revoked)." });
    return c.json({ revoked: true });
  });

  // ------------------------------------------------------------------------------------ privacy zones (member)
  app.get("/api/v1/privacy-zones", async (c) => c.json({ zones: await points.listZones(c.get("user").id), default_radius_m: 500 }));
  app.post("/api/v1/privacy-zones", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    const lat = Number(b.lat), lng = Number(b.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)
      throw new HTTPException(400, { message: "A privacy zone needs a valid latitude and longitude." });
    return c.json(await points.addZone(c.get("user").id, { name: String(b.name ?? ""), lat, lng, radius_m: b.radius_m == null ? undefined : Number(b.radius_m) }), 201);
  });
  app.delete("/api/v1/privacy-zones/:id", async (c) => { await points.removeZone(c.get("user").id, c.req.param("id")); return c.json({ removed: true }); });

  // the last days (not yet compacted), with zones applied: the live map's tail
  app.get("/api/v1/points/recent", async (c) => {
    const uid = c.get("user").id, now = Math.floor(Date.now() / 1000);
    const from = Number(c.req.query("from") ?? now - 86400), to = Number(c.req.query("to") ?? now);
    const ps = points.hide(await points.recent(uid, from, to), await points.listZones(uid));
    return c.json({ points: ps.filter((p) => !p.flag).map(({ t, lat, lng, acc, speed }) => ({ t: Number(t), lat, lng, acc, speed })) });
  });
  return app;
}
