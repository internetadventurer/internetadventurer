/**
 * The developer platform: an app's life (development → review → approved, rejected, suspended), OAuth 2.1 with PKCE
 * and a consent screen, signed webhooks with retries and debug tools, location in and out, NDJSON export, usage
 * analytics, Admin › Developers and the gallery.
 */
import { createHash, createHmac, randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
let eve: ReturnType<typeof h.newClient>;
let hook: Server, port = 0;
const got: { headers: Record<string, any>; body: string }[] = [];
let answer = 200;
const ids: Record<string, string> = {};

beforeAll(async () => {
  h = await harness();
  await h.signIn("owner");
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
  eve = h.newClient(); await h.signIn("eve", eve);
  ids.eve = (await eve.json("/api/v1/session")).user.id;
  await h.client.post(`/api/v1/admin/users/${ids.eve}/status`, { status: "approved", notify: false });
  hook = createServer((req, res) => { let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => { got.push({ headers: req.headers, body: b }); res.statusCode = answer; res.end("thanks"); }); });
  await new Promise<void>((ok) => hook.listen(0, "127.0.0.1", () => { port = (hook.address() as any).port; ok(); }));
});
afterAll(async () => { hook?.close(); await h.close(); });

const verifier = randomBytes(32).toString("base64url");
const challenge = createHash("sha256").update(verifier).digest("base64url");
const REDIRECT = "http://localhost:5555/callback";
const authQs = (clientId: string, scope = "checkins places location location.write") =>
  new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: REDIRECT, scope, state: "xyz", code_challenge: challenge, code_challenge_method: "S256" }).toString();
