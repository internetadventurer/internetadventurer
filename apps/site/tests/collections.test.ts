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
});
