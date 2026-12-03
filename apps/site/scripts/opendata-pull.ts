/**
 * Bring in the open data release: the built `dist/ia-research.json` of the data repository (internetadventurer/data),
 * gzipped into server/data/opendata.json.gz, with its date in server/data/manifest.json.
 *
 *   mise run opendata:pull                       # from a checkout beside this repository: ../data or ../internetadventurer-data
 *   mise run opendata:pull -- --from <file>      # from a downloaded release file
 *
 * The next deploy loads it: each value becomes a sourced claim, rankings recompute, authorities show under "Who does
 * what". The release is CC0; every value cites its own source.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");   // apps/site
const beside = path.resolve(root, "..", "..", "..");      // the folder this repository is checked out in
const at = process.argv.indexOf("--from");
const from = at > 0 ? process.argv[at + 1]
  : ["data", "internetadventurer-data"].map((d) => path.join(beside, d, "dist", "ia-research.json")).find(existsSync) ?? path.join(beside, "data", "dist", "ia-research.json");
if (!from || !existsSync(from)) {
  console.error(`No release at ${from}. Build it in the data repository first: uv run ia-data build`);
  process.exit(1);
}
const text = readFileSync(from, "utf8");
const rel = JSON.parse(text);
if (rel.format !== "ia-research/1") { console.error(`${from} isn't an ia-research/1 release.`); process.exit(1); }
writeFileSync(path.join(root, "server/data/opendata.json.gz"), gzipSync(text, { level: 9 }));
const manifestPath = path.join(root, "server/data/manifest.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const entry = { id: "opendata", name: "Open place research (criteria, researched values, profiles, visas, authorities)", file: "server/data/opendata.json.gz",
  source: `internetadventurer/data release ${rel.version}`, license: "CC0 1.0 (each value cites its source)", upstream: "https://github.com/internetadventurer/data",
  refreshed: new Date().toISOString().slice(0, 10), cadence_days: 30, refresh: "mise run opendata:pull   (after `uv run ia-data build` in internetadventurer/data), then commit and deploy" };
const i = manifest.datasets.findIndex((d: any) => d.id === "opendata");
if (i >= 0) manifest.datasets[i] = entry; else manifest.datasets.push(entry);
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`opendata: release ${rel.version}: ${rel.totals.values} values, ${rel.criteria.length} criteria, ${rel.profiles.length} profiles, ${rel.totals.authorities} authorities`);
