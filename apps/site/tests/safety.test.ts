/** Safety: off until an emergency circle has someone in it; plans alert that circle when they run late; SOS alerts at
 * once; alert links expire and stop when you're safe; every view of the last-seen page is logged; reports. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
let eve: ReturnType<typeof h.newClient>, max: ReturnType<typeof h.newClient>;
const ids: Record<string, string> = {};

beforeAll(async () => {
  h = await harness();
  await h.signIn("owner");
  ids.owner = (await h.client.json("/api/v1/session")).user.id;
  eve = h.newClient(); max = h.newClient();
  for (const [who, c] of [["eve", eve], ["max", max]] as const) {
    await h.signIn(who, c);
    ids[who] = (await c.json("/api/v1/session")).user.id;
    await h.client.post(`/api/v1/admin/users/${ids[who]}/status`, { status: "approved", notify: false });
  }
  // the owner and Eve are connected (an invite she accepted)
  await h.client.post("/api/v1/connections", { member_id: ids.eve, kind: "invite" });
  const inc = (await eve.json("/api/v1/circles")).incoming[0];
  await eve.post(`/api/v1/connections/${inc.id}/accept`);
});
afterAll(async () => { await h.close(); });

const mail = async () => (await import("../server/features/mailer.js")).outbox;
const cron = () => h.client.json("/api/v1/vercel/cron/schedule", { headers: { authorization: "Bearer cron-secret" } });

describe("safety", () => {
  it("is off until the emergency circle has someone in it", async () => {
    expect((await h.client.json("/api/v1/safety")).on).toBe(false);
    expect((await h.client.post("/api/v1/safety/sos", { confirm: true })).status).toBe(409);
    expect((await h.client.post("/api/v1/safety/plans", { what: "Half Dome", back_by: Math.floor(Date.now() / 1000) + 3600 })).status).toBe(409);
    expect((await h.client.post("/api/v1/circles", { name: "Sneaky", kind: "safety" })).status).toBe(400);   // only through Safety
    const { id } = await h.client.json("/api/v1/safety/setup", { method: "POST", json: {} });
    expect((await h.client.json("/api/v1/safety/setup", { method: "POST", json: {} })).id).toBe(id);   // one emergency circle
    expect((await h.client.req(`/api/v1/circles/${id}/members/${ids.eve}`, { method: "PUT" })).status).toBe(200);
    const s = await h.client.json("/api/v1/safety");
    expect(s).toMatchObject({ on: true, circle: { name: "Emergency" } });
    expect(s.people.map((p: any) => p.id)).toEqual([ids.eve]);
    expect((await eve.json("/api/v1/safety")).for_others.map((p: any) => p.id)).toEqual([ids.owner]);
    // the emergency circle sees none of the owner's history by itself (Eve was also in Friends from the invitation)
    const friends = (await h.client.json("/api/v1/circles")).circles.find((c: any) => c.kind === "friends");
    await h.client.req(`/api/v1/circles/${friends.id}/members/${ids.eve}`, { method: "DELETE" });
    expect((await eve.json(`/api/v1/people/${ids.owner}`)).grant.precision).toBe("none");
  });

  it("a plan that isn't marked safe in time alerts the circle once, with a link that stops when you're safe", async () => {
    const out = await mail(); out.length = 0;
    const soon = Math.floor(Date.now() / 1000) + 2;
    const { id } = await h.client.json("/api/v1/safety/plans", { method: "POST", json: { what: "Hiking Half Dome", place: "Yosemite", back_by: soon, grace_min: 0 } });
    expect((await h.client.post("/api/v1/safety/plans", { what: "Past", back_by: 100 })).status).toBe(400);
    await new Promise((r) => setTimeout(r, 3000));
    expect((await cron()).safety).toEqual({ alerted: 1 });
    expect((await cron()).safety).toEqual({ alerted: 0 });   // once
    const alert = out.find((m) => m.to === "eve@example.com")!;
    expect(alert.subject).toMatch(/hasn't checked in as safe/);
    expect(alert.text).toContain("Hiking Half Dome (Yosemite)");
    expect(alert.text).toContain("never contacts emergency services");
    const token = alert.text.match(/\/seen\/(ias_[\w-]+)/)![1];
    // the link opens the last-seen page without signing in, and the owner sees that it was opened
    const anon = h.newClient();
    const seen = await anon.json(`/api/v1/public/seen/${token}`);
    expect(seen).toMatchObject({ reason: "overdue", member: { id: ids.owner } });
    expect(seen.plans[0]).toMatchObject({ what: "Hiking Half Dome", state: "alerted" });
    expect((await h.client.json("/api/v1/safety")).views[0]).toMatchObject({ via_link: true });
    // marking safe closes the plan and turns the link off
    expect((await h.client.post(`/api/v1/safety/plans/${id}/safe`)).status).toBe(200);
    expect((await anon.get(`/api/v1/public/seen/${token}`)).status).toBe(404);
    expect((await h.client.post(`/api/v1/safety/plans/${id}/safe`)).status).toBe(404);
  });

  it("SOS alerts at once; the circle sees every signal and can add what they saw; others can't", async () => {
    const out = await mail(); out.length = 0;
    expect((await h.client.post("/api/v1/safety/sos", {})).status).toBe(400);   // needs a deliberate confirm
    expect(await h.client.json("/api/v1/safety/sos", { method: "POST", json: { confirm: true } })).toMatchObject({ sent: 1, of: 1 });
    expect(out.at(-1)).toMatchObject({ to: "eve@example.com", subject: expect.stringMatching(/sent an SOS/) });
    // a check-in made here is the newest signal
    await h.client.post("/api/v1/checkin", { name: "Trailhead", lat: 37.7459, lng: -119.5332 });
    const seen = await eve.json(`/api/v1/safety/people/${ids.owner}`);
    expect(seen.signals[0]).toMatchObject({ kind: "checkin", source: "Internet Adventurer", where: "Trailhead" });
    expect((await eve.post(`/api/v1/safety/people/${ids.owner}/reports`, { text: "Saw him at the trailhead at 9" })).status).toBe(201);
    expect((await h.client.json("/api/v1/safety")).reports[0]).toMatchObject({ text: "Saw him at the trailhead at 9" });
    expect((await eve.json(`/api/v1/safety/people/${ids.owner}`)).reports[0].text).toBe("Saw him at the trailhead at 9");
    // Max isn't in the circle
    expect((await max.get(`/api/v1/safety/people/${ids.owner}`)).status).toBe(404);
    expect((await max.post(`/api/v1/safety/people/${ids.owner}/reports`, { text: "x" })).status).toBe(404);
    // the owner can turn a link off early
    const link = (await h.client.json("/api/v1/safety")).links[0];
    expect((await h.client.req(`/api/v1/safety/links/${link.id}`, { method: "DELETE" })).status).toBe(200);
    expect((await h.client.json("/api/v1/safety")).links).toEqual([]);
  });
});
