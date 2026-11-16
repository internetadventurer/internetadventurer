/** The Content-Security-Policy is built from the configured services: allowed hosts follow the features that are on. */
import { describe, expect, it } from "vitest";
import { API_POLICY, pageHeaders, summary } from "../server/security/csp.ts";

const policy = (env: Record<string, string | undefined>, key = "Content-Security-Policy") => pageHeaders(env).find((h) => h.key === key)!.value;
const directive = (p: string, d: string) => p.match(new RegExp(`(?:^|; )${d} ([^;]*)`))?.[1] ?? "";

describe("content security policy", () => {
  it("allows only what a bare deployment needs", () => {
    const p = policy({});
    expect(directive(p, "connect-src")).toBe("'self' blob: https://tiles.openfreemap.org");
    expect(directive(p, "script-src")).toBe("'self'");
    expect(directive(p, "frame-src")).toBe("'none'");
    expect(p).toContain("frame-ancestors 'none'");
    expect(p).toContain("object-src 'none'");
    expect(p).not.toContain("internetadventurer.com");                 // no wildcard subdomains
    expect(p).not.toContain("mapbox");
    expect(p).not.toContain("google");
  });
  it("adds each service's hosts only when it is configured", () => {
    const p = policy({ MAPBOX_TOKEN: "pk.x", GOOGLE_CLIENT_ID: "id", PMTILES_URL: "https://tiles.example.net/tiles/planet.pmtiles" });
    expect(directive(p, "connect-src")).toContain("https://api.mapbox.com");
    expect(directive(p, "connect-src")).toContain("https://tiles.example.net");
    expect(directive(p, "connect-src")).toContain("https://protomaps.github.io");   // glyphs and sprites
    expect(directive(p, "script-src")).toContain("https://accounts.google.com/gsi/client");
    expect(directive(p, "frame-src")).toBe("https://accounts.google.com/gsi/");
  });
  it("needs no extra host when tiles are served from our own /tiles/ route", () => {
    const p = policy({ PMTILES_URL: "/tiles/planet.pmtiles" });
    expect(directive(p, "connect-src")).toBe("'self' blob: https://tiles.openfreemap.org https://protomaps.github.io");
    expect(summary({ PMTILES_URL: "/tiles/planet.pmtiles" }).services.find((s) => s.name.includes("Protomaps"))).toMatchObject({ on: true });
  });
  it("sends a stricter report-only policy and says where reports go", () => {
    const ro = policy({}, "Content-Security-Policy-Report-Only");
    expect(directive(ro, "img-src")).toBe("'self' data: blob: https://*.4sqi.net https://commons.wikimedia.org https://upload.wikimedia.org");
    expect(ro).toContain("require-trusted-types-for 'script'");
    expect(pageHeaders({}).find((h) => h.key === "Reporting-Endpoints")!.value).toBe('csp="/api/v1/security/csp"');
  });
  it("never allows any host at all, and the API loads nothing", () => {
    for (const env of [{}, { MAPBOX_TOKEN: "x", GOOGLE_CLIENT_ID: "y" }])
      expect(directive(policy(env), "connect-src")).not.toMatch(/(^| )(https:|\*)( |$)/);
    expect(API_POLICY).toMatch(/^default-src 'none'/);
  });
  it("is what vercel.ts deploys: pages get the computed policy, the API and tiles the deny-all one", async () => {
    const config = (await import("../vercel.ts")).default as any;
    const pages = config.headers.find((h: any) => h.source === "/((?!api/|tiles/).*)");
    expect(pages.headers.map((h: any) => h.key)).toEqual(expect.arrayContaining(["Content-Security-Policy", "Content-Security-Policy-Report-Only", "Strict-Transport-Security"]));
    for (const src of ["/api/(.*)", "/tiles/(.*)"])
      expect(config.headers.find((h: any) => h.source === src).headers.find((h: any) => h.key === "Content-Security-Policy").value).toBe(API_POLICY);
    expect(config.rewrites.map((r: any) => r.source)).toContain("/tiles/(.*)");
  });
});
