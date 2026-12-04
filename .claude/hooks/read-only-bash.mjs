// @purpose PreToolUse hook for the reviewing agents (reviewer, ops-security): lets Bash read, never change anything.
// @why     `disallowedTools` removes Edit and Write, but Bash could still write, install, push or run code. Reviewers stay
//          read-only by enforcement, not by asking. An allowlist of read commands, one per line, with no way to chain in
//          another command, run a pager or helper, write a file, or read a credential. Exit 2 refuses and says what is allowed.
const input = JSON.parse(await new Promise((ok) => { let s = ""; process.stdin.on("data", (d) => { s += d; }).on("end", () => ok(s)); }));
const cmd = String(input.tool_input?.command ?? "").trim();
const refuse = (why) => {
  console.error(`Read-only agent: ${why}. Allowed: git diff/log/show/status/ls-files/blame/grep (also with -C <dir>), rg, grep, ls, wc, ` +
    "head, tail, cat, pnpm why/audit/ls, joined with && or | only, without redirects, substitutions, helpers or credential paths.");
  process.exit(2);
};

// no second command hidden after a newline, a lone &, a ; or ||; no substitution, process substitution or redirect
const quiet = cmd.replace(/\s2>&1|\s2>\/dev\/null|\s>\s*\/dev\/null/g, " ");
if (/[\n\r;`]|\$\(|<\(|>\(|\|\||(^|[^&])&(?!&)|>|</.test(quiet)) refuse("one read command (or a && / | chain) per call");
// no helper programs, output files or fixes, and no credentials
if (/(^|\s)(--pre(=|\s)|--pre-glob|-O|--open-files-in-pager|--output(=|\s)|--ext-diff|--textconv|--fix|--exec|-exec\b|--upload-pack|--config|-c\s)/.test(cmd))
  refuse("options that run a helper, write a file or change config are not allowed");
if (/(~|\$HOME|\/root|\/home\/[^/\s]+)\/\.(ssh|aws|config\/gh|netrc|gnupg)|(^|[\s/'"])\.env(\.|\s|$|['"])|\.tfstate|\.tfvars/.test(cmd))
  refuse("credential files are off limits");

const READ = /^(git\s+(-C\s+\S+\s+)?(diff|log|show|status|ls-files|blame|grep|rev-parse|cat-file)\b|rg\b|grep\b|ls\b|wc\b|head\b|tail\b|cat\b|pnpm\s+(why|audit|ls)\b(?!.*--fix))/;
for (const part of cmd.split(/\s*(?:&&|\|)\s*/).filter(Boolean)) if (!READ.test(part)) refuse(`"${part.slice(0, 40)}" is not a read command`);
