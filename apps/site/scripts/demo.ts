/**
 * The whole site with a realistic member and no accounts anywhere: `mise run demo`, then open http://localhost:8090.
 *
 * Runs the app exactly as the browser tests do (e2e/server.ts): a stand-in Foursquare and stand-ins for every open-data
 * service, mail captured instead of sent, background work in-process, and a fresh database (ia_demo) each start.
 * Sign in with Foursquare on the sign-in page: the stand-in signs you in as Dana Owner, the administrator, with about
 * 600 check-ins, trips, lists, tips and photos across Europe and Japan, which sync in under a minute. Nothing reaches
 * the internet, so it works offline too. Options: --port 8090.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const i = process.argv.indexOf("--port");
const port = Number(i >= 0 ? process.argv[i + 1] : 8090);
const env = { ...process.env, E2E_DATABASE_URL: process.env.DEMO_DATABASE_URL ?? "postgresql://postgres@127.0.0.1:5433/ia_demo" };

if (!existsSync(join(ROOT, "web/dist/index.html"))) {
  console.log("▸ Building the web app once (web/dist)");
  if (spawnSync("pnpm", ["--filter", "@internetadventurer/web", "build"], { cwd: ROOT, stdio: "inherit" }).status !== 0) process.exit(1);
}
console.log(`▸ Starting the demo on http://localhost:${port} (database ia_demo, made fresh)`);
const server = spawn("pnpm", ["exec", "tsx", "e2e/server.ts", String(port)], { cwd: ROOT, stdio: ["ignore", "inherit", "inherit"], env });
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => { server.kill(sig); process.exit(0); });

// wait for it, then make the stand-in sign the next visitor in as Dana Owner
const base = `http://127.0.0.1:${port}`;
for (let t = 0; t < 120; t++) {
  try { if ((await fetch(`${base}/api/v1/health`)).ok) break; } catch { /* starting */ }
  await new Promise((ok) => setTimeout(ok, 500));
}
await fetch(`${base}/_fake/next-user`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ who: "owner" }) });
console.log(`
  Open http://localhost:${port}/authentication/login and choose Sign in with Foursquare.
  You're Dana Owner, the administrator, with ~600 check-ins that sync in about a minute.
  Mail lands in ${base}/_fake/outbox. Ctrl-C stops it; the next start is fresh.
`);
await new Promise(() => 0);