const token = (b: Record<string, string>) => h.newClient().req("/api/oauth/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(b).toString() });

describe("developer platform", () => {
  it("takes an app from development through review to approved, with a note on rejection", async () => {
    const made = await (await h.client.post("/api/v1/developer/apps", { name: "Trip Diary" })).json();
    ids.app = made.id;
    const a = made.apps.find((x: any) => x.id === ids.app);
    ids.client = a.client_id;
    // a client id is 128 random bits: nothing in it comes from the app or its owner
    expect(a).toMatchObject({ state: "development", client_id: expect.stringMatching(/^ia_app_[0-9a-f]{32}$/) });
    expect(a.client_id).not.toContain(ids.app);
    const ACCEPT = { accept_guidelines: made.guidelines_version };
    expect((await h.client.post(`/api/v1/developer/apps/${ids.app}/review`, ACCEPT)).status).toBe(400);   // missing details
    expect((await h.client.req(`/api/v1/developer/apps/${ids.app}`, { method: "PUT", json: { redirect_uris: ["http://evil.example/cb"] } })).status).toBe(400);
    expect((await h.client.req(`/api/v1/developer/apps/${ids.app}`, { method: "PUT", json: { category: "Not a category" } })).status).toBe(400);
    expect((await h.client.req(`/api/v1/developer/apps/${ids.app}`, { method: "PUT", json: { privacy_url: "http://diary.example/privacy" } })).status).toBe(400);
    await h.client.req(`/api/v1/developer/apps/${ids.app}`, { method: "PUT", json: { description: "Turns trips into a diary.", website: "https://diary.example", redirect_uris: [REDIRECT],
      tagline: "Your trips as a diary", category: "Travel journals", logo_url: "https://diary.example/logo.png" } });
    // review needs a privacy policy, terms, and the guidelines accepted (this version)
    expect(await (await h.client.post(`/api/v1/developer/apps/${ids.app}/review`, ACCEPT)).json()).toMatchObject({ detail: expect.stringMatching(/privacy policy, terms of service/) });
    await h.client.req(`/api/v1/developer/apps/${ids.app}`, { method: "PUT", json: { privacy_url: "https://diary.example/privacy", terms_url: "https://diary.example/terms" } });
    expect((await h.client.post(`/api/v1/developer/apps/${ids.app}/review`, {})).status).toBe(400);
    expect((await h.client.post(`/api/v1/developer/apps/${ids.app}/review`, { accept_guidelines: "1999-01-01" })).status).toBe(400);
    const asked = (await (await h.client.post(`/api/v1/developer/apps/${ids.app}/review`, ACCEPT)).json()).apps.find((x: any) => x.id === ids.app);
    expect(asked).toMatchObject({ state: "review", guidelines_version: made.guidelines_version, privacy_url: "https://diary.example/privacy" });
    const admin = await h.client.json("/api/v1/admin/developers");
    expect(admin.waiting).toBe(1);
    expect(await h.client.json("/api/v1/admin/queue")).toMatchObject({ developers: 1 });
    expect(admin.apps.find((x: any) => x.id === ids.app)).toMatchObject({ terms_url: "https://diary.example/terms", guidelines_version: made.guidelines_version });
    expect((await h.client.post(`/api/v1/admin/developers/${ids.app}`, { action: "reject" })).status).toBe(400);   // a note is required
    await h.client.post(`/api/v1/admin/developers/${ids.app}`, { action: "reject", note: "Add a privacy policy link." });
    let mine = (await h.client.json("/api/v1/developer/apps")).apps.find((x: any) => x.id === ids.app);
    expect(mine).toMatchObject({ state: "rejected", review_note: "Add a privacy policy link." });
    await h.client.post(`/api/v1/developer/apps/${ids.app}/review`, ACCEPT);
    await h.client.post(`/api/v1/admin/developers/${ids.app}`, { action: "approve" });
    expect(await h.client.json("/api/v1/admin/queue")).toMatchObject({ developers: 0 });
    await h.client.post(`/api/v1/admin/developers/${ids.app}`, { action: "verify", verified: true });
    mine = (await h.client.json("/api/v1/developer/apps")).apps.find((x: any) => x.id === ids.app);
    expect(mine).toMatchObject({ state: "approved", verified: true });
    expect((await eve.json("/api/v1/admin/developers").catch(() => null))).toBeNull();
  });

  it("lets another member connect it over OAuth with PKCE, giving less than asked, and refreshes with rotation", async () => {
    const seen = await eve.json(`/api/v1/oauth/authorize?${authQs(ids.client)}`);
    expect(seen).toMatchObject({ app: { name: "Trip Diary", verified: true }, scopes: ["checkins", "places", "location", "location.write"], redirect_host: "localhost:5555" });
    expect((await eve.req(`/api/v1/oauth/authorize?${authQs(ids.client).replace("S256", "plain")}`)).status).toBe(400);
    const denied = await eve.json(`/api/v1/oauth/authorize?${authQs(ids.client)}`, { method: "POST", json: { approve: false } });
    expect(new URL(denied.redirect).searchParams.get("error")).toBe("access_denied");
    const ok = await eve.json(`/api/v1/oauth/authorize?${authQs(ids.client)}`, { method: "POST", json: { approve: true, scopes: ["checkins", "location", "location.write", "stats"], precision: "exact" } });
    const back = new URL(ok.redirect);
    expect(back.searchParams.get("state")).toBe("xyz");
    const code = back.searchParams.get("code")!;
    expect((await token({ grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: ids.client, code_verifier: "wrong-verifier-wrong-verifier-wrong-verifier" })).status).toBe(400);
    // the code was spent by the failed attempt? No: a wrong verifier is checked after the code is claimed, so ask again
    const ok2 = await eve.json(`/api/v1/oauth/authorize?${authQs(ids.client)}`, { method: "POST", json: { approve: true, scopes: ["checkins", "location", "location.write", "stats"] } });
    const t = await (await token({ grant_type: "authorization_code", code: new URL(ok2.redirect).searchParams.get("code")!, redirect_uri: REDIRECT, client_id: ids.client, code_verifier: verifier })).json();
    expect(t).toMatchObject({ token_type: "Bearer", expires_in: 3600, scope: "checkins location location.write", access_token: expect.stringMatching(/^ia_at_/), refresh_token: expect.stringMatching(/^ia_rt_/) });
    ids.at = t.access_token; ids.rt = t.refresh_token;
    const me = await h.newClient().json("/api/external/v1/me", { headers: { authorization: `Bearer ${ids.at}` } });
    expect(me).toMatchObject({ app: "Trip Diary", scopes: ["checkins", "location", "location.write"] });
    // places was not granted (the member unticked it), stats was never asked for
    expect((await h.newClient().req("/api/external/v1/places", { headers: { authorization: `Bearer ${ids.at}` } })).status).toBe(403);
    const r = await (await token({ grant_type: "refresh_token", refresh_token: ids.rt, client_id: ids.client })).json();
    expect(r.refresh_token).not.toBe(ids.rt);
    // the old refresh token, presented again, ends the grant
    expect((await token({ grant_type: "refresh_token", refresh_token: ids.rt, client_id: ids.client })).status).toBe(400);
    expect((await token({ grant_type: "refresh_token", refresh_token: r.refresh_token, client_id: ids.client })).status).toBe(400);
    // connect again for the rest of the tests
    const ok3 = await eve.json(`/api/v1/oauth/authorize?${authQs(ids.client)}`, { method: "POST", json: { approve: true } });
    ids.at = (await (await token({ grant_type: "authorization_code", code: new URL(ok3.redirect).searchParams.get("code")!, redirect_uri: REDIRECT, client_id: ids.client, code_verifier: verifier })).json()).access_token;
    expect((await eve.json("/api/v1/oauth/connected")).apps.map((a: any) => a.name)).toEqual(["Trip Diary"]);
    const meta = await h.newClient().json("/.well-known/oauth-authorization-server");
    expect(meta).toMatchObject({ token_endpoint: expect.stringContaining("/api/oauth/token"), code_challenge_methods_supported: ["S256"] });
  });

  it("delivers signed webhooks for a connected member's location, with retries, a test ping and redelivery", async () => {
    const made = await (await h.client.post(`/api/v1/developer/apps/${ids.app}/webhooks`, { url: `http://127.0.0.1:${port}/hook`, events: ["location.added", "checkin.created"] })).json();
    expect(made.secret).toMatch(/^whsec_/);
    ids.hook = made.id;
    const ping = await (await h.client.post(`/api/v1/developer/webhooks/${ids.hook}/test`, {})).json();
    expect(ping.delivery).toMatchObject({ event: "ping", state: "delivered", response_code: 200, response_body: "thanks" });
    // the signature checks out the Standard Webhooks way
    const last = got.at(-1)!;
    const sig = createHmac("sha256", Buffer.from(made.secret.slice(6), "base64")).update(`${last.headers["webhook-id"]}.${last.headers["webhook-timestamp"]}.${last.body}`).digest("base64");
    expect(last.headers["webhook-signature"]).toBe(`v1,${sig}`);
    // Eve's app adds points: the app is told
    const n = got.length;
    const add = await h.newClient().req("/api/external/v1/location/points", { method: "POST", headers: { authorization: `Bearer ${ids.at}` },
      json: { points: [{ t: Math.floor(Date.now() / 1000) - 120, lat: 27.64, lng: -80.39 }, { t: Math.floor(Date.now() / 1000) - 60, lat: 27.641, lng: -80.391 }], source: "shortcuts" } });
    expect(await add.json()).toEqual({ received: 2, added: 2, flagged: 0 });
    for (let i = 0; i < 20 && got.length === n; i++) await new Promise((ok) => setTimeout(ok, 50));
    expect(JSON.parse(got.at(-1)!.body)).toMatchObject({ type: "location.added", member: { handle: expect.any(String) }, data: { added: 2, source: "app:shortcuts" } });
    const trail = await h.newClient().json(`/api/external/v1/location/points?from=${Math.floor(Date.now() / 1000) - 3600}`, { headers: { authorization: `Bearer ${ids.at}` } });
    expect(trail.points).toHaveLength(2);
    // a failing endpoint is retried later; redelivery tries again now
    answer = 500;
    const failed = await (await h.client.post(`/api/v1/developer/webhooks/${ids.hook}/test`, {})).json();
    expect(failed.delivery).toMatchObject({ state: "pending", response_code: 500, attempts: 1 });
    answer = 200;
    const again = await (await h.client.post(`/api/v1/developer/deliveries/${failed.delivery.id}/redeliver`, {})).json();
    expect(again.delivery).toMatchObject({ state: "delivered", attempts: 2 });
    const log = await h.client.json(`/api/v1/developer/webhooks/${ids.hook}/deliveries`);
    expect(log.deliveries.length).toBeGreaterThanOrEqual(3);
    expect((await h.client.post(`/api/v1/developer/apps/${ids.app}/webhooks`, { url: "ftp://x", events: ["ping"] })).status).toBe(400);
    // the developer can show the signing secret again (it's sealed, not hashed); nobody else can
    expect(await h.client.json(`/api/v1/developer/webhooks/${ids.hook}/secret`)).toEqual({ secret: made.secret });
    expect((await eve.req(`/api/v1/developer/webhooks/${ids.hook}/secret`)).status).toBe(404);
  });

  it("streams an export, counts usage by endpoint, and stops a suspended app", async () => {
    const own = await (await h.client.post(`/api/v1/developer/apps/${ids.app}/keys`, { scopes: ["checkins", "places"] })).json();
    const r = await h.newClient().req("/api/external/v1/export/checkins.ndjson", { headers: { authorization: `Bearer ${own.key}` } });
    expect(r.headers.get("content-type")).toContain("application/x-ndjson");
    const lines = (await r.text()).trim().split("\n").map((l) => JSON.parse(l));
    expect(lines.length).toBeGreaterThan(10);
    expect(lines[0]).toMatchObject({ id: expect.any(String), place: { name: expect.any(String) } });
    await new Promise((ok) => setTimeout(ok, 100));
    const u = await h.client.json(`/api/v1/developer/apps/${ids.app}/usage`);
    expect(u.by_op.map((o: any) => o.op)).toEqual(expect.arrayContaining(["exportCheckins", "addTrail", "getMe"]));
    expect(u.by_status.find((s: any) => s.status === 403)).toBeTruthy();
    expect(u.recent[0]).toMatchObject({ method: expect.any(String), path: expect.stringContaining("/api/external/v1/"), status: expect.any(Number) });
    await h.client.post(`/api/v1/admin/developers/${ids.app}`, { action: "suspend", note: "Testing suspension." });
    expect((await h.newClient().req("/api/external/v1/me", { headers: { authorization: `Bearer ${ids.at}` } })).status).toBe(403);
    expect((await eve.req(`/api/v1/oauth/authorize?${authQs(ids.client)}`)).status).toBe(403);
    await h.client.post(`/api/v1/admin/developers/${ids.app}`, { action: "restore" });
  });

  it("answers with RateLimit headers, replays an Idempotency-Key, and tells the app when a member disconnects", async () => {
    const own = await (await h.client.post(`/api/v1/developer/apps/${ids.app}/keys`, { scopes: ["checkins", "checkin"] })).json();
    const auth = { authorization: `Bearer ${own.key}` };
    const me = await h.newClient().req("/api/external/v1/me", { headers: auth });
    expect(me.headers.get("ratelimit-policy")).toMatch(/^"hourly";q=\d+;w=3600$/);
    expect(me.headers.get("ratelimit")).toMatch(/^"hourly";r=\d+;t=\d+$/);
    expect(me.headers.get("access-control-expose-headers")).toContain("ratelimit");
    // a write retried with the same key acts once
    const page = await h.newClient().json("/api/external/v1/checkins?limit=1", { headers: auth });
    const body = { venue_id: page.checkins[0].place.id, note: "Once only" };
    const first = await h.newClient().req("/api/external/v1/checkins", { method: "POST", headers: { ...auth, "idempotency-key": "k-1" }, json: body });
    const again = await h.newClient().req("/api/external/v1/checkins", { method: "POST", headers: { ...auth, "idempotency-key": "k-1" }, json: body });
    expect(first.status).toBe(201);
    expect(again.status).toBe(201);
    expect(again.headers.get("idempotent-replayed")).toBe("true");
    expect((await again.json()).id).toBe((await first.json()).id);
    expect((await h.newClient().req("/api/external/v1/checkins", { method: "POST", headers: { ...auth, "idempotency-key": "k-1" }, json: { ...body, note: "Different" } })).status).toBe(422);
    // the member disconnects: the app's endpoint hears app.disconnected, whatever its scopes
    await h.client.req(`/api/v1/developer/webhooks/${ids.hook}`, { method: "PUT", json: { events: ["location.added", "app.disconnected"], active: true } });
    const n = got.length;
    const conn = (await eve.json("/api/v1/oauth/connected")).apps[0];
    await eve.req(`/api/v1/oauth/connected/${conn.id}`, { method: "DELETE" });
    for (let i = 0; i < 40 && got.length === n; i++) await new Promise((ok) => setTimeout(ok, 50));
    expect(JSON.parse(got.at(-1)!.body)).toMatchObject({ type: "app.disconnected", member: { handle: expect.any(String) }, data: { connection_id: conn.id, by: "member" } });
    expect((await h.newClient().req("/api/external/v1/me", { headers: { authorization: `Bearer ${ids.at}` } })).status).toBe(401);
    const spec = await h.newClient().json("/api/external/v1/openapi.json");
    expect(Object.keys(spec.webhooks)).toContain("app.disconnected");
  });

  it("lists only approved apps that chose the gallery; a development app reaches only its owner", async () => {
    expect((await h.newClient().json("/api/v1/public/apps")).apps.map((a: any) => a.name)).not.toContain("Trip Diary");
    const made = await (await eve.post("/api/v1/developer/apps", { name: "Eve's tool" })).json();
    const client = made.apps[0].client_id;
    await eve.req(`/api/v1/developer/apps/${made.id}`, { method: "PUT", json: { redirect_uris: [REDIRECT], gallery: true } });
    // only Eve can connect her own development app
    expect((await h.client.req(`/api/v1/oauth/authorize?${authQs(client)}`)).status).toBe(403);
    expect((await eve.req(`/api/v1/oauth/authorize?${authQs(client)}`)).status).toBe(200);
    // gallery: true is ignored until approved
    expect((await eve.json("/api/v1/developer/apps")).apps[0].gallery).toBe(false);
  });
});
