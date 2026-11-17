/** Storage settings: bucket settings live in the admin (S3_ENDPOINT only seeds local development and tests), keys only ever come from the environment, and each bucket has its own. */
import { afterEach, describe, expect, it, vi } from "vitest";
import * as storage from "../server/features/storage.js";

// a unit test of the environment defaults: no saved settings (the shared test database may hold some from other files)
vi.mock("../server/features/settings.js", () => ({ stateGet: async (_k: string, d: unknown) => d, stateSet: async () => {} }));

const NAMES = ["S3_ENDPOINT", "S3_BUCKET", "S3_REGION", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "R2_ACCOUNT_ID", "R2_BUCKET",
  "R2_SECRET_ACCESS_KEY", "BACKUP_S3_ACCESS_KEY_ID", "BACKUP_S3_SECRET_ACCESS_KEY"];
const saved = Object.fromEntries(NAMES.map((k) => [k, process.env[k]]));
afterEach(() => { for (const k of NAMES) { if (saved[k] == null) delete process.env[k]; else process.env[k] = saved[k]; } vi.unstubAllGlobals(); storage.forget(); });
const clear = () => { for (const k of NAMES) delete process.env[k]; storage.forget(); };

describe("storage configuration", () => {
  it("reads no bucket settings from R2_* names: until Storage is saved there is no R2 account, so nothing is configured", async () => {
    clear();
    Object.assign(process.env, { R2_ACCOUNT_ID: "abc123", R2_BUCKET: "internetadventurer", S3_ACCESS_KEY_ID: "id", R2_SECRET_ACCESS_KEY: "secret" });
    expect(storage.defaults().primary).toMatchObject({ provider: "r2", account: null, bucket: "internetadventurer" });
    expect(storage.defaults().backup).toMatchObject({ bucket: "internetadventurer-backup", enabled: true });
    expect(storage.configured()).toBe(false);
  });
  it("uses any S3 endpoint for local development and tests, signing with the primary keys (older key names are not read)", async () => {
    clear();
    Object.assign(process.env, { S3_ENDPOINT: "https://s3.example.com/", S3_BUCKET: "s3b", S3_REGION: "eu-central-1", S3_ACCESS_KEY_ID: "new", R2_SECRET_ACCESS_KEY: "old" });
    expect(storage.hasKeys("primary")).toBe(false);                   // R2_SECRET_ACCESS_KEY alone is not a key
    process.env.S3_SECRET_ACCESS_KEY = "b";
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (req: Request) => { seen.push(`${req.url} ${req.headers.get("authorization")}`); return new Response("", { status: 200 }); });
    await storage.put("backups/database/x/manifest.json", "{}", "application/json");
    expect(seen[0]).toMatch(/^https:\/\/s3\.example\.com\/s3b\/backups\/database\/x\/manifest\.json .*Credential=new\/\d+\/eu-central-1\/s3\//);
  });
  it("never reports a bucket's keys, only whether they are set", () => {
    clear();
    expect(storage.hasKeys("backup")).toBe(false);
    Object.assign(process.env, { BACKUP_S3_ACCESS_KEY_ID: "b", BACKUP_S3_SECRET_ACCESS_KEY: "c" });
    expect(storage.hasKeys("backup")).toBe(true);
    expect(storage.KEY_NAMES.backup).toMatchObject({ id: "BACKUP_S3_ACCESS_KEY_ID", secret: "BACKUP_S3_SECRET_ACCESS_KEY" });
  });
});
