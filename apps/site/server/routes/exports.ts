/**
 * Rich exports for every view: /collections, /journeys, /story, /community (public) and /trips, each as CSV, KML, JSON
 * or GeoJSON, with a Google Maps link per place (the exact place when resolved, else a search near it).
 */
import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { communityCached } from "../features/cache.js";
import * as collections from "../features/collections.js";
import * as ex from "../features/exports.js";
import * as gmaps from "../features/gmaps.js";
import * as story from "../features/story.js";
import * as tastes from "../features/tastes.js";
import * as trips from "../features/trips.js";
import { countryName } from "../geo/taxonomy.js";
import { kvGet } from "../db/kv.js";
import { db } from "../db/client.js";
import { sql } from "drizzle-orm";
import { download, exportRoute, fmtOf } from "./downloads.js";
import { member, regionsFor, visitsFor } from "./helpers.js";
import type { Env } from "./types.js";

const FMTS = "csv|kml|json|geojson";
const fileOf = (s: string) => s.replace(/[^\w\- ]+/g, "").trim().replace(/ +/g, "_").slice(0, 80) || "export";
/** Name, coordinates and links first; then whatever else describes the place. */
const placeRow = (p: { name: string; lat: number; lng: number; venue_id?: string | null; place_id?: string | null }, extra: Record<string, any>) => ({
  Name: p.name, Latitude: p.lat, Longitude: p.lng, ...extra,
  Foursquare: p.venue_id ? `https://app.foursquare.com/v/${p.venue_id}` : "",
  "Google Maps": gmaps.mapsUrl(p.name, p.lat, p.lng, p.place_id), "Google Earth": `https://earth.google.com/web/search/${encodeURIComponent(`${p.name}`)}/@${p.lat},${p.lng},0a,2000d,35y,0h,0t,0r`,
  fsq_id: p.venue_id ?? "" });
async function send(c: Context<Env>, rows: Record<string, any>[], title: string) {
  const ids = await gmaps.knownIds(rows.map((r) => r.fsq_id).filter(Boolean));
  const out = rows.map((r) => (ids.get(r.fsq_id) ? { ...r, "Google Maps": gmaps.mapsUrl(r.Name, r.Latitude, r.Longitude, ids.get(r.fsq_id)) } : r));
  const [body, type] = ex.renderPlaces(out, fmtOf(c), title);
  return download(c, body, type, `${fileOf(title)}.${fmtOf(c)}`);
}

