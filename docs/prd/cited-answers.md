<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Cited answers over your archive

3 Dec 2026 · Status: **Partial**: "Ask your history" answers a fixed set of questions exactly, with the records behind
them, and refuses anything else (`server/features/ask.ts`). Free-form questions with citations are backlog (vision rank 5).

## Problem

People ask questions the patterns don't cover ("which beaches did I go to with Ana in 2019?"). A model can parse the
question, but must never invent: every answer must cite records, and "no record, no answer".

## Users and jobs

- **Member:** "Ask anything about my places and get the records."
- **Assistant user (MCP):** "My assistant answers from my archive, with links."

## Scope

**In:** a model turns the question into calls to a small set of read tools (the open API's member operations); the
answer cites record ids; off unless the member turns it on; metered under the AI cap; also as an MCP prompt.

**Not in:** writing, sharing or exporting from an answer; training on member data; answers about other members.

## What others do

Google Timeline and general assistants answer from memory without records; Dawarich and Swarm offer search, not answers. Citations per sentence and "no record, no answer" are ours alone. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| CA1 | Off by default | Account › AI has one switch; off, Ask uses only the exact patterns. |
| CA2 | Tools only | The model sees the question and tool results only (searchCheckins, listVisits, listTrips, getStats, daysPerCountry), never raw points beyond a day's summary, never companions' details beyond names on records. |
| CA3 | Citations | Every sentence of the answer has at least one record id; the server drops sentences without one and says "no record" when nothing remains. |
| CA4 | Read-only | Tools are read scopes only; untrusted text in records cannot trigger any action. |
| CA5 | Cost | Each answer reserves against the monthly AI cap first; refused with a plain message when spent. |
| CA6 | Strava rule | Strava-sourced records are never sent to a model ([history-imports.md](history-imports.md) H4). |

## Data sources

The member's archive; the model provider set in Admin (Claude today), under its terms.

## Data model

No new tables; usage counted in `usage_daily`.

## Code

`server/features/ask.ts` (fallback to `askModel()`), `server/features/ai.ts` (tool loop, citations check),
`web/src/routes/Timeline.tsx` (Ask box shows citations as links).

## API

`POST /api/v1/ask` (exists) with `mode: "model"`; MCP prompt `ask_my_archive`.

## Web

Answer with numbered citations linking to records; "no record, no answer" message.

## Privacy and abuse

Prompt injection from place names or notes cannot reach tools that change anything (none exist in this path).

## Costs

A few cents per answer; under the AI cap.

## Plan

1. Tool loop with citations (CA2, CA3); 2. switch and cap (CA1, CA5); 3. MCP prompt.

## Acceptance tests

- Unit: a model stub that returns an uncited sentence has it removed; a Strava record is filtered from tool results; with the switch off, the model is never called.
- Browser: ask a free question, see citations open the records.

## Open questions

- [ ] Local model on the Mac ops app as an alternative provider: when?
