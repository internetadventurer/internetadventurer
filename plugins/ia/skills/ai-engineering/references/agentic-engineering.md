# Agentic engineering: Addy Osmani's principles

Researched December 2026; every line cites the post it came from.

Contents: 1 Principles · 2 Multi-agent structure · 3 Reviewing AI-written code

## 1. Principles checklist

### Specs and scope
- [ ] Write the spec before code. Have the agent ask questions until edge cases are clear, then compile a spec file (requirements, architecture, data, test strategy). https://addyosmani.com/blog/ai-coding-workflow/
- [ ] Spec covers six areas: commands (full, with flags), testing, project structure, code style (one real snippet beats prose), git workflow, boundaries. https://addyosmani.com/blog/good-spec/
- [ ] Three-tier boundaries: Always do / Ask first (schema changes, new dependencies) / Never do ("never commit secrets"). https://addyosmani.com/blog/good-spec/
- [ ] Give each agent a brief: outcome, context, constraints, non-goals, acceptance criteria, integration notes, verification plan. Set kill criteria before building. https://addyosmani.com/blog/coding-agents-manager/
- [ ] Scale spec to risk. Small bounded tasks: goal, examples, non-goals, acceptance criteria. Deterministic work and agent-to-agent boundaries: contracts, schemas, executable acceptance. "Validate the spec before you scale the implementation." Prune the build plan once code and tests carry it. https://oreilly.com/radar/the-right-amount-of-spec-for-agentic-development
- [ ] Many instructions lower adherence ("curse of instructions"). Split into modular prompts; give the agent only its slice. https://addyosmani.com/blog/good-spec/

### Small steps, tests, evidence
- [ ] One function, one fix or one feature at a time. If output tangles, stop, back up, split further. https://addyosmani.com/blog/ai-coding-workflow/
- [ ] Commit after each small task. Commits are rollback checkpoints. "Never commit code you can't explain." https://addyosmani.com/blog/ai-coding-workflow/
- [ ] The agent runs the tests and pastes output in its final message. Lint and typecheck pass for touched areas. Any behaviour change adds or edits a test. https://addyosmani.com/blog/coding-agents-manager/
- [ ] "No PR goes up without either new tests or a demo." Demand proof (logs, screenshots, test output), not promises. https://addyosmani.com/blog/code-review-in-the-age-of-ai/
- [ ] Skills are workflows with checkpoints that produce evidence and an exit criterion. "Seems right" is not evidence. https://addyosmani.com/blog/agent-skills/
- [ ] Passing tests are "evidence, not proof": also check runtime behaviour, user-visible behaviour, and that a human read the diff. https://addyosmani.com/blog/agent-skills/
- [ ] Feed failing test, lint and review output back to the agent as instructions. https://addyosmani.com/blog/ai-coding-workflow/

### Human ownership
- [ ] Treat AI output as an untrusted draft. Read every line; be able to explain it. https://addyosmani.com/blog/treat-ai-generated-code-as-a-draft/
- [ ] The human keeps architecture, new abstractions, "should we build this?", and security/privacy design. Mechanical work (boilerplate, refactors, test generation, docs, low-risk upkeep) can be fully handed off. https://addyosmani.com/blog/coding-agents-manager/
- [ ] Work touching shared interfaces, migrations or product edge cases: delegate with checkpoints. Land the shared seam in a first, human-led PR. https://addyosmani.com/blog/coding-agents-manager/
- [ ] "Engineers own the outer loop": verdict, answerability, constraints, sampling, audit, ownership. An independent check, not the model's own word, decides "done". https://www.oreilly.com/radar/own-the-outer-loop/
- [ ] Give only as much autonomy as backpressure (tests, typecheck, hooks, sandbox limits) can still stop. https://www.oreilly.com/radar/own-the-outer-loop/
- [ ] Require human approval before opening a PR or pushing to main. https://addyosmani.com/blog/agent-harness-engineering/

