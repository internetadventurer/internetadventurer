@AGENTS.md

## Claude Code

- **Skills hold the knowledge** (plugin `ia`, in `plugins/ia/`): `ia:web`, `ia:mobile`, `ia:ops-iac`, `ia:security`,
  `ia:design`, `ia:ai-engineering`, `ia:finance`, `ia:legal`, `ia:content`, `ia:business`. Load the one for the area you
  are changing before you start. Repo workflows: `prd-slice` (build a backlog slice), `ship` (runs only when asked).
- **Subagents** (from the plugin; they preload their skills): `ia:code-reviewer` and `ia:security-auditor` (Opus,
  read-only: give them a diff file's path), `ia:test-writer` (writes tests, runs checks, reports failures),
  `ia:researcher` (sourced findings, no writes), `ia:business-reviewer` (cost, legal, copy, sustainability). Use the
  built-in `Explore` for searches. Workers never call workers; at most three run at once.
- **Learn as you go:** when a task shows a skill was missing or wrong, fix the skill in the same change
  (`ia:skill-upkeep`); `mise run skills:check` keeps edits within the rules. Editing skills: `claude --plugin-dir plugins/ia`.
- **Hooks:** a push to `main` needs `mise run check` passed on that exact tree (also `.githooks/pre-push`); applied
  migrations and secrets are refused; TypeScript is type-checked before you stop.
- Generated, never hand-edited: `sdks/`, `apps/site/web/public/sdk/` (`mise run sdk`).

## Compact instructions

Keep: the task and its acceptance criteria, files changed so far, the last failing check output, and what is left to do.
