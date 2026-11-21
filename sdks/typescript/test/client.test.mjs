import { test } from "node:test";
import assert from "node:assert/strict";
import { InternetAdventurer, ApiError } from "../dist/index.js";

function standIn() {
  const seen = [];
  let tries = 0;
  const fetch = async (url, init = {}) => {
    const u = new URL(url); seen.push({ method: init.method, path: u.pathname, headers: init.headers ?? {} });
    const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
    if (u.pathname.endsWith("/checkins") && init.method === "GET") return json(200, u.searchParams.get("before") ? { checkins: [{ id: "b" }], next_before: null } : { checkins: [{ id: "a" }], next_before: 5 });
    if (u.pathname.endsWith("/lists") && init.method === "POST") return json(201, { list: { id: "ia_l_1" } });
    if (u.pathname.endsWith("/stats")) return ++tries === 1 ? json(429, { title: "Slow down" }, { "retry-after": "0" }) : json(200, { stats: { countries: 3 } });
    return json(404, { title: "Not found", detail: "No such place.", request_id: "req_1" });
  };
  return { seen, fetch };
}

test("follows pages, sends idempotency keys, retries 429 and raises problems", async () => {
  const s = standIn();
  const ia = new InternetAdventurer({ token: "ia_key_test", baseUrl: "https://api.test/v1", fetch: s.fetch });
  const ids = [];
  for await (const k of ia.listCheckinsAll()) ids.push(k.id);
  assert.deepEqual(ids, ["a", "b"]);
  await ia.createList({ name: "To try" });
  assert.ok(s.seen.find((r) => r.method === "POST").headers["idempotency-key"]);
  assert.equal(s.seen[0].headers.authorization, "Bearer ia_key_test");
  assert.equal((await ia.getStats()).stats.countries, 3);
  await assert.rejects(ia.getPlace("nope"), (e) => e instanceof ApiError && e.status === 404 && e.requestId === "req_1");
});