### Harness and context
- [ ] The harness (rules file, skills, subagent prompts, tools, hooks, sandbox) matters more than the model. "A decent model with a great harness beats a great model with a bad harness." https://addyosmani.com/blog/agent-harness-engineering/
- [ ] Hooks enforce what agents skip: typecheck/lint/tests after edits; block `rm -rf`, force-push, `DROP TABLE`. "Success is silent, failures are verbose." https://addyosmani.com/blog/agent-harness-engineering/
- [ ] Small toolsets: "ten focused tools outperform fifty overlapping ones". Treat MCP servers as trusted input; their descriptions enter the prompt. https://addyosmani.com/blog/agent-harness-engineering/
- [ ] Keep AGENTS.md short (one author's is under 60 lines): a pilot's checklist, not a style guide. Do not LLM-generate it. https://addyosmani.com/blog/agent-harness-engineering/ and https://addyosmani.com/blog/code-agent-orchestra/
- [ ] Ratchet on failure: every mistake becomes a rule, hook or reviewer check. Every rule traces to a real failure. Delete rules a better model makes redundant. https://addyosmani.com/blog/agent-harness-engineering/
- [ ] Use a plan file or handoff file for long jobs; use git and the filesystem as durable state. Start fresh sessions per major feature. https://addyosmani.com/blog/agent-harness-engineering/ and https://addyosmani.com/blog/good-spec/
- [ ] Ground framework choices in official docs with citations (his `source-driven-development` skill). https://skills.addy.ie/

### Skill anatomy (for our skills and workers)
- [ ] `SKILL.md` with `name` and a `description` that says what it does, then "Use when...". Sections: Overview, When to Use, Process, Common Rationalizations, Red Flags, Verification. Supporting files only past 100 lines. https://raw.githubusercontent.com/addyosmani/agent-skills/main/CLAUDE.md
- [ ] Anti-rationalization table: each excuse ("too simple for a spec", "tests later") paired with a rebuttal. https://addyosmani.com/blog/agent-skills/
- [ ] Skills define how, personas define who, slash commands define when. https://raw.githubusercontent.com/addyosmani/agent-skills/main/AGENTS.md

## 2. Multi-agent structure

What he recommends:
- One main agent plus an optional reviewer is the default. Run parallel agents only if you can monitor them. https://addyosmani.com/blog/ai-coding-workflow/
- Start with 2-3 parallel agents. Teams of 3-5 at most; "three focused agents outperform five scattered ones". WIP limit of 3-5. https://addyosmani.com/blog/good-spec/ and https://addyosmani.com/blog/code-agent-orchestra/
- One file, one owner. Separate git worktrees per agent. If two agents might touch one file, redesign the split. https://addyosmani.com/blog/code-agent-orchestra/ and https://addyosmani.com/blog/coding-agents-manager/
- One agent owns one PR; no mega-PRs from several agents. https://addyosmani.com/blog/coding-agents-manager/
- Reviewer is read-only (lint, test, security scan only), about one per three or four builders, triggered on task completion. https://addyosmani.com/blog/code-agent-orchestra/
- Separate generator from evaluator: "agents reliably skew positive when grading their own work". https://addyosmani.com/blog/agent-harness-engineering/
- Plan approval before coding: a bad plan is cheaper to fix than bad code. https://addyosmani.com/blog/code-agent-orchestra/
- Cheaper models for planning/coverage scans, stronger for implementation, strongest for security review. https://addyosmani.com/blog/code-agent-orchestra/ and https://raw.githubusercontent.com/addyosmani/agent-skills/main/references/orchestration-patterns.md
- Stop conditions: iteration cap (his example 8), reassign after 3 iterations on the same error, "no significant progress in 15 minutes, stop and report", pause at 85% of a token budget. https://addyosmani.com/blog/code-agent-orchestra/ and https://addyosmani.com/blog/coding-agents-manager/
- Handoff format: what changed, what's next, risks/blockers, what it needs from you. PR packet: summary, approach, files touched, test plan with results, risks. https://addyosmani.com/blog/coding-agents-manager/
- Agents propose learnings in a reflection file; the lead (human) decides what enters AGENTS.md. https://addyosmani.com/blog/code-agent-orchestra/

Orchestration rules from his agent-skills repo (https://raw.githubusercontent.com/addyosmani/agent-skills/main/references/orchestration-patterns.md):
- The user or a slash command is the orchestrator. Personas do not invoke personas. Depth stays at one.
- Default is direct invocation: one persona, one artifact, one round trip.
- Parallel fan-out with merge only when subtasks are independent, each needs its own context, the merge fits in main context, and wall-clock time matters. Check first that each persona finds a different kind of issue.
- Anti-patterns: a router persona; a sequential orchestrator that paraphrases (drift, no human checkpoints); deep persona trees.
- Research isolation: a subagent reads a lot and returns a digest. Use `Explore`. Do not redefine built-ins.
- Per-persona `model`: Haiku for scans, Sonnet for review, Opus for security.

When not to parallelise (his guidance, assembled):
- Dependent or sequential lifecycle steps: run them in order with human judgment between.
- One perspective on one artifact.
- Anything touching shared interfaces, migrations or architecture: human-led first, then agents build on the seam.
- When review capacity, not generation, is the bottleneck. "Don't run more agents than you can meaningfully review."

## 3. Reviewing AI code and avoiding quality decay

Checklist:
- [ ] PR contract: what/why, proof it works, risk tier and which parts were AI-made, one or two areas wanting human eyes. https://addyosmani.com/blog/code-review-in-the-age-of-ai/
- [ ] Review the tests first. Agents rewrite assertions to match broken behaviour. Flag diffs that rewrite many tests. https://oreilly.com/radar/agentic-code-review/ and https://addyosmani.com/blog/treat-ai-generated-code-as-a-draft/
- [ ] CI watches for: removed or skipped tests, skipped lint, lowered coverage thresholds, duplicated helpers, untrusted input into prompts. Prefer mutation testing over coverage. https://oreilly.com/radar/agentic-code-review/
- [ ] Check duplication, security, maintainability, and "can the author explain it". https://addyosmani.com/blog/code-review-in-the-age-of-ai/
- [ ] Check edge cases, error handling, off-by-one, concurrency, unhappy paths; run linters, static analysis, secret scan. https://addyosmani.com/blog/treat-ai-generated-code-as-a-draft/
- [ ] Small stackable PRs; refuse unreviewable ones (his example: a 13,000-line AI PR rejected). Change sizing around 100 lines in his review skill (secondary: https://skills.addy.ie/).
- [ ] Tier by risk, not author: auth, payments, secrets, untrusted input get a human threat model plus a security tool pass. https://oreilly.com/radar/agentic-code-review/
- [ ] Use differently built reviewers; treat each AI review "as a sensor, not a verdict". Same-family models share blind spots. Never auto-merge on AI approval. https://oreilly.com/radar/agentic-code-review/
- [ ] Do not loosen CI to let agents pass; deterministic gates stay strict. https://oreilly.com/radar/agentic-code-review/
- [ ] Label AI-assisted changes and share the intent/prompt. https://addyosmani.com/blog/treat-ai-generated-code-as-a-draft/

Quality decay:
- 70% problem: AI gets you 70% fast; the last 30% (review, edge cases, integration) takes longer. Prototypes tolerate it; production code does not. https://addyosmani.com/agentic-engineering/the-70-percent-problem/
- Comprehension debt: the gap between code that exists and code people understand. Dashboards stay green while understanding hollows out. "Tests are necessary. They are not sufficient." Mitigate with explicit intent first, verification as a structural constraint, and question-driven AI use. https://www.oreilly.com/radar/comprehension-debt-the-hidden-cost-of-ai-generated-code/
- "If you skip review, you don't eliminate work - you defer it." Speed gains vanish without strong testing. https://addyosmani.com/blog/code-review-in-the-age-of-ai/
- Solo, no users: that permits deferring review, not skipping verification. https://oreilly.com/radar/agentic-code-review/ (directly relevant here)

