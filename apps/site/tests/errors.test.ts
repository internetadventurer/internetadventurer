/** Errors name the specific problem, say what to do, carry a reference, and never leak credentials. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HTTPException } from "hono/http-exception";
import { describe as explain, scrub } from "../server/errors.js";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe("describe()", () => {
  it("names upstream services, storage, timeouts, bad JSON and database constraints", () => {
    expect(explain(Object.assign(new Error("fetch failed"), { cause: { code: "ECONNREFUSED", hostname: "api.foursquare.com" } })))
      .toMatchObject({ status: 502, detail: "Couldn't reach Foursquare (ECONNREFUSED).", code: "network_econnrefused" });
    expect(explain(new Error("storage put backups/x failed: 403 <Error/>"))).toMatchObject({ status: 502, code: "storage_403",
      detail: "Object storage refused the keys (put backups/x).", hint: expect.stringMatching(/keys in the environment/) });
    expect(explain(new Error("Foursquare 429 rate limited"))).toMatchObject({ status: 429, detail: "Foursquare answered 429: rate limited." });
    expect(explain(Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" }))).toMatchObject({ status: 504, code: "timeout" });
    expect(explain(new SyntaxError("Unexpected token } in JSON at position 3"))).toMatchObject({ status: 400, code: "bad_json" });
    expect(explain(Object.assign(new Error("dup"), { code: "23505", constraint: "list_slug_key" }))).toMatchObject({ status: 409, detail: "That already exists (list_slug_key)." });
    expect(explain(new HTTPException(403, { message: "Administrator only." }))).toMatchObject({ status: 403, detail: "Administrator only." });
    expect(explain(Object.assign(new Error("Bucket name is wrong"), { status: 400 }))).toMatchObject({ status: 400, detail: "Bucket name is wrong" });
  });
  it("shows administrators the raw message of an unexpected error, members only its kind", () => {
    const e = new TypeError("Cannot read properties of undefined (reading 'venue') at postgres://u:p@db/x");
    expect(explain(e, false).detail).toBe("Something unexpected failed on our side (TypeError).");
    expect(explain(e, true).detail).toBe("TypeError: Cannot read properties of undefined (reading 'venue') at postgres://…");
  });
  it("scrubs credentials", () => {
    expect(scrub("Bearer abc.def ?token=xyz&a=1 sk_live_1234567890abcdef re_abcdefghijklmnop")).toBe("Bearer … ?token=…&a=1 sk_… re_…");
  });
});

describe("API problems", () => {
  it("answers unknown API routes with a specific problem and a reference that matches the header", async () => {
    await h.signIn("owner");
    const r = await h.client.get("/api/v1/nope");
    expect(r.status).toBe(404);
    expect(r.headers.get("content-type")).toMatch(/application\/problem\+json/);
    const j = await r.json();
    expect(j).toMatchObject({ title: "Not found", status: 404, code: "no_route", detail: "There is no GET /api/v1/nope." });
    expect(j.request_id).toBe(r.headers.get("x-request-id"));
  });
});
