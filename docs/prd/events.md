<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Official events, holidays and signature celebrations

5 Dec 2026 · Status: **Backlog** (culture.md CU3 listed festivals by month; this replaces it with a stricter bar) ·
Feeds: [living-here.md](living-here.md), "When to go" on place pages

## Problem

Event listings are full of commercial noise. A newcomer or visitor wants the events that define a place: the national
day, the city's festival, the parade that closes streets every March. They also need public holidays, because those
close offices and shops.

## The bar for an event

An event is listed only when all of these hold, and the page says which source shows each:

1. It recurs on a fixed cycle: yearly or quarterly.
2. It has been held at least three times (or is a statutory holiday).
3. It is organised or sanctioned by a public body, a recognised cultural or religious institution, or a long-standing
   non-profit, named on an official page (a government calendar, a tourism board, the organiser's own site).
4. It is not a sale, a branded promotion, a ticketed commercial concert series, or a one-off.

## Requirements

| # | Requirement | Acceptance criteria |
|---|---|---|
| E1 | Public holidays | Every country's public holidays for the current and next year, with regional ones for states and autonomous communities, from official calendars (or the open `date.nager.at` data where it cites them), each with what closes. |
| E2 | Signature events | Up to 10 per place at each level (country, state, city, neighbourhood), meeting the bar, with month or dates, who organises it, since when, and the official page. |
| E3 | Parades and closures | Events that close streets say so, with the city's official notice where published. |
| E4 | Calendar | "What's on" for a place and month: holidays and signature events, nothing else; a member can add them to their own calendar as a file. |
| E5 | Audit trail | Each event's record shows the three facts behind the bar (cycle, first year, organiser) with sources; the source-checker samples them. |

## Sources

Official holiday calendars and gazettes; tourism boards; city and county event permits and notices; organisers' sites;
Wikidata (`P837` day in year, `P2257` frequency, `P571` inception, `P664` organiser) to find candidates, never as the
only source for the bar.

## Tests

- A country page lists its public holidays for this year and next, each with a source.
- An event without a recorded first year or organiser is not shown.
- No event marked as a sale, promotion or one-off appears.
