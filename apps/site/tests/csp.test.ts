/** The browser may only fetch from hosts the Content-Security-Policy names: every map provider must be on it. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("content security policy", () => {
  const csp = JSON.stringify(JSON.parse(readFileSync("vercel.json", "utf8")).headers);
  const connect = csp.match(/connect-src ([^;]*)/)![1];
  it("allows every map tile provider the admin can pick", () => {
    for (const host of ["https://tiles.openfreemap.org", "https://*.internetadventurer.com", "https://protomaps.github.io", "https://api.mapbox.com"])
      expect(connect).toContain(host);
  });
  it("never allows any host at all", () => { expect(connect).not.toMatch(/(^| )(https:|\*)( |$)/); });
});
