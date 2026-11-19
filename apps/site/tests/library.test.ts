/**
 * The photo library: every photo with a place, a date, a kind (from the place's category when it says one) and where
 * it came from; the member's own labels win; AI labels only with a key, under the cap, and only for photos it can see.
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
afterAll(async () => { delete process.env.ANTHROPIC_API_KEY; await h.close(); });

describe("photo library", () => {
  it("lists every Foursquare photo with its place, date, source and provenance, by year", async () => {
    const l = await h.client.json("/api/v1/library");
    expect(l.total).toBeGreaterThan(0);
    expect(l.with_provenance).toBe(l.total);
    expect(l.years[0].photos).toBeGreaterThan(0);
    const p = l.photos[0];
    expect(p).toMatchObject({ source: "foursquare", source_label: "Foursquare", provenance: { source: "Foursquare", owner: "you" } });
    expect(p.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(p.thumb).toMatch(/^\/api\/v1\/photos\/.+thumb=1/);
    expect(l.photos.every((x: any) => x.year === l.year)).toBe(true);
    expect(l.sources).toEqual(expect.arrayContaining([expect.objectContaining({ source: "Foursquare" })]));
    expect(l.all_kinds).toContain("food & drink");
  });

  it("takes the kind from the place's category, and the member's own label wins (and can be cleared)", async () => {
    const { kindOf } = await import("../server/features/library.js");
    expect(kindOf("Coffee Shop")).toBe("food & drink");
    expect(kindOf("National Park")).toBe("nature & landscape");
    expect(kindOf("Office")).toBeNull();
    const l = await h.client.json("/api/v1/library");
    const p = l.photos[0];
    await h.client.req("/api/v1/library/label", { method: "PUT", json: { key: p.key, kind: "culture" } });
    let again = (await h.client.json(`/api/v1/library?year=${p.year}`)).photos.find((x: any) => x.key === p.key);
    expect(again).toMatchObject({ kind: "culture", kind_by: "you" });
    expect((await h.client.req("/api/v1/library/label", { method: "PUT", json: { key: p.key, kind: "selfies" } })).status).toBe(400);
    await h.client.req("/api/v1/library/label", { method: "PUT", json: { key: p.key, kind: null } });
    again = (await h.client.json(`/api/v1/library?year=${p.year}`)).photos.find((x: any) => x.key === p.key);
    expect(again.kind_by).not.toBe("you");
    expect((await h.client.json("/api/v1/library?kind=culture")).photos.every((x: any) => x.kind === "culture")).toBe(true);
  });

  it("labels with AI only with a key, and sends nothing (costs nothing) when it can't see any photo", async () => {
    const { parseKinds } = await import("../server/features/library.js");
    expect(parseKinds('{"kinds":["culture","other","a person called Bob"]}', 3)).toEqual(["culture", null, null]);
    expect(parseKinds("no json", 2)).toEqual([null, null]);
    const r = await h.client.post("/api/v1/library/ai-label", {});
    expect(r.status).toBe(409);
    expect((await r.json()).detail).toBe("AI labels aren't available: no ANTHROPIC_API_KEY.");
    process.env.ANTHROPIC_API_KEY = "sk-test";
    const calls = h.fake.aiCalls;
    // this workspace can't reach Foursquare's photo CDN: no thumbnail, so nothing is sent and nothing is spent
    const out = await (await h.client.post("/api/v1/library/ai-label", {})).json();
    expect(out.labelled).toBe(0);
    expect(out.cost_usd).toBe(0);
    expect(h.fake.aiCalls).toBe(calls);
    delete process.env.ANTHROPIC_API_KEY;
  });
});
