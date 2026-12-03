/**
 * The generated client libraries (scripts/sdks.ts): they are up to date with the OpenAPI document, and the JavaScript
 * one works end to end against the API (following pages, editing, proposing, problem-details errors).
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";
import { files, operations } from "../scripts/sdks.js";

let h: Awaited<ReturnType<typeof harness>>;
let ia: any;
let ApiError: any;

beforeAll(async () => {
  h = await harness();
  await h.signIn("owner");
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
  const app = await (await h.client.post("/api/v1/developer/apps", { name: "SDK test" })).json();
  const { key } = await (await h.client.post(`/api/v1/developer/apps/${app.id}/keys`, { scopes: ["places", "checkins", "checkin", "lists", "lists.write", "proposals"], precision: "exact" })).json();
  const sdk = await import("../web/public/sdk/internetadventurer.mjs" as string);
  ApiError = sdk.ApiError;
  ia = new sdk.InternetAdventurer({ token: key, baseUrl: "http://ia.test/api/external/v1", maxRetries: 0, fetch: (url: URL, init: RequestInit) => h.app.request(String(url), init) });
});
afterAll(async () => { await h.close(); });

describe("client libraries", () => {
  it("are generated from the current OpenAPI document", () => {
    for (const [path, text] of Object.entries(files())) expect(readFileSync(path.startsWith("sdks/") ? `../../${path}` : path, "utf8"), `${path} is stale: run mise run sdk`).toBe(text);
  });

  it("are packages with one shared version", () => {
    const f = files();
    const v = readFileSync("../../sdks/VERSION", "utf8").trim();
    expect(JSON.parse(f["sdks/typescript/package.json"]).version).toBe(v);
    expect(f["sdks/python/pyproject.toml"]).toContain(`version = "${v}"`);
    expect(JSON.parse(f["sdks/php/composer.json"]).version).toBe(v);
    expect(f["sdks/ruby/lib/internetadventurer.rb"]).toContain(`VERSION = "${v}"`);
    expect(f["sdks/go/internetadventurer.go"]).toContain(`const Version = "${v}"`);
    expect(f["web/public/sdk/internetadventurer.py"]).toBe(f["sdks/python/src/internetadventurer/__init__.py"]);
  });

  it("give every operation a method in every language", () => {
    const ops = operations();
    const snake = (s: string) => s.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
    const f = files();
    for (const o of ops) {
      expect(f["sdks/typescript/src/index.ts"]).toContain(`  ${o.id}(`);
      expect(f["sdks/python/src/internetadventurer/__init__.py"]).toContain(`def ${snake(o.id)}(`);
      expect(f["sdks/php/src/InternetAdventurer.php"]).toContain(`function ${o.id}(`);
      expect(f["sdks/go/internetadventurer.go"]).toContain(`) ${o.id[0].toUpperCase()}${o.id.slice(1)}(`);
      expect(f["sdks/ruby/lib/internetadventurer.rb"]).toContain(`def ${snake(o.id)}(`);
    }
    const postman = JSON.parse(f["sdks/postman/internetadventurer.postman_collection.json"]);
    expect(postman.item.flatMap((g: any) => g.item).length).toBe(ops.length);
  });

  it("works end to end: pages, a write, a proposal and an error", async () => {
    const me = await ia.getMe();
    expect(me.scopes).toContain("proposals");
    const seen: any[] = [];
    for await (const k of ia.listCheckinsAll({ limit: 5 })) { seen.push(k); if (seen.length >= 12) break; }
    expect(seen.length).toBe(12);
    expect(new Set(seen.map((k) => k.id)).size).toBe(12);   // pages followed, nothing repeated
    const { list } = await ia.createList({ name: "From the SDK" });
    expect(list.id).toMatch(/^ia_l_/);
    const place = (await ia.listPlaces({ limit: 1 })).places[0];
    expect((await ia.proposePlaceChange(place.id, { changes: { name: "SDK name" } })).proposal.state).toBe("pending");
    const err = await ia.getPlace("no-such-place").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 404, detail: expect.any(String) });
    let n = 0;
    for await (const row of ia.exportCheckins()) { expect(row.id).toBeTruthy(); if (++n >= 3) break; }
    expect(n).toBe(3);
  });
});
