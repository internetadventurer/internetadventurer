// @purpose After `vite build`: fails the build when the first page load (the entry script, the modules it preloads and its
//          stylesheets, gzipped) grows past its budget.
// @why     A slow first load is the commonest way a site gets worse without anyone deciding it should. Heavy features
//          (maps, charts, editors, diagrams) load on demand; this keeps it that way. Raise a budget only on purpose.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const BUDGET = { js: 200_000, css: 50_000 };   // bytes, gzipped
const dist = join(import.meta.dirname, "..", "dist");
const html = readFileSync(join(dist, "index.html"), "utf8");
const files = [...html.matchAll(/<script[^>]+src="([^"]+)"|<link[^>]+rel="(?:modulepreload|stylesheet)"[^>]*href="([^"]+)"|<link[^>]+href="([^"]+)"[^>]*rel="(?:modulepreload|stylesheet)"/g)]
  .map((m) => m[1] ?? m[2] ?? m[3]).filter((f) => f.startsWith("/assets/"));
const size = { js: 0, css: 0 };
for (const f of new Set(files)) size[f.endsWith(".css") ? "css" : "js"] += gzipSync(readFileSync(join(dist, f)), { level: 9 }).length;
const kb = (n) => `${Math.round(n / 1000)} KB`;
console.log(`first load, gzipped: ${kb(size.js)} of script (budget ${kb(BUDGET.js)}), ${kb(size.css)} of styles (budget ${kb(BUDGET.css)})`);
const over = Object.keys(BUDGET).filter((k) => size[k] > BUDGET[k]);
if (over.length) {
  console.error(`Over budget: ${over.join(", ")}. Load the new code on demand (a lazy route or import()), or raise the budget on purpose in scripts/budget.mjs.`);
  process.exit(1);
}
