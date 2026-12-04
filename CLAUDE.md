@AGENTS.md

## Claude Code

- Hooks (`.claude/hooks/`): a push to `main` needs `mise run check` passed on that exact tree; an applied migration
  can't be edited; secrets are refused in files.
- Subagents: `Explore` (Haiku, read-only search), `checker` (Sonnet, runs checks, reports failures only), `reviewer` (Opus,
  fresh-context review against the PRD, cannot edit).
- Skills: `prd-slice` (build the next backlog slice end to end) and `ship` (check, push, confirm the deploy; runs only
  when asked by name).
- Workers ([docs/engineering.md](docs/engineering.md)): `web-mobile` (Sonnet, builds a web or phone slice in its own
  worktree), `design` (Sonnet, read-only review and handoff specs), `ops-security` (Opus, read-only security and ops
  review), `ai-engineering` (Sonnet, AI features, the MCP server and this harness). The main session orchestrates:
  workers never call workers, builders and reviewers are separate, at most three run at once.
- Hooks also type-check before Claude stops when TypeScript changed, and re-read the core rules after compaction.
  `mise run setup` sets `core.hooksPath`, so a plain `git push` is checked too.
- Generated files are read-only to Claude: `sdks/` and `apps/site/web/public/sdk/` (regenerate with `mise run sdk`).

## Compact instructions

Keep: the task and its acceptance criteria, files changed so far, the last failing check output, and what is left to do.
