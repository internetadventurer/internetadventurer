# Changes to the `ia` plugin

Newest first. Agents and people add a line whenever a skill or subagent changes (see the `skill-upkeep` skill). The
plugin has no version number: installs follow the repository's commits.

## 2026-12-04
- After an independent review: descriptions at most 200 characters with concrete triggers (claude.ai's limit); skill
  frontmatter limited to `name` and `description` (no `allowed-tools`); each agent's tools pinned in `scripts/check.mjs`;
  web-reading agents deny credential files and treat pages as data; text from agents is a proposal to verify before it
  enters a skill; every skill has an "In Internet Adventurer" section; repository-wide rules link to `AGENTS.md` instead of
  repeating it; the harness reference split into `claude-code-harness.md` and `agentic-engineering.md`.
- Open: trigger evals (`claude plugin eval`, should and should-not prompts per skill) and confirming with `claude --debug`
  on a signed-in machine that `skills: - ia:<name>` preloads in plugin agents (a missing skill is skipped with a warning).
- First release. Ten domain skills (web, mobile, ops-iac, security, design, ai-engineering, finance, legal, content,
  business) built from December 2026 research with sources in each skill's `references/`; `skill-upkeep`; five
  subagents (code-reviewer, security-auditor, researcher, test-writer, business-reviewer) that preload their skills.
  Replaces the per-repository workers (web-mobile, design, ops-security, ai-engineering, checker, reviewer).
