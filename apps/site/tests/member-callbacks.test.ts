/**
 * @purpose "Live updates to your site": a member's own signed webhook endpoints, and the signed-in atlas home.
 * @why The callback promises signed, retried deliveries about the member's own account only; the atlas home names the
 *   member's latest city, so it must be theirs alone, and never carry a venue or coordinates.
 */
import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
let eve: any;
let hook: Server, port = 0;
const got: { headers: any; body: string }[] = [];

beforeAll(async () => {
  h = await harness();
  await h.signIn("owner");
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
  eve = h.newClient(); await h.signIn("eve", eve);
  const eveId = (await eve.json("/api/v1/session")).user.id;
  await h.client.post(`/api/v1/admin/users/${eveId}/status`, { status: "approved", notify: false });
  hook = createServer((req, res) => { let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => { got.push({ headers: req.headers, body: b }); res.end("ok"); }); });
  await new Promise<void>((ok) => hook.listen(0, "127.0.0.1", () => { port = (hook.address() as any).port; ok(); }));
});
afterAll(async () => { hook?.close(); await h.close(); });

const waitFor = async (n: number) => { for (let i = 0; i < 40 && got.length <= n; i++) await new Promise((ok) => setTimeout(ok, 50)); };

describe("live updates to your site", () => {
  let id = "", secret = "";

  it("adds a member's own endpoint, signs a test ping the Standard Webhooks way, and keeps it private", async () => {
    const made = await (await h.client.post("/api/v1/account/callbacks", { url: `http://127.0.0.1:${port}/ia` })).json();
    expect(made.secret).toMatch(/^whsec_/);
    expect(made.webhooks[0].events.sort()).toEqual(["checkin.created", "checkin.deleted", "checkins.synced", "location.added"]);
    ({ id, secret } = made);
    const ping = await (await h.client.post(`/api/v1/account/callbacks/${id}/test`, {})).json();
    expect(ping.delivery).toMatchObject({ event: "ping", state: "delivered", response_code: 200 });
    const last = got.at(-1)!;
    const sig = createHmac("sha256", Buffer.from(secret.slice(6), "base64")).update(`${last.headers["webhook-id"]}.${last.headers["webhook-timestamp"]}.${last.body}`).digest("base64");
    expect(last.headers["webhook-signature"]).toBe(`v1,${sig}`);
    // someone else can't read, test or remove it
    expect((await eve.req(`/api/v1/account/callbacks/${id}/secret`)).status).toBe(404);
    expect((await eve.req(`/api/v1/account/callbacks/${id}`, { method: "DELETE" })).status).toBe(404);
    expect((await eve.json("/api/v1/account/callbacks")).webhooks).toEqual([]);
    // the developer dashboard's routes manage apps' endpoints only, not a member's own
    expect((await h.client.req(`/api/v1/developer/webhooks/${id}/secret`)).status).toBe(404);
  });

  it("is told when the member checks in here, with a thin event", async () => {
    const venue = await (await h.client.post("/api/v1/my-places", { name: "Kiosk", lat: 40.03, lng: -2.91 })).json();
    const n = got.length;
    expect((await h.client.post("/api/v1/checkin", { venue_id: venue.id })).ok).toBe(true);
    await waitFor(n);
    expect(JSON.parse(got.at(-1)!.body)).toMatchObject({ type: "checkin.created", data: { id: expect.any(String) } });
  });

  it("only takes events about the member's own account, and up to three sites", async () => {
    expect((await h.client.post("/api/v1/account/callbacks", { url: `http://127.0.0.1:${port}/x`, events: ["app.disconnected"] })).status).toBe(400);
    expect((await h.client.req(`/api/v1/account/callbacks/${id}`, { method: "PUT", json: { events: ["proposal.decided"] } })).status).toBe(400);
    for (const p of ["/b", "/c"]) expect((await h.client.post("/api/v1/account/callbacks", { url: `http://127.0.0.1:${port}${p}` })).status).toBe(201);
    expect((await h.client.post("/api/v1/account/callbacks", { url: `http://127.0.0.1:${port}/d` })).status).toBe(400);
    expect((await h.client.post("/api/v1/account/callbacks", { url: "ftp://example.com" })).status).toBe(400);
  });

  it("removes an endpoint, and the deliveries log is the member's", async () => {
    const log = await h.client.json(`/api/v1/account/callbacks/${id}/deliveries`);
    expect(log.deliveries.length).toBeGreaterThan(0);
    const after = await (await h.client.req(`/api/v1/account/callbacks/${id}`, { method: "DELETE" })).json();
    expect(after.webhooks.map((w: any) => w.id)).not.toContain(id);
  });
});

describe("your atlas", () => {
  it("names the latest city and the counts, and never a venue or coordinates", async () => {
    const home = await h.client.json("/api/v1/atlas/home");
    expect(home.latest).toMatchObject({ cc: expect.any(String), country: expect.any(String), new_country: expect.any(Boolean) });
    expect(Object.keys(home.latest).sort()).toEqual(["at", "cc", "city", "country", "new_country"]);
    expect(home.counts).toMatchObject({ countries: expect.any(Number), checkins: expect.any(Number) });
    expect(home.sources.map((s: any) => s.id)).toEqual(["swarm", "photos", "file", "callback"]);
    expect(home.sources[0].state).toBe("connected");
    expect(JSON.stringify(home)).not.toMatch(/"(lat|lng|venue|venue_id|name)"/);
  });
  it("is the member's own: another member sees their own, empty atlas", async () => {
    const other = await eve.json("/api/v1/atlas/home");
    expect(other.latest).toBeNull();
  });
});
