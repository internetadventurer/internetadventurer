/**
 * Plan: themed tours (public pages, progress, ticks, members' own tours), the best time to go for any place, and the
 * planner (agendas, checklists and group trips), with downloads of tours and trips as CSV, KML, JSON or GeoJSON.
 */
import { sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows, withMember } from "../db/client.js";
import * as ex from "../features/exports.js";
import * as gmaps from "../features/gmaps.js";
import * as planner from "../features/planner.js";
import * as seasons from "../features/seasons.js";
import * as tours from "../features/tours.js";
import { download, exportRoute, fmtOf } from "./downloads.js";
import { cdn, homeOf, member } from "./helpers.js";
import type { Env } from "./types.js";

const body = (c: any) => c.req.json().catch(() => ({}));
const FMTS = "csv|kml|json|geojson|gpx";
const fileOf = (s: string) => s.replace(/[^\w\- ]+/g, "").trim().replace(/ +/g, "_").slice(0, 80) || "export";
const place = (p: { name: string; lat: number; lng: number }, extra: Record<string, any>) => ({ Name: p.name, Latitude: p.lat, Longitude: p.lng, ...extra,
  "Google Maps": gmaps.mapsUrl(p.name, p.lat, p.lng, null) });
const send = (c: Context<Env>, rows: Record<string, any>[], title: string) => {
  const [b, type] = ex.renderPlaces(rows, fmtOf(c), title);
  return download(c, b, type, `${fileOf(title)}.${fmtOf(c)}`);
};

