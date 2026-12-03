<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: "Working with this place" guides (every state and every city)

3 Dec 2026 · Status: **Phase 1 built**: `apps/site/server/features/guide.ts`,
`GET /api/v1/public/place/:slug/guide`, `/place/<slug>/guide` (`web/src/routes/PlaceGuide.tsx`), linked from
`WhoDoesWhat`. It groups the authorities archive into ten sections by life task, nearest jurisdiction first, with
contacts, key facts from the canonical record, top ranks and gaps; the street lookup reuses its `home` and `safety`
sections. This PRD sets the next phases. ·
Depends on: [authorities.md](authorities.md), [utilities.md](utilities.md), [place-pages.md](place-pages.md)

## Problem

A place page answers "what is it like". A newcomer, a small business or a researcher also needs "how do I get things
done here, and who do I call". Today that knowledge is spread over city, county and state websites, and the
authorities archive in internetadventurer/data holds very little of it yet: each US state file has one authority
(the driver licence office), and there are no files at all for Indian River County, Vero Beach or San Francisco.
Barcelona has three authorities and four rates.

The founder's decision: **every state and every city gets a guide**: a summary of our research plus every relevant
contact (authorities, utilities, services).

## Users and jobs

| User | Job |
| --- | --- |
| New resident | "My first 30 days: licence, car, vote, utilities, trash, schools, in order, with numbers." |
| Small business | "Register, licence, sales tax, zoning, hiring: who and how much." |
| Remote worker or retiree | "Taxes and residence rules here compared with home." |
| Contributor | "What's missing in this guide, and where do I add it?" |

## Scope

**In:** guides for every US state and every US city and county page, every country, and the Spain seed (Spain,
Catalonia, Barcelona); a research summary per guide; contacts; a "first 30 days" checklist; rates (taxes, fees);
links to the street lookup; gaps for contributors.

**Not in:** legal or tax advice; personalised checklists stored for anonymous readers; paid directory data.

## What others do

