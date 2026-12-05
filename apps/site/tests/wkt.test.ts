/**
 * @purpose Coordinates read the same from Wikidata's v1 and v2 query services.
 * @why v2 (QLever) writes "POINT(…)" where v1 wrote "Point(…)"; a case-sensitive reader dropped every coordinate.
 */
import { describe, expect, it } from "vitest";
import { wktPoint } from "../server/geo/wkt.js";

describe("wktPoint", () => {
  it("reads v1, v2 and IRI-prefixed points, and nothing else", () => {
    expect(wktPoint("Point(2.352222 48.856667)")).toEqual({ lng: 2.352222, lat: 48.856667 });
    expect(wktPoint("POINT(2.352222 48.856667)")).toEqual({ lng: 2.352222, lat: 48.856667 });
    expect(wktPoint("<http://www.wikidata.org/entity/Q2> Point(-1.5e1 -3)")).toEqual({ lng: -15, lat: -3 });
    expect(wktPoint("LINESTRING(1 2, 3 4)")).toBeNull();
    expect(wktPoint(undefined)).toBeNull();
  });
});
