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

## The workers

Claude Code subagents in `.claude/agents/`. Each has one job, the fewest tools that do it, a model that fits, and a turn
limit. The main session orchestrates; workers never call workers.

| Worker | Model | Does | Can change files |
|---|---|---|---|
| `Explore` | Haiku | finds files, callers, routes and settings | no |
| `web-mobile` | Sonnet | builds one web or phone slice with its tests, in its own worktree | the files its brief names |
| `design` | Sonnet | reviews UI and copy against the design system and WCAG 2.2 AA; writes handoff specs | no |
| `ai-engineering` | Sonnet | AI features, evals, the MCP server and this harness | the files its brief names |
| `ops-security` | Opus | security and operations review: auth, OAuth, MCP, SSRF, secrets, supply chain, deploy path | no |
| `checker` | Sonnet | runs checks and reports only failures | no |
| `reviewer` | Opus | fresh-context review of a change against its PRD | no |

The order for a feature: the maintainer lands the seam (an API contract, a token, a migration) → `design` writes the
handoff → `web-mobile` builds → `design`, `ops-security` or `ai-engineering` review, read-only → `checker` → `ship`.
At most three workers run at once, on separate files. The limit is how much can be reviewed, not how much can be written.

## Standards by layer

**Web.** WCAG 2.2 AA: every control named, focus visible and never hidden, 24px targets, errors tied to their fields, a
skip link, text alternatives for charts and maps, motion off under `prefers-reduced-motion`; axe runs in the browser
tests. Core Web Vitals at the 75th percentile: LCP 2.5s, INP 200ms, CLS 0.1. Heavy libraries (maps, charts, editors,
diagrams) load on demand. Loading, empty and error states on every page; errors in plain words, never raw server text.

**Phone app.** Foreground location only, tokens in SecureStore, OAuth with PKCE, works on large screens in both
orientations, and the same API contract as the web.

**API.** Every query on member data runs as that member, under row-level security. Problem Details errors, ETags, rate
limits and idempotency keys. Any URL a member or app supplies is https only and can't reach private or internal
addresses.

**Operations and security.** Secrets only in the environment; member credentials sealed at rest. Dependencies locked,
install scripts allowed only where listed, releases aged before use. Workflow actions pinned by digest. Incidents follow
[the incident guide](../ops/docs/incidents.md); restores are drilled and recorded. Vulnerabilities are reported privately
([SECURITY.md](../SECURITY.md)).

**Design.** Colours, type and spacing come from tokens; nothing reads below 12px; text 4.5:1 and controls 3:1 in both
themes; charts never rely on colour alone. Copy is plain words and short sentences. The rules:
[design system](design-system.md).

**AI.** Model output is a draft, a pending claim or a proposal; a person applies it. Member and web text go to the model as
data. Every prompt has evals graded by code, run before the model changes. A global monthly cap and a per-member daily
limit; the minimum data per call; nothing logged but metadata.

## Working with agents

- Start a fresh session per task; `/clear` between unrelated tasks. Sonnet at medium effort by default; Opus for review
  and design; Haiku to look things up.
- Long output (tests, logs, wide searches) goes to a subagent, so only the summary comes back.
- Parallel work runs in git worktrees (`claude -w <name>`), one worker per worktree, never two on one file.
- Personal settings live in `CLAUDE.local.md` and `.claude/settings.local.json`, both ignored by git.

Read next: [Development](development.md) · [Contributing](contributing.md) · [Architecture](architecture.md)
