/** Vercel Queues consumer: one sync pass per sync-member delivery (retried by Vercel when it throws). */
import { handleCallback } from "@vercel/queue";
import { handleSync } from "../../../server/sync/worker.js";
import type { SyncMessage } from "../../../server/sync/queue.js";

export const POST = handleCallback<SyncMessage>(async (message) => {
  await handleSync(message.uid);
}, { visibilityTimeoutSeconds: 300 });
