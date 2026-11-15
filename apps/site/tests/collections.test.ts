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
    const resolved = (await db().execute(sql`select count(*)::int n from site_venues`)).rows[0] as any;
    expect(resolved.n).toBe(r.stops.length);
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
});
