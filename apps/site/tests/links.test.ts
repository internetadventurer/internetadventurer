/**
 * External link audit as a functional test. The collection always runs (it catches malformed or template links);
 * the network check runs with LINKS=1 (the weekly workflow runs the script itself and files an issue instead).
 */
import { describe, expect, it } from "vitest";
import { check, collect } from "../scripts/check-links.js";

describe("external links", () => {
  it("collects every outside link the app shows, all well-formed https", () => {
    const links = collect();
    expect(links.size).toBeGreaterThan(5);
    for (const u of links.keys()) expect(() => new URL(u)).not.toThrow();
    const insecure = [...links.keys()].filter((u) => u.startsWith("http://"));
    expect(insecure, `plain http links: ${insecure.join(", ")}`).toEqual([]);
  });
  it.runIf(process.env.LINKS === "1")("every link answers", async () => {
    const dead = (await Promise.all([...collect().keys()].map(check))).filter((r) => !r.ok);
    expect(dead, JSON.stringify(dead, null, 1)).toEqual([]);
  }, 300_000);
});
