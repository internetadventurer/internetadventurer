/**
 * Test, build and release the client libraries in sdks/ (docs/sdks.md). Every library shares one version, sdks/VERSION.
 *
 *   mise run sdk:test                          each package's own tests, with its own toolchain (skips a missing one)
 *   mise run sdk:release -- 2.1.0              move the version, write the changelog entry, regenerate, test and build
 *                                              every package, then print what publishing would run. Changes nothing remote.
 *   mise run sdk:release -- 2.1.0 --publish    the same, then publish: npm, PyPI, RubyGems, and the git tags that release
 *                                              Go (sdks/go/v2.1.0) and PHP (the split repository Packagist reads)
 *
 * Publishing reads its credentials from the environment only (NPM_TOKEN, UV_PUBLISH_TOKEN, GEM_HOST_API_KEY) and needs a
 * clean tree on main. Options: --notes "…" (the changelog line; default: the commits touching the API since the last
 * release), --only typescript,python (a subset), --dry (print every command instead of running it).
 */
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const REPO = join(ROOT, "..", "..");   // the repository root: sdks/ and the git tags live there
const SDKS = join(REPO, "sdks");
const args = process.argv.slice(2);
const flag = (n: string) => args.includes(n);
const opt = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const DRY = flag("--dry");
const ALL = ["typescript", "python", "php", "go", "ruby"] as const;
type Lang = (typeof ALL)[number];
const only = (opt("--only")?.split(",") ?? ALL) as Lang[];

const have = (cmd: string) => spawnSync("sh", ["-c", `command -v ${cmd}`]).status === 0;
function run(cmd: string, rest: string[], cwd: string, env: Record<string, string> = {}) {
  console.log(`  $ ${cmd} ${rest.join(" ")}${cwd !== ROOT ? `   (in ${cwd.replace(REPO + "/", "")})` : ""}`);
  if (DRY) return;
  const r = spawnSync(cmd, rest, { cwd, stdio: "inherit", env: { ...process.env, ...env } });
  if (r.status !== 0) throw new Error(`${cmd} ${rest.join(" ")} failed (exit ${r.status})`);
}
const dir = (l: string) => join(SDKS, l);

/** Each package's tests, with the toolchain it needs (mise.toml pins them for this repository). */
const TESTS: Record<Lang, { needs: string; steps: [string, string[]][] }> = {
  typescript: { needs: "npm", steps: [["npm", ["install", "--no-audit", "--no-fund", "--silent"]], ["npm", ["test"]]] },
  python: { needs: "uv", steps: [["uv", ["run", "--isolated", "--with", "httpx", "--with", "pytest", "pytest", "-q"]]] },
  php: { needs: "php", steps: [["php", ["tests/run.php"]]] },
  go: { needs: "go", steps: [["go", ["vet", "./..."]], ["go", ["test", "./..."]]] },
  ruby: { needs: "ruby", steps: [["ruby", ["-Ilib", "test/test_client.rb"]]] },
};

function test(langs: Lang[]) {
  const skipped: string[] = [];
  for (const l of langs) {
    const t = TESTS[l];
    if (!have(t.needs)) { skipped.push(`${l} (no ${t.needs})`); continue; }
    console.log(`\n▸ ${l}`);
    for (const [c, a] of t.steps) run(c, a, dir(l));
  }
  if (skipped.length) console.log(`\nSkipped: ${skipped.join(", ")}. Install them with mise install, or run in the dev container.`);
}

function lastTag() {
  try { return execFileSync("git", ["describe", "--tags", "--match", "sdks/v*", "--abbrev=0"], { cwd: ROOT }).toString().trim(); } catch { return null; }
}

