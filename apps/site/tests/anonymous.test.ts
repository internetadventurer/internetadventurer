/** A signed-out visit costs no function time beyond what the CDN keeps: the session check is answered at the edge, and the
 * data public pages read is the same for everyone and cacheable (visitors ask for games data with ?as=guest). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";
import middleware, { hasSession, visitor } from "../middleware.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe("signed-out visitors", () => {
  it("are answered at the edge when asking who they are, the same as the app would answer", async () => {
    expect(hasSession(null)).toBe(false);
    expect(hasSession("theme=dark; ia_x=1")).toBe(false);
    expect(hasSession("theme=dark; __Secure-better-auth.session_token=abc")).toBe(true);
    expect(hasSession("better-auth.session_token=abc")).toBe(true);
    const r = middleware(new Request("https://internetadventurer.com/api/v1/session")) as Response;
    expect(r.headers.get("x-ia-answered-by")).toBe("middleware");
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    const app = await h.newClient().json("/api/v1/session");
    expect(await r.json()).toEqual({ ...visitor(process.env), configured: app.configured });
    expect(visitor(process.env).user).toBeNull();
    expect(app.user).toBeNull();
  });

  it("get cacheable public data", async () => {
    const c = h.newClient();
    for (const p of ["/api/v1/public/config", "/api/v1/public/indexing", "/api/v1/public/auth-options", "/api/v1/public/home", "/api/v1/community",
      "/api/v1/public/numbers", "/robots.txt", "/sitemap.xml", "/api/v1/public/games/today?as=guest", "/api/v1/public/games/boards?game=guess&span=day&as=guest"]) {
      const r = await c.get(p);
      expect(r.status, p).toBe(200);
      expect(r.headers.get("cache-control"), p).toMatch(/s-maxage=\d+/);
    }
  });

  it("never share a member's own game data through the cache", async () => {
    await h.signIn("owner");
    const mine = await h.client.get("/api/v1/public/games/today");
    expect(mine.headers.get("cache-control")).toBe("no-store");
    expect((await mine.json()).signed_in).toBe(true);
    const shared = await h.client.get("/api/v1/public/games/today?as=guest");
    expect(shared.headers.get("cache-control")).toMatch(/s-maxage/);
    expect((await shared.json()).signed_in).toBe(false);   // ?as=guest ignores the session, so the cached copy is anyone's
  });
});
