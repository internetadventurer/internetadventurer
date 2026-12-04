// @purpose Claude Code PreToolUse hook: stops a push to main that hasn't passed `mise run check`, an edit to an applied
//          (committed) migration, and a secret being written into a file.
// @why     Both are rules with no exceptions ("check before you push", "secrets live only in the environment"); a hook
//          enforces them every time, where a line in AGENTS.md is only a request. Exit 2 sends the reason back to Claude.
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const input = JSON.parse(await new Promise((ok) => { let s = ""; process.stdin.on("data", (d) => { s += d; }).on("end", () => ok(s)); }));
const tool = input.tool_name ?? "";
const args = input.tool_input ?? {};
const block = (why) => { console.error(why); process.exit(2); };

if (tool === "Bash") {
  const cmd = String(args.command ?? "");
  // `git push`, also with global options first (`git -C dir push`, `git -c k=v push`, `git --git-dir=… push`)
  const GIT = /\bgit(?:\s+(?:-C\s+\S+|-c\s+\S+|--(?:git-dir|work-tree|namespace)(?:=|\s+)\S+|--no-pager|--no-optional-locks))*\s+push\b([^;&|\n]*)/g;
  if (/\bgh\s+pr\s+merge\b/.test(cmd) || /\bgh\s+api\b[^|;&\n]*\/merges?\b/.test(cmd))
    block("Merging on GitHub deploys main without `mise run check`. Merge locally, run the check, then push main.");
  for (const m of cmd.matchAll(GIT)) {
    const words = m[1].trim().split(/\s+/).filter((w) => w && !w.startsWith("-"));
    const specs = words.slice(1); // after the remote
    const branch = (() => { try { return execFileSync("git", ["branch", "--show-current"], { encoding: "utf8" }).trim(); } catch { return ""; } })();
    const targets = specs.length ? specs : [branch];
    for (const spec of targets) {
      const [src, dst = src] = spec.replace(/^\+/, "").split(":");
      if (dst.replace(/^refs\/heads\//, "") !== "main") continue;
      try {
        execFileSync("node", [join(dirname(fileURLToPath(import.meta.url)), "checked-tree.mjs"), "verify", src || "HEAD"], { stdio: ["ignore", "ignore", "pipe"] });
      } catch (e) {
        block(`Push to main stopped: ${String(e.stderr ?? "").trim() || "mise run check has not passed on this commit."}`);
      }
    }
  }
}

if (tool === "Write" || tool === "Edit" || tool === "MultiEdit" || tool === "NotebookEdit") {
  // never edit an applied migration: a new migration (not yet committed) is fine, hand-written SQL included
  const file = String(args.file_path ?? "");
  const rel = file.replace(/\\/g, "/").replace(/^.*?(apps\/site\/drizzle\/)/, "$1");
  if (/^apps\/site\/drizzle\/(\d+_[^/]+\.sql|meta\/.+)$/.test(rel)) {
    let applied = false;
    try { execFileSync("git", ["cat-file", "-e", `HEAD:${rel}`], { stdio: "ignore" }); applied = true; } catch {}
    if (applied && !rel.includes("/meta/")) block(`${rel} is an applied migration: never edit it. Add a new one with mise run db:generate (then hand-write its SQL if needed).`);
  }
  const text = [args.content, args.new_string, ...(args.edits ?? []).map((e) => e.new_string)].filter(Boolean).join("\n");
  const secret = [
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\bAKIA[0-9A-Z]{16}\b/, /\bgh[pousr]_[A-Za-z0-9]{36,}\b/, /\bgithub_pat_[A-Za-z0-9_]{40,}\b/,
    /\bsk-(ant-|proj-)?[A-Za-z0-9_-]{32,}\b/, /\bxox[abpr]-[A-Za-z0-9-]{20,}\b/, /\bvercel_[A-Za-z0-9]{24,}\b/,
    /postgres(ql)?:\/\/[^:\s/]+:[^@\s]{8,}@(?!localhost|127\.0\.0\.1|db\b)/,
  ].find((re) => re.test(text));
  if (secret) block(`That looks like a secret (${secret.source.slice(0, 40)}…). Secrets live only in the environment: Vercel, GitHub secrets or the vault, never in a file.`);
}
