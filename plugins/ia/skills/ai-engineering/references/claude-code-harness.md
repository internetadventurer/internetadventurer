# The Claude Code harness: CLAUDE.md, subagents, skills, hooks, cost, security

Researched December 2026 from the primary sources listed below (each item cites its key). In this project, skills use
only `name` and `description` in frontmatter (they also upload to claude.ai), and no skill pre-approves tools.

Contents: 1 CLAUDE.md · 2 Subagents · 3 Skills · 4 Hooks · 5 Cost · 6 Verification · 7 Security

Source keys (all fetched in full or in large part, not from snippets):
- MEM = https://code.claude.com/docs/en/memory
- SUB = https://code.claude.com/docs/en/sub-agents
- SKL = https://code.claude.com/docs/en/skills
- HKG = https://code.claude.com/docs/en/hooks-guide
- BP = https://code.claude.com/docs/en/best-practices
- COST = https://code.claude.com/docs/en/costs
- MOD = https://code.claude.com/docs/en/model-config
- CACHE = https://code.claude.com/docs/en/prompt-caching
- WT = https://code.claude.com/docs/en/worktrees
- PERM = https://code.claude.com/docs/en/permissions
- SEC = https://code.claude.com/docs/en/security
- SBX = https://code.claude.com/docs/en/sandboxing
- HDL = https://code.claude.com/docs/en/headless
- ENG-BP = https://www.anthropic.com/engineering/claude-code-best-practices
- ENG-CTX = https://anthropic.com/engineering/effective-context-engineering-for-ai-agents
- ENG-MA = https://www.anthropic.com/engineering/multi-agent-research-system
- ENG-TOOLS = https://anthropic.com/engineering/writing-tools-for-agents
- ENG-AGENTS = https://anthropic.com/engineering/building-effective-agents
- ENG-SKILLS = https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills

## 1. CLAUDE.md / AGENTS.md

- [ ] Keep each instruction file under 200 lines. Why: longer files use context every turn and lower adherence. (MEM, COST)
- [ ] Apply the test per line: "would removing this cause Claude to make mistakes?" If not, cut it. Why: every line costs
  attention on every task. (BP, ENG-BP)
- [ ] Include only: exact check/test/single-test commands, misleading places in the code, decisions not in the repo, and
  anything you corrected twice. Why: these are the facts Claude cannot derive from the code. (BP)
- [ ] Write rules concrete enough to verify ("run `mise run check` before push", not "test your changes"). Why: files are
  context, not enforced config. (MEM)
- [ ] Move any rule with no exceptions into a hook or a deny rule. Why: CLAUDE.md "works most of the time, not every
  time"; adding IMPORTANT will not fix a long file. (BP)
- [ ] Move multi-step procedures and area-specific knowledge into skills or path-scoped `.claude/rules/*.md` (`paths:`
  frontmatter). Why: they load on demand; CLAUDE.md loads every session. (MEM, COST)
- [ ] Keep `CLAUDE.md` as a thin `@AGENTS.md` import plus Claude-only notes. Why: this is the documented way to share one
  file with other agents; the import is expanded, and Claude skips an AGENTS.md it already loaded. (MEM)
- [ ] Use nested `AGENTS.md`/`CLAUDE.md` per folder for local rules. Why: subdirectory files load only when Claude touches
  that folder. Note: a nested AGENTS.md is read on demand only when that folder has no CLAUDE.md of its own. (MEM)
- [ ] Add a "Compact instructions" section (e.g. "keep test output and changed files"). Why: steers what compaction
  keeps. (COST)
- [ ] Use `CLAUDE.local.md` (gitignored) for personal preferences, never the shared file. Why: keeps a public repo clean.
  Caveat: with an AGENTS.md-only repo, a CLAUDE.local.md stops AGENTS.md loading unless `claude-md-and-agents-md` is set. (BP, MEM)
- [ ] Run `/doctor prompt-audit` after model upgrades and quarterly. Why: finds instructions written for older models,
  dead file references and contradictions. (MEM, BP)

## 2. Subagents

- [ ] Use a subagent for: high-volume output (test runs, wide searches), an independent reviewer, tool-restricted work,
  true parallelism. Use the main thread for tight back-and-forth or small edits. Why: subagents cost tokens and can be
  slower than inline work because they re-gather context. (SUB, BP)
