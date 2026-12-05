<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Trip circles, themed trips and hidden gems

5 Dec 2026 · Status: **Backlog**. Research: [trip planning and discovery](../research/trip-planning.md). Builds on the
planner and group trips in [trip-projects.md](trip-projects.md) and circles in [circles-sharing.md](circles-sharing.md).

## Problem

Planning a trip with friends stalls on one decision: when. Every planner can draft an itinerary, and Google now does it
free inside Maps, so that is not where we win. We win where nobody else is: deciding together, a calendar that stays in
sync, places members found themselves and give away, and trips built from open data and from what you and your friends
have done.

## Who and what

- **A trip circle**: a few members (and guests by link) propose a trip for a time window, vote on dates and places, lock
  the dates, and plan the days together.
- **Explore with friends**: a new section. Pick a friend, see places you both saved, bucket-list journeys you share, and
  themed trips (nature, arts, road trips) in a region you could do together.
- **Hidden gems**: members add unusual places (CC0, reviewed), our own open "Atlas Obscura".
- **Themed trips**: public landing pages per theme and region, from storable data only.

## Requirements (slices, in build order)

| # | Slice | What a member sees | Effort |
| --- | --- | --- | --- |
| TC1 | Date decision | Candidate date ranges inside the window; yes / if need be / no; optional deadline that locks; who hasn't voted; "lock dates" turns votes into RSVPs | M |
| TC2 | iCal feed | A private, revocable HTTPS feed per member per circle; stable event ids; all-day trip days; a one-off `.ics` | S |
| TC3 | Guests by link | Vote without an account, one token each, claim votes later by signing up | M |
| TC4 | Hidden votes and private answers | Votes hidden until you vote; budget ceiling and "can't do" reasons go only to the organiser | S |
| TC5 | Explore with friends | Places you both saved, overlap of bucket lists, "friends who've been" at each friend's circle precision | M |
| TC6 | Themed trips | One page per theme and region from tours and sets, with `TouristTrip` JSON-LD; a yearly page when new designations are announced | M |
| TC7 | Hidden gems | Search first, then suggest an edit or add a place; draft; locked in review; at least 3 own photos; original text; a CC0 tick; target review time; credit shown; "gone or closed" flag | L |
| TC8 | Timeline together | Shared day-by-day timeline, comments, task owners and due dates (TP3) | M |
| TC9 | Live checks | Open now (OSM hours), the weekend's forecast, "know before you go" on a plan | S |
| TC10 | Open yearly lists | "Most saved gems in {region}, 2027", minimum counts, published method and data | S |

Later, only if asked: who owes whom with no money moving; route collections with "within N hours" areas (needs a
routing service: Valhalla, licence to confirm).

## Not doing

Booking commissions, reading members' email, deposits or any money movement, caps on stops, trackers, paywalls on export.

## Data and licences

Hidden gems are CC0, granted at submission. Themed trips use Wikidata (CC0), our designations, and other open sources
stored under their own licences; link-only sources stay links. The research's storable/link table is the reference.

## Design

The next-generation UI (Explore with friends, trip landing pages, the circle planner with timeline, votes and calendar,
the gem submission) is drafted as a design first, then built slice by slice.

## Success

A circle reaches locked dates in under a week; most circle members subscribe to the feed; gems submitted are reviewed
within the target time; themed pages are found by search.
