<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Giving back to open data

3 Dec 2026 · Status: **Backlog** (vision Later; use case 12). Members can link OSM and Wikimedia accounts and see their
edit counts; "Suggest this fix on OpenStreetMap" opens the provider; research runs go back to the data repository
through Admin › Research export.

## Problem

Open place data is weak on whether a place is still open and who has been there. Our members know. Giving that back,
as thresholded aggregates and member-approved edits, closes the loop with the sources we depend on.

## Users and jobs

- **Member:** "I was there yesterday; it's closed. Tell OSM, with my approval."
- **Open data community:** "A feed of 'last seen open' dates for places."

## Scope

**In:** "last seen open" aggregates per place (from check-ins and visits of 3+ distinct members, month precision),
published openly; member-approved OSM notes (through the member's own OSM account, OAuth exists); member-approved
Wikidata statements with references; corrections to our data repository through pull requests from Admin.

**Not in:** automated edits; anything below the minimum group size; personal data in any upstream contribution.

## What others do

Foursquare's Swarm historically fed its own data; OSM StreetComplete asks users questions. Nobody publishes a "last seen
open" open dataset.

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| GB1 | Last seen open | Monthly CC0 file of `(place ids, last month seen, members ≥ 3)`; places with fewer witnesses are omitted. |
| GB2 | OSM notes | A member's "closed" or "moved" report becomes an OSM note sent with their own account after they confirm the text. |
| GB3a | Wikidata audit (built 5 Dec 2026) | Monthly, the world loader drafts fixes from Wikidata's own data (a reserve with a UNESCO page but no designation; a geopark with a network id but none), administrators add missing sites from the official unesco.org page, each edit is approved in Admin, and our bot account makes it (`server/features/wikidata.ts`). Never OSM or link-only data. Waits on WIKIDATA_BOT_USER/PASSWORD and, for volume, a bot flag. |
| GB3 | Wikidata | A member can add a referenced statement (official website, coordinates) through their own Wikimedia account after confirming. |
| GB4 | Data repository | Accepted community claims export as runs (built: Admin › Research export); add opening a pull request from Admin with a token in the environment. |

## Data sources

Members' visits (aggregated); OSM and Wikidata APIs with members' own OAuth.

## Data model

`upstream_contributions` (member table): `kind`, `target`, `payload`, `status`, `sent_at`, `url`.

## Code

`server/features/contributors.ts` (send notes and statements), `server/features/giveback.ts` (aggregates),
`server/routes/opendata.ts` (download).

## API

`GET /api/v1/public/opendata/last-seen.csv`.

## Web

My place page: "Report closed or moved"; Account › Contributions list.

## Privacy and abuse

Minimum of 3 members and month precision; upstream edits only with the member's account and confirmation.

## Costs

None.

## Plan

1. GB4; 2. GB2; 3. GB1; 4. GB3.

## Acceptance tests

- Unit: a place seen by 2 members is absent from GB1; an OSM note is not sent without confirmation.
- Browser: report a place closed, confirm the note text, see it in Contributions.

## Open questions

- [ ] OSM's guidelines on notes from apps: rate and wording.
