/**
 * What's missing to develop here, and the one command that fixes each: `mise run doctor`.
 * Checks the toolchain, packages, browsers, containers, .env, the database and storage. Changes nothing; exits 1 when
 * something needed is missing (so setup can run it last), 0 with only optional things missing.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createConnection } from "node:net";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
type Row = { what: string; ok: boolean; fix?: string; optional?: boolean; note?: string };
const rows: Row[] = [];
const add = (r: Row) => rows.push(r);
const out = (cmd: string, args: string[]) => { try { return execFileSync(cmd, args, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return null; } };
const port = (p: number, host = "127.0.0.1") => new Promise<boolean>((ok) => {
  const s = createConnection({ port: p, host }); s.setTimeout(800);
  s.on("connect", () => { s.end(); ok(true); }); s.on("error", () => ok(false)); s.on("timeout", () => { s.destroy(); ok(false); });
});
const env = (() => {
  const f = join(ROOT, ".env");
  if (!existsSync(f)) return null;
  return Object.fromEntries(readFileSync(f, "utf8").split("\n").filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
})();

// toolchain
const want = readFileSync(join(ROOT, "..", "..", ".node-version"), "utf8").trim().split(".")[0];
const node = process.versions.node.split(".")[0];
add({ what: `Node ${want} (have ${process.versions.node})`, ok: node === want, fix: "mise install" });
add({ what: "mise (pins the toolchain, runs the tasks)", ok: !!out("mise", ["--version"]), fix: "curl https://mise.run | sh  (or ./scripts/setup.sh)", optional: node === want });
add({ what: "GitHub CLI", ok: !!out("gh", ["--version"]), fix: "mise install", optional: true, note: "for ia deploy and the ops jobs" });

// packages
add({ what: "Server packages", ok: existsSync(join(ROOT, "node_modules/hono")), fix: "pnpm install (at the repository root)" });
add({ what: "Web packages", ok: existsSync(join(ROOT, "web/node_modules/solid-js")), fix: "pnpm install (at the repository root)" });
add({ what: "Web build (for the browser tests and the demo)", ok: existsSync(join(ROOT, "web/dist/index.html")), fix: "mise run build", optional: true });
let chromium = false;
try { chromium = existsSync((await import("@playwright/test")).chromium.executablePath()); } catch { /* not installed */ }
add({ what: "Playwright Chromium (browser tests)", ok: chromium, fix: "pnpm exec playwright install chromium", optional: true });

// settings and services
add({ what: ".env", ok: !!env, fix: "./scripts/setup.sh --no-system  (writes one with fresh local secrets)" });
const fsq = !!(env?.FOURSQUARE_CLIENT_ID && env?.FOURSQUARE_CLIENT_SECRET);
add({ what: "Foursquare app (to sign in with your own history)", ok: fsq, optional: true,
  fix: "add FOURSQUARE_CLIENT_ID and _SECRET to .env (docs/environment.md)", note: "not needed for mise run demo" });
const db = env?.DATABASE_URL ?? "postgresql://postgres@127.0.0.1:5433/ia_dev";
const dbu = new URL(db);
const dbUp = await port(Number(dbu.port || 5432), dbu.hostname);
add({ what: `Postgres at ${dbu.host}`, ok: dbUp, fix: "mise run services" });
if (dbUp) {
  const pg = (await import("pg")).default;
  const c = new pg.Client({ connectionString: db });
  let migrated = false;
  try { await c.connect(); migrated = Number((await c.query("select count(*)::int n from drizzle.__drizzle_migrations")).rows[0].n) > 0; } catch { /* not yet */ } finally { await c.end().catch(() => 0); }
  add({ what: "Database migrated", ok: migrated, fix: "mise run db:migrate" });
}
const s3 = new URL(env?.S3_ENDPOINT ?? "http://127.0.0.1:9000");
const s3Up = await port(Number(s3.port || 80), s3.hostname);
add({ what: `S3 store at ${s3.host}`, ok: s3Up, fix: "mise run services" });
// containers: needed only to start the services above (the dev container runs them beside you)
const runtime = process.env.CONTAINER_RUNTIME ?? "podman";
add({ what: `Container runtime (${runtime})`, ok: spawnSync(runtime, ["info"], { stdio: "ignore" }).status === 0, optional: dbUp && s3Up,
  fix: runtime === "podman" ? "mise run services (it starts Podman's machine), or: brew install podman / apt install podman" : `start ${runtime}` });
add({ what: "Port 8000 free (mise run dev)", ok: !(await port(8000)), optional: true, fix: "something else is on :8000: stop it, or it's already running" });

const bad = rows.filter((r) => !r.ok && !r.optional), soft = rows.filter((r) => !r.ok && r.optional);
for (const r of rows) console.log(`${r.ok ? "  ✓" : r.optional ? "  ○" : "  ✗"} ${r.what}${!r.ok && r.fix ? `\n      → ${r.fix}` : ""}${!r.ok && r.note ? ` (${r.note})` : ""}`);
console.log(bad.length ? `\n${bad.length} to fix before mise run dev.` : soft.length ? "\nReady. ○ marks something optional." : "\nEverything's ready: mise run dev");
process.exit(bad.length ? 1 : 0);
