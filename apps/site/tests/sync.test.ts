import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness(); });
afterEach(async () => { await h.close(); });

describe("sign-in and first sync", () => {
  it("makes the first member the approved administrator and syncs their history", async () => {
    const r = await h.signIn("owner");
    expect(r.headers.get("location")).toBe("/api/authentication/done");
    const s = await h.client.json("/api/v1/session");
    expect(s.user).toMatchObject({ handle: "d-owner", is_owner: true, status: "approved", public: true, allow_writes: false });
    await h.client.post("/api/v1/sync/restart");
    await h.drain();
    const p = await h.client.json("/api/v1/sync/progress");
    expect(p.state).toBe("finished");
    expect(p.totals.checkins).toBe(600);
    const o = await h.client.json("/api/v1/overview");
    expect(o.stats.totals.checkins).toBe(600);
    expect(h.fake.writes).toEqual([]);   // writes are off by default: nothing changed on Foursquare
  });
});