export function planRoutes() {
  const app = new Hono<Env>();
  const uid = (c: any) => c.get("user").id as string;
  const tourOr404 = async (id: string, viewer: string | null) => {
    const t = await tours.resolve(id, viewer);
    if (!t) throw new HTTPException(404, { message: "No such tour (or it isn't published)." });
    return t;
  };

  // --------------------------------------------------------------------------------------------- public pages
  app.get("/api/v1/public/tours", async (c) => { cdn(c, 300); return c.json(await tours.list()); });
  app.get("/api/v1/public/tours/:id", async (c) => {
    const viewer = c.get("maybeUser")?.id ?? null;
    const t = await tourOr404(c.req.param("id"), viewer);
    if (t.def || t.row?.is_public) cdn(c, 300); else c.header("Cache-Control", "private, no-store");
    const stops = await tours.stopsOf(t);
    return c.json({ tour: tours.meta(t, stops.length), stops: stops.map(({ points: _p, ...s }) => s), season: await tours.season(stops) });
  });
  app.get("/api/v1/public/place/:slug/season", async (c) => {
    cdn(c, 600);
    const s = c.req.param("slug"), tail = s.match(/-(q\d+)$/i)?.[1]?.toUpperCase();
    const p = await queryOne<any>(db(), sql`select id, kind, name, cc from places where slug = ${s} or id = ${s} or id = ${tail ?? ""} order by (slug = ${s}) desc limit 1`);
    if (!p) throw new HTTPException(404, { message: "We don't have a page for that place yet." });
    return c.json(await seasons.forPlace(p));
  });
  // a tour's stops as a file (anyone can download a tour they can see)
  app.get(exportRoute("tours", FMTS), async (c) => {
    const t = await tourOr404(c.req.query("id") ?? "", c.get("maybeUser")?.id ?? null);
    const stops = await tours.stopsOf(t), m = tours.meta(t, stops.length);
    return send(c, stops.map((s, i) => place(s, { Stop: m.ordered ? i + 1 : "", Country: s.cc ?? "", State: s.state ?? "", Source: m.source, Link: s.link ?? "" })), m.title);
  });

  // ------------------------------------------------------------------------------------------- tour progress
  app.get("/api/v1/tours/mine", (c) => member(c, async (tx, u) => c.json(await tours.mine(tx, u, await homeOf(tx)))));
  app.get("/api/v1/tours/:id/progress", async (c) => {
    const t = await tourOr404(c.req.param("id"), uid(c));
    const stops = await tours.stopsOf(t);
    return member(c, async (tx) => c.json(await tours.progress(tx, t, stops, await homeOf(tx))));
  });
  app.post("/api/v1/tours/:id/start", async (c) => {
    const t = await tourOr404(c.req.param("id"), uid(c));
    return member(c, async (tx) => c.json(await tours.start(tx, t.id)));
  });
  app.delete("/api/v1/tours/:id/start", (c) => member(c, async (tx) => c.json(await tours.leave(tx, c.req.param("id")))));
  app.put("/api/v1/tours/:id/ticks/:stop", async (c) => {
    const t = await tourOr404(c.req.param("id"), uid(c));
    if (!(await tours.stopsOf(t)).some((s) => s.id === c.req.param("stop"))) throw new HTTPException(404, { message: "That stop isn't on this tour." });
    return member(c, async (tx) => c.json(await tours.tick(tx, t.id, c.req.param("stop"), true)));
  });
  app.delete("/api/v1/tours/:id/ticks/:stop", (c) => member(c, async (tx) => c.json(await tours.tick(tx, c.req.param("id"), c.req.param("stop"), false))));

  // ------------------------------------------------------------------------------------------- members' tours
  app.post("/api/v1/tours", async (c) => c.json(await tours.create(uid(c), await body(c)), 201));
  app.post("/api/v1/tours/:id/fork", async (c) => c.json(await tours.fork(uid(c), c.req.param("id")), 201));
  app.patch("/api/v1/tours/:id", async (c) => c.json(await tours.update(uid(c), c.req.param("id"), await body(c))));
  app.delete("/api/v1/tours/:id", async (c) => c.json(await tours.remove(uid(c), c.req.param("id"))));
  app.put("/api/v1/tours/:id/stops", async (c) => c.json(await tours.setStops(uid(c), c.req.param("id"), (await body(c)).stops)));
  app.post("/api/v1/tours/:id/stops", async (c) => c.json(await tours.addStop(uid(c), c.req.param("id"), await body(c)), 201));
  app.delete("/api/v1/tours/:id/stops/:stop", async (c) => c.json(await tours.removeStop(uid(c), c.req.param("id"), c.req.param("stop"))));

  // ------------------------------------------------------------------------------- places to add to a plan
  // landmarks from the collections, the place reference and your own places, each with coordinates
  app.get("/api/v1/plan/places", async (c) => {
    const q = String(c.req.query("q") ?? "").trim().slice(0, 80);
    if (q.length < 2) return c.json({ places: [] });
    const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    const landmarks = await queryRows<any>(db(), sql`select name, lat, lng, cc, collection kind, id from sites where name ilike ${like}
      order by (name ilike ${q}) desc, length(name) limit 8`);
    const ref = await queryRows<any>(db(), sql`select name, lat, lng, cc, kind, id, slug from places where name ilike ${like} and lat is not null
      order by (name ilike ${q}) desc, population desc nulls last limit 8`);
    const mine = await withMember(uid(c), (tx) => queryRows<any>(tx, sql`select name, lat, lng, cc, 'yours' kind, id, city from venues
      where name ilike ${like} and lat is not null order by (name ilike ${q}) desc, length(name) limit 8`));
    return c.json({ places: [
      ...ref.map((r) => ({ name: r.name, lat: r.lat, lng: r.lng, cc: r.cc, what: r.kind, ref: `place:${r.id}`, slug: r.slug })),
      ...landmarks.map((r) => ({ name: r.name, lat: r.lat, lng: r.lng, cc: r.cc, what: "landmark", ref: `site:${r.kind}:${r.id}` })),
      ...mine.map((r) => ({ name: r.name, lat: r.lat, lng: r.lng, cc: r.cc, what: r.city ? `your place in ${r.city}` : "your place", ref: `fsq:${r.id}` })),
    ] });
  });

  // ------------------------------------------------------------------------------------------------- planner
  app.get("/api/v1/plans", async (c) => c.json(await planner.list(uid(c))));
  app.post("/api/v1/plans", async (c) => c.json(await planner.create(uid(c), await body(c)), 201));
  app.get("/api/v1/plans/:id", async (c) => c.json(await planner.get(uid(c), c.req.param("id"))));
  app.patch("/api/v1/plans/:id", async (c) => c.json(await planner.update(uid(c), c.req.param("id"), await body(c))));
  app.delete("/api/v1/plans/:id", async (c) => c.json(await planner.remove(uid(c), c.req.param("id"))));
  app.post("/api/v1/plans/:id/items", async (c) => c.json(await planner.addItem(uid(c), c.req.param("id"), await body(c)), 201));
  app.patch("/api/v1/plans/:id/items/:item", async (c) => c.json(await planner.editItem(uid(c), c.req.param("id"), c.req.param("item"), await body(c))));
  app.delete("/api/v1/plans/:id/items/:item", async (c) => c.json(await planner.removeItem(uid(c), c.req.param("id"), c.req.param("item"))));
  app.post("/api/v1/plans/:id/items/:item/vote", async (c) => c.json(await planner.vote(uid(c), c.req.param("id"), c.req.param("item"))));
  app.post("/api/v1/plans/:id/days/:day/order", async (c) => c.json(await planner.orderDay(uid(c), c.req.param("id"), Number(c.req.param("day")))));
  app.post("/api/v1/plans/:id/checks", async (c) => c.json(await planner.addCheck(uid(c), c.req.param("id"), await body(c)), 201));
  app.patch("/api/v1/plans/:id/checks/:check", async (c) => c.json(await planner.editCheck(uid(c), c.req.param("id"), c.req.param("check"), await body(c))));
  app.delete("/api/v1/plans/:id/checks/:check", async (c) => c.json(await planner.removeCheck(uid(c), c.req.param("id"), c.req.param("check"))));
  app.get("/api/v1/plans/:id/share", async (c) => c.json(await planner.shareOptions(uid(c), c.req.param("id"))));
  app.post("/api/v1/plans/:id/members", async (c) => c.json(await planner.share(uid(c), c.req.param("id"), await body(c))));
  app.delete("/api/v1/plans/:id/members/:member", async (c) => c.json(await planner.unshare(uid(c), c.req.param("id"), c.req.param("member"))));
  app.get(exportRoute("plans", FMTS), async (c) => {
    const { title, rows } = await planner.exportRows(uid(c), c.req.query("id") ?? "");
    return send(c, rows.map((r) => place(r, r.extra)), title);
  });
  return app;
}
