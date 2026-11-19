/**
 * The newsletter: double opt-in (nothing is sent until the emailed link's button is pressed), the same answer whether
 * or not an address is already on the list, members subscribing with their own address, editors sending an issue to
 * confirmed subscribers only, and one-click unsubscribe from every issue.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
let max: ReturnType<typeof h.newClient>, anon: ReturnType<typeof h.newClient>;
let outbox: { to: string; subject: string; text: string; html: string; headers?: Record<string, string> }[];
const tokenIn = (text: string, key: string) => decodeURIComponent(new RegExp(`[?&]${key}=([^\\s&>]+)`).exec(text)?.[1] ?? "");

beforeAll(async () => {
  h = await harness();
  ({ outbox } = await import("../server/features/mailer.js"));
  await h.signIn("owner");
  max = h.newClient(); anon = h.newClient();
  await h.signIn("max", max);
  const id = (await max.json("/api/v1/session")).user.id;
  await h.client.post(`/api/v1/admin/users/${id}/status`, { status: "approved", notify: false });
});
afterAll(async () => { await h.close(); });

describe("signing up", () => {
  it("asks the address to confirm, and answers the same when it's already on the list", async () => {
    expect((await (await anon.post("/api/v1/public/newsletter", { email: "not an email" })).json()).detail).toBe("That doesn't look like an email address.");
    outbox.length = 0;
    const r = await anon.post("/api/v1/public/newsletter", { email: "Reader@Example.com " });
    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({ ok: true, state: "check-inbox" });
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ to: "reader@example.com", subject: "Confirm your Internet Adventurer newsletter" });
    const token = tokenIn(outbox[0].text, "confirm");
    expect(outbox[0].text).toContain("/newsletter?confirm=");          // a page with a button, not a link that acts on its own
    expect((await anon.post("/api/v1/public/newsletter/confirm", { token: "nope" })).status).toBe(400);
    expect(await (await anon.post("/api/v1/public/newsletter/confirm", { token })).json()).toEqual({ state: "confirmed" });
    outbox.length = 0;
    expect(await (await anon.post("/api/v1/public/newsletter", { email: "reader@example.com" })).json()).toEqual({ ok: true, state: "check-inbox" });
    expect(outbox).toHaveLength(0);                                   // already confirmed: nothing sent, same answer
    // a second address that never confirms gets nothing else
    await anon.post("/api/v1/public/newsletter", { email: "lurker@example.com" });
  });

  it("lets a member subscribe with their own address and leave", async () => {
    const me = await (await h.client.req("/api/v1/newsletter", { method: "PUT" })).json();
    expect(["confirmed", "pending"]).toContain(me.state);
    if (me.state === "pending") {
      const token = tokenIn(outbox.at(-1)!.text, "confirm");
      await anon.post("/api/v1/public/newsletter/confirm", { token });
    }
    expect((await h.client.json("/api/v1/newsletter")).state).toBe("confirmed");
    expect((await (await h.client.req("/api/v1/newsletter", { method: "DELETE" })).json()).state).toBe("unsubscribed");
  });
});

describe("issues", () => {
  it("go only to confirmed subscribers, once, after an editor sends them, each with one-click unsubscribe", async () => {
    expect((await max.req("/api/v1/editorial/newsletter")).status).toBe(403);
    let d = await (await h.client.post("/api/v1/editorial/newsletter", { subject: "Spring journeys", intro: "Hello from the road." })).json();
    expect(d.subscribers).toMatchObject({ confirmed: 1, pending: 1, unsubscribed: 1 });
    const issue = d.issues[0];
    expect(issue).toMatchObject({ subject: "Spring journeys", state: "draft" });
    outbox.length = 0;
    d = await (await h.client.post(`/api/v1/editorial/newsletter/${issue.id}/send`)).json();
    expect(d).toMatchObject({ sent: 1, failed: 0 });
    expect(outbox.map((m) => m.to)).toEqual(["reader@example.com"]);
    const m = outbox[0];
    expect(m.text).toContain("Hello from the road.");
    expect(m.headers).toMatchObject({ "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
    expect((await h.client.post(`/api/v1/editorial/newsletter/${issue.id}/send`)).status).toBe(409);   // never twice
    expect((await h.client.req(`/api/v1/editorial/newsletter/${issue.id}`, { method: "PATCH", json: { subject: "x" } })).status).toBe(409);
    // the mail app's one-click button
    const oneClick = /<([^>]+)>/.exec(m.headers!["List-Unsubscribe"])![1];
    const r = await anon.req(new URL(oneClick).pathname + new URL(oneClick).search, { method: "POST" });
    expect(await r.json()).toEqual({ state: "unsubscribed" });
    // the link in the message opens the page, whose button does the same (still valid after the first time)
    const page = tokenIn(m.text, "unsubscribe");
    expect(await (await anon.post("/api/v1/public/newsletter/unsubscribe", { token: page })).json()).toEqual({ state: "unsubscribed" });
    expect((await anon.post("/api/v1/public/newsletter/unsubscribe", { token: `${page.split(".")[0]}.forged` })).status).toBe(400);
    d = await h.client.json("/api/v1/editorial/newsletter");
    expect(d.subscribers.confirmed).toBe(0);
  });
});
