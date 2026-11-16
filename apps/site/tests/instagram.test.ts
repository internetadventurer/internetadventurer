/** Instagram: posts from the ZIP (read in the browser) and from Instagram Login land beside trips, privately. */
import { deflateRawSync } from "node:zlib";
import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { isPostsFile, parsePosts, zipEntries, zipRead, fixText } from "../web/src/lib/instagram-zip.js";
import { harness } from "./harness.js";

/** A tiny ZIP writer (stored + deflated entries), to check the browser's reader against real ZIP bytes. */
function zip(files: Record<string, string>) {
  const parts: Buffer[] = [], cd: Buffer[] = [];
  let off = 0;
  for (const [i, [name, text]] of Object.entries(files).entries()) {
    const data = Buffer.from(text), n = Buffer.from(name), deflate = i % 2 === 0, body = deflate ? deflateRawSync(data) : data;
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(deflate ? 8 : 0, 8);
    lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(deflate ? 8 : 0, 10);
    ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, n, body); cd.push(ch, n); off += 30 + n.length + body.length;
  }
  const c = Buffer.concat(cd), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(cd.length / 2, 8); e.writeUInt16LE(cd.length / 2, 10);
  e.writeUInt32LE(c.length, 12); e.writeUInt32LE(off, 16);
  return new Blob([Buffer.concat([...parts, c, e])]);
}

const TS = Date.parse("2020-03-06T10:30:00Z") / 1000;   // during the Kyoto trip below
const EXPORT = [{ media: [{ uri: "media/posts/202003/a.jpg", creation_timestamp: TS, title: "CafÃ© in Kyoto",
  media_metadata: { photo_metadata: { exif_data: [{ latitude: 35.0116, longitude: 135.7681 }] } } }] },
  { media: [{ uri: "media/posts/202003/b.mp4", creation_timestamp: TS + 3600, title: "" }], title: "Temple walk", creation_timestamp: TS + 3600 }];

describe("instagram export in the browser", () => {
  it("reads the ZIP's directory and entries, and parses posts in either layout", async () => {
    const f = zip({ "your_instagram_activity/content/posts_1.json": JSON.stringify(EXPORT), "media/posts/202003/a.jpg": "jpegbytes",
      "your_instagram_activity/likes/liked_posts.json": "[]" });
    const es = await zipEntries(f);
    expect(es.map((e) => e.name)).toContain("media/posts/202003/a.jpg");
    expect(await (await zipRead(f, es.find((e) => e.name.endsWith("a.jpg"))!)).text()).toBe("jpegbytes");
    const files = await Promise.all(es.filter((e) => isPostsFile(e.name)).map(async (e) => JSON.parse(await (await zipRead(f, e)).text())));
    expect(files.length).toBe(1);
    const posts = parsePosts(files);
    expect(posts).toEqual([
      { key: "media/posts/202003/a.jpg", ts: TS, caption: "Café in Kyoto", media_type: "IMAGE", lat: 35.0116, lng: 135.7681 },
      { key: "media/posts/202003/b.mp4", ts: TS + 3600, caption: "Temple walk", media_type: "VIDEO", lat: null, lng: null }]);
    expect(parsePosts([{ ig_reels_media: EXPORT }])).toHaveLength(2);   // reels.json wraps the list in an object
    expect(fixText("plain ✓")).toBe("plain ✓");
  });
});

let h: Awaited<ReturnType<typeof harness>>;
let withMember: typeof import("../server/db/client.js").withMember;
let trips: typeof import("../server/features/trips.js");
let ig: typeof import("../server/features/instagram.js");

beforeAll(async () => {
  h = await harness();
  ({ withMember } = await import("../server/db/client.js"));
  trips = await import("../server/features/trips.js");
  ig = await import("../server/features/instagram.js");
  const { db } = await import("../server/db/client.js");
  const { user } = await import("../server/db/schema.js");
  const { upsertVenue } = await import("../server/sync/venues.js");
  await db().insert(user).values({ id: "igm", name: "igm", email: "igm@x.invalid", role: "member" }).onConflictDoNothing();
  await withMember("igm", async (tx) => {   // home in Madrid for months, then three days in Kyoto
    const add = async (id: string, day: string, hour: number, vid: string, name: string, lat: number, lng: number, city: string, cc: string) => {
      await upsertVenue(tx, { id: vid, name, categories: [{ name: "Café" }], location: { lat, lng, city, cc } });
      const ts = Date.parse(`${day}T${String(hour).padStart(2, "0")}:00:00Z`) / 1000;
      await tx.execute(sql`insert into checkins(id, created_at, tz_offset, venue_id, raw) values (${id}, ${ts}, 540, ${vid}, ${JSON.stringify({ id, createdAt: ts })})`);
    };
    for (let d = 0; d < 60; d++) {
      const day = new Date(Date.parse("2020-01-01T00:00:00Z") + d * 86400000).toISOString().slice(0, 10);
      await add(`m${d}a`, day, 9, "mad1", "Madrid café", 40.4168, -3.7038, "Madrid", "ES");
      await add(`m${d}b`, day, 18, "mad2", "Madrid bar", 40.42, -3.7, "Madrid", "ES");
    }
    for (const [i, day] of ["2020-03-05", "2020-03-06", "2020-03-07"].entries()) {
      await add(`k${i}a`, day, 1, "kyo1", "Kyoto tea house", 35.0116, 135.7681, "Kyoto", "JP");
      await add(`k${i}b`, day, 9, "kyo2", "Fushimi Inari", 34.9671, 135.7727, "Kyoto", "JP");
    }
  });
});
afterAll(async () => { await h.close(); });
afterEach(() => { vi.unstubAllGlobals(); for (const k of ["META_APP_ID", "META_APP_SECRET"]) delete process.env[k]; });