function release(version: string) {
  if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version)) throw new Error(`${version} isn't a version like 2.1.0`);
  const current = readFileSync(join(SDKS, "VERSION"), "utf8").trim();
  const cmp = (a: string, b: string) => a.split(/[.-]/).map(Number).reduce((r, x, i) => r || x - (Number(b.split(/[.-]/)[i]) || 0), 0);
  if (cmp(version, current) <= 0) throw new Error(`${version} must be newer than ${current}`);
  const major = Number(version.split(".")[0]);
  if (major !== Number(current.split(".")[0])) console.log(`  A new major version: Go's module path becomes …/sdks/go/v${major}; say so in the changelog.`);

  // the changelog: the notes given, or the commits that touched the API since the last release
  const since = lastTag();
  const notes = opt("--notes") ?? execFileSync("git", ["log", "--format=- %s", ...(since ? [`${since}..HEAD`] : ["-20"]), "--", "server/features/extapi-spec.ts", "scripts/sdks.ts"], { cwd: ROOT }).toString().trim();
  const log = join(SDKS, "CHANGELOG.md");
  const body = readFileSync(log, "utf8");
  const entry = `## ${version} (${new Date().toISOString().slice(0, 10)})\n\n${notes || "- Maintenance."}\n`;
  console.log(`\n▸ Version ${current} → ${version}`);
  if (!DRY) {
    writeFileSync(join(SDKS, "VERSION"), `${version}\n`);
    writeFileSync(log, body.replace(/\n## /, `\n${entry}\n## `));
  }
  console.log("\n▸ Regenerate from the OpenAPI document");
  run("pnpm", ["exec", "tsx", "scripts/sdks.ts"], ROOT);
  test(only);

  console.log("\n▸ Build");
  const builds: Record<Lang, [string, string[]][]> = {
    typescript: [["npm", ["pack", "--pack-destination", "dist-pkg"]]],
    python: [["uv", ["build", "--out-dir", "dist"]]],
    php: [],   // Packagist builds from the tag
    go: [],    // the module proxy builds from the tag
    ruby: [["gem", ["build", "internetadventurer.gemspec"]]],
  };
  for (const l of only) for (const [c, a] of builds[l]) if (have(c)) run(c, a, dir(l));

  const publish: Record<Lang, [string, string[], string][]> = {
    typescript: [["npm", ["publish", "--access", "public"], "NPM_TOKEN"]],
    python: [["uv", ["publish", "dist/*"], "UV_PUBLISH_TOKEN"]],
    ruby: [["gem", ["push", `internetadventurer-${version}.gem`], "GEM_HOST_API_KEY"]],
    go: [["git", ["tag", `sdks/go/v${version}`], ""]],
    php: [["git", ["subtree", "split", "--prefix", "sdks/php", "-b", "sdk-php"], ""]],
  };
  if (!flag("--publish")) {
    console.log("\n▸ Ready. Commit the new version and changelog, then publish with --publish, which runs:");
    for (const l of only) for (const [c, a, key] of publish[l]) console.log(`  ${l.padEnd(10)} ${c} ${a.join(" ")}${key ? `   (needs ${key})` : ""}`);
    console.log("  all        git tag sdks/v" + version + " && git push origin --tags   (and the split repository for PHP)");
    return;
  }
  const dirty = execFileSync("git", ["status", "--porcelain", "--", "sdks", "apps/site/web/public/sdk"], { cwd: REPO }).toString().trim();
  if (dirty && !DRY) throw new Error("Commit sdks/ first: publishing needs a clean tree");
  for (const l of only) for (const [c, a, key] of publish[l]) {
    if (key && !process.env[key] && !DRY) throw new Error(`${l}: set ${key} in the environment to publish (never in a file)`);
    run(c, a, c === "git" ? REPO : dir(l));
  }
  if (only.includes("php")) run("git", ["push", "--force", "git@github.com:internetadventurer/sdk-php.git", "sdk-php:main"], REPO);
  run("git", ["tag", `sdks/v${version}`], REPO);
  run("git", ["push", "origin", "--tags"], REPO);
  if (only.includes("php")) run("git", ["push", "git@github.com:internetadventurer/sdk-php.git", `sdk-php:refs/tags/v${version}`], REPO);
  console.log(`\nReleased ${version}.`);
}

try {
  if (args[0] === "test") test(only);
  else if (args[0] === "release" && args[1]) release(args[1]);
  else { console.log(readFileSync(import.meta.filename, "utf8").split("*/")[0].replace(/^\/\*\*?\n?/, "").replace(/^ \* ?/gm, "")); process.exit(args.length ? 2 : 0); }
} catch (e) {
  console.error(`\n✖ ${(e as Error).message}`);
  process.exit(1);
}
