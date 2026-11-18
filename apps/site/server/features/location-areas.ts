/**
 * Areas on a member's own location map: a named circle (the gym, the cabin, a neighbourhood) and how often you've been
 * there, counted from your visits (stays found in your points, plus visits you added). Distinct from privacy zones,
 * which hide history: areas only show it, and only to you.
 */
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { queryOne, queryRows, withMember } from "../db/client.js";

const MAX_AREAS = 200;
const bad = (m: string, s: 400 | 404 | 409 = 400) => new HTTPException(s, { message: m });

/** Every area with its visits inside the circle: how many, the time spent, the first and the last. */
export const list = (uid: string) => withMember(uid, async (tx) => (await queryRows(tx, sql`select a.id, a.name, a.lat, a.lng, a.radius_m, a.created_at,
    count(v.id)::int visits, coalesce(sum(v.end_t - v.start_t), 0)::float8 seconds, min(v.start_t)::float8 first, max(v.start_t)::float8 last
  from location_areas a left join visits v on 6371000 * sqrt(power(radians(v.lat - a.lat), 2) + power(radians(v.lng - a.lng) * cos(radians(a.lat)), 2)) <= a.radius_m
  group by a.id, a.name, a.lat, a.lng, a.radius_m, a.created_at order by visits desc, a.name`))
  .map((r) => ({ ...r, created_at: Number(r.created_at), seconds: Number(r.seconds), first: r.first == null ? null : Number(r.first), last: r.last == null ? null : Number(r.last) })));

export async function add(uid: string, b: { name?: unknown; lat?: unknown; lng?: unknown; radius_m?: unknown }) {
  const name = String(b.name ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 60);
  const lat = Number(b.lat), lng = Number(b.lng), radius = Math.round(Number(b.radius_m ?? 250));
  if (!name) throw bad("Name the area.");
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw bad("An area needs a valid latitude and longitude.");
  if (!Number.isFinite(radius) || radius < 50 || radius > 20_000) throw bad("The radius is 50 m to 20 km.");
  const id = randomBytes(6).toString("hex");
  await withMember(uid, async (tx) => {
    const n = await queryOne<{ n: number }>(tx, sql`select count(*)::int n from location_areas`);
    if ((n?.n ?? 0) >= MAX_AREAS) throw bad(`You can keep up to ${MAX_AREAS} areas. Remove one first.`, 409);
    await tx.execute(sql`insert into location_areas(id, name, lat, lng, radius_m, created_at) values (${id}, ${name}, ${lat}, ${lng}, ${radius}, ${Math.floor(Date.now() / 1000)})`);
  });
  return { id, name, lat, lng, radius_m: radius };
}

export async function remove(uid: string, id: string) {
  const r = await withMember(uid, (tx) => tx.execute(sql`delete from location_areas where id = ${id} returning id`));
  if (!r.rows.length) throw bad("No such area.", 404);
  return { removed: true };
}
