/**
 * Local development: everything on http://localhost:8000 (the Foursquare redirect URI registered for dev).
 * Vite serves the SPA on :8000 with hot reload and proxies the API paths to this server on :8001.
 */
import { serve } from "@hono/node-server";

// local development: outbound addresses may be the stand-ins on localhost (security/outbound.ts is strict otherwise)
process.env.NODE_ENV ??= "development";
import { spawn } from "node:child_process";
import { createApp } from "./app.js";
import { drainLocal } from "./sync/queue.js";

process.env.QUEUE_AUTORUN ??= "1";   // queue messages run in-process
const apiPort = Number(process.env.API_PORT ?? 8001);
serve({ fetch: createApp().fetch, port: apiPort }, () => console.log(`API on http://localhost:${apiPort}`));
setInterval(() => void drainLocal().catch((e) => console.error("local queue", e)), 5000);

const vite = spawn("npm", ["run", "dev", "--", "--port", "8000", "--strictPort"], {
  cwd: new URL("../web/", import.meta.url), stdio: "inherit", env: { ...process.env, API_PORT: String(apiPort) },
});
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => { vite.kill(sig); process.exit(0); });
