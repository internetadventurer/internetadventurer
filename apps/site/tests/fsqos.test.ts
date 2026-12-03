/**
 * Foursquare Open Source Places read straight from the bucket: the fixture is a small release built by the operations
 * repository's import job (ops/jobs/places/fsq_os_to_r2.py, synthetic data), served here from disk with ranged reads.
 */
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const DIR = join(import.meta.dirname, "fixtures", "fsq-os");
const path = (key: string) => join(DIR, key.replace(/^places\/fsq-os\//, ""));
const reads: string[] = [];
vi.mock("../server/features/storage.js", () => ({
  configured: () => true,
  get: async (key: string) => { try { return new Response(readFileSync(path(key))); } catch { return null; } },
  primarySize: async (key: string) => { try { return statSync(path(key)).size; } catch { return null; } },
  readRange: async (key: string, start: number, end: number) => { reads.push(key); const b = readFileSync(path(key)).subarray(start, end); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); },
}));
const fsqos = await import("../server/features/fsqos.js");

const NYC_CAFE = "c81e728d9d4c2f636f067f89";        // place 2 in the fixture (New York)
const SURVIVOR = "c4ca4238a0b923820dcc509a";        // place 1, which absorbed place 0 in this release
const MERGED = "cfcd208495d565ef66e7dff9";          // place 0: gone, with a merge redirect to place 1
beforeEach(() => { reads.length = 0; });

describe("Foursquare Open Source Places from the bucket", () => {
  it("finds one place by id with every column, reading only its shelf", async () => {
    const r = await fsqos.place(NYC_CAFE);
    expect(r.release).toBe("2026-11-11");
    expect(r.place).toMatchObject({ fsq_place_id: NYC_CAFE, name: "Place 2", locality: "New York", country: "US",
      fsq_category_labels: ["Dining and Drinking > Cafe, Coffee, and Tea House > Café"], bbox: expect.objectContaining({ xmin: expect.any(Number) }) });
    expect(Object.keys(r.place!).length).toBe(27);                 // all place columns
    expect(typeof r.place!.geom).toBe("string");                    // WKB as hex
    expect(new Set(reads)).toEqual(new Set(["places/fsq-os/2026-11-11/by-id/prefix=c8/data_0.parquet"]));
  });

  it("follows a merge to the surviving place", async () => {
    const r = await fsqos.place(MERGED);
    expect(r).toMatchObject({ redirected_from: MERGED, place: { fsq_place_id: SURVIVOR, name: "Place 1" } });
  });

  it("answers null for an id the release doesn't have, and 400 for a malformed one", async () => {
    expect((await fsqos.place("c8ffffffffffffffffffffff")).place).toBeNull();
    await expect(fsqos.place("not-an-id")).rejects.toMatchObject({ status: 400 });
  });

  it("lists open places near a point, nearest first, from that country only", async () => {
    const r = await fsqos.near({ country: "us", lat: 40.7, lng: -74.0, radius: 300 });
    expect(r.places.length).toBeGreaterThan(0);
    expect(r.places[0]).toMatchObject({ locality: "New York", distance_m: expect.any(Number) });
    expect(r.places.map((p) => p.distance_m)).toEqual([...r.places.map((p) => p.distance_m)].sort((a, b) => a - b));
    expect(r.places.every((p) => p.distance_m <= 300 && p.date_closed == null)).toBe(true);
    expect(reads.every((k) => k.includes("country=US"))).toBe(true);
    expect((await fsqos.near({ country: "FR", lat: 48.85, lng: 2.35 })).places).toEqual([]);
    await expect(fsqos.near({ country: "US", lat: 200, lng: 0 })).rejects.toMatchObject({ status: 400 });
  });

  it("serves the category tree and an import summary for Admin", async () => {
    const c = await fsqos.categories();
    expect(c.categories.map((x) => x.category_level).sort()).toEqual([1, 2, 3]);
    expect(c.categories.find((x) => x.category_id === "4bf58dd8d48988d1e0931735")).toMatchObject({ level3_category_name: "Café", level1_category_name: "Dining and Drinking" });
    expect(await fsqos.status()).toMatchObject({ imported: true, release: "2026-11-11", places: 3000, countries: 2,
      deltas: { added: 1, merged: 1, source: "Foursquare delta files + diff" } });
  });
});