- **USA.gov, gov.uk:** excellent topic guides, not organised by place below the state.
- **City "new resident" pages:** good when they exist, inconsistent, rarely cover the county and state together.
- **Moving checklists (Moving.com, Updater):** generic, lead-generation driven, often tied to partners.
- **Our position:** one guide per place that merges every level (federal, state, county, city, special district),
  sourced and dated, and honest about gaps.

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| W1 | Every state and city | `/place/<slug>/guide` renders for every country, region, county and city page; a guide with no researched contacts still shows the summary, the structure of government and the gaps. |
| W2 | Research summary | The top of the guide is a short summary (3–6 sentences) built from claims: taxes (income, sales, property), cost, the biggest hazards, the government structure. Template-generated, never free AI text; each sentence links to its source. |
| W3 | Sections in newcomer order | Moving here · Home and utilities · Property and building · Taxes · Work and business · Safety and emergencies · Getting around · Outdoors · Family and health · Open government (as `guide.ts` `SECTIONS`). |
| W4 | Nearest level wins (built) | When the city and the county both handle a topic, the city's card shows first, the county's below it, labelled by level (`depth` in `guide.ts`). |
| W5 | Every contact | Each card shows the authority, phone, email, address, hours, website and online services exactly as the archive has them; nothing guessed (archive rule). |
| W6 | Utilities and providers | Home and utilities includes providers from the utilities and connectivity layers, not just public authorities: lines like "Electric: <provider> (investor-owned) serves most of the city; <co-op> serves the west" come only from sourced layer records and area summaries, never from memory. |
| W7 | Rates | Tax and fee rates from the archive (`rates[]`) and researched criteria, with period and source. Property tax shows millage where the archive has it. |
| W8 | First 30 days | For US states and cities: an ordered checklist (driver licence within the state's deadline, vehicle registration, voter registration, homestead filing deadline where it exists, utilities, trash, school enrolment), each item linking to its card. Deadlines appear only when sourced. Checklist state is kept in the browser (local storage) for readers, and in the member's planner when signed in. |
| W9 | Special districts | Districts covering the place (mosquito control, water management, hospital, fire, school) from `districts[]`; `covers: part` shows "only part of <place>: check your address" linking the street lookup. |
| W10 | Gaps | Readers see nothing about gaps. Editors and `?gaps=1` see expected topics without a card (`EXPECTED` by level), each linking to the data repository file to edit and to the research queue. |
| W11 | Compare | "Compare with another place" opens two guides side by side for the same topics (reuses `/places/compare` layout). |
| W12 | Freshness | Each card shows "checked <date>"; cards older than their topic's freshness rule show "due for a check". |
| W13 | Print and export | A print view; `GET …/guide.md` downloads the guide as Markdown with sources (CC0 for our text). |
| W14 | API and MCP | `getPlaceGuide` in `extapi-spec.ts` (open tier), so assistants can answer "how do I register a car in Florida" with sources. |
| W15 | Seed completeness | Before launch, the seed guides (Florida, Indian River County, Vero Beach, California, San Francisco, Spain, Catalonia, Barcelona) have every `EXPECTED` topic covered with sourced cards. |

## Data sources

| Source | What | Licence | Mode |
| --- | --- | --- | --- |
| Authorities archive (internetadventurer/data `authorities/`) | who does what, contacts, rates, districts | CC0 (our files); each value cites an official page | store |
| Researched criteria (`criteria/`, `runs/`) | taxes, fees, rules | CC0, each value cited | store |
| Utilities and connectivity layers | providers | see those PRDs | store |
| Claims (Wikidata, World Bank, Census) | key facts for the summary | as each | store |

## Data model

- No new tables. The guide is computed from the release and claims.
- `guide.ts`: share `EXPECTED` with `server/features/completeness.ts`; add `checklist(level, cc, region)` reading a new
  data repository file `guides/checklists.yaml` (topic, order, deadline criterion id, applies to) so the order is data,
  not code.
- New criteria in the data repository for deadlines: `new_resident_driver_license_days`,
  `new_resident_vehicle_registration_days`, `homestead_filing_deadline` (region level, `read` only).

## API

| Route | What |
| --- | --- |
| `GET /api/v1/public/place/:slug/guide` | built (phase 1); phase 2 adds `summary_sentences[]`, `checklist[]`, `providers[]`, `districts[]` |
| `GET /api/v1/public/place/:slug/guide.md` | Markdown export |
| `GET /api/v1/public/guide/compare?a=&b=` | two guides aligned by topic |

## Web

- `web/src/routes/PlaceGuide.tsx`: summary, checklist, sections, contacts, gaps (editors), compare, print.
- `web/src/components/place/ContactCard.tsx` (new): one authority or provider with its contact fields and `Provenance`.
- `web/src/components/place/Checklist.tsx` (new): local-storage state for readers; "Save to my planner" for members
  (`server/features/planner.ts` checklist items).
- Place pages link to the guide (built from `WhoDoesWhat`; place-pages G4 adds a link in the page header).
- The guide's `street_lookup` flag shows the address box (`AddressBox`) posting to `POST /api/v1/public/street`, scoped to the place ([street-lookup.md](street-lookup.md) L21).

## Privacy and abuse

- Contacts are public offices only. Named individuals appear only as elected officials or office holders on official
  pages, never staff emails found elsewhere.
- Reader checklists never leave the browser.

## Costs

Compute only; guides are cached at the CDN for an hour and invalidated when the release changes.

## Plan

1. ~~Phase 1: sections from the archive by life task, nearest level first, contacts, key facts, gaps.~~ Built.
2. Research the seed jurisdictions into the data repository: `us-fl-indian-river.json`, `us-fl-vero-beach.json`,
   `us-ca-san-francisco.json`, plus fuller `us-fl.json`, `us-ca.json`, `es.json`, `es-ct.json`, `es-ct-barcelona.json`
   (W15). Work through the research queue with `research/PROMPT.md`.
3. Summary, checklist, providers from layers, districts, compare (W2, W6, W8, W9, W11).
4. All 50 states' core topics (licence, registration, voting, taxes, business), then counties and cities by population.

## Acceptance tests

**Unit** (`tests/guide.test.ts`)
- A city card beats its county's for the same topic; both show, city first.
- A district with `covers: part` renders with the lookup link.
- The summary for Florida mentions no state income tax only when the claim `income_tax_top_rate = 0` exists with a source.
- `EXPECTED` gaps list topics without cards; readers' response omits them unless `gaps=1` and the caller is an editor.
- The checklist orders items by `guides/checklists.yaml` and shows a deadline only with a sourced criterion.

**Browser** (`e2e/guide.spec.ts`)
- Open Vero Beach's guide from its page; see Home and utilities with electric, water, trash and internet cards, each
  with a phone or website and a "checked" date; tick a checklist item, reload, it stays ticked; print view is clean.

## Open questions

- [ ] Summary sentences: templates only, or an AI draft reviewed by an editor and stored as a `research` claim? Proposed: templates now.
- [ ] Do county guides duplicate city content for unincorporated areas, or link to the county? Proposed: the county guide covers unincorporated areas explicitly.
