/** New collections (friends, tips, mayorships, photo library) and the friends / places-breakdown views. */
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

describe("collections and social views", () => {
  it("syncs friends, tips, mayorships and the photo library, and skips endpoints Foursquare doesn't offer", async () => {
    await synced();
    const uid = (await h.client.json("/api/v1/session")).user.id;
    const { withMember, queryRows } = await import("../server/db/client.js");
    const { sql } = await import("drizzle-orm");
    const kinds = await withMember(uid, (tx) => queryRows(tx, sql`select kind, count(*)::int n from fsq_items group by kind order by kind`));
    expect(Object.fromEntries(kinds.map((r) => [r.kind, r.n]))).toEqual({ friend: 3, mayorship: 2, photo: 1, sticker: 4, tip: 4 });
    const p = await h.client.json("/api/v1/sync/progress");
    expect(p.state).toBe("finished");
    expect(p.failed ?? []).toEqual([]);   // the missing trips endpoint is not a failure
    const trips = await withMember(uid, (tx) => queryRows(tx, sql`select v from kv where k = 'collection_unsupported:trip'`));
    expect(trips).toHaveLength(1);
    // a re-sync refreshes friends (an unfriend disappears)
    h.fake.friends = h.fake.friends.slice(0, 2);
    await h.client.post("/api/v1/sync/restart", { full: true });
    await h.drain();
    const f = await withMember(uid, (tx) => queryRows(tx, sql`select count(*)::int n from fsq_items where kind = 'friend'`));
    expect(f[0].n).toBe(2);
  });

  it("shows companions, interactions and friends", async () => {
    await synced();
    const d = await h.client.json("/api/v1/friends");
    expect(d.companions[0]).toMatchObject({ id: "u9", name: "Ana Bravo", friend: true });
    expect(d.companions[0].checkins).toBe(7);
    expect(d.companions.find((x: any) => x.id === "u8").checkins).toBeGreaterThan(0);
    const ana = d.interactions.find((x: any) => x.id === "u9");
    expect(ana).toMatchObject({ together: 7, likes: 12, comments: 0 });
    expect(d.interactions.find((x: any) => x.id === "u8").comments).toBe(12);
    expect(d.friends.map((x: any) => x.name)).toContain("Cai Dee");
    expect(d.totals).toMatchObject({ friends: 3, with_friends: 7, likes: 24, comments: 12 });
    expect(d.by_year[0]).toHaveProperty("year");
  });

  it("breaks down places: loyalty, regulars, firsts, habits, tips and mayorships", async () => {
    await synced();
    const b = await h.client.json("/api/v1/places/breakdown");
    expect(b.loyalty.map((x: any) => x.bucket)).toEqual(["once", "2–4", "5–9", "10–24", "25+"]);
    expect(b.loyalty.reduce((n: number, x: any) => n + x.checkins, 0)).toBe(600);
    expect(b.first_countries.length).toBeGreaterThan(1);
    expect(b.first_countries.every((x: any) => x.cc && x.at)).toBe(true);
    expect(b.habits.length).toBeGreaterThan(0);
    expect(b.habits[0]).toHaveProperty("peak_day");
    expect(b.new_vs_repeat.reduce((n: number, y: any) => n + y.new + y.repeat, 0)).toBe(600);
    expect(b.tips).toHaveLength(4);
    expect(b.tips[0].text).toMatch(/Try the special/);
    expect(b.mayorships.map((m: any) => m.id).sort()).toEqual(["v1", "v7"]);
    // conditional GETs cover the new views too
    const r = await h.client.get("/api/v1/places/breakdown");
    expect((await h.client.req("/api/v1/places/breakdown", { headers: { "if-none-match": r.headers.get("etag")! } })).status).toBe(304);
  });

  it("extends the community leaderboards with new metrics and per-continent boards", async () => {
    await synced();
    const c = h.client;
    for (const by of ["streak", "years", "trips", "provinces", "checkins_year", "new_places_month", "category_count"]) {
      const b = await c.json(`/api/v1/community/leaderboard?by=${by}`);
      expect(b.rows).toHaveLength(1);
      expect(b.rows[0]).toHaveProperty(by);
    }
    expect((await c.json("/api/v1/community/leaderboard?by=category_count")).rows[0].category_count).toBeGreaterThan(0);
    const eu = await c.json("/api/v1/community/leaderboard/continent/eu");
    expect(eu).toMatchObject({ continent: "EU" });
    expect(eu.rows[0]).toMatchObject({ handle: "d-owner", rank: 1 });
    expect(eu.rows[0].countries).toBe(2);   // Spain and Italy in the fake history
    expect((await c.json("/api/v1/community/leaderboard/continent/AN")).rows).toEqual([]);
    expect((await c.get("/api/v1/community/leaderboard/continent/XX")).status).toBe(400);
  });

  it("indexes Swarm stickers: your collection, rarity, the community boards and profiles", async () => {
    await synced();
    const c = h.client;
    const me = await c.json("/api/v1/stickers");
    expect(me.total).toBe(4);   // 3 used on checkins + 1 unlocked but never used (the locked one doesn't count)
    expect(me).toMatchObject({ used: 3, unlocked_from: "foursquare" });
    expect(me.stickers.find((s: any) => s.id === "st_shelf")).toMatchObject({ uses: 0, name: "Shelf Life" });
    expect(me.missing.map((s: any) => s.id)).toContain("st_locked");   // learned from the list, still to unlock
    expect(me.stickers[0]).toMatchObject({ id: "st_sunny", name: "Sunny", uses: 30 });
    expect(me.stickers[0].image).toBe("https://fastly.4sqi.net/img/sticker/94/st_sunny.png");
    expect(me.rarest.map((s: any) => s.id)).toContain("st_rare");
    const board = await c.json("/api/v1/community/leaderboard?by=stickers");
    expect(board.rows[0]).toMatchObject({ handle: "d-owner", stickers: 4 });
    const com = await c.json("/api/v1/community/stickers");
    expect(com.collectors).toBe(1);
    expect(com.rarest[0]).toMatchObject({ holders: 1, pct: 100 });
    expect(com.popular.map((s: any) => s.id)).toEqual(expect.arrayContaining(["st_sunny", "st_outdoors", "st_rare"]));
    const prof = await c.json("/api/v1/community/explorers/d-owner");
    expect(prof.stickers).toMatchObject({ total: 4, used: 3 });
    expect(prof.stickers.unlocked.map((s: any) => s.name)).toContain("Shelf Life");
    expect(prof.stickers.favourites[0]).toMatchObject({ id: "st_sunny", uses: 30 });
  });

  it("scores favorites without ratings, publishes them to the community, and re-indexes lists on demand", async () => {
    await synced();
    const c = h.client;
    const lists = await c.json("/api/v1/lists");
    expect(lists.sync).toMatchObject({ failed: 0 });
    expect(lists.rate.map((g: any) => g.group).sort()).toEqual(["lists", "users"]);
    const { publishStats } = await import("../server/features/snapshots.js");
    const { db } = await import("../server/db/client.js");
    const { sql } = await import("drizzle-orm");
    const uid = ((await db().execute(sql`select id from "user" where handle = 'd-owner'`)).rows[0] as any).id;
    await publishStats(uid);
    const all = await c.json("/api/v1/community/places");
    expect(all.rows.length).toBeGreaterThan(0);
    expect(all.rows[0]).toMatchObject({ rank: 1, members: 1 });
    expect(all.rows.map((r: any) => r.score)).toEqual([...all.rows.map((r: any) => r.score)].sort((a, b) => b - a));
    const cc = all.scopes[0].key;
    const scoped = await c.json(`/api/v1/community/places?cc=${cc}`);
    expect(scoped.rows.every((r: any) => r.cc === cc)).toBe(true);
    expect((await c.get("/api/v1/community/places?cc=ZZZ")).status).toBe(400);
    const r = await (await c.post("/api/v1/lists/reindex")).json();
    expect(r.ok).toBe(true);
    await h.drain();
    expect((await c.json("/api/v1/lists")).sync.pending).toBe(0);
  });

  it("discovers the best-rated places around your cities within a shared monthly Places budget", async () => {
    await synced();
    const { withMember, queryRows, db } = await import("../server/db/client.js");
    const { sql } = await import("drizzle-orm");
    const uid = ((await db().execute(sql`select id from "user" where handle = 'd-owner'`)).rows[0] as any).id;
    const lists = await withMember(uid, (tx) => queryRows(tx, sql`select id, item_count from lists where kind = 'discovered'`));
    expect(lists.length).toBeGreaterThan(0);
    expect(h.fake.searchCalls).toBe(lists.length);
    const used = ((await db().execute(sql`select used from service_quota where name = 'places_search'`)).rows[0] as any).used;
    expect(used).toBe(h.fake.searchCalls);
    const ranks = await withMember(uid, (tx) => queryRows(tx, sql`select item_id from list_items where list_id = ${lists[0].id} order by item_id::int`));
    expect(ranks[0].item_id).toBe("1");
    const d = await h.client.json("/api/v1/discover");
    expect(d.cities.length).toBe(lists.length);
    expect(d.budget).toMatchObject({ used, cap: 9000 });
    // a second plan in the same month spends nothing
    await h.client.post("/api/v1/sync/restart");
    await h.drain();
    expect(h.fake.searchCalls).toBe(lists.length);
  });
});

