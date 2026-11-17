/** Rate limits, escalating blocks, failed sign-ins, cross-site writes, body limits and the admin Security panel. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness(); (await import("../server/config.js")).override("limits.rate_limit_scale", 1); });
afterEach(async () => { (await import("../server/config.js")).override("limits.rate_limit_scale", 50); await h.close(); });

const from = (ip: string) => ({ headers: { "x-real-ip": ip } });

describe("security", () => {
  it("limits, escalates to a block, and the administrator can see and lift it", async () => {
    await h.signIn("owner");
    const anon = h.newClient();
    // public reads: 240 a minute per address, then 429 with Retry-After
    let last: Response | undefined;
    for (let i = 0; i < 241; i++) last = await anon.req("/api/v1/public/config", from("203.0.113.7"));
    expect(last!.status).toBe(429);
    expect(Number(last!.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await anon.req("/api/v1/public/config", from("203.0.113.8"))).status).toBe(200);   // another address is fine
    // the sign-in start is limited too, and a browser lands on the login page with a reason
    for (let i = 0; i < 20; i++) await anon.req("/api/authentication/foursquare", from("198.51.100.9"));
    const nav = await anon.req("/api/authentication/foursquare", { headers: { "x-real-ip": "198.51.100.9", accept: "text/html" } });
    expect(nav.status).toBe(303);
    expect(nav.headers.get("location")).toContain("error=rate_limited");

    // five limit hits within the hour block the address
    const { db } = await import("../server/db/client.js");
    const { sql } = await import("drizzle-orm");
    const now = Math.floor(Date.now() / 1000);
    for (let i = 0; i < 4; i++) await db().execute(sql`insert into security_events(at, kind, ip) values (${now}, 'rate_limited', '203.0.113.50')`);
    for (let i = 0; i < 241; i++) await anon.req("/api/v1/public/config", from("203.0.113.50"));
    const { forgetBlocks } = await import("../server/features/security.js");
    forgetBlocks();
    const blocked = await anon.req("/api/v1/session", from("203.0.113.50"));
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).detail).toMatch(/blocked/);

    // failed sign-ins: ten from one address block it
    for (let i = 0; i < 10; i++) await anon.req("/api/authentication/callback/foursquare?error=access_denied&state=x", from("192.0.2.77"));
    forgetBlocks();
    expect((await anon.req("/api/v1/session", from("192.0.2.77"))).status).toBe(429);

    // Admin → Security
    const s = await h.client.json("/api/v1/admin/security");
    expect(s.blocks.map((b: any) => b.value)).toEqual(expect.arrayContaining(["203.0.113.50", "192.0.2.77"]));
    expect(s.last_24h.map((k: any) => k.kind)).toEqual(expect.arrayContaining(["rate_limited", "auto_block", "sign_in_failed"]));
    expect(s.rules.length).toBeGreaterThan(5);
    await h.client.json("/api/v1/admin/security/unblock", { method: "POST", json: { kind: "ip", value: "203.0.113.50" } });
    forgetBlocks();
    expect((await anon.req("/api/v1/session", from("203.0.113.50"))).status).toBe(200);
    // manual blocks: by address and by account (never yourself)
    expect((await h.client.post("/api/v1/admin/security/block", { kind: "ip", value: "not an ip" })).status).toBe(400);
    const me = (await h.client.json("/api/v1/session")).user.id;
    expect((await h.client.post("/api/v1/admin/security/block", { kind: "user", value: me })).status).toBe(400);
    await h.client.json("/api/v1/admin/security/block", { method: "POST", json: { kind: "ip", value: "198.51.100.200", minutes: 10, reason: "testing" } });
    forgetBlocks();
    expect((await anon.req("/api/v1/public/config", from("198.51.100.200"))).status).toBe(429);
    // the administrator is never locked out, even from a blocked address
    expect((await h.client.req("/api/v1/admin/security", from("198.51.100.200"))).status).toBe(200);
    expect((await anon.get("/api/v1/admin/security")).status).toBe(401);
  });

  it("refuses cross-site writes and oversized bodies", async () => {
    await h.signIn("owner");
    const cross = await h.app.request("http://ia.test/api/v1/sync/restart", { method: "POST", headers: { origin: "https://evil.example", "content-type": "application/json" }, body: "{}" });
    expect(cross.status).toBe(403);
    const same = await h.client.req("/api/v1/public/games/practice", { method: "POST" });   // the client sends its own origin
    expect(same.status).not.toBe(403);
    const big = await h.client.req("/api/v1/public/games/guess", { method: "POST", json: { ctx: "guess", pad: "x".repeat(600 * 1024) } });
    expect(big.status).toBe(413);
  });
});
