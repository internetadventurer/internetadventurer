---
name: ai-engineering
description: Builds and reviews model calls, prompts, evals, cost caps, the MCP server and the Claude Code harness. Use when a prompt, model, MCP tool, agent, skill or hook changes.
---
# AI engineering

Model input and model output are untrusted. A model drafts; a person decides. Every prompt has evals, every call has a
cap, and the harness is code: small, enforced, reviewed.

## Process for an AI feature
1. **Define success first:** the output's schema, what makes it wrong, and 10 to 30 eval cases (normal, edge, hostile).
2. **Keep the prompt pure** (a function of its input) so the evals grade exactly what members get.
3. **Validate everything that comes back:** known ids only, length caps, types; read `stop_reason`.
4. **Gate it:** drafts, pending claims or proposals that a person applies; a monthly cap and a per-member limit.
5. **Run the evals** on every check (recorded answers) and live before changing the model.

## Process for agent work
- Explore, plan, then build in small checked steps; a fresh-context reviewer before shipping.
- Knowledge lives in skills; subagents preload the skills they need; CLAUDE.md holds only facts and commands.
- A rule with no exceptions becomes a hook or a deny rule, not a sentence.
- Every mistake becomes a check, a hook or a learning in the right skill (see `skill-upkeep`).

## The rules that matter most
- **Injection:** member, place and web text go to the model as data (JSON, delimited) with a system line saying so; no
  path gives one model private data, untrusted input and a way to send data out.
- **Least privilege:** MCP lists only the tools a credential's scopes allow; destructive tools are marked; privacy tools
  never over MCP.
- **Cost:** the cheapest model that passes the evals; refusals and cut-off answers still count against the cap; one
  metadata row per call (feature, model, tokens, stop reason), never content.
- **Privacy:** the minimum data per call; no notes, companions, homes or privacy-zone places; check the provider's
  retention terms before promising anything about training.

Checklists with sources: [references/checklist.md](references/checklist.md) (AI features and MCP),
[references/claude-code-harness.md](references/claude-code-harness.md) (CLAUDE.md, subagents, skills, hooks, cost) and
[references/agentic-engineering.md](references/agentic-engineering.md) (Osmani: specs, small steps, review).

## Red flags
- "Answer with JSON only" parsed by slicing, with no schema or validation.
- A model setting changed without running the evals.
- A subagent with Write and web access and no path limit; a skill with side effects that can start itself.

## Verification
Evals pass (numbers reported); the touched tests pass; for the harness, the frontmatter check passes and a dry run of
the agent or skill does what its description says.

## In Internet Adventurer
One door to the model: `apps/site/server/features/ai.ts` (`complete()`, caps, the system line). Evals:
`apps/site/tests/ai-evals/` (`mise run ai:evals` live). MCP: `server/features/extapi-spec.ts`. Harness: `.claude/` and
this plugin (`plugins/ia/`).

## Learnings
- 2026-12-04: refunding refused or cut-off answers broke the cap: the provider bills them; refund the member's daily
  request, not the money.
- 2026-12-04: grade injection by what the model wrote (the reasons), not the whole output, which echoes the hostile input.
