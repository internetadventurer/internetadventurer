/**
 * The external API: a member's key reads their own places for another app. Only what its scopes name, at its
 * precision, never inside a privacy zone; the key is shown once, and stops working when revoked.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
let key = "", cityKey = "", app = "";
beforeAll(async () => {
  h = await harness();
  await h.signIn("owner");
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
});
afterAll(async () => { await h.close(); });
const ext = (path: string, k = key, headers: Record<string, string> = {}) => h.newClient().req(`/api/external/v1${path}`, { headers: { authorization: `Bearer ${k}`, ...headers } });

describe("external API", () => {
  it("makes an app, then a credential that is shown once and kept only as a hash", async () => {
    expect((await h.client.post("/api/v1/developer/apps", { name: "" })).status).toBe(400);
    expect((await h.client.post("/api/v1/developer/apps", { name: "My site", website: "javascript:alert(1)" })).status).toBe(400);
    const made = await (await h.client.post("/api/v1/developer/apps", { name: "My site", website: "https://example.com" })).json();
    app = made.apps.find((a: any) => a.name === "My site").id;
    expect((await h.client.post(`/api/v1/developer/apps/${app}/keys`, { scopes: ["everything"] })).status).toBe(400);
    const r = await (await h.client.post(`/api/v1/developer/apps/${app}/keys`, { name: "Production", scopes: ["places", "visits", "lists", "checkins", "checkin", "trips", "stats"] })).json();
    expect(r.key).toMatch(/^ia_key_/);
    key = r.key;
    expect(r.apps.find((a: any) => a.id === app).keys[0]).toMatchObject({ name: "Production", hint: key.slice(-4), precision: "exact" });
    expect(JSON.stringify(await h.client.json("/api/v1/developer/apps"))).not.toContain(key);
    cityKey = (await (await h.client.post(`/api/v1/developer/apps/${app}/keys`, { name: "Widget", scopes: ["places"], precision: "city" })).json()).key;
    // having an app earns the Developer badge
    const { special } = await (await import("../server/features/badges.js")).forMember((await h.client.json("/api/v1/session")).user.id);
    expect(special.map((b) => b.id)).toContain("developer");
  });

  it("reads places with a key and nothing without one", async () => {
    expect((await h.newClient().get("/api/external/v1/places")).status).toBe(401);
    expect((await ext("/places", "ia_key_" + "x".repeat(40))).status).toBe(401);
    const me = await (await ext("/me")).json();
    expect(me).toMatchObject({ app: "My site", precision: "exact" });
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

  it("reads check-ins, trips and stats, and checks in and out", async () => {
    const page = await (await ext("/checkins?limit=3")).json();
    expect(page.checkins).toHaveLength(3);
    expect(page.checkins[0]).toMatchObject({ id: expect.any(String), at: expect.any(Number), at_iso: expect.stringMatching(/Z$/), source: "foursquare", place: { name: expect.any(String) } });
    expect(page.checkins[0].at).toBeGreaterThanOrEqual(page.checkins[2].at);
    const older = await (await ext(`/checkins?limit=3&before=${page.next_before}`)).json();
    expect(older.checkins[0].at).toBeLessThan(page.next_before);
    expect((await (await ext("/trips")).json()).trips.length).toBeGreaterThan(0);
    expect((await (await ext("/stats")).json()).stats.countries).toBeGreaterThan(0);
    const c = h.newClient();
    const auth = { authorization: `Bearer ${key}` };
    const made = await c.req("/api/external/v1/checkins", { method: "POST", headers: auth, json: { venue_id: page.checkins[0].place.id, note: "From my app" } });
    expect(made.status).toBe(201);
    const id = (await made.json()).id;
    expect(id).toMatch(/^ia_/);
    const latest = (await (await ext("/checkins?limit=1")).json()).checkins[0];
    expect(latest).toMatchObject({ id, note: "From my app", source: "internetadventurer" });
    expect((await c.req(`/api/external/v1/checkins/${id}`, { method: "DELETE", headers: auth })).status).toBe(200);
    expect((await c.req("/api/external/v1/checkins", { method: "POST", headers: { authorization: `Bearer ${cityKey}` }, json: { venue_id: "v1" } })).status).toBe(403);
  });

  it("serves open data, an OpenAPI document and MCP tools without a credential", async () => {
    const v = h.newClient();
    expect((await v.get("/api/external/v1/open/search?q=zz")).status).toBe(200);
    const spec = await v.json("/api/external/v1/openapi.json");
    expect(spec.openapi).toBe("3.1.0");
    expect(spec.paths["/checkins"].post.security).toEqual([{ bearer: ["checkin"] }, { oauth: ["checkin"] }]);
    expect(spec.paths["/open/search"].get.security).toEqual([]);
    const rpc = async (m: any, headers: Record<string, string> = {}) => (await v.req("/api/external/mcp", { method: "POST", json: { jsonrpc: "2.0", id: 1, ...m }, headers })).json();
    expect((await rpc({ method: "initialize", params: { protocolVersion: "2025-06-18" } })).result.serverInfo.name).toBe("internetadventurer");
    const { tools } = (await rpc({ method: "tools/list" })).result;
    expect(tools.map((t: any) => t.name)).toEqual(expect.arrayContaining(["search_open_places", "list_places", "check_in"]));
    // no credential: 401 with the challenge that starts OAuth, naming the scope
    const anon = await v.req("/api/external/mcp", { method: "POST", json: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_places", arguments: { limit: 1 } } } });
    expect(anon.status).toBe(401);
    expect(anon.headers.get("www-authenticate")).toMatch(/^Bearer resource_metadata="http.*\/\.well-known\/oauth-protected-resource", scope="places"$/);
    // a credential without the scope: 403 insufficient_scope
    const narrow = await v.req("/api/external/mcp", { method: "POST", json: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "check_in", arguments: {} } },
      headers: { authorization: `Bearer ${cityKey}` } });
    expect(narrow.status).toBe(403);
    expect(narrow.headers.get("www-authenticate")).toContain('error="insufficient_scope", scope="checkin"');
    // a credential sees only the tools its scopes allow, plus open data; privacy zones are never offered over MCP
    const cityTools = (await rpc({ method: "tools/list" }, { authorization: `Bearer ${cityKey}` })).result.tools.map((t: any) => t.name);
    expect(cityTools).toEqual(expect.arrayContaining(["search_open_places", "list_places"]));
    expect(cityTools).not.toContain("check_in");
    expect(tools.map((t: any) => t.name).filter((n: string) => n.includes("privacy_zone"))).toEqual([]);
    expect(tools.find((t: any) => t.name === "update_checkin")?.annotations.destructiveHint).toBe(true);
    // versions are negotiated, not echoed; batches are capped
    expect((await rpc({ method: "initialize", params: { protocolVersion: "1999-01-01" } })).result.protocolVersion).toBe("2025-06-18");
    expect((await v.req("/api/external/mcp", { method: "POST", json: { jsonrpc: "2.0", id: 1, method: "ping" }, headers: { "mcp-protocol-version": "1999-01-01" } })).status).toBe(400);
    expect((await v.req("/api/external/mcp", { method: "POST", json: { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2099-01-01" } }, headers: { "mcp-protocol-version": "2099-01-01" } })).status).toBe(200);
    const badKey = (await rpc({ method: "tools/list" }, { authorization: "Bearer ia_key_notarealkeynotarealkey" })).result.tools.map((t: any) => t.name);
    expect(badKey).toContain("search_open_places");
    expect(badKey).not.toContain("list_places");
    expect((await v.req("/api/external/mcp", { method: "POST", json: Array.from({ length: 11 }, (_, i) => ({ jsonrpc: "2.0", id: i, method: "ping" })) })).status).toBe(400);
    const from = (o: string) => h.app.request("http://ia.test/api/external/mcp", { method: "POST", headers: { origin: o, "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }) });
    // a page on another site can't post to it (the site-wide cross-site write guard, which MCP's Origin rule asks for)
    expect((await from("https://evil.example")).status).toBe(403);
    const mine = await rpc({ method: "tools/call", params: { name: "list_places", arguments: { limit: 1 } } }, { authorization: `Bearer ${key}` });
    expect(mine.result.structuredContent.places).toHaveLength(1);
    expect((await v.req("/api/external/mcp", { method: "POST", json: { jsonrpc: "2.0", method: "notifications/initialized" } })).status).toBe(202);
  });

  it("never shows a place inside a privacy zone, and a revoked key stops at once", async () => {
    const first = (await (await ext("/places?limit=1")).json()).places[0];
    await h.client.post("/api/v1/privacy-zones", { name: "Home", lat: first.lat, lng: first.lng, radius_m: 300 });
    const after = await (await ext("/places?limit=500")).json();
    expect(after.places.map((p: any) => p.id)).not.toContain(first.id);
    const mine = (await h.client.json("/api/v1/developer/apps")).apps.find((a: any) => a.id === app).keys.find((k: any) => k.name === "Production");
    expect(mine.last_used_at).toEqual(expect.any(Number));
    expect(mine.used_this_hour).toBeGreaterThan(0);
    await h.client.req(`/api/v1/developer/keys/${mine.id}`, { method: "DELETE" });
    expect((await ext("/places")).status).toBe(401);
    expect((await ext("/places?limit=1", cityKey)).status).toBe(200);
  });
});
