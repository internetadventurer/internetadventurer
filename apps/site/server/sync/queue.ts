/**
 * Background work on Vercel Queues. One topic drives every member's sync:
 *
 *   sync-member {uid}  → one budgeted pass over the member's task list (engine.pass), then the next delivery is
 *                        scheduled for when work is due again (rate-limit windows, credit back-offs).
 *
 * The task list in Postgres stays the source of truth (priorities, per-group rate budgets and progress need
 * queries a message queue can't answer); the queue replaces "an open browser tab or a cron keeps calling tick":
 * deliveries are retried by Vercel on failure, and an idempotency key per member and 30-second slot keeps two
 * schedulers from piling up duplicate wake-ups. Outside Vercel (development, tests) messages run in-process.
 *
 * Vercel Queues delivers a message to the deployment that sent it, and each pass schedules the next, so every deployment
 * would keep its own sync loop going forever, running its own (old) code. So every wake goes to the live production
 * deployment, which the scheduler records each tick (markLive), and a delivery that reaches any other deployment
 * hands the member on to it instead of running a pass (worker.handleSync).
 */
import { QueueClient, send } from "@vercel/queue";
import { env } from "../env.js";

const SYNC_TOPIC = "sync-member";
export type SyncMessage = { uid: string };
const MAX_DELAY = 3600;

type LocalHandler = (m: SyncMessage) => Promise<void>;
let localHandler: LocalHandler | undefined;
const local: { msg: SyncMessage; at: number; key: string }[] = [];

/** In-process delivery for development and tests (registered by the worker module). */
export function registerLocal(h: LocalHandler) { localHandler = h; }

const useVercel = () => Boolean(env("VERCEL")) && env("QUEUE_MODE") !== "local";

// ---------------------------------------------------------------------- the live production deployment ---
const LIVE_KEY = "live_deployment";
let live: { at: number; id: string | null } | undefined;
const clients = new Map<string, QueueClient>();

/** The live production deployment's id, as the scheduler last recorded it (remembered for a minute). */
async function liveDeployment(): Promise<string | null> {
  if (live && Date.now() - live.at < 60_000) return live.id;
  const { stateGet } = await import("../features/settings.js");
  live = { at: Date.now(), id: await stateGet<string | null>(LIVE_KEY, null).catch(() => live?.id ?? null) };
  return live.id;
}
/** Record this deployment as the live one. Only the production cron calls it, and crons run on the live deployment. */
export async function markLive(): Promise<void> {
  const me = env("VERCEL_DEPLOYMENT_ID");
  if (!useVercel() || env("VERCEL_ENV") !== "production" || !me || (await liveDeployment()) === me) return;
  const { stateSet } = await import("../features/settings.js");
  await stateSet(LIVE_KEY, me);
  live = { at: Date.now(), id: me };
}
/** True on a deployment that isn't the live one (an older or preview deployment a message came back to). */
export async function notLive(): Promise<boolean> {
  if (!useVercel()) return false;
  const me = env("VERCEL_DEPLOYMENT_ID"), l = await liveDeployment();
  return Boolean(me && l && me !== l);
}

/** Wake a member's sync now, or after `delaySeconds`, on the live deployment. */
export async function wake(uid: string, delaySeconds = 0): Promise<void> {
  const delay = Math.max(0, Math.min(MAX_DELAY, Math.ceil(delaySeconds)));
  const slot = Math.floor((Date.now() / 1000 + delay) / 30);
  const key = `${uid}:${slot}`;
  if (useVercel()) {
    const target = await liveDeployment();
    let client = target ? clients.get(target) : undefined;
    if (target && !client) clients.set(target, (client = new QueueClient({ deploymentId: target })));
    try {
      await (client ? client.send : send)(SYNC_TOPIC, { uid } satisfies SyncMessage, { idempotencyKey: key, delaySeconds: delay || undefined });
    } catch (e: any) {
      if (!/idempotency|duplicate/i.test(String(e?.name ?? e?.message ?? e))) throw e;
    }
    return;
  }
  if (local.some((m) => m.key === key)) return;
  local.push({ msg: { uid }, at: Date.now() / 1000 + delay, key });
  if (env("QUEUE_AUTORUN") === "1") setTimeout(() => void drainLocal(), delay * 1000);
}

/** Deliver due in-process messages (tests call this; development schedules it). `within` also runs messages due in
 * the next that-many seconds (tests: retries and short waits, but not an hour-long rate-limit pause). @public (tests) */
export async function drainLocal(opts: { within?: number; max?: number } = {}): Promise<number> {
  let n = 0;
  while (n < (opts.max ?? 1000)) {
    const i = local.findIndex((m) => m.at <= Date.now() / 1000 + (opts.within ?? 0));
    if (i < 0) break;
    const [m] = local.splice(i, 1);
    if (!localHandler) throw new Error("no local queue handler registered");
    await localHandler(m.msg);
    n++;
  }
  return n;
}

/** @public (tests) */
export const clearLocal = () => { local.length = 0; };
