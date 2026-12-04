# The `ia` plugin: skills and subagents for Internet Adventurer

Everything an agent needs to know to work well on this project, kept in one place and shared by every repository that
works on it. Knowledge lives in **skills**; a few **subagents** do work that needs a fresh, isolated context and preload
the skills they use. How it fits the way we build: [docs/engineering.md](../../docs/engineering.md#skills-and-subagents).

## Install

In this repository and the data repository it is declared in `.claude/settings.json`, so Claude Code offers it when you
trust the folder (or run `/plugin install ia@internetadventurer`). Anywhere else:

```sh
/plugin marketplace add internetadventurer/internetadventurer
/plugin install ia@internetadventurer
```

Editing the skills: `claude --plugin-dir plugins/ia` loads your working copy, and `/reload-plugins` picks up changes.

## What's in it

| Skills | |
|---|---|
| `web`, `mobile` | the web app and the phone app |
| `ops-iac`, `security` | production, infrastructure as code, incidents · threats, auth, SSRF, secrets, supply chain |
| `design`, `content` | tokens, contrast, states, charts · plain language, docs, search, translation |
| `ai-engineering` | model calls, evals, MCP, and the Claude Code harness |
| `finance`, `legal`, `business` | costs and donations · privacy, terms, licences · funding, governance, risks |
| `skill-upkeep` | how the skills improve as we work |

| Subagents | |
|---|---|
| `code-reviewer` | fresh-context review of a diff against its spec (Opus, read-only) |
| `security-auditor` | security and privacy audit ranked by severity (Opus, read-only) |
| `test-writer` | tests that prove a behaviour; runs checks and reports failures (Sonnet) |
| `researcher` | sourced findings from the web and the code, no writes (Sonnet) |
| `business-reviewer` | cost, legal, copy and sustainability review (Sonnet, read-only) |

Each skill is `SKILL.md` (the rules that matter most, process, red flags, verification, project specifics, dated
learnings) plus `references/` with the full checklists and their sources.

## Rules for changing it

- One fact lives in one skill; agents and `CLAUDE.md` point to skills, never copy them.
- Skill frontmatter uses only `name` and `description`, so every skill also uploads to claude.ai
  (`mise run skills:package` builds the zips; upload in Customize › Skills).
- `mise run skills:check` (part of `mise run check`) enforces the authoring rules; [CHANGELOG.md](CHANGELOG.md) records
  every change. The plugin has no version number: installs follow the repository's commits.
- The plugin is public (AGPL-3.0): no secrets, member data or private notes.
