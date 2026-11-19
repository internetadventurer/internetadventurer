/**
 * The privacy center: one summary of who can see what (circles, the remembered check-in audience, privacy zones,
 * shared links, federation), never a token; and remote followers sitting in a circle once federation is on.
 */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
const ids: Record<string, string> = {};

beforeAll(async () => {
  h = await harness();
  await h.signIn("owner");
  ids.owner = (await h.client.json("/api/v1/session")).user.id;
  const o = await h.client.json("/api/v1/circles");
  ids.close = o.circles.find((c: any) => c.kind === "close").id;
});
afterAll(async () => { await h.close(); });

describe("privacy center", () => {
  it("starts private: just you, no links, federation off and not mentioned", async () => {
    const p = await h.client.json("/api/v1/privacy");
    expect(p.checkins.audience).toEqual({ circles: [], public: false, remembered: false });
    expect(p.circles.map((c: any) => c.name)).toEqual(["Friends", "Close friends", "Family"]);
    expect(p.circles.every((c: any) => c.people === 0 && c.followers === 0)).toBe(true);
    expect(p.links).toEqual({ invites: [], journals: [], plans: [], alerts: [] });
    expect(p.federation).toEqual({ enabled: false, can_enable: true });
    expect(p.zones.count).toBe(0);
  });

  it("lists what you've shared without ever showing a token, and counts zones and the remembered audience", async () => {
    const made = await (await h.client.post("/api/v1/circles/links", { circle_id: ids.close })).json();
    await h.client.post("/api/v1/privacy-zones", { name: "Home", lat: 40.4, lng: -3.7, radius_m: 300 });
    await h.client.req("/api/v1/checkin/audience", { method: "PUT", json: { circles: [ids.close] } });
    const p = await h.client.json("/api/v1/privacy");
    expect(p.links.invites).toEqual([expect.objectContaining({ circle: "Close friends", uses: 0, max_uses: 1 })]);
    expect(JSON.stringify(p)).not.toContain(made.path.split("/").pop());
    expect(p.zones.count).toBe(1);
    expect(p.checkins.audience).toMatchObject({ circles: [ids.close], remembered: true });
  });

  it("puts approved followers from other servers in a circle once federation is on", async () => {
    const { db } = await import("../server/db/client.js");
    const t = Math.floor(Date.now() / 1000);
    await db().execute(sql`insert into remote_actors(id, handle, name, fetched_at) values ('https://elsewhere.example/u/ann', '@ann@elsewhere.example', 'Ann', ${t})`);
    await db().execute(sql`insert into fed_follows(id, local_id, remote_id, direction, state, created_at) values
      ('ff-ann', ${ids.owner}, 'https://elsewhere.example/u/ann', 'in', 'accepted', ${t})`);
    expect((await h.client.json(`/api/v1/circles/${ids.close}`)).remote).toBeNull();   // off: no trace
    await h.client.json("/api/v1/federation", { method: "POST", json: { enabled: true } });
    let d = await h.client.json(`/api/v1/circles/${ids.close}`);
    expect(d.remote).toEqual({ members: [], addable: [expect.objectContaining({ id: "ff-ann", name: "Ann", handle: "@ann@elsewhere.example" })] });
    await h.client.req(`/api/v1/federation/followers/ff-ann/circles/${ids.close}`, { method: "PUT" });
    d = await h.client.json(`/api/v1/circles/${ids.close}`);
    expect(d.remote.members.map((m: any) => m.name)).toEqual(["Ann"]);
    const p = await h.client.json("/api/v1/privacy");
    expect(p.federation).toMatchObject({ enabled: true, followers: 1, waiting: 0, following: 0 });
    expect(p.circles.find((c: any) => c.id === ids.close).followers).toBe(1);
  });
});
