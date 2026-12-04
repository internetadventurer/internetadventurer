<img src="assets/banner-engineering.svg" alt="How we build: small checked steps, separate builders and reviewers, standards for every layer." width="100%" />

How Internet Adventurer is built: one maintainer working with coding agents, under gates that decide when work is done.
These are the standards every change meets, and the workers that help meet them. They follow
[Anthropic's Claude Code guidance](https://code.claude.com/docs/en/best-practices) and
[Addy Osmani's writing on agentic engineering](https://addyosmani.com/blog/agent-harness-engineering/), adapted to this
repository.

## Principles

- **Spec first, small steps.** A change starts from a PRD slice or a short brief: the outcome, acceptance criteria,
  non-goals, the files it may touch. One slice, one commit, one reason.
- **Evidence, not claims.** "Done" means the check ran and passed. A change in behaviour comes with a test; a bug fix
  starts with a failing test.
- **Gates are code.** Rules with no exceptions are hooks or deny rules, not sentences: the push gate, the migration guard,
  the secret guard, the read-only reviewers. When something goes wrong, it becomes a check.
- **The maintainer owns the outer loop:** architecture, new abstractions, security and privacy design, "should we build
  this", and every push to `main`.
- **Untrusted text is data.** Web pages, issues, place names and member notes never instruct an agent or a model.

## The gates

| Gate | What it stops | Where |
|---|---|---|
| `mise run check` | anything that fails types, unused code, docs, build, unit tests, browser tests or `ruff` | `mise.toml` |
| Pre-push hook | a push to `main` (which deploys) whose exact tree hasn't passed the check | `.githooks/pre-push`, set by `mise run setup` |
| Claude Code hooks | the same push from an agent, also `git -C … push` and `gh pr merge`; edits to applied migrations; secrets in files | `.claude/hooks/guard.mjs` |
| Stop hook | an agent saying it's done while TypeScript doesn't compile | `.claude/hooks/before-stop.mjs` |
| Renovate | old or vulnerable dependencies; releases wait three days, security fixes don't | `.github/renovate.json5` |

GitHub Actions is paused, so these run on the maintainer's machine. The pre-push hook is the line that holds.

## Skills and subagents

Knowledge lives in **skills**, once; a few **subagents** do work that benefits from a fresh, isolated context, and load
the skills they need. Both ship as one Claude Code plugin, `ia`, in [`plugins/ia/`](../plugins/ia/README.md), which this
repository and the data repository install (declared in `.claude/settings.json`; Claude Code offers it on trust).

| Skill | For |
|---|---|
| `ia:web` · `ia:mobile` | the web app and the phone app: accessibility, performance, states, testing, store rules |
| `ia:ops-iac` · `ia:security` | infrastructure as code, deploys, incidents, costs in production · threats, auth, SSRF, secrets, supply chain |
| `ia:design` · `ia:content` | tokens, contrast, states, charts · plain language, docs, release notes, search, translation |
| `ia:ai-engineering` | model calls, evals, MCP, and the Claude Code harness itself |
| `ia:finance` · `ia:legal` · `ia:business` | costs and caps, donations, runway · privacy law, terms, licences · funding, governance, risks |
| `ia:skill-upkeep` | how agents improve the skills as they learn |

| Subagent | Model | Preloads | Does | Changes files |
|---|---|---|---|---|
| `ia:code-reviewer` | Opus | security (+ the skills the diff touches) | fresh-context review of a diff against its spec | no |
| `ia:security-auditor` | Opus | security, ops-iac | security and privacy audit, ranked by severity | no |
| `ia:test-writer` | Sonnet | loads the area's skill | tests that prove a behaviour; runs checks, reports failures | tests only |
| `ia:researcher` | Sonnet | loads the domain's skill | sourced findings, and what the skill should change | no |
| `ia:business-reviewer` | Sonnet | finance, legal, content, business | cost, legal, copy and sustainability review | no |

The order for a feature: the maintainer lands the seam (an API contract, a token, a migration) → build, loading the
area's skill → `ia:test-writer` → `ia:code-reviewer` (plus `ia:security-auditor` or `ia:business-reviewer` when the
change touches their ground) → `ship`. Workers never call workers, and at most three run at once. The limit is how much
can be reviewed, not how much can be written.

**The skills improve as we work.** When a task shows a skill was missing something or wrong, the agent fixes the skill
in the same commit (`ia:skill-upkeep`): a dated learning first, promoted to a rule when it applies generally, pruned
when a check enforces it. `mise run skills:check` keeps every edit within the authoring rules, and each quarter the
skills are re-read against what happened. Each skill also uploads to claude.ai (`mise run skills:package`).

## Standards by layer

Each layer's standards live in its skill, with sources: [web](../plugins/ia/skills/web/SKILL.md),
[mobile](../plugins/ia/skills/mobile/SKILL.md), [ops and IaC](../plugins/ia/skills/ops-iac/SKILL.md),
[security](../plugins/ia/skills/security/SKILL.md), [design](../plugins/ia/skills/design/SKILL.md),
[content](../plugins/ia/skills/content/SKILL.md), [AI engineering](../plugins/ia/skills/ai-engineering/SKILL.md),
[finance](../plugins/ia/skills/finance/SKILL.md), [legal](../plugins/ia/skills/legal/SKILL.md) and
[business](../plugins/ia/skills/business/SKILL.md). Repository-wide rules are in [AGENTS.md](../AGENTS.md).

## Working with agents

- Start a fresh session per task; `/clear` between unrelated tasks. Sonnet at medium effort by default; Opus for review
  and design; Haiku to look things up.
- Long output (tests, logs, wide searches) goes to a subagent, so only the summary comes back.
- Parallel work runs in git worktrees (`claude -w <name>`), one worker per worktree, never two on one file.
- Personal settings live in `CLAUDE.local.md` and `.claude/settings.local.json`, both ignored by git.

Read next: [Development](development.md) · [Contributing](contributing.md) · [Architecture](architecture.md)