- [ ] Write `description` as "what + when", with "use proactively" where you want auto-delegation. Keep it short. Why:
  Claude delegates from this field; all custom descriptions together warn above 15,000 tokens. (SUB)
- [ ] Put detail in the system prompt body, not the description. Why: the body loads only when the agent runs. (SUB)
- [ ] Route by role: Haiku for lookup/search, Sonnet for execution and checks, Opus for review/design. Why: a smaller
  model per role is the documented cost lever. (SUB, COST, ENG-AGENTS "routing")
- [ ] Set `tools` (allowlist) or `disallowedTools` explicitly on every agent. Why: enforced by the harness, not a prompt. (BP, SUB)
- [ ] Do not rely on `tools: Bash` being read-only. Block writes with `Bash(...)` deny rules or a scoped `PreToolUse` hook
  in the agent frontmatter. Why: Bash can still change files. (SUB)
- [ ] Set `maxTurns` on long-running agents and `effort` where the default is wrong. Why: caps runaway cost; effort is
  overridable per subagent. (SUB, MOD)
- [ ] Give each delegation an objective, output format, tool/source guidance and boundaries. Why: vague briefs caused
  duplicate work in Anthropic's own system. (ENG-MA)
- [ ] Return short summaries (target about 1-2k tokens). Why: the point of isolation is a clean main context. (ENG-CTX, BP)
- [ ] Use a fresh-context reviewer for writer/reviewer separation, with read-only tools. Why: avoids bias toward code it
  just wrote. (BP, ENG-BP)
- [ ] Be sparing with multi-agent for coding. Why: Anthropic's research system used about 15x chat tokens and is a poor
  fit when agents share context, as in most coding work. (ENG-MA)
- [ ] Use `isolation: worktree` for subagents that write in parallel. Why: edits cannot collide. (WT, SUB)

## 3. Skills

- [ ] One directory per skill: `SKILL.md` (under 500 lines) plus `reference.md`, `examples.md` and `scripts/`. Why:
  progressive disclosure; only name and description are always loaded. (SKL, ENG-SKILLS)
- [ ] Front-load the use case in `description` (here: at most 200 characters, with a concrete trigger). Why: Claude picks skills from the
  combined text, truncated at 1,536 characters. (SKL)
- [ ] Set `disable-model-invocation: true` on skills with side effects (ship, deploy, release). Why: "you don't want
  Claude deciding to deploy because your code looks ready". (SKL)
