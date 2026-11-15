/** Your story: proposed lists, eras, recurring cities, community comparison and explorer comparison. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness(); });
afterEach(async () => { await h.close(); });

const synced = async () => {
  await h.signIn("owner");
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
};

describe("your story", () => {
  it("proposes ranked lists, cuts eras by home, and finds recurring cities", async () => {
    await synced();
    const s = await h.client.json("/api/v1/story");
    const byKey = Object.fromEntries(s.lists.map((l: any) => [l.key, l]));
    expect(Object.keys(byKey).sort()).toEqual(["away", "home", "liked", "loved", "top100", "top20"]);
    for (const p of byKey.loved.places) expect(p.years).toBeGreaterThanOrEqual(2);
    expect(s.lived.length).toBeGreaterThan(0);
    expect(s.lived[0].stints.length).toBeGreaterThan(0);
    expect(s.loved_cities.length).toBeGreaterThan(0);
    for (const p of s.unloved) { expect(p.checkins).toBeGreaterThanOrEqual(5); expect(p.liked).toBe(false); }
    expect(byKey.top20.places.length).toBeGreaterThan(0);
    expect(byKey.top20.places.length).toBeLessThanOrEqual(20);
    expect(byKey.top20.places.map((p: any) => p.id)).toEqual(byKey.top100.places.slice(0, byKey.top20.places.length).map((p: any) => p.id));
    const scores = byKey.top100.places.map((p: any) => p.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    for (const p of byKey.away.places) expect(p.trips).toBeGreaterThanOrEqual(2);
    for (const p of byKey.liked.places) { expect(p.liked).toBe(true); expect(p.checkins).toBeGreaterThanOrEqual(2); }
    expect(s.eras.length).toBeGreaterThan(0);
    expect(s.eras[0]).toHaveProperty("home");
    expect(s.eras.reduce((n: number, e: any) => n + e.checkins, 0)).toBeLessThanOrEqual(601);
    expect(s.years.length).toBeGreaterThan(0);
    expect(s.trends.length).toBe(s.years.length);
    expect(s.trends.reduce((n: number, y: any) => n + y.checkins, 0)).toBeGreaterThan(590);   // every checkin with coordinates
    for (const y of s.trends) { expect(y.new_share).toBeLessThanOrEqual(100); expect(y.away_share).toBeLessThanOrEqual(100); }
    expect(s.eras[0].favourites.length).toBeGreaterThan(0);
    for (const c of s.cities) expect(c.trips).toBeGreaterThanOrEqual(2);
    expect(s.lists.every((l: any) => !l.selected && !l.list_id)).toBe(true);
    expect(s.writes).toBe(false);
  });

  it("publishes a proposed list in one click, keeps it out of 'all', and stops on request", async () => {
    await synced();
    expect((await h.client.post("/api/v1/story/lists/top20/publish")).status).toBe(403);   // consent first
    await h.client.post("/api/authentication/update-user", { allowWrites: true });
    expect((await h.client.post("/api/v1/story/lists/nope/publish")).status).toBe(404);
    const r = await h.client.json("/api/v1/story/lists/top20/publish", { method: "POST" });
    expect(r.selection).toEqual(["story:top20"]);
    await h.drain();
    const s = await h.client.json("/api/v1/story");
    const top20 = s.lists.find((l: any) => l.key === "top20");
    expect(top20.selected).toBe(true);
    expect(top20.list_id).toBeTruthy();
    expect(h.fake.meta[top20.list_id][1]).toBe("My Top 20 Places");
    expect(h.fake.lists[top20.list_id]).toEqual(top20.places.map((p: any) => p.id));
    // choosing "all" best-of lists keeps the story pick and doesn't add the other story lists
    const all = await h.client.json("/api/v1/lists/publish", { method: "POST", json: { scopes: "all" } });
    expect(all.selection).toEqual(["all", "story:top20"]);
    await h.drain();
    const after = await h.client.json("/api/v1/story");
    expect(after.lists.find((l: any) => l.key === "top100").list_id).toBeNull();
    expect((await h.client.json("/api/v1/story/lists/top20/publish", { method: "DELETE" })).ok).toBe(true);
    expect((await h.client.json("/api/v1/story")).lists.find((l: any) => l.key === "top20").selected).toBe(false);
  });

  it("compares you with the community and with a public explorer", async () => {
    await synced();
    const { publishStats } = await import("../server/features/snapshots.js");
    const { db } = await import("../server/db/client.js");
    const { sql } = await import("drizzle-orm");
    const id = async (handle: string) => ((await db().execute(sql`select id from "user" where handle = ${handle}`)).rows[0] as any).id;
    await publishStats(await id("d-owner"));
    const cm = await h.client.json("/api/v1/story/community");
    expect(cm.members).toBe(1);
    expect(cm.cities.length).toBeGreaterThan(0);
    expect(cm.cities[0]).toMatchObject({ explorers: 1, your_rank: 1 });
    expect(cm.percentiles.countries.you).toBeGreaterThan(0);
    expect(cm.twins).toEqual([]);
    // compare with yourself works; an unknown or private explorer doesn't exist
    const me = await h.client.json("/api/v1/story/compare/d-owner");
    expect(me.countries.shared.length).toBe(me.stats.you.countries);
    expect(me.cities.you_only).toBe(0);
    expect((await h.client.get("/api/v1/story/compare/nobody")).status).toBe(404);
  });
});
