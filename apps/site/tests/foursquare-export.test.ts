/**
 * @purpose The Foursquare rescue import: the export's zip (zip64 too) is read in place, its times are UTC, check-ins
 *   the sync already holds are never doubled or overwritten, liked places join the liked list, venues get a snapshot
 *   with an approximate position and country, and removing the import takes back only what it added.
 * @why A member's whole history rides on this; the fixtures are made up, shaped like a real export.
 */
import { zipSync, strToU8 } from "fflate";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { exportTime, readExport, rowsOf, zipEntries, zipText } from "../web/src/lib/foursquare-export.js";
import { harness } from "./harness.js";

const ck = (id: string, at: string, venue: { id: string; name: string } | null, extra: object = {}) =>
  ({ id, createdAt: at, type: venue ? "checkin" : "venueless", timeZoneOffset: 60, canonicalUrl: "https://example.org", editableUntil: "2126-01-01 00:00:00.000000",
    ...(venue ? { venue: { ...venue, url: "https://example.org/v" } } : {}), comments: { count: 0 }, lat: 41.3874, lng: 2.1686, hacc: 12, ...extra });
const V1 = { id: "aaaaaaaaaaaaaaaaaaaaaaa1", name: "Café de prova" }, V2 = { id: "aaaaaaaaaaaaaaaaaaaaaaa2", name: "Parc de prova" };
const checkins1 = { count: 3, items: [ck("bbbbbbbbbbbbbbbbbbbbbbb1", "2020-05-01 10:00:00.000000", V1, { shout: "Bon dia", visibility: "closeFriends" }),
  ck("bbbbbbbbbbbbbbbbbbbbbbb2", "2020-05-02 11:30:00.000000", V2, { private: true }), ck("bbbbbbbbbbbbbbbbbbbbbbb3", "2020-05-03 09:00:00.000000", null)] };
const ratings = { venueLikes: [V1, { id: "aaaaaaaaaaaaaaaaaaaaaaa3", name: "Liked only" }], venueOkays: [], venueDislikes: [] };
const zip = (stored = false) => new Blob([zipSync({ "checkins1.json": strToU8(JSON.stringify(checkins1)), "venueRatings.json": strToU8(JSON.stringify(ratings)),
  "users.json": strToU8('{"self":{"email":"never-read@example.org"}}'), "pix/a.jpg": new Uint8Array(10) }, { level: stored ? 0 : 6 })]);

describe("reading the export", () => {
  it("reads times as UTC and keeps what a check-in says", () => {
    expect(exportTime("2026-11-12 22:47:48.000000")).toBe(Date.UTC(2026, 10, 12, 22, 47, 48) / 1000);
    expect(exportTime(1794523668)).toBe(1794523668);
    const rows = rowsOf("checkins1.json", checkins1);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ k: "checkin", id: "bbbbbbbbbbbbbbbbbbbbbbb1", tz: 60, hacc: 12, shout: "Bon dia", visibility: "closeFriends", venue: { id: V1.id, name: V1.name } });
    expect(rows[1]).toMatchObject({ private: true });
    expect(rows[2]).toMatchObject({ venue: null });
    expect(rowsOf("venueRatings.json", ratings).map((r) => r.k)).toEqual(["like", "like"]);
  });

  it("finds only the files it needs in the zip, and reads them", async () => {
    const z = zip();
    const es = await zipEntries(z);
    expect(es.map((e) => e.name).sort()).toEqual(["checkins1.json", "pix/a.jpg", "users.json", "venueRatings.json"]);
    expect(JSON.parse(await zipText(z, es.find((e) => e.name === "checkins1.json")!)).count).toBe(3);
    const { rows, summary } = await readExport([new File([z], "foursquare-export.zip")]);
    expect(summary).toMatchObject({ checkins: 3, likes: 2, venues: 2, first: exportTime("2020-05-01 10:00:00"), last: exportTime("2020-05-03 09:00:00") });
    expect(JSON.stringify(rows)).not.toContain("never-read");
    await expect(readExport([new File(["{}"], "users.json")])).rejects.toThrow(/No check-ins found/);
  });
});

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); await h.signIn("owner"); await h.client.post("/api/v1/sync/restart"); await h.drain(); });
afterAll(async () => { await h.close(); });

