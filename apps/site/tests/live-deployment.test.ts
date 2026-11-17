/**
 * Vercel Queues hands a message back to the deployment that sent it, so each deployment would keep its own sync loop
 * going (running old code). Wakes go to the live production deployment instead, and older deployments hand members on.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { harness } from "./harness.js";

const sent: { deploymentId: string | null; topic: string; payload: any; opts: any }[] = [];
vi.mock("@vercel/queue", () => ({
  send: async (topic: string, payload: any, opts: any) => { sent.push({ deploymentId: null, topic, payload, opts }); return { messageId: "m" }; },
  QueueClient: class {
    o: { deploymentId?: string };
    constructor(o: { deploymentId?: string }) { this.o = o; }
    send = async (topic: string, payload: any, opts: any) => { sent.push({ deploymentId: this.o.deploymentId ?? null, topic, payload, opts }); return { messageId: "m" }; };
  },
}));

let h: Awaited<ReturnType<typeof harness>>;
let q: typeof import("../server/sync/queue.js");
let worker: typeof import("../server/sync/worker.js");
const saved = { ...process.env };
beforeAll(async () => {
  h = await harness();
  q = await import("../server/sync/queue.js");
  worker = await import("../server/sync/worker.js");
});
afterAll(async () => { process.env = saved; await h.close(); });

const on = (deployment: string, environment = "production") =>
  Object.assign(process.env, { VERCEL: "1", VERCEL_ENV: environment, VERCEL_DEPLOYMENT_ID: deployment, QUEUE_MODE: "" });

describe("sync wakes go to the live deployment", () => {
  it("records the live deployment from the production cron, never from a preview", async () => {
    on("dpl_preview", "preview");
    await q.markLive();
    on("dpl_live");
    expect(await q.notLive()).toBe(false);          // nothing recorded yet: no deployment steps aside
    await q.markLive();
    expect(await q.notLive()).toBe(false);
    on("dpl_old");
    expect(await q.notLive()).toBe(true);
  });

  it("pins every wake to the live deployment, from any deployment", async () => {
    sent.length = 0;
    on("dpl_old");
    await q.wake("u1", 90);
    expect(sent).toEqual([{ deploymentId: "dpl_live", topic: "sync-member", payload: { uid: "u1" }, opts: expect.objectContaining({ delaySeconds: 90 }) }]);
  });

  it("hands a member on from an old deployment instead of running a pass with old code", async () => {
    sent.length = 0;
    on("dpl_old");
    await worker.handleSync("no-such-member");       // would drop the message if it ran here
    expect(sent).toEqual([expect.objectContaining({ deploymentId: "dpl_live", payload: { uid: "no-such-member" } })]);
    sent.length = 0;
    on("dpl_live");
    await worker.handleSync("no-such-member");       // on the live deployment it runs (and drops an unknown member)
    expect(sent).toEqual([]);
  });
});