describe("instagram posts beside trips", () => {
  it("imports the ZIP's posts once, places them on journal days and in the gallery, and never on shared journals", async () => {
    const posts = parsePosts([EXPORT]);
    const r1 = await withMember("igm", (tx) => ig.importPosts(tx, posts));
    const r2 = await withMember("igm", (tx) => ig.importPosts(tx, posts));
    expect(r1.posts.map((p) => p.id)).toEqual(r2.posts.map((p) => p.id));   // the same ZIP twice changes nothing
    await expect(withMember("igm", (tx) => ig.importPosts(tx, "nope"))).rejects.toThrow(/Send/);
    await withMember("igm", async (tx) => {
      const s = await ig.status(tx);
      expect(s).toMatchObject({ posts: 2, from_zip: 2, connected: null });
      const data = await trips.compute(tx);
      const kyoto = data.trips.find((t) => t.countries.includes("Japan"))!;
      const j: any = await trips.journal(tx, kyoto);
      const day = j.days.find((d: any) => d.instagram.length);
      expect(day.date).toBe("2020-03-06");   // local time in Kyoto (UTC+9): 19:30
      expect(day.instagram[0]).toMatchObject({ time: "19:30", caption: "Café in Kyoto", venue: "Fushimi Inari" });
      expect(day.text).toContain("2 Instagram posts");
      expect(j.instagram).toBe(2);
      const pub: any = await trips.journal(tx, kyoto, true);
      expect(pub.days.flatMap((d: any) => d.instagram)).toEqual([]);
      expect(JSON.stringify(pub)).not.toContain("Café in Kyoto");
      // without stored pictures, imported posts don't appear in the gallery (nothing to show)
      expect((await trips.photosFor(tx, { trip: kyoto })).some((p: any) => p.id.startsWith("ig-"))).toBe(false);
      await tx.execute(sql`update instagram_posts set stored = 1 where caption = 'Café in Kyoto'`);
      const g = await trips.photosFor(tx, { trip: kyoto });
      expect(g.find((p: any) => p.id.startsWith("ig-"))).toMatchObject({ date: "2020-03-06", source: "instagram" });
      expect((await trips.photosFor(tx, { year: 2020 })).filter((p: any) => p.id.startsWith("ig-")).length).toBe(1);
    });
    // another member can't see them (row-level security)
    const { db } = await import("../server/db/client.js");
    const { user } = await import("../server/db/schema.js");
    await db().insert(user).values({ id: "igx", name: "igx", email: "igx@x.invalid", role: "member" }).onConflictDoNothing();
    expect((await withMember("igx", (tx) => ig.status(tx))).posts).toBe(0);
    await expect(ig.putImage("igm", "zAAAAAAAAAAAAAAAAAAAAAA", new ArrayBuffer(4))).rejects.toThrow(/storage|post/i);
  });

  it("connects with Instagram Login, keeps the token encrypted, pulls new posts, and disconnects", async () => {
    process.env.META_APP_ID = "app"; process.env.META_APP_SECRET = "shh";
    const a = ig.authorize();
    expect(a.url).toContain("scope=instagram_business_basic");
    expect(a.url).toContain(encodeURIComponent("/api/v1/instagram/callback"));
    let pages = 0;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      const u = new URL(String(url)), ok = (b: any) => new Response(JSON.stringify(b), { status: 200 });
      if (u.pathname === "/oauth/access_token") { expect(String(init?.body)).toContain("code=abc"); return ok({ access_token: "short", user_id: 7 }); }
      if (u.pathname === "/access_token") return ok({ access_token: "LONG-TOKEN", expires_in: 5184000 });
      if (u.pathname.endsWith("/me")) return ok({ user_id: "7", username: "dana.travels", account_type: "MEDIA_CREATOR" });
      if (u.pathname.endsWith("/me/media")) {
        expect(u.searchParams.get("access_token")).toBe("LONG-TOKEN");
        pages++;
        return ok({ data: [{ id: "1790001", caption: "Kyoto by night", media_type: "IMAGE", media_url: "https://scontent.cdninstagram.com/x.jpg",
          permalink: "https://www.instagram.com/p/abc/", timestamp: "2020-03-07T12:00:00+0000" }] });
      }
      return new Response("{}", { status: 404 });
    });
    expect(await ig.connect("igm", "abc")).toEqual({ username: "dana.travels" });
    const stored = await withMember("igm", async (tx) => (await tx.execute(sql`select v from kv where k = 'instagram_auth'`)).rows[0] as any);
    expect(JSON.stringify(stored)).not.toContain("LONG-TOKEN");   // encrypted at rest
    expect(await ig.sync("igm")).toMatchObject({ added: 1 });
    expect(await ig.sync("igm")).toMatchObject({ added: 0 });      // already have it: one page, then stop
    expect(pages).toBe(2);
    await withMember("igm", async (tx) => {
      expect((await ig.status(tx)).connected).toMatchObject({ username: "dana.travels" });
      const p = (await ig.between(tx, TS, TS + 2 * 86400)).find((x) => x.caption === "Kyoto by night")!;
      expect(p).toMatchObject({ permalink: "https://www.instagram.com/p/abc/", picture: true, date: "2020-03-07" });
    });
    await ig.disconnect("igm", true);
    await withMember("igm", async (tx) => expect(await ig.status(tx)).toMatchObject({ connected: null, posts: 0 }));
  });
});