describe("importing it", () => {
  it("adds what's new, leaves what the sync has, fills the liked list, and can be taken back", async () => {
    const { withMember, queryRows } = await import("../server/db/client.js");
    const { sql } = await import("drizzle-orm");
    const uid = (await h.client.json("/api/v1/session")).user.id;
    const q = (s: any) => withMember(uid, (tx) => queryRows<any>(tx, s));
    // one check-in the sync already brought in, with its full venue
    const [synced] = await q(sql`select k.id, k.raw, k.venue_id, v.name, v.lat, v.category from checkins k join venues v on v.id = k.venue_id limit 1`);
    expect(synced).toBeTruthy();
    const before = (await q(sql`select count(*)::int n from checkins`))[0].n;

    const { rows } = await readExport([new File([zip(true)], "foursquare-export.zip")]);
    rows.push({ k: "checkin", id: synced.id, t: 1600000000, tz: 0, lat: 0, lng: 0, hacc: 5, venue: { id: synced.venue_id, name: "A stale name" } });
    const s = await h.client.json("/api/v1/imports", { method: "POST", json: { kind: "foursquare_export", name: "foursquare-export.zip", bytes: 1, total: rows.length } });
    const r = await h.client.json(`/api/v1/imports/${s.id}/batch`, { method: "POST", json: { seq: 0, points: rows } });
    expect(r).toMatchObject({ added: 3, likes: 2 });
    await h.client.json(`/api/v1/imports/${s.id}/done`, { method: "POST", json: {} });
    expect((await q(sql`select count(*)::int n from checkins`))[0].n).toBe(before + 3);

    // the synced check-in and its venue are untouched
    const [still] = await q(sql`select k.raw, v.name, v.lat, v.category from checkins k join venues v on v.id = k.venue_id where k.id = ${synced.id}`);
    expect(still).toEqual({ raw: synced.raw, name: synced.name, lat: synced.lat, category: synced.category });
    // a new venue: its name, where the phone was (approximate) and its country
    const [v1] = await q(sql`select name, lat, lng, cc, raw::jsonb->>'approximate' approx from venues where id = ${V1.id}`);
    expect(v1).toMatchObject({ name: V1.name, lat: 41.3874, lng: 2.1686, cc: "ES", approx: "true" });
    const [c1] = await q(sql`select created_at, tz_offset, shout, raw::jsonb->>'visibility' vis from checkins where id = 'bbbbbbbbbbbbbbbbbbbbbbb1'`);
    expect(c1).toEqual({ created_at: exportTime("2020-05-01 10:00:00"), tz_offset: 60, shout: "Bon dia", vis: "closeFriends" });
    expect((await q(sql`select venue_id from list_items where list_id = 'self/venuelikes' and venue_id like 'aaaa%' order by venue_id`)).map((x) => x.venue_id))
      .toEqual([V1.id, "aaaaaaaaaaaaaaaaaaaaaaa3"]);
    const listed = (await h.client.json("/api/v1/imports")).imports.find((i: any) => i.id === s.id);
    expect(listed).toMatchObject({ kind: "foursquare_export", state: "done", added: 3 });

    // the same export again adds nothing
    const again = await h.client.json("/api/v1/imports", { method: "POST", json: { kind: "foursquare_export", name: "again.zip", bytes: 1 } });
    expect(await h.client.json(`/api/v1/imports/${again.id}/batch`, { method: "POST", json: { seq: 0, points: rows } })).toMatchObject({ added: 0, likes: 0 });

    // taking it back removes its check-ins and the venues only it used; the synced one stays
    await h.client.req(`/api/v1/imports/${s.id}`, { method: "DELETE" });
    expect((await q(sql`select count(*)::int n from checkins`))[0].n).toBe(before);
    expect(await q(sql`select id from checkins where id = ${synced.id}`)).toHaveLength(1);
    expect(await q(sql`select id from venues where id = ${V2.id}`)).toHaveLength(0);
    expect(await q(sql`select id from venues where id = ${V1.id}`)).toHaveLength(1);    // still on the liked list
  });
});
