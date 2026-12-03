<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Trips as projects (goals, tasks and rules)

3 Dec 2026 · Status: **Partial**: the planner (agenda, checklist, group trips with votes: `server/features/planner.ts`,
`groupplan.ts`) and collections with progress (parks, UNESCO, streets, tours) are built. Goals across years, tasks with
owners and dates, and rules ("a photo with GPS and no check-in proposes one") are backlog (vision AI direction 2).

## Problem

People run long projects with places: every national park, every state capital, a family reunion. The planner handles
one trip; collections show progress; nothing ties a goal to the trips and tasks that get there.

## Users and jobs

- **Member:** "Goal: every Florida state park by 2030. Show progress and plan the next trip."
- **Group:** "Reunion in Vero Beach: who books what, by when."

## Scope

**In:** goals (from any collection or a custom list of places, with a target date); tasks with owner, due date and
status inside a planned trip; rules with approval (proposals only); progress from real visits.

**Not in:** autonomous changes, bookings, payments.

## What others do

Wanderlog and TripIt plan single trips; Been and Visited track goals as checklists; Polarsteps plans routes. None ties long goals to real visits and shared tasks. More in the [competitor research](../research/competitors.md).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| TP1 | Goals | Create a goal from a collection or places; progress counts visits (MW4) and check-ins; a target date shows pace. |
| TP2 | Plan next | "Plan the next trip" suggests unvisited places in the goal grouped by area, opening the planner. |
| TP3 | Tasks | Planner checklist items gain owner (a trip member), due date and status; owners see their tasks. |
| TP4 | Rules | Rules are templates the member turns on; each produces a proposal in Account › Suggestions, never a change. |
| TP5 | Precision | Group members see each other's progress at their own circle precision (as group trips do). |

## Data sources

Members' data; the place reference and designations.

## Data model

`goals` (member table): `id`, `user_id`, `name`, `kind` (`collection|places`), `ref`, `places` (array), `target`;
`trip_items` gains `owner`, `due`, `status`.

## Code

`server/features/goals.ts` (new), `planner.ts` (tasks), `progress.ts` (counts), `web/src/routes/Plans.tsx`, a goals view
in `web/src/routes/Progress.tsx`.

## API

`/api/v1/goals` CRUD; open API `listGoals`.

## Web

Goal cards with a progress ring and pace; task owner and due date in the planner.

## Privacy and abuse

Goals are private by default; sharing follows circles.

## Costs

None notable.

## Plan

1. Goals from collections (TP1, TP2); 2. tasks (TP3); 3. rules (TP4).

## Acceptance tests

- Unit: a goal of 3 parks with 1 visited shows 1/3; a rule proposal changes nothing until accepted.
- Browser: create a goal from Florida state parks, plan the next trip, see it in the planner.

## Open questions

- [ ] Public goals as part of the community page (opt-in)?
