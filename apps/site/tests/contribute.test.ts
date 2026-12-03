/** Contributing: self-declared expertise (counted publicly with a floor of 5), guide suggestions that need an official
 * source, an editor's review, and the export the open data repository turns into authorities. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { harness } from "./harness.js";
import { db } from "../server/db/client.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness(); });
afterEach(async () => { await h.close(); });

const place = () => db().execute(sql`insert into places (id, kind, name, slug, parent_id, cc, updated_at)
  values ('Q984606', 'city', 'Vero Beach', 'vero-beach-q984606', null, 'us', ${Date.now()}) on conflict do nothing`);

describe("contributing", () => {
  it("keeps a member's expertise, counts it with a floor of 5, and clears it", async () => {
    await h.signIn("owner");
    const put = (json: unknown) => h.client.req("/api/v1/me/expertise", { method: "PUT", json });
    expect((await put({ roles: ["accountant", "nope"], regions: ["Florida"], link: "https://example.com/me" })).status).toBe(200);
    expect((await h.client.json("/api/v1/me/expertise")).expertise).toMatchObject({ roles: ["accountant"], regions: ["Florida"], link: "https://example.com/me" });
    expect((await put({ roles: ["lawyer"], link: "http://plain" })).status).toBe(400);

    const pub = await h.newClient().json("/api/v1/public/contributors/roles");
    expect(pub.roles.find((r: any) => r.id === "accountant")).toMatchObject({ members: "fewer than 5", sections: [{ id: "money", title: "Taxes" }, { id: "business" }] });
    expect(JSON.stringify(pub)).not.toContain("example.com/me");   // who knows what is never public

    const more = await h.client.json("/api/v1/account/export-more");
    expect(more.tables.expertise[0]).toMatchObject({ roles: ["accountant"], regions: ["Florida"] });
    expect(JSON.stringify(more.tables)).not.toMatch(/password|access_token|refresh_token|token_hash/);
    expect(Object.keys(more.tables)).not.toContain("session");

    await put({ roles: [] });
    expect((await h.client.json("/api/v1/me/expertise")).expertise).toBeNull();
  });

  it("takes a who-does-what suggestion only with its source, and exports it once an editor accepts it", async () => {
    await place();
    await h.signIn("owner");
    await h.client.req("/api/v1/me/expertise", { method: "PUT", json: { roles: ["local"] } });
    const suggest = (json: unknown) => h.client.post("/api/v1/places/Q984606/guide-suggest", json);
    expect((await suggest({ topic: "trash", authority: "Vero Beach Solid Waste" })).status).toBe(400);   // no source
    expect((await suggest({ topic: "not_a_topic", authority: "X", source_url: "https://www.covb.org/" })).status).toBe(400);
    const ok = await suggest({ topic: "trash", authority: "Vero Beach Solid Waste Division", what: "Garbage twice a week.", phone: "772-978-4900",
      website: "https://www.covb.org/293/Solid-Waste-Division", source_url: "https://www.covb.org/293/Solid-Waste-Division" });
    expect(ok.status).toBe(201);
    expect((await h.newClient().post("/api/v1/places/Q984606/guide-suggest", { topic: "trash", authority: "X", source_url: "https://x.org" })).status).toBe(401);

    expect((await h.client.json("/api/v1/admin/opendata/guide-export")).items).toEqual([]);   // not until reviewed
    const pending = (await h.client.json("/api/v1/admin/claims/pending")).claims;
    await h.client.post(`/api/v1/admin/claims/${pending.find((p: any) => p.property === "guide").id}/review`, { approve: true });
    const out = await h.client.json("/api/v1/admin/opendata/guide-export");
    expect(out.format).toBe("ia-guide-contributions/1");
    expect(out.items[0]).toMatchObject({ place: { name: "Vero Beach", slug: "vero-beach-q984606" }, topic: "trash",
      authority: { name: "Vero Beach Solid Waste Division", phone: "772-978-4900" }, source: { url: "https://www.covb.org/293/Solid-Waste-Division", status: "found" },
      expertise: ["local"] });
    expect((await h.newClient().json("/api/v1/public/contributors/roles")).suggestions).toEqual({ pending: 0, accepted: 1 });
  });
});
