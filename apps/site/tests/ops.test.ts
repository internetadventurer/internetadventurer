/** Operations: admin fleet + drill-down, the member's plain summary, conditional GETs and the single-pass lease. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness(); });
afterEach(async () => { await h.close(); });

const synced = async () => {
  await h.signIn("owner");
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
};

describe("operations", () => {
  it("gives the administrator the fleet and a per-member drill-down, and members a plain summary", async () => {
    await synced();
    const c = h.client;
    const { members } = await c.json("/api/v1/admin/ops");
    expect(members).toHaveLength(1);
    expect(members[0]).toMatchObject({ handle: "d-owner", status: "approved", running: false });
    expect(members[0].calls.last_hour).toBeGreaterThan(0);
    const d = await c.json(`/api/v1/admin/users/${members[0].id}/ops`);
    expect(d.queue.stages.find((s: any) => s.kind === "checkins_page").done).toBeGreaterThan(0);
    expect(d.rate.map((g: any) => g.group)).toEqual(expect.arrayContaining(["users", "lists", "venues"]));
    expect(d.rate.every((g: any) => g.budget < g.limit || g.limit === 1)).toBe(true);
    expect(d.calls.hourly.reduce((n: number, r: any) => n + r.calls, 0)).toBe(members[0].calls.last_day);
    expect(d.calls.recent[0]).toHaveProperty("status");
    expect(d.cache.data_version).toBeGreaterThan(0);
    expect(d.lease).toBeNull();
    expect((await c.get("/api/v1/admin/users/nobody/ops")).status).toBe(404);

    const health = await c.json("/api/v1/sync/health");
    expect(health).toMatchObject({ state: "up_to_date", queued: 0 });
    // members don't get the operations views
    const eve = h.newClient();
    await h.signIn("eve", eve);
    await c.post(`/api/v1/admin/users/${(await eve.json("/api/v1/session")).user.id}/status`, { status: "approved", notify: false });
    await h.signIn("eve", eve);
    expect((await eve.get("/api/v1/admin/ops")).status).toBe(403);
    expect((await eve.json("/api/v1/sync/health")).state).toBeTruthy();
  });

  it("answers unchanged dashboards with 304 until the data changes", async () => {
    await synced();
    const c = h.client;
    const first = await c.get("/api/v1/overview");
    const tag = first.headers.get("etag")!;
    expect(tag).toMatch(/^W\//);
    expect((await c.req("/api/v1/overview", { headers: { "if-none-match": tag } })).status).toBe(304);
    // a real-time push changes the data version, so the view revalidates
    const res = await h.newClient().req("/api/v1/integrations/swarm/webhook", { method: "POST",
      body: new URLSearchParams({ secret: "push-secret", user: JSON.stringify({ id: "1" }),
        checkin: JSON.stringify({ id: "pz", createdAt: 1900000000, venue: { id: "vz", name: "Zed", location: { lat: 1, lng: 1, cc: "ES" } } }) }) });
    expect(res.status).toBe(200);
    expect((await c.req("/api/v1/overview", { headers: { "if-none-match": tag } })).status).toBe(200);
    // routes outside the versioned set are never conditional
    expect((await c.get("/api/v1/sync/progress")).headers.get("etag")).toBeNull();
  });

  it("runs at most one pass per member at a time", async () => {
    await h.signIn("owner");
    await h.client.post("/api/v1/sync/restart");
    const { handleSync } = await import("../server/sync/worker.js");
    const uid = (await h.client.json("/api/v1/session")).user.id;
    const { withMember } = await import("../server/db/client.js");
    const { kvSet, kvGet, now } = await import("../server/db/kv.js");
    await withMember(uid, (tx) => kvSet(tx, "pass_lease", { token: "other", until: now() + 120 }));
    await handleSync(uid);   // lease held elsewhere: no work done
    expect((await h.client.json("/api/v1/sync/progress")).totals.checkins ?? 0).toBe(0);
    expect(await withMember(uid, (tx) => kvGet<any>(tx, "pass_lease"))).toMatchObject({ token: "other" });
    await withMember(uid, (tx) => kvSet(tx, "pass_lease", { token: "other", until: now() - 1 }));   // expired: taken over
    await h.drain();
    expect((await h.client.json("/api/v1/sync/progress")).totals.checkins).toBe(600);
    expect(await withMember(uid, (tx) => kvGet(tx, "pass_lease"))).toBeNull();
  });
});
