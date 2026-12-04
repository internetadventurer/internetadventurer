// @purpose Record and verify "mise run check passed on exactly these files": `write` after a passing check, `verify <ref>` before a push.
// @why     The rule "mise run check passes, or nothing ships" is enforced, not just written down: pushing main deploys production
//          and GitHub Actions is paused, so this is the only gate. The stamp is the git tree of the working copy (tracked and
//          untracked, .gitignore respected), so it matches the commit whether the check ran before or after committing.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const git = (args, env) => execFileSync("git", args, { encoding: "utf8", env: { ...process.env, ...env } }).trim();
const gitDir = git(["rev-parse", "--absolute-git-dir"]);
const stamp = join(gitDir, "ia-checked-tree");

/** The tree the working copy would commit to, without touching the real index. */
function workingTree() {
  const dir = mkdtempSync(join(tmpdir(), "ia-tree-"));
  const index = join(dir, "index");
  try {
    if (existsSync(join(gitDir, "index"))) copyFileSync(join(gitDir, "index"), index);
    git(["add", "-A"], { GIT_INDEX_FILE: index });
    return git(["write-tree"], { GIT_INDEX_FILE: index });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const [mode, ref = "HEAD"] = process.argv.slice(2);
if (mode === "write") {
  writeFileSync(stamp, `${workingTree()}\n`);
  console.log("Recorded: mise run check passed on this tree.");
} else if (mode === "verify") {
  const want = git(["rev-parse", `${ref}^{tree}`]);
  const have = existsSync(stamp) ? readFileSync(stamp, "utf8").trim() : "";
  if (want !== have) {
    console.error(`${ref} has not passed mise run check (or changed since it did). Run mise run check, then push.`);
    process.exit(1);
  }
  console.log(`${ref} passed mise run check.`);
} else {
  console.error("usage: checked-tree.mjs write | verify [ref]");
  process.exit(2);
}
