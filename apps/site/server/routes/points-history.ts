/**
 * Routes served by the points function (api/v1/points.ts) only: history across Parquet months and the recent table,
 * the heatmap, daily summary, fog-of-war cells, countries and cities from points, GPX and GeoJSON exports, and the
 * compaction cron. Privacy zones apply to everything here.
 */
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { safeEqual } from "../auth.js";
import { env } from "../env.js";
import * as hist from "../features/points-history.js";
import type { Env } from "./types.js";

const range = (c: any) => {
  const now = Math.floor(Date.now() / 1000);
  const from = Number(c.req.query("from") ?? now - 7 * 86400), to = Number(c.req.query("to") ?? now);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) throw new HTTPException(400, { message: "from and to are seconds since 1970, with from before to." });
  if (to - from > 366 * 86400 * 30) throw new HTTPException(400, { message: "Ask for at most 30 years at a time." });
  return { from, to };
};
const gpxEscape = (s: string) => s.replace(/[<>&"]/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[ch]!);

export function pointHistoryRoutes() {
  const app = new Hono<Env>();
  app.get("/api/v1/points/history", async (c) => {
    const { from, to } = range(c);
    const every = Number(c.req.query("every") ?? 0) || (to - from > 31 * 86400 ? 300 : to - from > 2 * 86400 ? 60 : 0);
    return c.json({ from, to, every, points: await hist.history(c.get("user").id, from, to, { every }) });
  });
  app.get("/api/v1/points/heat", async (c) => {
    const { from, to } = range(c);
    return c.json({ cells: await hist.history(c.get("user").id, from, to, { agg: "heat", limit: 20_000 }) });
  });
  // fog of war: every ~1 km cell you've been in (precision 3: ~100 m), privacy zones left out
  app.get("/api/v1/points/cells", async (c) => {
    const { from, to } = range(c);
    const p = Number(c.req.query("p") ?? 2);
    return c.json({ precision: p === 3 ? 3 : 2, cells: await hist.history(c.get("user").id, from, to, { agg: "cells", precision: p === 3 ? 3 : 2, limit: 100_000 }) });
  });
  // countries, regions and cities visited, from points alone
  app.get("/api/v1/points/places", async (c) => {
    const { from, to } = range(c);
    return c.json(await (await import("../features/where-visited.js")).visited(c.get("user").id, from, to));
  });
  // find visits (stays) in a range of your points; corrections and visits you added are kept
  app.post("/api/v1/points/visits", async (c) => {
    const { from, to } = range(c);
    const uid = c.get("user").id;
    const ps = await hist.history(uid, from, to, { zones: false, limit: 200_000 });
    const visits = await import("../features/visits.js");
    return c.json(await visits.rebuild(uid, from, to, ps as any[]));
  });
  app.get("/api/v1/points/days", async (c) => {
    const { from, to } = range(c);
    return c.json({ days: await hist.history(c.get("user").id, from, to, { agg: "days" }) });
  });
  app.get("/api/v1/points/:file{export\\.[a-z]+}", async (c) => {
    const fmt = c.req.param("file").slice("export.".length);
    if (fmt !== "gpx" && fmt !== "geojson") throw new HTTPException(404, { message: "Export as .gpx or .geojson." });
    const { from, to } = range(c);
    const ps = await hist.history(c.get("user").id, from, to, { limit: 200_000 }) as any[];
    const name = `internetadventurer-points-${new Date(from * 1000).toISOString().slice(0, 10)}-${new Date(to * 1000).toISOString().slice(0, 10)}`;
    c.header("Content-Disposition", `attachment; filename="${name}.${fmt}"`);
    if (fmt === "geojson") {
      c.header("Content-Type", "application/geo+json");
      return c.body(JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: { times: ps.map((p) => new Date(p.t * 1000).toISOString()) },
        geometry: { type: "LineString", coordinates: ps.map((p) => p.alt == null ? [p.lng, p.lat] : [p.lng, p.lat, p.alt]) } }] }));
    }
    c.header("Content-Type", "application/gpx+xml");
    const pts = ps.map((p) => `<trkpt lat="${p.lat}" lon="${p.lng}">${p.alt == null ? "" : `<ele>${p.alt}</ele>`}<time>${new Date(p.t * 1000).toISOString()}</time></trkpt>`).join("");
    return c.body(`<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Internet Adventurer" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${gpxEscape(name)}</name><trkseg>${pts}</trkseg></trk></gpx>`);
  });
  // Vercel Cron: compact points older than a few days into monthly Parquet files
  app.get("/api/v1/points/compact", async (c) => {
    const secret = env("CRON_SECRET");
    if (!secret || !safeEqual(c.req.header("authorization") ?? "", `Bearer ${secret}`)) throw new HTTPException(401, { message: "bad cron secret" });
    return c.json(await hist.compactAll(240_000));
  });
  return app;
}