- [ ] Don't pre-approve tools from a skill (`allowed-tools`): a skill edit would widen permissions for every session. Reference bundled
  scripts as `${CLAUDE_SKILL_DIR}/scripts/…`. (SKL; this project's rule)
- [ ] Put deterministic steps in scripts, not prose. Why: scripts run without loading code or input into context. (ENG-SKILLS, SKL)

## 4. Hooks

- [ ] `PreToolUse` for hard guards (push gate, protected paths, secret refusal). Exit 2 blocks and sends stderr to Claude.
  A blocking hook beats allow rules; a hook "allow" never bypasses deny/ask rules. Why: deterministic. (HKG, PERM)
- [ ] `PostToolUse` with matcher `Edit|Write` to format/lint the edited file (Prettier, Biome, ruff). Why: formatting is
  never forgotten and costs no model tokens. (HKG)
- [ ] `Stop` hook running a fast check (typecheck or lint, seconds, not 20 minutes); exit 2 with output on stderr. Guard on
  `stop_hook_active`. Why: Claude cannot finish while the check fails; blocks cap at 8 in a row. (BP, HKG)
- [ ] `SessionStart` with matcher `compact` to re-inject the 3-5 critical rules after compaction. Why: summaries can lose
  them. (HKG)
- [ ] `PreToolUse` rewrite (`updatedInput`) or a `PostToolUse` filter to trim noisy output (`| tail -n 100`). Why: a hook can
  cut tens of thousands of tokens to hundreds. (COST)
- [ ] `ConfigChange` hook to audit or block settings edits in session. Why: stops an agent loosening its own rules. (SEC, HKG)
- [ ] Keep hook scripts fast, no shell-profile output (it corrupts JSON), and reference them via `$CLAUDE_PROJECT_DIR`
  (it stays at the main checkout inside worktrees; read `cwd` from input for the worktree). Why: avoids silent
  failures. (HKG, WT)

## 5. Cost and usage

- [ ] Default to Sonnet for routine work; reserve Opus for design and review; use `opusplan` for plan-then-build. Why:
  Sonnet "handles most coding tasks well". (COST, MOD)
- [ ] Choose model and effort at session start. Why: each model has its own cache; switching recomputes the whole
  prefix. Effort changes keep the cache only on newer models (Opus 5.5, Sonnet 5.5, Haiku 5.5). (CACHE)
- [ ] Use `medium` effort for scoped work, `high` for bug fixes in unfamiliar code, `max` only for audits, `ultrathink` for
  one prompt. Why: thinking tokens bill as output. (MOD, BP)
- [ ] `/clear` between unrelated tasks (`/rename` first); `/compact <focus>` at natural breaks. Why: every request
  re-sends history; `/clear` is free, `/compact` is itself a large request. (COST, BP)
- [ ] Offload bulky reads (tests, logs, docs fetches) to subagents or hooks. Why: only the summary returns. (COST)

## 6. Verification, TDD, plan mode, worktrees

- [ ] Give Claude a check it can run (tests, build, typecheck, screenshot) and require evidence in the reply. Why: the top
  failure is "said it was done" with no self-check. (BP, ENG-BP)
- [ ] Ask for a failing test that reproduces the bug first, then the fix. Why: a concrete, verifiable target. (ENG-BP)
- [ ] Split roles: one session writes tests, another writes code; or writer/reviewer sessions. Why: independent context. (ENG-BP)
- [ ] Use explore -> plan -> implement -> commit; plan mode for multi-file work; skip planning if the diff fits in one
  sentence. `Ctrl+G` edits the plan. Why: cheap to correct before code exists. (BP, ENG-BP)
- [ ] Run parallel sessions with `claude -w <name>`; add `.claude/worktrees/` to `.gitignore`; list needed gitignored
  files in `.worktreeinclude`; install dependencies in each worktree. Why: isolates edits. (WT)
- [ ] Use ground-truth feedback every step (test output, tool results) and keep agent loops simple; add complexity only
  when measured. Why: core principle of effective agents. (ENG-AGENTS)
- [ ] For long tasks, keep a NOTES/plan file outside context and checkpoint progress. Why: survives compaction and
  restarts. (ENG-CTX, ENG-MA)

## 7. Security

- [ ] Turn on the sandbox (`/sandbox`, auto-allow) with `failIfUnavailable: true`, `allowUnsandboxedCommands: false`, a
  minimal `allowedDomains`, and `credentials` deny for `~/.ssh`, `~/.aws/credentials` and token env vars. Why: OS-level
  enforcement holds whatever the model runs; default reads cover most of the machine. (SBX)
- [ ] Remember the sandbox covers Bash only, not file tools, MCP, hooks. Keep `Read`/`Edit` deny rules too. Why: separate
  layers. (SBX)
- [ ] Deny `Read` for secrets (`.env*`, `*.tfstate`, `*.tfvars`, `~/.aws`, `~/.ssh`) and `Edit` for generated dirs. Why:
  `.claudeignore` does nothing. (PERM)
- [ ] Treat Bash deny/ask rules as speed bumps: `git -C . push` or `sh -c` forms are not matched. Enforce must-hold rules
  with a hook plus the sandbox. Why: rules match command text. (PERM)
- [ ] Set `permissions.disableBypassPermissionsMode: "disable"` (works from any scope). Why: locks yourself out of
  `--dangerously-skip-permissions`. (PERM)
- [ ] Scope `WebFetch` with `WebFetch(domain:...)`; use `curl`/`wget` deny plus the sandbox allowlist. Why: fetched pages are
  untrusted input. (PERM, SEC)
- [ ] Never pipe untrusted text (public issues, PR bodies, web pages) straight into an agent with write or push power.
  Separate "read untrusted" agents (no Write/Bash) from "act" agents. Why: prompt injection; core Anthropic advice. (SEC)
- [ ] In `claude -p`, pass `--allowedTools` narrowly, `--permission-mode dontAsk` or `--permission-prompts none` for
  unattended runs; add `--bare` to skip hooks/skills/memory load for plain scripted calls (but not when you need hooks).
  Without `--bare`, `-p` skips the trust dialog and runs project hooks and `.mcp.json`. Why: no prompts, no
  surprises. (HDL, SEC)

---

