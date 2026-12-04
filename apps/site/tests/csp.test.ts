/** The Content-Security-Policy is built from the configured services: allowed hosts follow the features that are on. */
import { describe, expect, it, vi } from "vitest";
import { API_POLICY, pageHeaders, summary } from "../server/security/csp.js";

const policy = (env: Record<string, string | undefined>, key = "Content-Security-Policy") => pageHeaders(env).find((h) => h.key === key)!.value;
const directive = (p: string, d: string) => p.match(new RegExp(`(?:^|; )${d} ([^;]*)`))?.[1] ?? "";

describe("content security policy", () => {
  it("allows only what a bare deployment needs", () => {
    const p = policy({});
    expect(directive(p, "connect-src")).toBe("'self' blob: https://tiles.openfreemap.org https://protomaps.github.io");
    expect(directive(p, "script-src")).toMatch(/^'self' 'sha256-[A-Za-z0-9+/]+=*'$/);   // and the theme script's hash, nothing else
    expect(directive(p, "frame-src")).toBe("'none'");
    expect(p).toContain("frame-ancestors 'none'");
    expect(p).toContain("object-src 'none'");
    expect(p).not.toContain("internetadventurer.com");                 // no wildcard subdomains
    expect(p).not.toContain("mapbox");
    expect(p).not.toContain("google");
  });
  it("adds each service's hosts only when it is configured", () => {
    const p = policy({ MAPBOX_PUBLIC_TOKEN: "pk.x", GOOGLE_CLIENT_ID: "id" });
    expect(directive(p, "connect-src")).toContain("https://api.mapbox.com");
    expect(directive(p, "connect-src")).toContain("https://protomaps.github.io");   // glyphs and sprites
    expect(directive(p, "script-src")).toContain("https://accounts.google.com/gsi/client");
    expect(directive(p, "frame-src")).toBe("https://accounts.google.com/gsi/");
  });
  it("needs no tiles host: tiles are always served from our own /tiles/ route (only Protomaps' fonts come from outside)", () => {
    const p = policy({});
    expect(directive(p, "connect-src")).toBe("'self' blob: https://tiles.openfreemap.org https://protomaps.github.io");
    expect(summary({}).services.find((s) => s.name.includes("Protomaps"))).toMatchObject({ on: true });
  });
  it("sends a stricter report-only policy and says where reports go", () => {
    const ro = policy({}, "Content-Security-Policy-Report-Only");
    expect(directive(ro, "img-src")).toBe("'self' data: blob: https://*.4sqi.net https://commons.wikimedia.org https://upload.wikimedia.org");
    expect(ro).toContain("require-trusted-types-for 'script'");
    expect(pageHeaders({}).find((h) => h.key === "Reporting-Endpoints")!.value).toBe('csp="/api/v1/security/csp"');
  });
  it("never allows any host at all, and the API loads nothing", () => {
    for (const env of [{}, { MAPBOX_PUBLIC_TOKEN: "x", GOOGLE_CLIENT_ID: "y" }])
      expect(directive(policy(env), "connect-src")).not.toMatch(/(^| )(https:|\*)( |$)/);
    expect(API_POLICY).toMatch(/^default-src 'none'/);
  });
  it("vercel.json sends the baseline on pages and deny-all on the API and tiles; the middleware adds the computed policy", async () => {
    const { readFileSync } = await import("node:fs");
    const { baseline } = await import("../server/security/csp.js");
    const vercel = JSON.parse(readFileSync("vercel.json", "utf8"));
    const csp = (src: string) => vercel.headers.find((h: any) => h.source === src).headers.find((h: any) => h.key === "Content-Security-Policy").value;
    expect(csp("/((?!api/|tiles/).*)")).toBe(baseline());                       // regenerate vercel.json when the policy code changes
    expect(csp("/api/(.*)")).toBe(API_POLICY);
    expect(csp("/tiles/(.*)")).toBe(API_POLICY);
    expect(baseline()).not.toContain("*.");                                      // no wildcard hosts, even in the baseline
    process.env.MAPBOX_PUBLIC_TOKEN = "pk.test";
    const mw = await import("../middleware.js");
    vi.stubGlobal("fetch", async () => Response.json({ disabled: false }));   // the site switch (middleware reads it for visitors)
    mw.forgetSiteFlag();
    const res = await mw.default(new Request("https://internetadventurer.com/atlas"));
    vi.unstubAllGlobals();
    expect(res.headers.get("content-security-policy")).toContain("https://api.mapbox.com");
    expect(res.headers.get("content-security-policy-report-only")).toContain("require-trusted-types-for 'script'");
    delete process.env.MAPBOX_PUBLIC_TOKEN;
    const m = new RegExp(`^${mw.config.matcher[0]}$`);
    for (const page of ["/", "/atlas", "/users/someone", "/u/someone", "/features"]) expect(m.test(page), page).toBe(true);
    for (const other of ["/api/v1/session", "/tiles/planet.pmtiles", "/assets/index-abc.js", "/sw.js", "/manifest.webmanifest", "/snapshot/x.json"]) expect(m.test(other), other).toBe(false);
  });
  it("allows Mapbox only while MAPBOX_PUBLIC_TOKEN is set", () => {
    expect(directive(policy({}), "connect-src")).not.toContain("https://api.mapbox.com");
    expect(directive(policy({ MAPBOX_PUBLIC_TOKEN: "pk.new" }), "connect-src")).toContain("https://api.mapbox.com");
  });
  it("allows exactly the theme script inline, and the page carries it byte for byte", async () => {
    const { THEME_SCRIPT } = await import("../server/security/csp.js");
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("web/index.html", "utf8")).toContain(`<script>${THEME_SCRIPT}</script>`);
    expect(directive(policy({}), "script-src").split(" ").filter((s) => s.startsWith("'sha256-"))).toHaveLength(1);
    expect(directive(policy({}), "script-src")).not.toContain("'unsafe-inline'");
  });
});
