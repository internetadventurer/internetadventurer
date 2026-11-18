/** Admin › Content: every save a version with who, when and why; compare, restore and reset; checks before saving; and the
 * site serving the override (or the repository's file) everywhere: llms.txt, robots.txt, pages, emails, images, data files. */
import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";
import { FAKE_PORT } from "./setup.js";

let h: Awaited<ReturnType<typeof harness>>;
const fake = `http://127.0.0.1:${FAKE_PORT}`;
const S3 = { S3_ENDPOINT: `${fake}/s3`, S3_BUCKET: "ia", S3_ACCESS_KEY_ID: "k", S3_SECRET_ACCESS_KEY: "s" };
const put = (key: string, text: string, reason = "testing the editor") => h.client.req(`/api/v1/admin/content/${key}`, { method: "PUT", json: { text, reason } });
const post = (path: string, json: unknown) => h.client.req(path, { method: "POST", json });
const detail = async (r: Response) => { const j = await r.json(); return j.detail as string; };

/** A PNG header of the given size (enough for the checks, which read the header). */
const png = (w: number, h2: number) => {
  const b = new Uint8Array(64);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w); new DataView(b.buffer).setUint32(20, h2);
  b[24] = 8; b[25] = 6; b[40] = w % 251;   // differ by size, so each test image is its own file
  return b;
};
const upload = (key: string, bytes: Uint8Array, name: string, type: string, reason = "new artwork") => {
  const form = new FormData();
  form.set("file", new File([bytes as BlobPart], name, { type }));
  form.set("reason", reason);
  return h.client.req(`/api/v1/admin/content/${key}/upload`, { method: "POST", body: form });
};

beforeAll(async () => {
  Object.assign(process.env, S3);
  h = await harness();
  (await import("../server/features/storage.js")).forget();
  await h.signIn("owner");
});
afterAll(async () => { for (const k of Object.keys(S3)) delete process.env[k]; await h.close(); });

