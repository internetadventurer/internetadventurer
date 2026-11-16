/** Collections: curated and open-data reference places, visits by radius, drill-downs and community counts. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness(); });
afterEach(async () => { await h.close(); });

describe("wonders & parks", () => {
  it("builds reference data once, matches checkins by radius, and drills down", async () => {
    await h.signIn("owner");
    await h.client.post("/api/v1/sync/restart");
    await h.drain();
    const { db } = await import("../server/db/client.js");
    const { sql } = await import("drizzle-orm");
    const src = (await db().execute(sql`select source, status, count from site_sources order by source`)).rows as any[];
    expect(src.find((s) => s.source === "curated")).toMatchObject({ status: "ok" });
    expect(src.find((s) => s.source === "unesco")).toMatchObject({ status: "ok", count: 2 });
    expect(src.find((s) => s.source === "world_np")).toMatchObject({ status: "ok", count: 1 });
    expect(src.find((s) => s.source === "us_sp:CA")).toMatchObject({ status: "ok", count: 1 });
    expect(src.filter((s) => s.source.startsWith("us_sp:")).length).toBeGreaterThanOrEqual(50);

    const sum = (await h.client.json("/api/v1/collections")).collections;
    const by = Object.fromEntries(sum.map((c: any) => [c.key, c]));
    expect(by.us_national_parks.total).toBe(63);
    expect(by.top50.total).toBe(50);
    expect(by.unesco).toMatchObject({ total: 2, visited: 1, status: "ok" });
    expect(by.world_national_parks).toMatchObject({ total: 1, visited: 1 });
    expect(by.us_state_parks).toMatchObject({ total: 1, visited: 0, status: "ok" });
    expect(by.gardens).toMatchObject({ total: 100, top20: { total: 20 } });
    expect(by.art_museums.total).toBe(100);
    expect(by.monuments.total).toBe(100);
    expect(by.wd_museums).toMatchObject({ total: 1, visited: 1, status: "ok" });
    const top = await h.client.json("/api/v1/collections/monuments?top=20");
    expect(top.places.length).toBe(20);
    expect(top.places[0].rank).toBe(1);

    const u = await h.client.json("/api/v1/collections/unesco");
    expect(u.level).toBe("country");
    expect(u.breakdown.map((g: any) => [g.key, g.visited, g.total])).toEqual([["ES", 1, 1], ["JO", 0, 1]]);
    expect(u.places[0]).toMatchObject({ name: "Old Town of Venue One", visited: true });
    expect(u.places[0].checkins).toBeGreaterThan(0);
    const es = await h.client.json("/api/v1/collections/unesco?cc=ES");
    expect(es.places.map((p: any) => p.name)).toEqual(["Old Town of Venue One"]);
    const sp = await h.client.json("/api/v1/collections/us_state_parks");
    expect(sp.level).toBe("state");
    expect(sp.breakdown[0]).toMatchObject({ key: "California", total: 1 });
    const ca = await h.client.json("/api/v1/collections/us_state_parks?state=California");
    expect(ca.places[0].name).toBe("Example State Park");
    expect((await h.client.get("/api/v1/collections/nope")).status).toBe(404);

    // a second sync doesn't refetch fresh sources
    const calls = h.fake.refCalls;
    await h.client.post("/api/v1/sync/restart");
    await h.drain();
    expect(h.fake.refCalls).toBe(calls);

    // community: published visits feed counts and a leaderboard
    const { publishStats } = await import("../server/features/snapshots.js");
    const uid = ((await db().execute(sql`select id from "user" where handle = 'd-owner'`)).rows[0] as any).id;
    await publishStats(uid);
    expect((await h.client.json("/api/v1/collections/unesco")).places[0].explorers).toBe(1);
    const board = await h.client.json("/api/v1/community/leaderboard?by=unesco");
    expect(board.rows[0].unesco).toBe(1);
  });

  it("ranks next journeys and saves one as a Foursquare list", async () => {
    await h.signIn("owner");
    await h.client.post("/api/v1/sync/restart");
    await h.drain();
    const j = await h.client.json("/api/v1/journeys");
    expect(j.regions.length).toBeGreaterThan(5);
    expect(j.regions.map((r: any) => r.score)).toEqual([...j.regions.map((r: any) => r.score)].sort((a, b) => b - a));
    const r = j.regions[0];
    expect(r.rank).toBe(1);
    expect(r.stops.length).toBe(r.left);
    expect(r.days).toBeGreaterThanOrEqual(2);
    for (const s of r.stops) expect(s.collections.length).toBeGreaterThan(0);
    // nothing you've been to is recommended
    const all = j.regions.flatMap((x: any) => x.stops.map((s: any) => s.name));
    expect(all).not.toContain("Old Town of Venue One");
    expect((await h.client.post(`/api/v1/journeys/${r.id}/publish`)).status).toBe(403);
    await h.client.post("/api/authentication/update-user", { allowWrites: true });
    expect((await h.client.post("/api/v1/journeys/nope/publish")).status).toBe(404);
    const p = await h.client.json(`/api/v1/journeys/${r.id}/publish`, { method: "POST" });
    expect(p.selection).toContain(`journey:${r.id}`);
    expect(p.plan.title).toMatch(/^Next journey: /);
    await h.drain();
    const after = (await h.client.json("/api/v1/journeys")).regions.find((x: any) => x.id === r.id);
    expect(after.plan.selected).toBe(true);
    const { db } = await import("../server/db/client.js");
    const { sql } = await import("drizzle-orm");
    const count = async () => ((await db().execute(sql`select count(*)::int n from site_venues`)).rows[0] as any).n;
    // paid calls are off by default: the sites stay unmatched and nothing is paid for
    expect(await count()).toBe(0);
    expect(h.fake.searchCalls).toBe(0);
    // allowed: each site is matched with one paid search, once, and kept for everyone
    await h.client.json("/api/v1/admin/places/settings", { method: "POST", json: { enabled: true } });
    await h.client.json(`/api/v1/journeys/${r.id}/publish`, { method: "POST" });
    await h.drain();
    expect(await count()).toBe(r.stops.length);
    const searches = h.fake.searchCalls;
    await h.client.json(`/api/v1/journeys/${r.id}/publish`, { method: "POST" });
    await h.drain();
    expect(h.fake.searchCalls).toBe(searches);   // already matched: no second search
    await h.client.json("/api/v1/admin/places/settings", { method: "POST", json: { enabled: false } });
    expect((await h.client.json(`/api/v1/journeys/${r.id}/publish`, { method: "DELETE" })).ok).toBe(true);
  });

  it("keeps every continent in the top 50, plans loosely in big regions, and plans, saves and publishes trips", async () => {
    await h.signIn("owner");
    await h.client.post("/api/v1/sync/restart");
    await h.drain();
    const j = await h.client.json("/api/v1/journeys");
    expect(j.regions.length).toBeLessThanOrEqual(50);
    expect(j.regions.map((r: any) => r.rank)).toEqual(j.regions.map((_: any, i: number) => i + 1));
    for (const c of ["NA", "SA", "EU", "AS", "AF"]) expect(j.continents[c]).toBeGreaterThan(0);
    const big = j.regions.find((r: any) => r.fuzzy);
    expect(big).toBeTruthy();
    expect(big.days_range[0]).toBeLessThan(big.days_range[1]);
    expect(big.areas.length).toBeGreaterThan(0);
    // out of range
    expect((await h.client.post("/api/v1/journeys/plan", { days: 3 })).status).toBe(400);
    expect((await h.client.post("/api/v1/journeys/plan", { days: 400 })).status).toBe(400);
    // a week: one region, explained
    const week = (await (await h.client.post("/api/v1/journeys/plan", { days: 7 })).json()).plan;
    expect(week.days).toBe(7);
    expect(week.used_days).toBeLessThanOrEqual(7);
    expect(week.legs[0].why.length).toBeGreaterThan(0);
    for (const s of week.legs.flatMap((l: any) => l.stops)) expect(s.why[0]).toBeTruthy();
    expect(week.summary.join(" ")).toMatch(/must-see/);
    // three months from a chosen start: several regions, travel between them, within the budget
    const start = j.regions[2].id;
    const long = (await (await h.client.post("/api/v1/journeys/plan", { days: 90, start })).json()).plan;
    expect(long.start.id).toBe(start);
    expect(long.legs.length).toBeGreaterThan(1);
    expect(long.legs[1].arrive).toMatchObject({ by: expect.any(String), km: expect.any(Number) });
    expect(long.used_days).toBeLessThanOrEqual(90);
    expect(long.summary[1]).toMatch(/you chose it/);
    // save, list, publish as a Foursquare list, delete
    const saved = await (await h.client.post("/api/v1/journeys/plans", { days: 14 })).json();
    expect(saved.plan.legs.length).toBeGreaterThan(0);
    expect((await h.client.json("/api/v1/journeys/plans")).plans.map((p: any) => p.id)).toEqual([saved.id]);
    expect((await h.client.post(`/api/v1/journeys/plans/${saved.id}/publish`)).status).toBe(403);
    await h.client.post("/api/authentication/update-user", { allowWrites: true });
    const pub = await (await h.client.post(`/api/v1/journeys/plans/${saved.id}/publish`)).json();
    expect(pub.selection).toContain(`journey:trip-${saved.id}`);
    expect((await h.client.json("/api/v1/journeys/plans")).plans[0].list).toBeTruthy();
    expect((await h.client.json(`/api/v1/journeys/plans/${saved.id}`, { method: "DELETE" })).ok).toBe(true);
    expect((await h.client.json("/api/v1/journeys/plans")).plans).toEqual([]);
  });

  it("builds open-data sets: ranked, checked against their class labels, and derived ones wait for their inputs", async () => {
    await h.signIn("owner");
    await h.client.post("/api/v1/sync/restart");
    await h.drain();
    const all = (await h.client.json("/api/v1/collections")).collections;
    const sky = all.find((x: any) => x.key === "skylines");
    expect(sky).toMatchObject({ section: "wonders", group: "Built world", status: "ok", total: 2, visited: 1 });
    const d = await h.client.json("/api/v1/collections/skylines");
    expect(d.places[0]).toMatchObject({ name: "Venue One Tower", rank: 1, value: 828, visited: true });
    expect(d.rank_label).toBe("height");
    expect(all.find((x: any) => x.key === "capitals")).toMatchObject({ status: "ok", total: 1 });
    // castle's class id no longer means "castle": it was looked up by name and the new id used
    expect(h.fake.castleLookups).toBeGreaterThan(0);
    // off the beaten path needs the capitals and megacities first
    expect(all.find((x: any) => x.key === "off_path").status).toBe("error");
    // tastes are their own section, and never pull Next journeys
    const tastes = all.filter((x: any) => x.section === "tastes");
    expect([...new Set(tastes.map((x: any) => x.group))]).toEqual(["Stay & play", "Eat", "Drinks", "Nightlife"]);
    for (const k of ["taste_wine", "taste_beer", "taste_drink"]) expect(tastes.find((x: any) => x.key === k)?.group).toBe("Drinks");
    for (const k of ["taste_night", "taste_lounges", "taste_pubs", "taste_comedy", "taste_circus", "taste_party"]) expect(tastes.find((x: any) => x.key === k)?.group).toBe("Nightlife");
    // culture and strolls now live in Wonders; curated party streets and circuses are there even before Wikidata answers
    expect(all.find((x: any) => x.key === "taste_culture")).toMatchObject({ section: "wonders", group: "Culture" });
    expect(all.find((x: any) => x.key === "taste_stroll")).toMatchObject({ section: "wonders", group: "Strolls" });
    const party = all.find((x: any) => x.key === "taste_party");
    expect(party.total).toBeGreaterThanOrEqual(50);
    expect(party.examples).toHaveLength(3);
    const j = await h.client.json("/api/v1/journeys");
    expect(j.regions.flatMap((r: any) => r.stops.flatMap((s: any) => s.collections.map((c: any) => c.collection)))).not.toContain("capitals");
  });

  it("exports every view: collections, journeys, saved plans, story lists, community and trips", async () => {
    await h.signIn("owner");
    await h.client.post("/api/v1/sync/restart");
    await h.drain();
    const c = h.client;
    const g = await c.json("/collections/export.geojson?key=skylines");
    expect(g.features[0].properties).toMatchObject({ Name: "Venue One Tower", Rank: 1, height: 828, Status: "Visited" });
    expect(g.features[0].properties["Google Earth"]).toMatch(/^https:\/\/earth\.google\.com\/web\/search\//);
    expect(await (await c.get("/collections/export.kml?key=unesco&cc=ES")).text()).toContain("<Placemark>");
    expect((await c.get("/collections/export.csv?key=nope")).status).toBe(404);
    const r = (await c.json("/api/v1/journeys")).regions[0];
    expect((await c.json(`/journeys/export.geojson?id=${r.id}`)).features.length).toBeGreaterThanOrEqual(r.stops.length);
    const plan = await (await c.post("/api/v1/journeys/plans", { days: 14 })).json();
    expect(await (await c.get(`/journeys/export.csv?plan=${plan.id}`)).text()).toMatch(/^Name,Latitude,Longitude,Stop,Leg,/);
    expect((await c.json("/story/export.json?list=top20")).places.length).toBeGreaterThan(0);
    const trip = (await c.json("/api/v1/trips")).trips[0];
    expect((await c.json(`/tripplaces/export.geojson?id=${trip.id}`)).features.length).toBe(trip.checkins);
    const eat = await c.json("/api/v1/tastes/local?taste=eat");
    expect(eat).toMatchObject({ taste: "eat", label: "Restaurants" });
    expect((await c.json("/api/v1/tastes/local?taste=wine")).label).toBe("Wine bars & wineries");
    expect(Array.isArray(eat.cities)).toBe(true);
    expect((await c.get("/api/v1/tastes/local?taste=nope")).status).toBe(404);
    // the community export is public
    const { createApp } = await import("../server/app.js");
    const anon = await createApp().request("http://ia.test/community/export.geojson");
    expect(anon.status).toBe(200);
  });
});
