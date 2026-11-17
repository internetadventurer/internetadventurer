/** Mapbox: vector style choice in Admin › Operations, and world search that is shown live but never stored or cached. */
import { afterEach, describe, expect, it, vi } from "vitest";
import * as basemap from "../server/features/basemap.js";
import * as search from "../server/features/search.js";

afterEach(() => { vi.unstubAllGlobals(); delete process.env.MAPBOX_PUBLIC_TOKEN; delete process.env.MAPBOX_SECRET_TOKEN; });

describe("mapbox basemap", () => {
  it("is only offered with a token, and saves a known style", async () => {
    await expect(basemap.save("mapbox", "streets-v12")).rejects.toThrow(/isn't set up/);
    process.env.MAPBOX_PUBLIC_TOKEN = "pk.test";
    await expect(basemap.save("mapbox", "comic-sans-v1")).rejects.toThrow(/Unknown Mapbox style/);
    await basemap.save("mapbox", "outdoors-v12");
    expect(await basemap.publicConfig()).toEqual({ provider: "mapbox", mapbox_token: "pk.test", mapbox_style: "outdoors-v12" });
    await basemap.save("openfreemap");
    expect(await basemap.publicConfig()).toEqual({ provider: "openfreemap" });
    expect(await basemap.mapboxStyle()).toBe("outdoors-v12");   // remembered for next time
    await basemap.save("mapbox", "light-v11"); await basemap.save("openfreemap");   // leave the shared database as found
  });
});

describe("mapbox world search", () => {
  const stub = () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: URL | string) => {
      calls.push(String(url));
      return new Response(JSON.stringify({ features: [{ id: "dXJu", geometry: { coordinates: [139.7, 35.66] }, properties: { name: "Shibuya", place_formatted: "Tokyo, Japan" } }] }), { status: 200 });
    });
    return calls;
  };

  it("needs a server token and a signed-in member", async () => {
    const calls = stub();
    expect((await search.search("shibuya", "u1")).hits.world).toEqual([]);
    process.env.MAPBOX_SECRET_TOKEN = "sk.test";
    expect((await search.search("shibuya", null)).hits.world).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("returns places with a Google Maps link, and never fails search when Mapbox does", async () => {
    process.env.MAPBOX_SECRET_TOKEN = "sk.test";
    const calls = stub();
    const r = await search.search("shibuya", "u1");
    expect(calls[0]).toContain("/search/geocode/v6/forward");
    expect(r.hits.world[0]).toMatchObject({ kind: "world", title: "Shibuya", subtitle: "Tokyo, Japan" });
    expect(r.hits.world[0].href).toBe("https://www.google.com/maps/search/?api=1&query=35.66%2C139.7");
    vi.stubGlobal("fetch", async () => { throw new Error("down"); });
    expect((await search.search("shibuya", "u1")).hits.world).toEqual([]);
  });
});