describe("content overrides", () => {
  it("lists every editable item with its state, for the administrator only", async () => {
    const o = await h.client.json("/api/v1/admin/content");
    const keys = o.items.map((i: any) => i.key);
    for (const k of ["privacy", "terms", "open", "open-impact", "email-approved", "email-signin", "email-sos", "llms", "humans", "robots", "logo", "og-image",
      "favicon", "apple-touch-icon", "icon-192", "icon-512", "icon-maskable-512", "rankings", "mappings", "collections"]) expect(keys).toContain(k);
    expect(o.items.every((i: any) => !i.overridden && i.versions === 0)).toBe(true);
    expect(o.items.find((i: any) => i.key === "llms")).toMatchObject({ kind: "text", file: "web/public/llms.txt", url: "/llms.txt" });
    const other = h.newClient();
    expect((await other.get("/api/v1/admin/content")).status).toBe(401);
    await h.signIn("eve", other);
    expect((await other.get("/api/v1/admin/content")).status).toBe(403);
    expect((await other.req("/api/v1/admin/content/llms", { method: "PUT", json: { text: "x", reason: "nope" } })).status).toBe(403);
  });

  it("serves llms.txt from the repository until it's overridden; every save is a version that can be compared, restored and reset", async () => {
    const file = readFileSync("web/public/llms.txt", "utf8");
    let r = await h.client.get("/llms.txt");
    expect(r.headers.get("content-type")).toMatch(/^text\/plain/);
    expect(await r.text()).toBe(file);
    const etag = r.headers.get("etag")!;
    expect((await h.client.req("/llms.txt", { headers: { "if-none-match": etag } })).status).toBe(304);

    expect(await detail(await put("llms", "# Hello", ""))).toMatch(/Say why/);              // a reason is required
    expect(await detail(await put("llms", file))).toMatch(/Nothing changed/);
    expect(await detail(await put("llms", "   "))).toMatch(/empty/);
    let d = await (await put("llms", "# Internet Adventurer\n\nVersion one.\n", "first draft")).json();
    expect(d).toMatchObject({ overridden: true, version: 1, history: [{ version: 1, action: "save", reason: "first draft", author: expect.stringMatching(/Owner/) }] });
    expect(await (await h.client.get("/llms.txt")).text()).toBe("# Internet Adventurer\n\nVersion one.\n");
    d = await (await put("llms", "# Internet Adventurer\n\nVersion two.\nWith a new line.\n", "second draft")).json();
    expect(d.version).toBe(2);

    const cmp = await h.client.json("/api/v1/admin/content/llms/diff?from=1&to=2");
    expect(cmp).toMatchObject({ added: 2, removed: 1 });
    expect(cmp.hunks[0].lines.filter((l: any) => l.op !== " ").map((l: any) => `${l.op}${l.text}`)).toEqual(["-Version one.", "+Version two.", "+With a new line."]);
    expect((await h.client.json("/api/v1/admin/content/llms/diff?from=default&to=current")).removed).toBeGreaterThan(5);
    expect((await h.client.json("/api/v1/admin/content/llms/versions/1")).text).toBe("# Internet Adventurer\n\nVersion one.\n");

    expect(await detail(await post("/api/v1/admin/content/llms/revert", { version: 2, reason: "no-op" }))).toMatch(/already what the site uses/);
    d = await (await post("/api/v1/admin/content/llms/revert", { version: 1, reason: "the first was better" })).json();
    expect(d.history[0]).toMatchObject({ version: 3, action: "revert", revert_of: 1, reason: "the first was better" });
    expect(await (await h.client.get("/llms.txt")).text()).toBe("# Internet Adventurer\n\nVersion one.\n");

    d = await (await post("/api/v1/admin/content/llms/reset", { reason: "back to the repository" })).json();
    expect(d).toMatchObject({ overridden: false, version: null, text: file });
    expect(d.history.map((v: any) => v.action)).toEqual(["reset", "revert", "save", "save"]);
    expect(await (await h.client.get("/llms.txt")).text()).toBe(file);
    expect(await detail(await post("/api/v1/admin/content/llms/reset", { reason: "again" }))).toMatch(/already uses the default/);
    const item = (await h.client.json("/api/v1/admin/content")).items.find((i: any) => i.key === "llms");
    expect(item).toMatchObject({ overridden: false, versions: 4, last: { action: "reset", reason: "back to the repository" } });
    expect(await (await h.client.get("/humans.txt")).text()).toMatch(/Internet Adventurer/);
  });

  it("falls back to the repository's file while the database is down", async () => {
    await put("humans", "Made by people.\n", "short version");
    expect(await (await h.client.get("/humans.txt")).text()).toBe("Made by people.\n");
    const content = await import("../server/features/content.js"), offline = await import("../server/features/offline.js");
    content.forget();
    offline.markDown();
    try { expect(await content.text("humans")).toBe(readFileSync("web/public/humans.txt", "utf8")); }
    finally { offline.reset(); content.forget(); }
    expect(await content.text("humans")).toBe("Made by people.\n");
  });

  it("checks the data files' shape before saving, and the loaders read the override", async () => {
    const r1 = await put("rankings", '{ "rankings": [ }');
    expect(r1.status).toBe(400);
    expect(await detail(r1)).toBe("Not valid JSON at line 1, column 17: expected a value (text in double quotes, a number, true, false, null, { or [).");
    expect(await detail(await put("rankings", '{\n  "rankings": [],\n}'))).toBe("Not valid JSON at line 3, column 1: expected a property name, not } (remove the comma before it).");
    const ranking = (entries: unknown[]) => JSON.stringify({ rankings: [{ source: "test_index", edition: "2026", level: "countries", citation: "https://example.org/r", entries }] }, null, 1);
    expect(await detail(await put("rankings", ranking([{ place: "Q33", name: "Finland", rank: 0 }])))).toBe("rankings[0].entries[0].rank: at least 1");
    expect(await detail(await put("rankings", ranking([{ place: "Finland", name: "Finland", rank: 1 }])))).toMatch(/entries\[0\]\.place: a Wikidata id/);
    expect((await put("rankings", ranking([{ place: "Q33", name: "Finland", rank: 1 }]))).status).toBe(200);
    const content = await import("../server/features/content.js");
    expect(JSON.parse(await content.text("rankings")).rankings[0].source).toBe("test_index");
    const { stateGet } = await import("../server/features/settings.js");
    expect((await stateGet<any>("reference_progress", {})).rankings).toBeUndefined();   // reloaded on the next refresh

    const maps = JSON.parse(readFileSync("server/data/mappings.json", "utf8"));
    const without = { ...maps, domains: { ...maps.domains } }; delete without.domains.continent;
    expect(await detail(await put("mappings", JSON.stringify(without)))).toMatch(/keep continent/);
    maps.domains.continent.map["Zealandia"] = ["Oceania"];
    expect((await put("mappings", JSON.stringify(maps, null, 2), "Zealandia is in Oceania")).status).toBe(200);
    const { db, queryRows } = await import("../server/db/client.js");
    const rows = await queryRows(db(), sql`select canonical, origin from value_map where domain = 'continent' and raw = 'Zealandia'`);
    expect(rows).toEqual([{ canonical: ["Oceania"], origin: "seed" }]);

    const coll = JSON.parse(readFileSync("server/data/collections.json", "utf8"));
    const bad = structuredClone(coll); bad.collections[0].sites[0].lat = 123;
    expect(await detail(await put("collections", JSON.stringify(bad)))).toBe("collections[0].sites[0].lat: at most 90");
    const unknown = structuredClone(coll); unknown.collections[0].key = "my_parks";
    expect(await detail(await put("collections", JSON.stringify(unknown)))).toMatch(/"my_parks" isn't a curated collection/);
    coll.collections[0].sites.push({ name: "Test Park", cc: "US", state: "Utah", lat: 38.1, lng: -110.1, r: 5 });
    expect((await put("collections", JSON.stringify(coll), "a new park")).status).toBe(200);
    const { withMember } = await import("../server/db/client.js");
    const { ensureCurated } = await import("../server/features/collections.js");
    const uid = (await h.client.json("/api/v1/session")).user.id;
    await withMember(uid, (tx) => ensureCurated(tx));
    const v = (await h.client.json("/api/v1/admin/content")).items.find((i: any) => i.key === "collections").version;
    expect(await queryRows(db(), sql`select detail from site_sources where source = 'curated'`)).toEqual([{ detail: `o${v}` }]);
    expect((await queryRows(db(), sql`select name from sites where source = 'curated' and name = 'Test Park'`)).length).toBe(1);
    const data = await h.client.json("/api/v1/admin/data");
    expect(data.items.find((i: any) => i.id === "collections")).toMatchObject({ content: "collections", how: expect.stringMatching(/edited in Admin › Content/) });
  });

  it("adds checked robots.txt rules after the site's own, only while indexing is on", async () => {
    expect(await detail(await put("robots", "User-agent: GPTBot\nDisallow /private"))).toMatch(/Line 2: .* isn't a robots.txt rule/);
    expect(await detail(await put("robots", "Sitemap: /other.xml"))).toMatch(/full https:\/\/ address/);
    expect((await put("robots", "User-agent: ExampleBot\nDisallow: /", "keep ExampleBot out")).status).toBe(200);
    await h.client.req("/api/v1/admin/settings/indexing", { method: "PUT", json: { site: true, people: false } });
    const on = await (await h.client.get("/robots.txt")).text();
    expect(on).toMatch(/Sitemap: .*\n\n# Added in Admin › Content\nUser-agent: ExampleBot\nDisallow: \/\n$/);
    await h.client.req("/api/v1/admin/settings/indexing", { method: "PUT", json: { site: false, people: false } });
    expect(await (await h.client.get("/robots.txt")).text()).not.toContain("ExampleBot");
  });

  it("serves a page's Markdown override to the public page, and nothing when it uses the built-in text", async () => {
    expect(await h.client.json("/api/v1/public/content/page/privacy")).toEqual({ markdown: null, version: null, updated_at: null });
    expect((await h.client.get("/api/v1/public/content/page/llms")).status).toBe(404);
    expect(await detail(await put("privacy", "  \n"))).toMatch(/page is empty/);
    expect((await put("privacy", "# Privacy Policy\n\nWe keep **very little**.\n", "plainer words")).status).toBe(200);
    const anon = h.newClient();
    const r = await anon.get("/api/v1/public/content/page/privacy");
    expect(r.headers.get("cache-control")).toMatch(/s-maxage=/);
    expect(await r.json()).toMatchObject({ markdown: "# Privacy Policy\n\nWe keep **very little**.\n", version: 1 });
    expect((await h.client.json("/api/v1/admin/content/privacy")).default_text).toBeNull();   // built into the app, not a file
  });

  it("checks email templates' placeholders, previews them with sample values, and sends the override", async () => {
    const mailer = await import("../server/features/mailer.js");
    // the defaults say exactly what the emails said before they were templates
    mailer.outbox.length = 0;
    await mailer.decision("Dana Owner", "dana@example.com", "approved", null);
    await mailer.decision("Eve Explorer", "eve@example.com", "approved", "Welcome!");
    await mailer.magicLink(null, "x@example.com", "https://ia.test/link?token=a&b=1", "archive");
    expect(mailer.outbox[0].subject).toBe("You're in — welcome to Internet Adventurer");
    expect(mailer.outbox[0].text).toBe("Hi Dana,\n\nGood news: your Internet Adventurer beta access is approved.\n\nSign in at http://ia.test with Foursquare and your travel "
      + "history will start syncing into your atlas. A big history can take a few hours to finish; it carries on in the background.\n\nYour profile is public by "
      + "default; you can make it private any time from your Account page.\n\nHappy exploring,\nInternet Adventurer\nhttp://ia.test");
    expect(mailer.outbox[1].text).toContain("in the background.\n\nA note from the admin: Welcome!\n\nYour profile");
    expect(mailer.outbox[2]).toMatchObject({ subject: "Your Internet Adventurer archive", text: expect.stringMatching(/^Hi there,\n\nYour complete/) });
    expect(mailer.outbox[2].html).toContain('<a href="https://ia.test/link?token=a&amp;b=1">https://ia.test/link?token=a&amp;b=1</a>');

    const tpl = (await h.client.json("/api/v1/admin/content/email-signin")).text as string;
    expect(await detail(await put("email-signin", tpl.replace("{{url}}", "the link")))).toMatch(/Keep \{\{url\}\}/);
    expect(await detail(await put("email-signin", tpl.replace("{{first}}", "{{firstname}}")))).toMatch(/Unknown placeholder \{\{firstname\}\}/);
    expect(await detail(await put("email-signin", tpl.replace(/^Subject: .*\n/, "")))).toMatch(/Start with a subject line/);
    const mine = "Subject: Your link, {{first}}\n\nHi **{{first}}**, [sign in here]({{url}}).\n\n<script>alert(1)</script>\n\n{{site}}\n";
    const check = await (await post("/api/v1/admin/content/email-signin/check", { text: mine })).json();
    expect(check.preview).toMatchObject({ subject: "Your link, Dana", text: expect.stringContaining("Hi **Dana**, [sign in here](https://internetadventurer.com/") });
    expect(check.preview.html).toContain("<strong>Dana</strong>");
    expect(check.preview.html).toContain('<a href="https://internetadventurer.com/api/authentication/magic-link/verify?token=…">sign in here</a>');
    expect(check.preview.html).toContain("&lt;script&gt;");
    expect(check.preview.html).not.toContain("<script>");
    expect((await put("email-signin", mine, "friendlier")).status).toBe(200);
    mailer.outbox.length = 0;
    await mailer.magicLink("<b>Mallory</b> Smith", "m@example.com", "https://ia.test/verify?token=xyz");
    expect(mailer.outbox[0]).toMatchObject({ subject: "Your link, <b>Mallory</b>", text: expect.stringContaining("[sign in here](https://ia.test/verify?token=xyz)") });
    expect(mailer.outbox[0].html).toContain("<strong>&lt;b&gt;Mallory&lt;/b&gt;</strong>");   // a name is never markup
    expect(mailer.outbox[0].html).toContain('<a href="https://ia.test/verify?token=xyz">sign in here</a>');
  });

  it("checks uploaded images' format and size, keeps them in the bucket and serves them in place of the repository's", async () => {
    const og = readFileSync("web/public/og.png");
    let r = await h.client.get("/og.png");
    expect(r.headers.get("content-type")).toBe("image/png");
    expect(r.headers.get("cache-control")).toMatch(/max-age=3600/);
    expect(Buffer.from(await r.arrayBuffer()).equals(og)).toBe(true);

    expect(await detail(await upload("og-image", png(800, 800), "square.png", "image/png"))).toMatch(/should be 1200 × 630/);
    expect(await detail(await upload("og-image", new TextEncoder().encode("GIF89a…"), "x.gif", "image/gif"))).toMatch(/isn't an image we recognise/);
    expect(await detail(await upload("apple-touch-icon", png(192, 192), "icon.png", "image/png"))).toMatch(/must be exactly 180 × 180/);
    const evil = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><script>alert(1)</script></svg>';
    expect(await detail(await upload("favicon", new TextEncoder().encode(evil), "f.svg", "image/svg+xml"))).toMatch(/has a script/);
    expect(await detail(await upload("favicon", png(64, 64), "f.png", "image/png"))).toMatch(/That's PNG; this one must be SVG/);
    expect(await detail(await upload("og-image", og, "og.png", "image/png"))).toMatch(/Nothing changed/);

    const mine = png(1200, 630);
    const d = await (await upload("og-image", mine, "summer.png", "image/png", "summer artwork")).json();
    expect(d.history[0]).toMatchObject({ version: 1, action: "upload", width: 1200, height: 630, content_type: "image/png", reason: "summer artwork" });
    expect([...h.fake.s3.keys()].some((k) => k.startsWith("content/og-image/"))).toBe(true);
    r = await h.client.get("/og.png");
    expect(Buffer.from(await r.arrayBuffer()).equals(Buffer.from(mine))).toBe(true);
    expect((await h.client.get("/api/v1/admin/content/og-image/file?v=default")).status).toBe(200);
    await post("/api/v1/admin/content/og-image/reset", { reason: "season's over" });
    expect(Buffer.from(await (await h.client.get("/og.png")).arrayBuffer()).equals(og)).toBe(true);
    await post("/api/v1/admin/content/og-image/revert", { version: 1, reason: "summer again" });
    expect(Buffer.from(await (await h.client.get("/og.png")).arrayBuffer()).equals(Buffer.from(mine))).toBe(true);

    // the logo: built into the app until one is uploaded, then announced in the public config
    expect((await h.client.json("/api/v1/public/config")).logo).toBeNull();
    expect((await h.client.get("/api/v1/public/content/logo")).status).toBe(404);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="#0B1F4D"/></svg>';
    expect((await upload("logo", new TextEncoder().encode(svg), "logo.svg", "image/svg+xml", "new mark")).status).toBe(200);
    const logo = (await h.client.json("/api/v1/public/config")).logo;
    expect(logo).toMatch(/^\/api\/v1\/public\/content\/logo\?v=1$/);
    r = await h.newClient().get(logo);
    expect(r.headers.get("content-type")).toBe("image/svg+xml");
    expect(await r.text()).toBe(svg);
  });

  it("refuses images without object storage, and lists the bucket's tiles for the settings picker", async () => {
    const storage = await import("../server/features/storage.js");
    const files = await h.client.json("/api/v1/admin/content/tiles");
    expect(files).toMatchObject({ configured: true, files: [] });
    h.fake.s3.set("tiles/planet.pmtiles", { body: new Uint8Array(10), type: "application/octet-stream" });
    expect((await h.client.json("/api/v1/admin/content/tiles")).files).toEqual([{ path: "/tiles/planet.pmtiles", bytes: 10 }]);
    for (const k of Object.keys(S3)) delete process.env[k];
    storage.forget();
    try {
      const r = await upload("icon-192", png(192, 192), "i.png", "image/png");
      expect(r.status).toBe(409);
      expect(await detail(r)).toMatch(/Object storage isn't set up/);
    } finally { Object.assign(process.env, S3); storage.forget(); }
  });

  it("`ia content` lists, saves, reads back and resets an item, with a reason, through the same admin routes", async () => {
    const { spawnSync } = await import("node:child_process");
    const { writeFileSync, mkdtempSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const ia = (...args: string[]) => spawnSync("npx", ["tsx", "bin/ia.ts", "--direct", ...args], { env: { ...process.env, VITEST: "" }, encoding: "utf8", timeout: 60_000 });
    const file = join(mkdtempSync(join(tmpdir(), "ia-content-")), "llms.txt");
    writeFileSync(file, "# Internet Adventurer\n\n> From the command line.\n");
    expect(ia("content", "set", "llms", file).status).toBe(1);   // a reason is required
    const set = ia("content", "set", "llms", file, "CLI", "test");
    expect(set.status, set.stderr).toBe(0);
    expect(ia("content", "get", "llms").stdout).toContain("From the command line.");
    const list = ia("--json", "content");
    expect(JSON.parse(list.stdout).items.find((i: any) => i.key === "llms")).toMatchObject({ overridden: true });
    expect(ia("content", "reset", "llms", "back", "to", "default").status).toBe(0);
    expect(ia("content", "get", "llms").stdout).not.toContain("From the command line.");
  }, 240_000);
});
