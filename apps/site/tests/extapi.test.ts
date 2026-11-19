/**
 * The external API: a member's key reads their own places for another app. Only what its scopes name, at its
 * precision, never inside a privacy zone; the key is shown once, and stops working when revoked.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
let key = "", cityKey = "";
beforeAll(async () => {
  h = await harness();
  await h.signIn("owner");
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
});
afterAll(async () => { await h.close(); });
const ext = (path: string, k = key, headers: Record<string, string> = {}) => h.newClient().req(`/api/external/v1${path}`, { headers: { authorization: `Bearer ${k}`, ...headers } });

describe("external API", () => {
  it("makes a key that is shown once and kept only as a hash", async () => {
    expect((await h.client.post("/api/v1/api-keys", { name: "", scopes: ["places"] })).status).toBe(400);
    expect((await h.client.post("/api/v1/api-keys", { name: "My site", scopes: ["everything"] })).status).toBe(400);
    const r = await (await h.client.post("/api/v1/api-keys", { name: "My site", scopes: ["places", "visits", "lists"] })).json();
    expect(r.key).toMatch(/^ia_key_/);
    key = r.key;
    expect(r.keys[0]).toMatchObject({ name: "My site", hint: key.slice(-4), precision: "exact" });
    expect(JSON.stringify(await h.client.json("/api/v1/api-keys"))).not.toContain(key);
    cityKey = (await (await h.client.post("/api/v1/api-keys", { name: "Widget", scopes: ["places"], precision: "city" })).json()).key;
  });

  it("reads places with a key and nothing without one", async () => {
    expect((await h.newClient().get("/api/external/v1/places")).status).toBe(401);
    expect((await ext("/places", "ia_key_" + "x".repeat(40))).status).toBe(401);
    const me = await (await ext("/me")).json();
    expect(me).toMatchObject({ scopes: ["places", "visits", "lists"], precision: "exact" });
    const r = await ext("/places?limit=2");
    expect(r.status).toBe(200);
    expect(r.headers.get("access-control-allow-origin")).toBe("*");
    const page = await r.json();
    expect(page.places).toHaveLength(2);
    expect(page.places[0]).toMatchObject({ id: expect.any(String), name: expect.any(String), lat: expect.any(Number), visits: expect.any(Number), first_visit: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) });
    expect(page.next_cursor).toBe(page.places[1].id);
    const next = await (await ext(`/places?limit=2&cursor=${page.next_cursor}`)).json();
    expect(next.places[0].id > page.places[1].id).toBe(true);
    const geo = await (await ext("/places.geojson?limit=3")).json();
    expect(geo.features[0]).toMatchObject({ type: "Feature", geometry: { type: "Point", coordinates: [expect.any(Number), expect.any(Number)] } });
    expect(geo.features[0].properties.lat).toBeUndefined();
    const one = await (await ext(`/places?cc=${page.places[0].cc}&limit=500`)).json();
    expect(one.places.every((p: any) => p.cc === page.places[0].cc)).toBe(true);
  });

  it("keeps to the key's scopes and precision", async () => {
    const r = await (await ext("/places?limit=3", cityKey)).json();
    expect(r.places[0].city !== undefined).toBe(true);
    for (const p of r.places) { expect(p.lat).toBeUndefined(); expect(p.address).toBeUndefined(); expect(p.visits).toBeUndefined(); }
    expect((await ext("/lists", cityKey)).status).toBe(403);
    expect((await ext("/places.geojson", cityKey)).status).toBe(403);
    const ls = await (await ext("/lists")).json();
    expect(ls.lists).toEqual(expect.any(Array));
    if (ls.lists.length) expect((await (await ext(`/lists/${ls.lists[0].id}`)).json()).places).toEqual(expect.any(Array));
    expect((await ext("/lists/nope")).status).toBe(404);
  });

  it("never shows a place inside a privacy zone, and a revoked key stops at once", async () => {
    const first = (await (await ext("/places?limit=1")).json()).places[0];
    await h.client.post("/api/v1/privacy-zones", { name: "Home", lat: first.lat, lng: first.lng, radius_m: 300 });
    const after = await (await ext("/places?limit=500")).json();
    expect(after.places.map((p: any) => p.id)).not.toContain(first.id);
    const { keys } = await h.client.json("/api/v1/api-keys");
    const mine = keys.find((k: any) => k.name === "My site");
    expect(mine.last_used_at).toEqual(expect.any(Number));
    await h.client.req(`/api/v1/api-keys/${mine.id}`, { method: "DELETE" });
    expect((await ext("/places")).status).toBe(401);
    expect((await ext("/places?limit=1", cityKey)).status).toBe(200);
  });
});
