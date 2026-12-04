@AGENTS.md

## Claude Code

- Hooks (`.claude/hooks/`): a push to `main` needs `mise run check` passed on that exact tree; an applied migration
  can't be edited; secrets are refused in files.
- Subagents: `Explore` (Haiku, read-only search), `checker` (Sonnet, runs checks, reports failures only), `reviewer` (Opus,
  fresh-context review against the PRD, cannot edit).
- Skills: `prd-slice` (build the next backlog slice end to end) and `ship` (check, push, confirm the deploy).
- Generated files are read-only to Claude: `sdks/` and `apps/site/web/public/sdk/` (regenerate with `mise run sdk`).
