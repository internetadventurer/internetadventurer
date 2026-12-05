/**
 * @purpose Ranked lists come as the top 10 with the page, then in pages to the top 2,000; the home's trips summary stays small.
 * @why Heavy members have tens of thousands of check-ins: the first screen must stay light, and going deep must be possible
 *   but capped, the same way on every list.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => {
  h = await harness();
  await h.signIn("owner");
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
});
afterAll(async () => { await h.close(); });

describe("ranked lists", () => {
  it("the overview snapshot carries each list's top 10", async () => {
    const o = await h.client.json("/api/v1/overview");
    for (const k of ["top_venues", "top_cities", "top_countries", "top_categories"]) expect(o.stats[k].length).toBeLessThanOrEqual(10);
    expect(o.stats.top_venues.length).toBe(10);
  });

  it("serves pages in rank order, carries on from an offset, and stops at the top 2,000", async () => {
    const first = await h.client.json("/api/v1/top/places?offset=0&limit=100");
    expect(first.rows[0].rank).toBe(1);
    expect(first.rows.length).toBeGreaterThan(10);
    const rest = await h.client.json("/api/v1/top/places?offset=10&limit=5");
    expect(rest.rows.map((r: any) => r.rank)).toEqual([11, 12, 13, 14, 15]);
    expect(rest.rows[0].id).toBe(first.rows[10].id);
    const edge = await h.client.json("/api/v1/top/places?offset=1995&limit=100");
    expect(edge.rows.length).toBeLessThanOrEqual(5);
    expect(edge.more).toBe(false);
    expect((await h.client.json("/api/v1/top/places?offset=5000")).rows).toEqual([]);
    expect((await h.client.req("/api/v1/top/limit%201;drop")).status).toBe(404);
    expect((await h.client.json("/api/v1/top/countries?limit=1")).rows[0]).toMatchObject({ rank: 1, name: expect.any(String) });
  });

  it("asks at most 100 a page", async () => {
    const r = await h.client.json("/api/v1/top/places?limit=5000");
    expect(r.rows.length).toBeLessThanOrEqual(100);
  });

  it("the community board shows the top 100 by default and pages from an offset", async () => {
    const b = await h.client.json("/api/v1/community/leaderboard?by=countries&offset=0");
    expect(b.offset).toBe(0);
    expect(b.rows.length).toBeLessThanOrEqual(100);
    const later = await h.client.json("/api/v1/community/leaderboard?by=countries&offset=1999&limit=100");
    expect(later.rows.length).toBeLessThanOrEqual(1);
  });
});

describe("the trips summary", () => {
  it("has the homes, the latest trip and the totals, without every trip", async () => {
    const full = await h.client.json("/api/v1/trips");
    const s = await h.client.json("/api/v1/trips?view=summary");
    expect(s.trips).toBeUndefined();
    expect(s.count).toBe(full.trips.length);
    const newest = full.trips.filter((t: any) => !t.hidden).sort((a: any, b: any) => b.start_ts - a.start_ts)[0];
    expect(s.latest?.id).toBe(newest?.id);
    expect(JSON.stringify(s).length).toBeLessThan(JSON.stringify(full).length / 2);
  });
});

describe("the world's best", () => {
  it("ranks one list across the collections, without repeats, in pages to the top 2,000, with each list's top 10", async () => {
    const anon = h.newClient();
    const w = await anon.json("/api/v1/public/worlds-best");
    expect(w.totals.places).toBeGreaterThan(10);
    expect(w.rows[0].rank).toBe(1);
    expect(w.rows.length).toBeLessThanOrEqual(100);
    const names = w.rows.map((r: any) => `${r.name}|${r.cc}`);
    expect(new Set(names).size).toBe(names.length);
    const next = await anon.json("/api/v1/public/worlds-best?offset=10&limit=5");
    expect(next.rows.map((r: any) => r.rank)).toEqual([11, 12, 13, 14, 15].slice(0, next.rows.length));
    for (const c of w.collections) expect(c.top.length).toBeLessThanOrEqual(10);
    expect(w.method).toMatch(/Wikidata/);
    expect((await anon.req("/api/v1/worlds-best/seen")).status).toBe(401);
    expect(Array.isArray((await h.client.json("/api/v1/worlds-best/seen")).seen)).toBe(true);
  });
});
