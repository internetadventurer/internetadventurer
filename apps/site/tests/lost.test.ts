/** The error pages' words and guesses (web/src/lib/lost.ts). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { closest, DESTINATIONS, distance, FACTS, kindOf, pickFact, SCENES, usableRef } from "../web/src/lib/lost.js";

const routes = [...readFileSync("web/src/router.tsx", "utf8").matchAll(/r\("([^"]+)"/g)].map((m) => m[1]);

describe("lost explorer", () => {
  it("sends people only to pages that exist", () => {
    expect(routes.length).toBeGreaterThan(20);
    for (const d of DESTINATIONS) expect(routes, d.to).toContain(d.to);
  });

  it("has a scene for every kind, and short facts", () => {
    for (const k of ["not-found", "server", "update", "offline"] as const) expect(SCENES[k].title).toBeTruthy();
    expect(FACTS.length).toBeGreaterThanOrEqual(10);
    for (const f of FACTS) expect(f.length, f).toBeLessThan(110);
    expect(pickFact(() => 0)).toBe(FACTS[0]);
    expect(pickFact(() => 0.999999)).toBe(FACTS.at(-1));
  });

  it("measures edit distance", () => {
    expect(distance("atlas", "atlas")).toBe(0);
    expect(distance("atals", "atlas")).toBe(2);
    expect(distance("", "abc")).toBe(3);
    expect(distance("kitten", "sitting")).toBe(3);
  });

  it("guesses the page a typo meant, and stays quiet when nothing is close", () => {
    expect(closest("/atals", routes)).toBe("/atlas");
    expect(closest("/Comunity/", routes)).toBe("/community");
    expect(closest("/game", routes)).toBe("/games");
    expect(closest("/completely-unrelated-thing", routes)).toBeNull();
    expect(closest("/atlas", ["/atlas"])).toBeNull();          // the same page is no suggestion
    expect(closest("/lists/abc", ["/lists/$listId"])).toBeNull();   // parameter routes can't be guessed
  });

  it("tells a stale build and a dropped connection apart from a real failure", () => {
    expect(kindOf(new TypeError("Failed to fetch dynamically imported module: /assets/Atlas-x.js"))).toBe("update");
    expect(kindOf(new TypeError("Failed to fetch"))).toBe("offline");
    expect(kindOf(new Error("boom"), false)).toBe("offline");
    expect(kindOf(new Error("boom"), true)).toBe("server");
  });

  it("shows a reference only when Vercel filled it in", () => {
    expect(usableRef("::vercel:REQUEST_ID::")).toBeNull();
    expect(usableRef("  ")).toBeNull();
    expect(usableRef(null)).toBeNull();
    expect(usableRef("iad1::abc-123")).toBe("iad1::abc-123");
  });
});

describe("known pages", () => {
  it("matches parameter routes and rejects strays", async () => {
    const { isKnownPath } = await import("../web/src/lib/lost.js");
    expect(isKnownPath("/lists/abc", routes)).toBe(true);
    expect(isKnownPath("/atlas/", routes)).toBe(true);
    expect(isKnownPath("/", routes)).toBe(true);
    expect(isKnownPath("/atals", routes)).toBe(false);
    expect(isKnownPath("/lists/abc/def", routes)).toBe(false);
  });
});
