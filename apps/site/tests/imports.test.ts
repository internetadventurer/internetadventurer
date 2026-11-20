/** File imports: every format parses to the same points; batches are numbered so an import resumes; an import can be
 * removed on its own. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { detect, parse, summary, toSec } from "../web/src/lib/importers.js";
import { harness } from "./harness.js";

const T = 1700000000, ISO = new Date(T * 1000).toISOString(), ISO2 = new Date((T + 60) * 1000).toISOString();
const files: Record<string, [string, string]> = {
  google_records: ["Records.json", JSON.stringify({ locations: [{ latitudeE7: 404168000, longitudeE7: -37038000, accuracy: 12, timestamp: ISO }, { latitudeE7: 404170000, longitudeE7: -37040000, timestampMs: String((T + 60) * 1000) }] })],
  google_timeline: ["Timeline.json", JSON.stringify({ semanticSegments: [{ startTime: ISO, endTime: ISO2, visit: { topCandidate: { placeLocation: { latLng: "40.4168°, -3.7038°" } } } }],
    rawSignals: [{ position: { LatLng: "40.4170°, -3.7040°", accuracyMeters: 8, timestamp: ISO } }] })],
  google_ios: ["location-history.json", JSON.stringify([{ startTime: ISO, endTime: ISO2, visit: { topCandidate: { placeLocation: "geo:40.416800,-3.703800" } } },
    { startTime: ISO2, endTime: new Date((T + 600) * 1000).toISOString(), timelinePath: [{ point: "geo:40.417000,-3.704000", durationMinutesOffsetFromStartTime: "5" }] }])],
  google_edits: ["Timeline Edits.json", JSON.stringify({ timelineEdits: [{ rawSignal: { signal: { position: { point: { latE7: 404168000, lngE7: -37038000 }, accuracyMm: 9000, timestamp: ISO } } } },
    { rawSignal: { signal: { position: { point: { latE7: 404170000, lngE7: -37040000 }, timestamp: ISO2 } } } }] })],
  google_semantic: ["2023_NOVEMBER.json", JSON.stringify({ timelineObjects: [{ placeVisit: { location: { latitudeE7: 404168000, longitudeE7: -37038000 }, duration: { startTimestamp: ISO, endTimestamp: ISO2 } } }] })],
  gpx: ["walk.gpx", `<?xml version="1.0"?><gpx version="1.1"><trk><trkseg><trkpt lat="40.4168" lon="-3.7038"><ele>650</ele><time>${ISO}</time></trkpt><trkpt lon="-3.7040" lat="40.4170"><time>${ISO2}</time></trkpt></trkseg></trk></gpx>`],
  kml: ["track.kml", `<kml><Document><Placemark><gx:Track><when>${ISO}</when><when>${ISO2}</when><gx:coord>-3.7038 40.4168 650</gx:coord><gx:coord>-3.7040 40.4170 651</gx:coord></gx:Track></Placemark></Document></kml>`],
  geojson: ["points.geojson", JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "LineString", coordinates: [[-3.7038, 40.4168], [-3.7040, 40.4170]] }, properties: { coordTimes: [ISO, ISO2] } }] })],
  csv: ["log.csv", `timestamp,latitude,longitude,accuracy\n${T},40.4168,-3.7038,5\n"${ISO2}",40.4170,-3.7040,6\n`],
  arc: ["2023-11-14.json", JSON.stringify({ timelineItems: [{ samples: [{ date: ISO, location: { latitude: 40.4168, longitude: -3.7038, horizontalAccuracy: 10 } }, { date: ISO2, location: { latitude: 40.4170, longitude: -3.7040 } }] }] })],
};

describe("location file parsers", () => {
  it("detects and parses every format to the same points", () => {
    for (const [kind, [name, text]] of Object.entries(files)) {
      expect(detect(name, text), kind).toBe(kind);
      const ps = parse(kind as any, text);
      expect(ps.length, kind).toBeGreaterThanOrEqual(2);
      expect(ps[0][0], kind).toBe(T);
      expect(ps[0][1], kind).toBeCloseTo(40.4168, 3);
      expect(ps[0][2], kind).toBeCloseTo(-3.7038, 3);
      expect(summary(ps).days, kind).toBe(1);
    }
    expect(toSec("1700000000000")).toBe(T);
    expect(parse("gpx", '<gpx><wpt lat="91" lon="0"><time>2020-01-01T00:00:00Z</time></wpt></gpx>')).toEqual([]);   // out of range
  });
});

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); await h.signIn("owner"); });
afterAll(async () => { await h.close(); });

describe("imports", () => {
  it("sends points in numbered batches, resumes the same file, and removes one import on its own", async () => {
    const pts = parse("csv", files.csv[1]).map((p) => [...p]);
    const a = await h.client.json("/api/v1/imports", { method: "POST", json: { kind: "csv", name: "log.csv", bytes: 99, total: 2 } });
    expect(a).toMatchObject({ cursor: -1, resumed: false });
    expect((await h.client.post(`/api/v1/imports/${a.id}/batch`, { seq: 1, points: pts })).status).toBe(409);   // out of order
    expect(await h.client.json(`/api/v1/imports/${a.id}/batch`, { method: "POST", json: { seq: 0, points: [pts[0]] } })).toMatchObject({ cursor: 0, added: 1 });
    // the same file again: resume after batch 0, and a repeated batch is skipped
    expect(await h.client.json("/api/v1/imports", { method: "POST", json: { kind: "csv", name: "log.csv", bytes: 99 } })).toMatchObject({ id: a.id, cursor: 0, resumed: true });
    expect(await h.client.json(`/api/v1/imports/${a.id}/batch`, { method: "POST", json: { seq: 0, points: [pts[0]] } })).toMatchObject({ skipped: true });
    expect(await h.client.json(`/api/v1/imports/${a.id}/batch`, { method: "POST", json: { seq: 1, points: [pts[1], [1, 200, 0], ["x"]] } })).toMatchObject({ cursor: 1, added: 1 });
    await h.client.json(`/api/v1/imports/${a.id}/done`, { method: "POST", json: {} });
    expect((await h.client.post(`/api/v1/imports/${a.id}/batch`, { seq: 2, points: [] })).status).toBe(409);
    // a second import of the same points is its own source
    const b = await h.client.json("/api/v1/imports", { method: "POST", json: { kind: "gpx", name: "walk.gpx", bytes: 10 } });
    await h.client.json(`/api/v1/imports/${b.id}/batch`, { method: "POST", json: { seq: 0, points: parse("gpx", files.gpx[1]) } });
    await h.client.json(`/api/v1/imports/${b.id}/done`, { method: "POST", json: {} });
    const list = (await h.client.json("/api/v1/imports")).imports;
    expect(list.map((i: any) => [i.kind, i.state, i.added])).toEqual([["gpx", "done", 2], ["csv", "done", 2]]);
    expect(list[1]).toMatchObject({ first_t: T, last_t: T + 60, received: 4 });
    const { withMember, queryRows } = await import("../server/db/client.js");
    const { sql } = await import("drizzle-orm");
    const uid = (await h.client.json("/api/v1/session")).user.id;
    const srcs = async () => (await withMember(uid, (tx) => queryRows(tx, sql`select src, count(*)::int n from points group by src order by src`)));
    expect(await srcs()).toEqual([{ src: `import:${b.id}`, n: 2 }, { src: `import:${a.id}`, n: 2 }].sort((x, y) => x.src.localeCompare(y.src)));
    // removing one leaves the other
    await h.client.req(`/api/v1/imports/${a.id}`, { method: "DELETE" });
    expect(await srcs()).toEqual([{ src: `import:${b.id}`, n: 2 }]);
    expect((await h.client.json("/api/v1/imports")).imports.find((i: any) => i.id === a.id).state).toBe("deleting");
    expect((await h.client.post("/api/v1/imports", { kind: "exe", name: "x" })).status).toBe(400);
  });
});
