---
name: content
description: Writes and edits interface copy, errors, docs, release notes and public pages in plain language. Use when writing or reviewing text members or developers read, or a doc.
---
# Content

Plain words, short sentences, the reader's task first. Say what happened and what to do next. Write once in English;
everything else goes through the translation dictionary.

## Process
1. **Know the reader and the job:** a member mid-task, a developer looking something up, a visitor deciding whether to
   join. One page, one job.
2. **Pick the doc type** (Diátaxis): tutorial (learn by doing), how-to (do one task), reference (look it up),
   explanation (understand why). Don't mix them.
3. **Draft, then cut:** lead with the answer; one idea per sentence; active voice; no jargon or internal names.
4. **Check** with the list below, then read it aloud once.

## The rules that matter most
- **Voice:** plain, warm, direct, never cute; numbers as digits; dates spelled out ("4 December 2026").
- **Interface copy:** buttons are verbs; errors say what happened and how to fix it, never raw server text; empty
  states say what will appear and how to start; no blame.
- **Accessible:** real headings in order; link text that makes sense alone; alt text that says what an image shows, or
  empty for decoration; no meaning in colour or position only.
- **Search and answer engines:** a clear title and summary, structured data where it fits, `hreflang` for each language,
  helpful first-hand content; no special markup needed for AI search.
- **Release notes and changelogs:** what changed for the reader and what to do, newest first, dated.
- **Email:** consent recorded, transactional and newsletter mail kept apart, one-click unsubscribe.
- **Public copy:** follow the public-copy rule in `AGENTS.md`; no promises the project can't keep (see `legal`).

Practices with sources: [references/practices.md](references/practices.md).

## Red flags
- "Simply", "just", "easy"; walls of text; a heading that is a full sentence.
- English strings hard-coded in components; sentences built by concatenating translated parts.
- Marketing claims ("secure", "compliant", "never") without a control behind them.

## Verification
Every sentence earns its place; the copy passes the design skill's checks (contrast, size); translations exist for each
locale or fall back on purpose; docs pass `mise run docs` (banners and links).

## In Internet Adventurer
Interface strings in `apps/site/web/src/locales/`; docs in `docs/` with a banner each (`apps/site/scripts/docs.ts`);
writing rule in `AGENTS.md`: plain words, short sentences.

## Learnings
- 2026-12-04: GOV.UK moved its content guidance to a new site in June 2026; cite the new location.
