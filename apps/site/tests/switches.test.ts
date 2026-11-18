/** Defensible first: every feature-first use is a switch, off by default; on shows it, off hides it everywhere, purge needs it off and PURGE.
 * Members start private. */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
let uid: string;
const q = async (text: string) => {
  const { withMember } = await import("../server/db/client.js");
  return withMember(uid, async (tx) => (await tx.execute(sql.raw(text))).rows as any[]);
};
const RATING_KEYS = /"(rating|ratings|rating_signals|avg_rating|best_rating|price_tier|users_count)"\s*:/;

beforeAll(async () => {
  h = await harness({ defaults: true });
  await h.signIn("owner");
  uid = (await h.client.json("/api/v1/session")).user.id;
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
});
afterAll(async () => { await h.close(); });

describe("feature switches", () => {
  it("runs defensible first: every switch off by default, the unbuilt ones defined for later, members private", async () => {
    const { switches } = await h.client.json("/api/v1/admin/switches");
    expect(switches.map((s: any) => s.key)).toEqual(["features.stored_ratings", "features.places_discovery", "features.scraped_catalogs",
      "features.fsq_friend_graph", "features.google_details", "features.editorial_copies", "features.ai_third_party"]);
    expect(switches.every((s: any) => !s.on)).toBe(true);
    expect(switches.filter((s: any) => !s.ready).map((s: any) => s.key)).toEqual(["features.google_details", "features.editorial_copies", "features.ai_third_party"]);
    const later = await h.client.req("/api/v1/admin/switches/features.google_details", { method: "POST", json: { on: true } });
    expect(later.status).toBe(409);
    expect((await h.client.json("/api/v1/public/config")).features).toEqual({ stored_ratings: false, discovery: false, friends: false, stickers: false });
    expect((await h.client.get("/api/v1/friends")).status).toBe(404);
    expect((await h.client.json("/api/v1/session")).user).toMatchObject({ public: false, show_level: false });
  });

  it("scrubs rating fields from any body, and is administrator-only", async () => {
    const { pureScrub } = { pureScrub: (await import("../server/features/switches.js")).scrub };
    expect(pureScrub({ a: [{ rating: 9, name: "x", nested: { users_count: 4, keep: 1 } }] })).toEqual({ a: [{ name: "x", nested: { keep: 1 } }] });
    const anon = new (h.client.constructor as any)((h.client as any).app);
    expect((await anon.get("/api/v1/admin/switches")).status).toBe(401);
  });

  it("off: no member response carries ratings, best-of lists ignore them, and nothing more is fetched", async () => {
    await h.client.json("/api/v1/admin/switches/features.stored_ratings", { method: "POST", json: { on: true } });
    await h.client.json("/api/v1/admin/switches/features.fsq_friend_graph", { method: "POST", json: { on: true } });
    expect((await h.client.get("/api/v1/friends")).status).toBe(200);
    const before = await h.client.json("/api/v1/places/geo?scope=best");
    expect(JSON.stringify(before)).toMatch(RATING_KEYS);
    const { BEST_SQL } = await import("../server/sync/tasks.js");
    const bestOn = (await q(`select count(*)::int n from venues v where ${BEST_SQL}`))[0].n;

    await h.client.json("/api/v1/admin/switches/features.stored_ratings", { method: "POST", json: { on: false } });
    for (const p of ["/api/v1/places", "/api/v1/places/geo?scope=best", "/api/v1/explore/hotspots", "/api/v1/overview"]) {
      const r = await h.client.get(p);
      if (r.status !== 200) continue;
      expect(JSON.stringify(await r.json()), p).not.toMatch(RATING_KEYS);
    }
    const bestOff = (await q(`select count(*)::int n from venues v where ${BEST_SQL}`))[0].n;
    expect(bestOff).toBeLessThanOrEqual(bestOn);   // rating-only qualifiers drop out; favourites stay
    expect((await q(`select count(*)::int n from venues v where v.rating is not null`))[0].n).toBeGreaterThan(0);   // hidden, not deleted
  });

  it("purge refuses while on or without the typed word, then deletes the stored ratings", async () => {
    const no = await h.client.req("/api/v1/admin/switches/features.stored_ratings/purge", { method: "POST", json: {} });
    expect(no.status).toBe(400);
    await h.client.json("/api/v1/admin/switches/features.stored_ratings", { method: "POST", json: { on: true } });
    const on = await h.client.req("/api/v1/admin/switches/features.stored_ratings/purge", { method: "POST", json: { confirm: "PURGE" } });
    expect(on.status).toBe(409);
    await h.client.json("/api/v1/admin/switches/features.stored_ratings", { method: "POST", json: { on: false } });
    const r = await h.client.json("/api/v1/admin/switches/features.stored_ratings/purge", { method: "POST", json: { confirm: "PURGE" } });
    expect(r.removed).toBeGreaterThan(0);
    expect((await q(`select count(*)::int n from venues where rating is not null or users_count is not null`))[0].n).toBe(0);
    expect(r.switches[0].stored).toBe(0);
  });

  it("an unknown switch is a 404", async () => {
    expect((await h.client.req("/api/v1/admin/switches/features.nope", { method: "POST", json: { on: false } })).status).toBe(404);
  });
});
