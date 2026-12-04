// @purpose Claude Code Stop hook: before Claude says it is done, type-checks the apps when TypeScript changed, and lints
//          ops/ when Python changed.
// @why     "Done" should at least compile. TypeScript 7 checks the site in seconds and turbo caches the rest; the full
//          `mise run check` (about 25 minutes) stays the push gate. Guarded by stop_hook_active so it never loops.
import { execFileSync } from "node:child_process";

const input = JSON.parse(await new Promise((ok) => { let s = ""; process.stdin.on("data", (d) => { s += d; }).on("end", () => ok(s)); }));
if (input.stop_hook_active) process.exit(0);
const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", timeout: 240_000, ...opts });
let changed = [];
try { changed = sh("git", ["status", "--porcelain"]).split("\n").map((l) => l.slice(3)).filter(Boolean); } catch { process.exit(0); }
const steps = [];
if (changed.some((f) => /^(apps|packages)\/.*\.(ts|tsx|mts)$/.test(f)))
  steps.push(["pnpm", ["turbo", "run", "typecheck", "--output-logs=errors-only"]]);
if (changed.some((f) => /^ops\/.*\.py$/.test(f))) steps.push(["ruff", ["check", "-q", "ops"]]);
for (const [cmd, args] of steps) {
  try { sh(cmd, args); }
  catch (e) {
    if (!e.status) continue; // tool missing or timed out: not this hook's job
    console.error(`Not done yet: \`${cmd} ${args.join(" ")}\` fails.\n` +
      `${String(e.stdout ?? "")}${String(e.stderr ?? "")}`.trim().split("\n").filter((l) => /error|Error|:\d+:\d+/.test(l)).slice(-25).join("\n"));
    process.exit(2);
  }
}
