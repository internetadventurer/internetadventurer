/**
 * @purpose "The best of here": a page lists its top 10 sights, parks and gardens, and places to eat, from places inside
 *   it; World Heritage ranks first, then how widely a place is written about; each list pages to the top 100.
 * @why The first thing people ask of a place page; the order must follow the stated method, and an empty list says so.
 */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe("the best of here", () => {
  it("ranks sights, parks and places to eat inside a place, ten at a time", async () => {
    const { db } = await import("../server/db/client.js");
    const place = (id: string, kind: string, name: string, parent: string | null, lat: number, lng: number) =>
      db().execute(sql`insert into places(id, kind, name, slug, parent_id, cc, lat, lng, updated_at) values (${id}, ${kind}, ${name}, ${`${name.toLowerCase().replace(/\W+/g, "-")}-${id.toLowerCase()}`}, ${parent}, 'ZZ', ${lat}, ${lng}, 0) on conflict do nothing`);
    const claim = (id: string, prop: string, value: unknown) =>
      db().execute(sql`insert into claims(place_id, property, value, source_id, retrieved_at) values (${id}, ${prop}, ${JSON.stringify(value)}::jsonb, 'wikidata', 0)`);
    await place("QZC", "country", "Testland", null, 10, 10);
    await place("QZT", "city", "Testville", "QZC", 10, 10);
    for (let i = 0; i < 14; i++) { await place(`QZM${i}`, "place", `Museum ${i}`, "QZT", 10.01, 10.01); await claim(`QZM${i}`, "type", "museum"); await claim(`QZM${i}`, "notability", i + 1); }
    await place("QZW", "place", "Old Walls", "QZT", 10.02, 10.02); await claim("QZW", "notability", 2);
    await db().execute(sql`insert into designations(kind, place_id, name, slug, cc, lat, lng, r, updated_at) values ('unesco', 'QZW', 'Old Walls', 'old-walls-qzw', 'ZZ', 10.02, 10.02, 2, 0)`);
    await place("QZP", "place", "Big Park", "QZT", 10.03, 10.03); await claim("QZP", "type", "park"); await claim("QZP", "notability", 5);
    await place("QZR", "place", "Fine Table", "QZT", 10.01, 10.02); await claim("QZR", "type", "restaurant"); await claim("QZR", "michelin_stars", { stars: 2, year: 2025 });

    const pg = await h.client.json("/api/v1/public/place/testville-qzt");
    expect(pg.best.sights.total).toBe(15);
    expect(pg.best.sights.rows).toHaveLength(10);
    expect(pg.best.sights.rows[0]).toMatchObject({ name: "Old Walls", why: "World Heritage Site, written about in 2 Wikipedias" });
    expect(pg.best.sights.rows[1]).toMatchObject({ name: "Museum 13", why: "Museum, written about in 14 Wikipedias" });
    expect(pg.best.parks.rows.map((r: any) => r.name)).toEqual(["Big Park"]);
    expect(pg.best.eat.rows[0]).toMatchObject({ name: "Fine Table", why: "2 Michelin stars (2025)" });

    // the country sees what's inside its cities too; the rest of a list comes a page at a time
    const country = await h.client.json("/api/v1/public/place/testland-qzc");
    expect(country.best.sights.total).toBe(15);
    const rest = await h.client.json("/api/v1/public/place/testville-qzt/best/sights?offset=10&limit=100");
    expect(rest.rows.map((r: any) => r.name)).toEqual(["Museum 4", "Museum 3", "Museum 2", "Museum 1", "Museum 0"]);
    expect((await h.client.req("/api/v1/public/place/testville-qzt/best/shops")).status).toBe(404);
  });
});