export function exportRoutes() {
  const app = new Hono<Env>();
  // a collection (Wonders or Tastes), optionally one country or state, or the top 20
  app.get(exportRoute("collections", FMTS), (c) => member(c, async (tx, uid) => {
    const q = c.req.query(), key = q.key ?? "";
    if (!collections.COLLECTIONS.some((x) => x.key === key)) throw new HTTPException(404, { message: "No such collection" });
    const d = collections.detail(await visitsFor(uid, tx), key, { cc: q.cc || undefined, state: q.state || undefined, top: q.top ? Number(q.top) : undefined });
    const title = [d.title, q.state, q.cc ? countryName(q.cc) : null, q.top ? `top ${q.top}` : null].filter(Boolean).join(" - ");
    return send(c, d.places.map((p: any) => placeRow({ name: p.name, lat: p.lat, lng: p.lng, venue_id: p.venue_id }, {
      Rank: p.rank ?? "", Collection: d.title, ...(d.rank_label ? { [d.rank_label]: p.value ?? "" } : {}), Country: p.country ?? "", State: p.state ?? "",
      Status: p.visited ? "Visited" : "To go", Checkins: p.checkins, "First visit": p.first ? new Date(p.first * 1000).toISOString().slice(0, 10) : "" })), title);
  }));
  // a Next-journeys region (?id=) or a saved trip plan (?plan=)
  app.get(exportRoute("journeys", FMTS), (c) => member(c, async (tx, uid) => {
    const { id, plan } = c.req.query();
    if (plan) {
      const p = ((await kvGet<Record<string, any>>(tx, "trip_plans")) ?? {})[plan];
      if (!p) throw new HTTPException(404, { message: "No saved plan with that id" });
      let n = 0;
      return send(c, p.plan.legs.flatMap((l: any, li: number) => l.stops.map((s: any) => placeRow({ name: s.name, lat: s.lat, lng: s.lng }, {
        Stop: ++n, Leg: `${li + 1}. ${l.where}`, Days: s.days, Why: (s.why ?? []).join("; "), Country: s.country ?? "", Status: "To go" }))), p.plan.title);
    }
    const r = (await regionsFor(uid, tx)).find((x) => x.id === id);
    if (!r) throw new HTTPException(404, { message: "That journey isn't in your recommendations any more" });
    return send(c, [...r.stops.map((s: any) => placeRow({ name: s.name, lat: s.lat, lng: s.lng }, { Stop: s.order, Kind: "Must-see", Days: s.days,
      Country: s.country ?? "", State: s.state ?? "", Status: "To go" })),
      ...[...r.eat.map((x: any) => ({ ...x, kind: "Eat" })), ...r.stay.map((x: any) => ({ ...x, kind: "Stay" }))].map((x: any) =>
        placeRow({ name: x.name, lat: x.lat, lng: x.lng, venue_id: x.id }, { Stop: "", Kind: x.kind, Days: "", Country: "", State: "", Status: x.why === "saved" ? "Saved" : "Community pick" }))],
      `Next journey - ${r.where}`);
  }));
  // a proposed list from Your story (?list=top20 …)
  app.get(exportRoute("story", FMTS), (c) => member(c, async (tx) => {
    const s = await story.cached(tx);
    // ?list=all: your whole story in one file, every list's places once, tagged with the lists they're on
    if (c.req.query("list") === "all") {
      const by = new Map<string, { p: any; lists: string[] }>();
      for (const [k, m] of Object.entries(story.STORY_LISTS)) for (const p of (s.lists as any)[k] ?? []) {
        const id = p.id ?? `${p.name}@${p.lat},${p.lng}`, e = by.get(id) ?? { p, lists: [] };
        e.lists.push(m.title); by.set(id, e);
      }
      return send(c, [...by.values()].map(({ p, lists }) => placeRow({ name: p.name, lat: p.lat, lng: p.lng, venue_id: p.id }, {
        Lists: lists.join(" · "), Category: p.category ?? "", City: p.city ?? "", Country: p.country ?? "", Checkins: p.checkins, Years: p.years,
        Trips: p.trips, Liked: p.liked ? "Yes" : "", Status: "Visited" })), "Your story - every list");
    }
    const key = (c.req.query("list") ?? "top20") as story.StoryListKey;
    const meta = story.STORY_LISTS[key];
    if (!meta) throw new HTTPException(404, { message: "No such list" });
    return send(c, s.lists[key].map((p: any, i: number) => placeRow({ name: p.name, lat: p.lat, lng: p.lng, venue_id: p.id }, {
      Rank: i + 1, Category: p.category ?? "", City: p.city ?? "", Country: p.country ?? "", Checkins: p.checkins, Years: p.years, Trips: p.trips,
      Liked: p.liked ? "Yes" : "", Where: p.where, Score: p.score, Status: "Visited" })), meta.title);
  }));
  // Tastes / Wonders › "best in your cities" for one taste (?taste=wine), every city's top places in one file
  app.get(exportRoute("tastes", FMTS), (c) => member(c, async (tx) => {
    const t = await tastes.local(tx, c.req.query("taste") ?? "", 25, 200);
    if (!t) throw new HTTPException(404, { message: "No such taste" });
    return send(c, t.cities.flatMap((city: any) => city.places.map((p: any, i: number) => placeRow({ name: p.name, lat: p.lat, lng: p.lng, venue_id: p.id }, {
      Rank: i + 1, Category: p.category ?? "", City: city.city, Country: city.country ?? "", Rating: p.rating ?? "",
      Status: p.visited ? "Visited" : p.saved ? "Saved" : "To go" }))), `Best in your cities - ${t.label}`);
  }));
  // the community's best places (public: aggregates only), scoped like the page (?cc= &state=)
  app.get(exportRoute("community", FMTS), async (c) => {
    const cc = (c.req.query("cc") ?? "").toUpperCase(), state = c.req.query("state") ?? "";
    if (cc && !/^[A-Z]{2}$/.test(cc)) throw new HTTPException(400, { message: "cc must be a 2-letter country code" });
    c.header("Cache-Control", "public, max-age=0, s-maxage=300");
    const rows = await communityCached(`export:${cc}:${state}`, async () => (await db().execute(sql`select cv.venue_id id, max(cv.name) name,
        max(cv.city) city, max(cv.state) state, max(cv.cc) cc, max(cv.category) category, avg(cv.lat) lat, avg(cv.lng) lng, count(*)::int members,
        round((sum(cv.score) + 3 * (count(*) - 1))::numeric, 1)::float8 score
      from community_votes cv join "user" u on u.id = cv.user_id where u.role in ('admin', 'member') and coalesce(u.banned, false) = false
        ${cc ? sql`and cv.cc = ${cc}` : sql``} ${state ? sql`and cv.state = ${state}` : sql``} and cv.lat is not null
      group by cv.venue_id order by score desc, members desc limit 500`)).rows as any[]);
    return send(c, rows.map((r, i) => placeRow({ name: r.name, lat: r.lat, lng: r.lng, venue_id: r.id }, { Rank: i + 1, Category: r.category ?? "",
      City: r.city ?? "", State: r.state ?? "", Country: countryName(r.cc), Explorers: r.members, Score: r.score, Status: "Community pick" })),
      `Community best - ${[state, cc ? countryName(cc) : "World"].filter(Boolean).join(", ")}`);
  });
  // trips as places: every checkin of one trip (?id=) in any format (KML with routes stays on /trips/export.kml)
  app.get(exportRoute("tripplaces", FMTS), (c) => member(c, async (tx) => {
    const id = c.req.query("id") ?? "";
    const t = (await trips.cached(tx)).trips.find((x) => x.id === id);
    if (!t) throw new HTTPException(404, { message: "No such trip" });
    return send(c, (await trips.checkinsOf(tx, t)).filter((k) => k.lat != null).map((k: any, i) => placeRow({ name: k.venue ?? "", lat: k.lat, lng: k.lng },
      { Stop: i + 1, When: k.at, Category: k.category ?? "", City: k.city ?? "", Country: countryName(k.cc), Status: "Visited" })), `${t.name} (${t.start})`);
  }));
  return app;
}
