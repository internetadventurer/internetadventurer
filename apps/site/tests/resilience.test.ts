/** Failures: Foursquare errors are retried with backoff, credit back-offs on saving, and errors reach the member. */
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness(); });
afterEach(async () => { await h.close(); });

it("retries failed Foursquare calls and still imports everything exactly once", async () => {
  await h.signIn("owner");
  h.fake.failEvery = 3;                       // every third API call answers 500
  await h.client.post("/api/v1/sync/restart");
  for (let i = 0; i < 5; i++) {               // backoffs grow past the 15-minute drain window: release them
    await h.drain();
    const { withMember } = await import("../server/db/client.js");
    const uid = (await h.client.json("/api/v1/session")).user.id;
    await withMember(uid, (tx) => tx.execute(sql`update tasks set next_at = 0 where status = 'pending'`));
    const { wake } = await import("../server/sync/queue.js");
    await wake(uid);
  }
  h.fake.failEvery = 0;
  await h.drain();
  const p = await h.client.json("/api/v1/sync/progress");
  expect(p.state).toBe("finished");
  expect(p.totals.checkins).toBe(600);
  expect(p.failed).toEqual([]);
});

it("backs off saving to Foursquare when it runs out of credits, and resumes", async () => {
  await h.signIn("owner");
  await h.client.post("/api/authentication/update-user", { allowWrites: true });
  h.fake.saved402 = true;
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
  let p = await h.client.json("/api/v1/sync/progress");
  expect(h.fake.savedCalls).toBe(1);          // one probe, then the whole kind waits
  const credit = p.sync.pause?.credits?.[0];
  expect(credit).toMatchObject({ kind: "save_venue", backoff: 3600 });
  h.fake.saved402 = false;
  const { withMember } = await import("../server/db/client.js");
  const uid = (await h.client.json("/api/v1/session")).user.id;
  await withMember(uid, (tx) => tx.execute(sql`update tasks set next_at = 0 where kind = 'save_venue'`));
  const { wake } = await import("../server/sync/queue.js");
  await wake(uid);
  await h.drain();
  p = await h.client.json("/api/v1/sync/progress");
  expect(p.state).toBe("finished");
  expect(h.fake.lists["self/todos"].length).toBeGreaterThan(300);
});

it("shows a broken sync step to the member and clears it once it works again", async () => {
  await h.signIn("owner");
  const uid = (await h.client.json("/api/v1/session")).user.id;
  const engine = await import("../server/sync/engine.js");
  const worker = await import("../server/sync/worker.js");
  const original = engine.pass;
  const { vi } = await import("vitest");
  const spy = vi.spyOn(engine, "pass").mockRejectedValueOnce(new Error("connection reset by peer"));
  await expect(worker.handleSync(uid)).rejects.toThrow(/connection reset/);
  let p = await h.client.json("/api/v1/sync/progress");
  expect(p.state).toBe("error");
  expect(p.error).toMatchObject({ where: "step" });
  expect(p.error.message).toContain("connection reset");
  expect((await h.client.json(`/api/v1/admin/users/${uid}/progress`)).error).toBeTruthy();
  spy.mockRestore();
  void original;
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
  p = await h.client.json("/api/v1/sync/progress");
  expect(p.error).toBeNull();
  expect(p.state).toBe("finished");
});

it("fills in place details with the member's token first, and the Places API key when that runs out", async () => {
  await h.signIn("owner");
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
  const uid = (await h.client.json("/api/v1/session")).user.id;
  const { withMember } = await import("../server/db/client.js");
  const { sql } = await import("drizzle-orm");
  const unrate = (ids: string[]) => withMember(uid, (tx) => tx.execute(sql`update venues set rating = null, rating_signals = null, price_tier = null
    where id = any(${sql.param(ids)})`));
  const rated = (ids: string[]) => withMember(uid, async (tx) => (await tx.execute(sql`select id, rating, price_tier, raw::json->>'source' source
    from venues where id = any(${sql.param(ids)}) order by id`)).rows as any[]);
  await h.client.json("/api/v1/admin/settings", { method: "POST", json: { values: { "foursquare.venue_details": true } } });
  await h.client.json("/api/v1/admin/places/settings", { method: "POST", json: { enabled: true } });   // paid calls are off by default
  try {
    // the member's own token works: no service-key calls
    await unrate(["v1", "v2"]);
    await h.client.post("/api/v1/sync/restart");
    await h.drain();
    expect(h.fake.venueCalls).toBeGreaterThanOrEqual(2);
    expect(h.fake.placesCalls).toBe(0);
    expect((await rated(["v1", "v2"])).every((r) => r.rating != null && r.source == null)).toBe(true);
    // out of premium quota on the member's token: the Places API key takes over
    h.fake.venue402 = true;
    await unrate(["v3", "v4"]);
    await withMember(uid, (tx) => tx.execute(sql`delete from tasks where kind = 'venue_details'`));
    await h.client.post("/api/v1/sync/restart");
    await h.drain();
    expect(h.fake.placesCalls).toBe(2);
    const got = await rated(["v3", "v4"]);
    expect(got.every((r) => r.rating != null && r.price_tier === 2 && r.source === "places-api")).toBe(true);
    // both counted in the drill-down's rate windows
    const d = await h.client.json(`/api/v1/admin/users/${uid}/ops`);
    expect(d.rate.find((g: any) => g.group === "places").used).toBe(2 + h.fake.searchCalls);   // details + discovery searches
  } finally {
    await h.client.json("/api/v1/admin/places/settings", { method: "POST", json: { enabled: false } });
    await h.client.json("/api/v1/admin/settings", { method: "POST", json: { values: { "foursquare.venue_details": false } } });
  }
});
