/** Storage settings: today's environment values are the defaults, keys only ever come from the environment, and each bucket has its own. */
import { afterEach, describe, expect, it, vi } from "vitest";
import * as storage from "../server/features/storage.js";

// a unit test of the environment defaults: no saved settings (the shared test database may hold some from other files)
vi.mock("../server/features/settings.js", () => ({ stateGet: async (_k: string, d: unknown) => d, stateSet: async () => {} }));

const NAMES = ["S3_ENDPOINT", "S3_BUCKET", "S3_REGION", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "R2_ACCOUNT_ID", "R2_BUCKET", "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY", "BACKUP_S3_ACCESS_KEY_ID", "BACKUP_S3_SECRET_ACCESS_KEY"];
const saved = Object.fromEntries(NAMES.map((k) => [k, process.env[k]]));
afterEach(() => { for (const k of NAMES) { if (saved[k] == null) delete process.env[k]; else process.env[k] = saved[k]; } vi.unstubAllGlobals(); storage.forget(); });
const clear = () => { for (const k of NAMES) delete process.env[k]; storage.forget(); };

describe("storage configuration", () => {
  it("defaults to today's R2 account and bucket, signing with the primary keys (production's secret is still R2_SECRET_ACCESS_KEY)", async () => {
    clear();
    expect(storage.configured()).toBe(false);
    Object.assign(process.env, { R2_ACCOUNT_ID: "abc123", R2_BUCKET: "internetadventurer", R2_ACCESS_KEY_ID: "id", R2_SECRET_ACCESS_KEY: "secret" });
    expect(storage.configured()).toBe(false);   // R2_ACCESS_KEY_ID is no longer read
    process.env.S3_ACCESS_KEY_ID = "id";
    expect(storage.configured()).toBe(true);
    expect(storage.defaults().backup).toMatchObject({ provider: "r2", account: "abc123", bucket: "internetadventurer-backup", enabled: true });
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (req: Request) => { seen.push(req.url); return new Response("", { status: 200 }); });
    await storage.put("backups/x/manifest.json", "{}", "application/json");
    expect(seen.at(-1)).toBe("https://abc123.r2.cloudflarestorage.com/internetadventurer/backups/database/x/manifest.json");   // backups are in the primary bucket unless long-term
  });
  it("uses any S3 endpoint, and the new key names win over the old ones", async () => {
    clear();
    Object.assign(process.env, { R2_ACCOUNT_ID: "abc123", R2_ACCESS_KEY_ID: "old", R2_SECRET_ACCESS_KEY: "s",
      S3_ENDPOINT: "https://s3.example.com/", S3_BUCKET: "s3b", S3_REGION: "eu-central-1", S3_ACCESS_KEY_ID: "new", S3_SECRET_ACCESS_KEY: "b" });
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (req: Request) => { seen.push(`${req.url} ${req.headers.get("authorization")}`); return new Response("", { status: 200 }); });
    await storage.put("k", "v");
    expect(seen[0]).toMatch(/^https:\/\/s3\.example\.com\/s3b\/k .*Credential=new\/\d+\/eu-central-1\/s3\//);
  });
  it("never reports a bucket's keys, only whether they are set", () => {
    clear();
    expect(storage.hasKeys("backup")).toBe(false);
    Object.assign(process.env, { BACKUP_S3_ACCESS_KEY_ID: "b", BACKUP_S3_SECRET_ACCESS_KEY: "c" });
    expect(storage.hasKeys("backup")).toBe(true);
    expect(storage.KEY_NAMES.backup).toMatchObject({ id: "BACKUP_S3_ACCESS_KEY_ID", secret: "BACKUP_S3_SECRET_ACCESS_KEY" });
  });
});
