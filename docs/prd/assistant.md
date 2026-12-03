<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: A quiet, owned assistant (Later)

3 Dec 2026 · Status: **Backlog** (vision Later: assistant in chat channels, rules with optional AI steps, inspectable
memory and an action log). Built pieces it stands on: MCP, Ask your history, proposals, AI story drafts under a cap.

## Problem

The vision's third AI pattern: an assistant in channels people already use, silent unless something matters, with memory
the member can read and delete, and narrow, mostly read-only tools. It depends on cited answers
([cited-answers.md](cited-answers.md)), the digest ([digest.md](digest.md)) and trips as projects ([trip-projects.md](trip-projects.md)).

## Users and jobs

- **Member:** "Ask from Telegram or email; get a cited answer. Remind me before my trip's checklist is due."

## Scope

**In:** one channel first (email replies, then a messaging channel with an official bot API); a heartbeat that checks
goals, tasks and safety plans and speaks only when something is due; an action log; inspectable memory; tools limited
to reads and proposals.

**Not in:** sharing, exporting, deleting or changing audiences from the assistant; untrusted text triggering actions;
bring-your-own-AI (parked in the [product PRD](product.md)).

## What others do

General assistants with memory (no owned archive); Life360's alerts (no answers). None is bounded by an archive's audiences.

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| AS1 | Off by default | Turned on per channel in Account › Assistant. |
| AS2 | Read and propose only | Tools are the cited-answers read set plus `proposals`; a test asserts no write tool is reachable. |
| AS3 | Heartbeat | Runs daily; sends only when a task, goal deadline or safety plan needs attention. |
| AS4 | Action log and memory | Every message, tool call and memory item is visible and deletable in Account › Assistant. |
| AS5 | Cost | Under the AI cap; refuses when spent. |

## Data sources

The member's archive; the AI provider set in Admin.

## Data model

`assistant_log`, `assistant_memory` (member tables, RLS forced).

## Code

`server/features/assistant.ts` (new), `server/features/ai.ts`, channel adapters in `server/features/channels/`.

## API

Inbound channel webhooks under `/api/v1/channels/*`, verified per channel.

## Web

Account › Assistant: channels, log, memory.

## Privacy and abuse

AS2 and AS4; channel messages are treated as untrusted input.

## Costs

AI cap; channel APIs free tiers.

## Plan

After cited answers and the digest: 1. email channel; 2. heartbeat; 3. a messaging channel.

## Acceptance tests

- Unit: a prompt-injection fixture in a place note cannot produce a non-read tool call; the heartbeat sends nothing on a quiet day.
- Browser: Account › Assistant shows the log and deletes a memory item.

## Open questions

- [ ] Which messaging channel first, given each one's terms for bots?
