/** Passport, Year in review, Time machine, Bingo & quests, personality, Labs; plus empty-account edge cases. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness(); });
afterEach(async () => { await h.close(); });

describe("fun views", () => {
  it("work for a full history and for an empty one", async () => {
    await h.signIn("owner");
    await h.client.post("/api/v1/sync/restart");
    await h.drain();
    const p = await h.client.json("/api/v1/passport");
    expect(p.stamps.length).toBeGreaterThan(0);
    expect(p.stamps[0]).toMatchObject({ n: 1 });
    expect(p.stamps[0].first_place).toBeTruthy();
    const w = await h.client.json("/api/v1/wrapped");
    expect(w.year).toBe(w.years[0]);
    expect(w.totals.checkins).toBeGreaterThan(0);
    expect(w.months.length).toBe(12);
    const old = await h.client.json(`/api/v1/wrapped?year=${w.years.at(-1)}`);
    expect(old.year).toBe(w.years.at(-1));
    expect((await h.client.json("/api/v1/wrapped?year=1800")).year).toBe(w.years[0]);   // out of range: the latest
    const tm = await h.client.json("/api/v1/timemachine");
    expect(tm.points.length).toBeGreaterThan(0);
    expect(tm.points[0].length).toBe(3);
    const b = await h.client.json("/api/v1/bingo");
    expect(b.card.length).toBe(25);
    expect(b.card[12]).toMatchObject({ id: "free", done: true });
    expect(b.quests.length).toBeGreaterThan(5);
    expect(new Set(b.card.map((x: any) => x.id)).size).toBe(25);
    const pe = (await h.client.json("/api/v1/story/personality")).personality;
    expect(pe.archetype).toMatch(/^The /);
    expect(pe.traits.length).toBe(6);
    const ex = await h.client.json("/api/v1/labs/extremes");
    expect(ex.north.lat).toBeGreaterThanOrEqual(ex.south.lat);
    expect(ex.east.lng).toBeGreaterThanOrEqual(ex.west.lng);
    const tw = await h.client.json("/api/v1/labs/twin");
    expect(tw.twin).toBeNull();   // nobody else yet

    // an approved explorer with no checkins at all
    const eve = h.newClient();
    await h.signIn("eve", eve);
    const users = await h.client.json("/api/v1/admin/users");
    const e = users.users.find((u: any) => u.name?.startsWith("Eve"));
    await h.client.post(`/api/v1/admin/users/${e.id}/status`, { status: "approved" });
    await h.signIn("eve", eve);
    expect((await eve.json("/api/v1/passport")).stamps).toEqual([]);
    expect((await eve.json("/api/v1/wrapped")).year).toBeNull();
    expect((await eve.json("/api/v1/timemachine")).points).toEqual([]);
    expect((await eve.json("/api/v1/bingo")).card.length).toBe(25);
    expect((await eve.json("/api/v1/story/personality")).personality).toBeNull();
    expect((await eve.json("/api/v1/labs/extremes")).north).toBeNull();
    expect((await eve.json("/api/v1/labs/twin")).twin).toBeNull();
    // visitors can't see any of it
    const anon = h.newClient();
    for (const path of ["/api/v1/passport", "/api/v1/wrapped", "/api/v1/timemachine", "/api/v1/bingo", "/api/v1/labs/twin"])
      expect((await anon.get(path)).status).toBe(401);
  });
});
