/** Map tiles served from our own origin (byte ranges streamed from R2), and Content-Security-Policy reports. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";
import { FAKE_PORT } from "./setup.js";

const fake = `http://127.0.0.1:${FAKE_PORT}`;
const ENV = { S3_ENDPOINT: `${fake}/s3`, S3_BUCKET: "ia", AWS_ACCESS_KEY_ID: "k", AWS_SECRET_ACCESS_KEY: "s" };
let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { Object.assign(process.env, ENV); h = await harness(); });
afterAll(async () => { for (const k of [...Object.keys(ENV), "TILES_BUCKET", "PMTILES_URL"]) delete process.env[k]; await h.close(); });

const PLANET = new Uint8Array(Array.from({ length: 1000 }, (_, i) => i % 251));

describe("self-hosted tiles at /tiles/", () => {
  it("streams byte ranges from the bucket's tiles/ folder, and only byte ranges", async () => {
    h.fake.s3.set("tiles/planet.pmtiles", { body: PLANET, type: "application/octet-stream" });
    const c = h.newClient();
    const r = await c.req("/tiles/planet.pmtiles", { headers: { Range: "bytes=10-19" } });
    expect(r.status).toBe(206);
    expect(r.headers.get("content-range")).toBe("bytes 10-19/1000");
    expect(r.headers.get("content-type")).toBe("application/vnd.pmtiles");
    expect(r.headers.get("cache-control")).toMatch(/max-age=86400/);
    expect([...new Uint8Array(await r.arrayBuffer())]).toEqual([...PLANET.slice(10, 20)]);
    expect((await c.get("/tiles/planet.pmtiles")).status).toBe(416);                       // no whole-planet downloads
    expect((await c.req("/tiles/planet.pmtiles", { method: "HEAD" })).status).toBe(200);
    expect((await c.req("/tiles/../backups/latest.json", { headers: { Range: "bytes=0-1" } })).status).toBe(404);
    expect((await c.req("/tiles/missing.pmtiles", { headers: { Range: "bytes=0-1" } })).status).toBe(404);
  });
  it("reads a separate tiles bucket when TILES_BUCKET is set, and steps down to OpenFreeMap in minimal mode", async () => {
    process.env.TILES_BUCKET = "ia-tiles";
    h.fake.bucket("ia-tiles").set("planet.pmtiles", { body: PLANET, type: "application/octet-stream" });
    const r = await h.newClient().req("/tiles/planet.pmtiles", { headers: { Range: "bytes=0-3" } });
    expect(r.status).toBe(206);
    delete process.env.TILES_BUCKET;
    process.env.PMTILES_URL = "/tiles/planet.pmtiles";
    await h.signIn("owner");
    await h.client.json("/api/v1/admin/map", { method: "POST", json: { provider: "protomaps" } });
    const costs = await import("../server/features/costs.js");
    expect((await h.newClient().json("/api/v1/public/config")).map).toMatchObject({ provider: "protomaps", pmtiles_url: "/tiles/planet.pmtiles" });
    await h.client.json("/api/v1/admin/costs", { method: "POST", json: { mode: "minimal" } });
    await costs.mode();
    expect((await h.newClient().json("/api/v1/public/config")).map.provider).toBe("openfreemap");
    await h.client.json("/api/v1/admin/costs", { method: "POST", json: { mode: "auto" } });
    expect((await h.client.json("/api/v1/admin/costs")).spend.usage.tile_requests).toBeGreaterThanOrEqual(0);
  });
});

describe("content security policy reports", () => {
  it("logs violations once per directive and host, in both report formats, and shows the policy in Admin", async () => {
    const c = h.newClient();
    const modern = [{ type: "csp-violation", body: { documentURL: "http://ia.test/atlas", effectiveDirective: "img-src", blockedURL: "https://evil.example/x.png", disposition: "enforce" } },
      { type: "csp-violation", body: { documentURL: "http://ia.test/atlas", effectiveDirective: "img-src", blockedURL: "https://evil.example/y.png", disposition: "enforce" } }];
    let r = await c.req("/api/v1/security/csp", { method: "POST", body: JSON.stringify(modern), headers: { "content-type": "application/reports+json" } });
    expect(r.status).toBe(204);
    r = await c.req("/api/v1/security/csp", { method: "POST", body: JSON.stringify({ "csp-report": { "document-uri": "http://ia.test/trips", "effective-directive": "img-src", "blocked-uri": "https://cdn.example/a.jpg", disposition: "report" } }), headers: { "content-type": "application/csp-report" } });
    expect(r.status).toBe(204);
    expect((await c.req("/api/v1/security/csp", { method: "POST", body: "not json" })).status).toBe(204);
    await h.signIn("owner");
    const s = await h.client.json("/api/v1/admin/security");
    const csp = s.events.filter((e: any) => e.kind.startsWith("csp_"));
    expect(csp.map((e: any) => [e.kind, e.detail, e.path])).toEqual(expect.arrayContaining([
      ["csp_violation", "img-src https://evil.example", "/atlas"], ["csp_report_only", "img-src https://cdn.example", "/trips"]]));
    expect(csp.filter((e: any) => e.detail === "img-src https://evil.example")).toHaveLength(1);   // sampled
    expect(s.csp.enforced).toMatch(/^default-src 'self'/);
    expect(s.csp.services.map((x: any) => x.name)).toContain("Mapbox");
  });
});
