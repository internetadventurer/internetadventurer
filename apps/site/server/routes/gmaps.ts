/** "Open in Google Maps" for a place: resolve the venue to its exact Google place (once, stored) and redirect there. */
import { sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, withMember } from "../db/client.js";
import * as gmaps from "../features/gmaps.js";
import type { Env } from "./types.js";

const ID = /^[A-Za-z0-9_-]{1,64}$/;   // Foursquare venue ids
const go = async (c: Context<Env>, v: any) => {
  if (!v?.name || v.lat == null) throw new HTTPException(404, { message: "No such place" });
  const pid = await gmaps.placeId({ id: v.id, name: v.name, lat: Number(v.lat), lng: Number(v.lng), city: v.city });
  c.header("Cache-Control", "private, max-age=86400");
  return c.redirect(gmaps.mapsUrl(v.name, Number(v.lat), Number(v.lng), pid), 302);
};

export function gmapsRoutes() {
  const app = new Hono<Env>();
  // a member's own places (any venue they've seen, saved or listed)
  app.get("/api/v1/gmaps/:id", async (c) => {
    const id = c.req.param("id");
    if (!ID.test(id)) throw new HTTPException(400, { message: "bad place id" });
    const v = await withMember(c.get("user").id, (tx) => queryOne(tx, sql`select id, name, lat, lng, city from venues where id = ${id}`));
    return go(c, v ?? (await communityPlace(id)));
  });
  // places on the public community pages
  app.get("/api/v1/public/gmaps/:id", async (c) => {
    const id = c.req.param("id");
    if (!ID.test(id)) throw new HTTPException(400, { message: "bad place id" });
    return go(c, await communityPlace(id));
  });
  return app;
}

const communityPlace = async (id: string) => (await db().execute(sql`select venue_id id, max(name) name, avg(lat) lat, avg(lng) lng,
  max(city) city from community_votes where venue_id = ${id} group by venue_id`)).rows[0] ?? null;
