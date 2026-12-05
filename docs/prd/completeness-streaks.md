<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Completeness and streaks

5 Dec 2026 · Status: **Backlog** · Research: [two journeys](../research/journeys.md) · Feeds: [digest.md](digest.md)

## Problem

A check-in tracker wants a complete record and a reason to keep it up. Today they can't see which days are missing, and
only their longest-ever streak shows, not the one they're on.

## Requirements

| # | Requirement | Acceptance criteria |
|---|---|---|
| CS1 | Completeness calendar | A calendar per year: each day recorded or not, the percentage recorded, and each day's sources (check-ins, points, photos). |
| CS2 | Gap proposals | A gap day with photos or points gets a proposal ("You were near X"); nothing is added without the member's yes. |
| CS3 | Current streak | Current streak, longest streak and "check in today to keep it" on Home; any witness counts, not only check-ins. |
| CS4 | Goals, opt-in | A yearly goal (days recorded, new places, countries), off by default; no reminders unless chosen. |
| CS5 | Private | Circles never see gaps or streaks unless the member shares them. |

## Tests

- A member with a gap day and a photo that day sees one proposal; accepting adds one visit with the photo as witness.
- The current streak counts a day recorded only by points.
- A circle viewer of the profile sees no streak by default.
