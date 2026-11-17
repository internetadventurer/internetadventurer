/** A sign-in Foursquare refuses outright (the app isn't open to that account yet) gets its own message, not "try again". */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe("sign-in refused by Foursquare", () => {
  it("says the app isn't open to this account yet, not 'try again'", async () => {
    const c = h.newClient();
    h.fake.nextWho = "eve";
    h.fake.refused.add("eve");
    try {
      const start = await c.get("/api/authentication/foursquare");
      const back = new URL((await fetch(start.headers.get("location")!, { redirect: "manual" })).headers.get("location")!);
      const res = await c.get(`${back.pathname}${back.search}`);
      expect(res.headers.get("location")).toMatch(/\/authentication\/login\?error=foursquare_access_denied/);
    } finally { h.fake.refused.delete("eve"); }
  });
});
