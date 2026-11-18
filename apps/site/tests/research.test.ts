/** Weekly Firecrawl research (sticker catalog, list checks, failed-source fills, health) and search-engine settings. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness(); });
afterEach(async () => { delete process.env.FIRECRAWL_API_KEY; await h.close(); });

describe("weekly research", () => {
  it("runs each job within the weekly credit budget and records what it found", async () => {
    await h.signIn("owner");
    await h.client.post("/api/v1/sync/restart");
    await h.drain();
    const { db } = await import("../server/db/client.js");
    await db().execute(sql`insert into site_sources(source, status, at, count, detail) values ('us_sp:CA', 'error', 1, null, 'timeout')
      on conflict (source) do update set status = 'error'`);
    // without a key only the free health check runs
    let r = await h.client.json("/api/v1/admin/research");
    expect(r).toMatchObject({ enabled: false, budget: 240, used: 0 });
    process.env.FIRECRAWL_API_KEY = "fc-test";
    r = await (await h.client.post("/api/v1/admin/research/run")).json();
    expect(r.run.finished).toBeTruthy();
    expect(r.results.health.sources.map((s: any) => s.name)).toContain("Wikidata SPARQL");
    expect(r.results.stickers).toMatchObject({ ok: true, found: 3, added: 1 });   // Night Owl is new; Sunny and Mile High are known
    const owl = (await db().execute(sql`select id, image, tease from stickers where name = 'Night Owl'`)).rows[0] as any;
    expect(owl).toMatchObject({ id: "fc:night-owl", tease: "Check in after 3am" });
    expect(r.results["list:gardens"]).toMatchObject({ ok: true, checked: 5, matched: 4 });
    expect(r.results["list:gardens"].missing.map((p: any) => p.name)).toEqual(["Imaginary Garden of Tests"]);
    expect(r.results["fill:us_sp:CA"]).toMatchObject({ ok: true, parks: 1 });
    const src = (await db().execute(sql`select status, count, detail from site_sources where source = 'us_sp:CA'`)).rows[0];
    expect(src).toMatchObject({ status: "ok", count: 1, detail: "Wikipedia via Firecrawl" });
    expect(r.used).toBeGreaterThan(0);
    expect(r.used).toBeLessThanOrEqual(240);
    // the "still to unlock" shelf now includes researched stickers
    const me = await h.client.json("/api/v1/stickers");
    expect(me.missing.map((s: any) => s.name)).toContain("Night Owl");
    // a tight budget stops the run for the week instead of overspending
    const cap = r.used + 3;
    await h.client.json("/api/v1/admin/settings", { method: "POST", json: { values: { "limits.firecrawl_weekly_credits": cap } } });
    const calls = h.fake.firecrawlCalls.length;
    r = await (await h.client.post("/api/v1/admin/research/run")).json();
    expect(r.used).toBeLessThanOrEqual(cap);
    expect(Object.values(r.results).some((x: any) => /budget/.test(x.detail ?? ""))).toBe(true);
    expect(h.fake.firecrawlCalls.length - calls).toBeLessThanOrEqual(1);
  });

  it("keeps search engines out by default, with admin switches for the site and for people pages", async () => {
    let t = await (await h.client.get("/robots.txt")).text();
    expect(t).toMatch(/Disallow: \/\n/);
    expect(await h.client.json("/api/v1/public/indexing")).toMatchObject({ site: false, people: false, people_paths: expect.arrayContaining(["/u/"]) });
    await h.signIn("owner");
    await h.client.req("/api/v1/admin/settings/indexing", { method: "PUT", json: { site: true } });
    t = await (await h.client.get("/robots.txt")).text();
    expect(t).toMatch(/Allow: \//);
    expect(t).toMatch(/Disallow: \/u\//);
    expect(t).toMatch(/Disallow: \/j\//);
    await h.client.req("/api/v1/admin/settings/indexing", { method: "PUT", json: { people: true } });
    t = await (await h.client.get("/robots.txt")).text();
    expect(t).not.toMatch(/Disallow: \/u\//);
    expect(t).toMatch(/Disallow: \/j\//);   // private share links are never indexed
    expect((await h.client.json("/api/v1/admin/settings")).indexing).toEqual({ site: true, people: true });
    expect(t).toMatch(/Sitemap: https?:\/\/[^\s]+\/sitemap\.xml/);
    // the sitemap: the content pages, the community and every public explorer, cached at the CDN
    const r = await h.newClient().get("/sitemap.xml");
    expect(r.headers.get("content-type")).toMatch(/application\/xml/);
    expect(r.headers.get("cache-control")).toMatch(/s-maxage=3600/);
    const xml = await r.text();
    for (const p of ["/</loc>", "/features</loc>", "/use-cases</loc>", "/games</loc>", "/built-with</loc>", "/community</loc>", "/privacy-policy</loc>"]) expect(xml).toContain(p);
    expect(xml).not.toMatch(/\/j\/|\/account|\/administration/);
    // people pages off: no community or explorers; the site off: an empty sitemap
    await h.client.req("/api/v1/admin/settings/indexing", { method: "PUT", json: { people: false } });
    const { sitemapXml } = await import("../server/features/settings.js");
    expect(sitemapXml({ site: true, people: true }, "https://x.test", [{ handle: "ann b", updated: 1_700_000_000 }]))
      .toContain("<loc>https://x.test/u/ann%20b</loc><lastmod>2023-11-14</lastmod>");   // public explorers, with when their stats last changed
    expect(sitemapXml({ site: true, people: false }, "https://x.test", [{ handle: "ann", updated: 1 }])).not.toMatch(/\/u\/ann|x\.test\/community</);
    expect(sitemapXml({ site: false, people: false }, "https://x.test", [])).not.toMatch(/<url>/);
  });
});
