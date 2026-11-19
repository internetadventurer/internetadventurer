/**
 * The contact page: messages go by email to help@ the sending domain with the visitor as reply-to; mail is sent from
 * help@ too; bad input is refused field by field; a hidden field and an hourly limit keep bots out; nothing is stored.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe("contact page", () => {
  it("lists topics and sends a message to help@ with the visitor as reply-to", async () => {
    const { outbox, sender } = await import("../server/features/mailer.js");
    expect(sender()).toBe("Internet Adventurer <help@internetadventurer.com>");
    const v = h.newClient();
    const { topics } = await v.json("/api/v1/public/contact");
    expect(topics).toContain("Privacy or my data");
    const before = outbox.length;
    const r = await v.post("/api/v1/public/contact", { name: "Ana Lima", email: "ana@example.com", topic: "Something's broken", message: "The map doesn't load on my phone." });
    expect(r.status).toBe(201);
    const m = outbox.at(-1)!;
    expect(outbox.length).toBe(before + 1);
    expect(m).toMatchObject({ to: "help@internetadventurer.com", replyTo: "ana@example.com", subject: "[Contact] Something's broken: Ana Lima" });
    expect(m.text).toContain("The map doesn't load on my phone.");
    expect(m.html).not.toContain("<script");
  });

  it("refuses what it can't answer, ignores bots, and limits a sender to five an hour", async () => {
    const { outbox } = await import("../server/features/mailer.js");
    const v = h.newClient();
    const say = async (b: any) => { const r = await v.post("/api/v1/public/contact", b); return [r.status, (await r.json()).detail]; };
    expect(await say({ name: "", email: "a@b.co", message: "Hello there, a question." })).toEqual([400, "Tell us your name."]);
    expect(await say({ name: "A", email: "not-an-email", message: "Hello there, a question." })).toEqual([400, expect.stringContaining("email address")]);
    expect(await say({ name: "A", email: "a@b.co", message: "Hi" })).toEqual([400, expect.stringContaining("a little more")]);
    const before = outbox.length;
    expect((await v.post("/api/v1/public/contact", { name: "Bot", email: "b@b.co", message: "Buy things now please", website: "http://spam.example" })).status).toBe(201);
    expect(outbox.length).toBe(before);   // the hidden field: thanked, nothing sent
    const ok = { name: "Max", email: "max@example.com", topic: "A question", message: "Just checking in with a question." };
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await v.post("/api/v1/public/contact", ok)).status);
    expect(statuses.filter((s) => s === 429).length).toBeGreaterThanOrEqual(1);
  });
});
