/**
 * Disabled public site (Admin › Settings › Public site): visitors get only the logo, every public page sends them back
 * to it, search engines are shut out, and approved members keep everything.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
let mw: typeof import("../middleware.js");
beforeAll(async () => {
  h = await harness();
  mw = await import("../middleware.js");
  await h.signIn("owner");
  // indexing allowed, so the tests show the disabled site overrides it
  expect((await h.client.json("/api/v1/admin/settings/indexing", { method: "PUT", json: { site: true, people: true } })).indexing).toMatchObject({ site: true, people: true });
});
afterAll(async () => { await h.close(); });
afterEach(() => { vi.unstubAllGlobals(); mw.forgetSiteFlag(); });

const set = (disabled: boolean) => h.client.json("/api/v1/admin/settings", { method: "POST", json: { values: { "site.disabled": disabled } } });
const visit = (path: string, cookie?: string) =>
  mw.default(new Request(`https://internetadventurer.com${path}`, { headers: cookie ? { cookie } : {} }));
const flag = (disabled: boolean) => vi.stubGlobal("fetch", async () => Response.json({ disabled }));

describe("disabled public site", () => {
  it("is off by default and switched in Admin › Settings, published at a briefly cached public endpoint", async () => {
    let r = await h.newClient().get("/api/v1/public/site");
    expect(await r.json()).toEqual({ disabled: false });
    expect(r.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=30");
    const s = (await set(true)).settings.find((x: any) => x.key === "site.disabled");
    expect(s).toMatchObject({ value: true, source: "admin", group: "site" });
    r = await h.newClient().get("/api/v1/public/site");
    expect(await r.json()).toEqual({ disabled: true });
    expect((await h.newClient().req("/api/v1/admin/settings", { method: "POST", json: { values: { "site.disabled": false } } })).status).toBe(401);
    await set(false);
  });

  it("shuts search engines out while disabled, whatever the indexing switches say", async () => {
    const v = h.newClient();
    expect(await (await v.get("/robots.txt")).text()).toContain("Allow: /");             // indexing on while the site is up
    await set(true);
    expect(await (await v.get("/robots.txt")).text()).toMatch(/Disallow: \/\n/);
    expect(await (await v.get("/sitemap.xml")).text()).not.toContain("<url>");
    expect(await v.json("/api/v1/public/indexing")).toMatchObject({ site: false, people: false });
    await set(false);
  });

  it("gives visitors only the logo at / and sends every other public page back to it", async () => {
    flag(true);
    const home = await visit("/");
    expect(home.headers.get("x-middleware-rewrite")).toBe("https://internetadventurer.com/off.html");
    expect(home.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(home.headers.get("content-security-policy")).toBeTruthy();   // pages keep their security policy
    for (const p of ["/community", "/games", "/features", "/users/someone", "/u/someone", "/privacy-policy", "/atlas"]) {
      const r = await visit(p);
      expect(r.status, p).toBe(307);
      expect(r.headers.get("location"), p).toBe("/");
      expect(r.headers.get("cache-control"), p).toBe("private, no-store");   // nothing cached once the site is back
    }
  });

  it("keeps sign-in, shared journals and members' sessions working", async () => {
    flag(true);
    for (const p of ["/authentication/login", "/j/abc123"]) expect((await visit(p)).headers.get("x-middleware-next"), p).toBe("1");
    const member = await visit("/community", "__Secure-better-auth.session_token=abc");
    expect(member.headers.get("x-middleware-next")).toBe("1");
  });

  it("lets everything through when the site is on, and when the switch can't be read", async () => {
    flag(false);
    expect((await visit("/community")).headers.get("x-middleware-next")).toBe("1");
    mw.forgetSiteFlag();
    vi.stubGlobal("fetch", async () => { throw new Error("network down"); });
    expect((await visit("/")).headers.get("x-middleware-rewrite")).toBeNull();
  });

  it("reads the switch once per 15 seconds, not per page", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", async () => { calls++; return Response.json({ disabled: true }); });
    for (let i = 0; i < 5; i++) await visit("/games");
    expect(calls).toBe(1);
  });
});
