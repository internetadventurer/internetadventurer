/**
 * @purpose The signed-in home ("Your atlas"): the latest place, four lifetime counts, and where each source stands.
 * @why The member's own view, so it can name their latest city and whether it's a new country. It is kept out of the
 *   overview snapshot, which the community page can show, because who sees "where you are now" is the member's own
 *   choice (the profile's location block). Only counts and city-level names leave here: no venue, no coordinates, no home.
 */
import { sql } from "drizzle-orm";
import { db, queryOne, queryRows, withMember } from "../db/client.js";
import { countryName } from "../geo/taxonomy.js";
import * as imports from "./imports.js";
import * as photos from "./photos.js";

type Source = { id: "swarm" | "photos" | "file" | "callback"; state: "connected" | "imported" | "not_set" };

export async function home(uid: string) {
  const [latest, stats, owner, imp, lib, hooks] = await Promise.all([
    withMember(uid, async (tx) => {
      const l = await queryOne<{ at: number; city: string | null; cc: string | null }>(tx, sql`select k.created_at at, v.city, v.cc
        from checkins k join venues v on v.id = k.venue_id where v.cc is not null order by k.created_at desc limit 1`);
      if (!l) return null;
      // a new country: the latest check-in is the first one there
      const first = await queryOne<{ t: number }>(tx, sql`select min(k.created_at) t from checkins k join venues v on v.id = k.venue_id where v.cc = ${l.cc}`);
      return { city: l.city, cc: l.cc, country: countryName(l.cc!), at: Number(l.at), new_country: Number(first?.t) === Number(l.at) };
    }),
    queryOne<any>(db(), sql`select countries, cities, checkins, unesco from user_stats where user_id = ${uid}`),
    queryOne<{ fsq_id: string | null }>(db(), sql`select fsq_id from "user" where id = ${uid}`),
    imports.list(uid),
    photos.sources(uid),
    queryRows<{ id: string }>(db(), sql`select id from webhooks where user_id = ${uid} and active`),
  ]);
  const sources: Source[] = [
    { id: "swarm", state: owner?.fsq_id ? "connected" : "not_set" },
    { id: "photos", state: lib.some((s: any) => s.state !== "error") ? "connected" : "not_set" },
    { id: "file", state: imp.some((i: any) => i.state === "done") ? "imported" : "not_set" },
    { id: "callback", state: hooks.length ? "connected" : "not_set" },
  ];
  const n = (k: string) => (stats?.[k] == null ? null : Number(stats[k]));
  return { latest, counts: { countries: n("countries"), cities: n("cities"), unesco: n("unesco"), checkins: n("checkins") }, sources };
}
