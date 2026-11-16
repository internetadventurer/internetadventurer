/** Storage accepts Cloudflare's own variable names (R2_*) as well as the generic S3 ones. */
import { afterEach, describe, expect, it, vi } from "vitest";
import * as storage from "../server/features/storage.js";

const NAMES = ["S3_ENDPOINT", "S3_BUCKET", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "R2_ACCOUNT_ID", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"];
const saved = Object.fromEntries(NAMES.map((k) => [k, process.env[k]]));
afterEach(() => { for (const k of NAMES) { if (saved[k] == null) delete process.env[k]; else process.env[k] = saved[k]; } vi.unstubAllGlobals(); });

describe("storage configuration", () => {
  it("builds the R2 endpoint from R2_ACCOUNT_ID and signs with the R2 keys", async () => {
    for (const k of NAMES) delete process.env[k];
    expect(storage.configured()).toBe(false);
    Object.assign(process.env, { R2_ACCOUNT_ID: "abc123", R2_BUCKET: "ia-backups", R2_ACCESS_KEY_ID: "id", R2_SECRET_ACCESS_KEY: "secret" });
    expect(storage.configured()).toBe(true);
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (req: Request) => { seen.push(req.url); return new Response("", { status: 200 }); });
    await storage.put("backups/x/manifest.json", "{}", "application/json");
    expect(seen[0]).toBe("https://abc123.r2.cloudflarestorage.com/ia-backups/backups/database/x/manifest.json");   // the layout puts it under backups/database/
  });
  it("prefers the generic S3 names when both are set", async () => {
    Object.assign(process.env, { R2_ACCOUNT_ID: "abc123", R2_BUCKET: "r2b", R2_ACCESS_KEY_ID: "id", R2_SECRET_ACCESS_KEY: "s",
      S3_ENDPOINT: "https://s3.example.com", S3_BUCKET: "s3b", AWS_ACCESS_KEY_ID: "a", AWS_SECRET_ACCESS_KEY: "b" });
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (req: Request) => { seen.push(req.url); return new Response("", { status: 200 }); });
    await storage.put("k", "v");
    expect(seen[0]).toBe("https://s3.example.com/s3b/k");
  });
});
