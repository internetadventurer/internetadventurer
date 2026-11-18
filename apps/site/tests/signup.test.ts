/** Our own accounts: sign up with email and password, confirm the address, reset a password, and connect Foursquare to import. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness({ defaults: true }); });
afterAll(async () => { await h.close(); });
const mail = async () => (await import("../server/features/mailer.js")).outbox;
const linkIn = (text: string) => new URL(text.match(/https?:\/\/\S+/)![0]);

describe("our own accounts", () => {
  it("signs up with email and password, confirms the address, and the first account is the administrator", async () => {
    const box = await mail(); box.length = 0;
    const c = h.newClient();
    const r = await c.post("/api/authentication/sign-up/email", { name: "Dana Owner", email: "dana@example.com", password: "a-long-passphrase" });
    expect(r.status).toBe(200);
    // no session until the address is confirmed
    expect((await c.json("/api/v1/session")).user).toBeNull();
    const signin = await c.post("/api/authentication/sign-in/email", { email: "dana@example.com", password: "a-long-passphrase" });
    expect(signin.status).toBe(403);
    const m = box.find((x) => x.to === "dana@example.com")!;
    expect(m.subject).toBe("Confirm your email for Internet Adventurer");
    const v = linkIn(m.text);
    await c.get(`${v.pathname}${v.search}`);
    const me = (await c.json("/api/v1/session")).user;
    expect(me).toMatchObject({ name: "Dana Owner", role: "admin", public: false, fsq_id: null });
    const con = await c.json("/api/v1/account/connections");
    expect(con).toMatchObject({ password: true, sources: [{ id: "foursquare", connected: false }] });
  });

  it("later sign-ups wait for approval; a short password is refused", async () => {
    const c = h.newClient();
    expect((await c.post("/api/authentication/sign-up/email", { name: "Eve", email: "eve@example.com", password: "short" })).status).toBe(400);
    expect((await c.post("/api/authentication/sign-up/email", { name: "Eve", email: "eve@example.com", password: "another-long-one" })).status).toBe(200);
    const box = await mail();
    const v = linkIn(box.filter((x) => x.to === "eve@example.com").at(-1)!.text);
    await c.get(`${v.pathname}${v.search}`);
    expect((await c.json("/api/v1/session")).user).toMatchObject({ role: "pending" });
  });

  it("resets a forgotten password by email", async () => {
    const box = await mail(); box.length = 0;
    const c = h.newClient();
    expect((await c.post("/api/authentication/request-password-reset", { email: "dana@example.com", redirectTo: "/authentication/reset" })).status).toBe(200);
    const m = box.find((x) => x.to === "dana@example.com")!;
    expect(m.subject).toBe("Reset your Internet Adventurer password");
    const token = linkIn(m.text).pathname.split("/").pop()!;
    expect((await c.post("/api/authentication/reset-password", { token, newPassword: "a-brand-new-passphrase" })).status).toBe(200);
    expect((await c.post("/api/authentication/sign-in/email", { email: "dana@example.com", password: "a-brand-new-passphrase" })).status).toBe(200);
    expect((await c.json("/api/v1/session")).user.email).toBe("dana@example.com");
  });

  it("Foursquare can't create accounts on the real site; a signed-in member connects it to import", async () => {
    await (await import("../server/config.js")).save({ "auth.foursquare_signup": false });
    const anon = h.newClient();
    h.fake.nextWho = "max";
    const start = await anon.get("/api/authentication/foursquare");
    const auth = await fetch(start.headers.get("location")!, { redirect: "manual" });
    const back = new URL(auth.headers.get("location")!);
    await anon.get(`${back.pathname}${back.search}`);
    expect((await anon.json("/api/v1/session")).user).toBeNull();
    // Dana (signed in with her password) connects Foursquare
    const c = h.newClient();
    await c.post("/api/authentication/sign-in/email", { email: "dana@example.com", password: "a-brand-new-passphrase" });
    h.fake.nextWho = "owner";
    const link = await c.json("/api/authentication/link-social", { method: "POST", json: { provider: "foursquare", callbackURL: "/account?connected=foursquare" } });
    const fq = await fetch(link.url, { redirect: "manual" });
    const cb = new URL(fq.headers.get("location")!);
    const done = await c.get(`${cb.pathname}${cb.search}`);
    expect(done.headers.get("location"), String(done.headers.get("location"))).toContain("/account?connected=foursquare");
    expect((await c.json("/api/v1/account/connections")).sources[0]).toMatchObject({ connected: true });
    expect((await c.json("/api/v1/session")).user.fsq_id).toBeTruthy();
  });
});
