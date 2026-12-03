<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Authorities (who does what, at every level)

3 Dec 2026 · Status: **Partial**: the format ([data repository `docs/authorities.md`](https://github.com/internetadventurer/data/blob/main/docs/authorities.md)),
the loader (`server/features/authorities.ts`), "Who does what" and "How it works" on place pages, and `/places/licences`
are built. The data is thin: 57 files, most US states with a single authority (the driver licence office); no county or
city files for the US seeds. · Feeds: [place-guide.md](place-guide.md), [street-lookup.md](street-lookup.md)

## Problem

The structure is right and the data is missing. A guide or lookup is only as good as the archive behind it. We need a
repeatable way to fill it for 50 states, the seed counties and cities, and Spain, that keeps the archive's rules (an
official source for every field, nothing guessed, a check date).

## Users and jobs

- **Reader:** "Who handles building permits in Vero Beach, and what's their number?"
- **Researcher (agent or person):** "Which topics are missing for Indian River County, and what's the official page?"
- **Editor:** "Review and merge a batch without reading every JSON line."

## Scope

**In:** coverage targets by level; the research workflow (queue, batches, review); an authority's own page;
districts with lookups; elected offices; contact freshness checks; spatial jurisdictions (which city, which district)
via layers; Spain.

**Not in:** individual staff contacts; private businesses (except utilities and internet providers, kind `provider`,
which the utilities PRDs supply from layers).

## What others do

- **USA.gov "Find state and local agencies":** links per state, no topics below that.
- **Ballotpedia:** strong on elected offices and districts, not on services.
- **OpenGov directories:** stale, unsourced.

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| A1 | Coverage targets | US state files cover every `EXPECTED.region` topic (`guide.ts`); seed county and city files cover every `EXPECTED.city` topic; Spain, Catalonia and Barcelona cover their equivalents. `uv run ia-data report` shows authority coverage by jurisdiction and topic. |
| A2 | Research queue for authorities | `ia-data queue --authorities` lists missing topics per jurisdiction in priority order (seed places first, then by population); `GET /api/v1/admin/opendata/queue` includes them. |
| A3 | Authority pages | `/places/authority/<id>` shows one authority: what it handles (topics, by jurisdiction), contacts, online services, rates it sets, districts it runs, sources and check dates. |
| A4 | Elected offices | Kind `elected_office` entries (sheriff, tax collector, property appraiser, clerk, supervisor of elections, mayor, council) carry the office, not the person; the current holder comes from [representatives.md](representatives.md) sources where open. |
| A5 | Districts by point | A district with `covers: part` can name a layer (`layer` field, new in the format) so the street lookup answers which district without the reader using `lookup_url`. |
| A6 | Contact freshness | Every authority website and `contact_url` is link-checked monthly (`link_checks`); a dead link flags the entry for re-research. |
| A7 | Discover leads | Editors' Discover runs find authority leads (built: `authority-leads`); they appear in the queue with the found page, for a human or agent to verify and write. |
| A8 | No guessing, enforced | `uv run ia-data check` fails an entry with a phone, email or rate and no source; fails an email that matches a pattern but appears in no source (heuristic: the source page text must contain it, checked at research time and recorded as `read`). |
| A9 | Licence pages | `/places/licences/<topic>` lists every jurisdiction covering the topic (built); add a map of coverage and "not researched yet" for the rest of the US states. |
| A10 | API | `GET /open/authorities/{id}`, `GET /open/places/{slug}/authorities`, and MCP tools, open tier. |

## Data sources

| Source | Licence | Mode |
| --- | --- | --- |
| Official government sites (`.gov`, `gob.es`, `gencat.cat`, city and county sites) | facts cited with a link; US federal public domain | store (facts) |
| Statutes (official and republishers listed in `sources.yaml`) | public law | store |
| Wikidata (ids, offices) | CC0 | store |
| News, directories | never a source; only to find the official page | — |

## Data model

- Data repository: new files `authorities/us-fl-indian-river.json`, `us-fl-vero-beach.json`,
  `us-ca-san-francisco.json` (city and county are one), `es-ct-barcelones.json`; fuller `us-fl.json`, `us-ca.json`,
  `es.json`, `es-ct.json`, `es-ct-barcelona.json`.
- Format additions (documented in the data repository's `docs/authorities.md`): `districts[].layer` (A5);
  `authorities[].office_holder_source` (A4, a URL, no name stored here).
- App: `authorities.ts` builds an index by authority id for A3, and joins `link_checks`.

## API

| Route | What |
| --- | --- |
| `GET /api/v1/public/authority/:id` | one authority |
| `GET /api/v1/public/place/:slug/authorities` | the chain for a place (today embedded in the page) |
| `GET /api/v1/admin/opendata/queue?kind=authorities` | the queue |

## Web

- `web/src/routes/Authority.tsx` (new) at `/places/authority/$id`.
- `WhoDoesWhat` (in `Place.tsx`): link each authority to its page.
- `web/src/routes/Licences.tsx`: coverage map using `ChoroplethMap`.

## Privacy and abuse

Offices, not people. No personal phone numbers or emails even when published.

## Costs

Research time, not money: Discover's web search runs under the AI cap; agents follow `research/PROMPT.md`.

## Plan

1. Seed jurisdictions to full `EXPECTED` coverage (A1 for seeds).
2. Authority pages, freshness checks, queue (A2, A3, A6).
3. All 50 states' core topics; then counties by population (Florida and California first).
4. Spain and Catalonia to the same depth.

## Acceptance tests

**Unit**
- `tests/opendata.test.ts`: a fixture authority with `districts[].layer` resolves a point through the layer.
- Data repository `tests/`: an entry with an unsourced phone fails `ia-data check`; the queue lists missing `EXPECTED` topics.

**Browser**
- Open Vero Beach › Who does what › an authority; see its page with contacts, sources and dates.

## Open questions

- [ ] Elected office holders: store names from official pages (with a date) or always link? Proposed: link for local offices, names from CC0 datasets for legislators.
- [ ] Who reviews agent research batches before merge: the founder only, or named editors?
