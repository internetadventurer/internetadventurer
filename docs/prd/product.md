<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Internet Adventurer MVP and KPIs

19 Nov 2026. The working copy, with the publishing diagram, status dropdowns and comments, is the
[Claude Doc](https://claude.ai/artifact/6TqXvdqLwDLexz5ssnphuy). Check-ins, places, circles and privacy have their own
PRD: [checkins-circles-privacy.md](checkins-circles-privacy.md).

## Summary

All 13 MVP items are built (status as of 19 Nov 2026). The publishing pipeline went in as a series of slices:
journeys published from trips under editorial review, AI story drafts, journeys on destination pages and the homepage,
a random day for members and readers, the newsletter, and the photo library. All 21 KPIs are measured in
Admin › KPIs; one, historical source quality, only partly, because stories don't cite sources yet.

Internet Adventurer started as a private-first archive: members import their location history from any source
(check-in apps, GPS files, Strava, photo libraries) and get a map, a timeline, trips, stats and games. The MVP and KPI notes describe
the next step, a travel publication built on that archive. Journeys and destinations get published, stories are
drafted with AI and approved by an editor, and readers return through maps and a newsletter.

## MVP scope and status

| MVP item | Status | What exists |
| --- | --- | --- |
| Public homepage | Built | prerendered public pages from the CDN, plus the latest published journeys and a random published day; the public site switch is still off |
| Random travel day | Built | "On this day" (`/day`) with "Surprise me" for members; a random day from published journeys on the homepage for readers |
| Travel archive import | Built | Foursquare/Swarm sync with push, GPS file imports, Strava, Immich and PhotoPrism |
| Photo library | Built | `/photos`: every photo by year with its place, date, kind (from the place's category, the member's own label, or optional AI labels) and provenance |
| Geographic metadata | Built | countries, regions and cities per place; open place facts (OSM, Overture, Foursquare open places); the place reference |
| Travel timeline | Built | `/timeline`, `/day`, `/time-machine` |
| Journey creation | Built | trips inferred from check-ins; "Publish as a journey" with a frozen, privacy-checked snapshot, a title, summary and story, at day or month precision (`/my-journeys`) |
| AI story suggestions | Built | "Suggest a story" drafts a title, summary and story from the journey's own places and the member's notes, with what to check; behind `ANTHROPIC_API_KEY`, the cost mode and the monthly AI cap |
| Editorial review | Built | `/editorial` for the administrator and named editors: approve, ask for changes or decline with a note, corrections with a note, reader reports, every decision logged |
| Interactive maps | Built | explore map, location map, atlas, place maps (MapLibre, self-hosted tiles) |
| Destination pages | Built | the place reference at every level, now with the published journeys that pass through each country and city |
| Newsletter | Built | double opt-in subscription (public page and Account), issues assembled from published journeys, reviewed and sent by an editor through Resend, one-click unsubscribe |
| Admin dashboard | Built | Admin's sections plus Admin › KPIs; editors' work lives in `/editorial` |

## Requirements for what's missing

The gap is one pipeline: a member's journey becomes a draft story, an editor approves it, and it is published on the
journey's destinations, the homepage and the newsletter. Nothing is published without the member's yes and an
editor's approval. The AI draft is optional; corrections loop back through an editor.

**Journeys and destinations (publishing)**

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| J1 | Publish a journey | A member picks one of their trips, chooses what it shows (route, places, photos, dates at day or month precision) and asks for it to be published; it stays private until approved. |
| J2 | Privacy holds when public | Places inside privacy zones, homes, companions' names and exact times are never published; a preview shows exactly the public page before submission. |
| J3 | Unpublish | The member can unpublish at any time; the page answers 410 within minutes and leaves sitemaps and snapshots on the next build. |
| J4 | Destination pages show journeys | Each place reference page lists approved journeys and stories that pass through it. |

**AI story suggestions**

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| A1 | Draft from a journey | "Suggest a story" drafts a title, a short summary and day-by-day text from the journey's places, dates, the member's own notes and the open place facts. |
| A2 | Sources only | The draft cites the facts it used; it adds no fact without a source, and marks what the member must check. |
| A3 | Private inputs stay private | The model never sees companions, private places, raw GPS points or other members' data. |
| A4 | Cost gated | Runs only with `ANTHROPIC_API_KEY` set, the cost mode allowing paid extras, and the monthly AI cap reserved first. |
| A5 | Never auto-published | A draft is a suggestion: the member edits and submits it; nothing goes public without editorial review. |

**Editorial review**

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| E1 | Review queue | Admin gets a queue of submitted journeys and stories with the public preview, sources and the AI draft beside the member's final text. |
| E2 | Decisions | Approve and publish, request changes (with a note), or decline; every decision is logged with who and when. |
| E3 | Corrections | Anyone can report an error on a published page; an editor fixes it and the page shows "Corrected on <date>". |
| E4 | Roles | Editors are members the administrator names; only they see the queue. |

**Random travel day**

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| D1 | For members | "Surprise me" on `/day` opens a random day from the member's own history. |
| D2 | For readers | The public homepage offers a random day from published journeys only, never from private history. |

**Newsletter**

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| N1 | Opt-in subscription | Anyone can subscribe and confirm by link (double opt-in); members subscribe from Account. |
| N2 | Issues from published work | An issue is assembled from approved stories, journeys and destinations, reviewed by an editor, and sent through Resend. |
| N3 | Unsubscribe | One-click unsubscribe in every issue, honoured at once; the list is never shared. |
| N4 | Policy first | The privacy policy and account guide are updated before the first issue. |

**Photo library**

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| L1 | Library view | One view of all of a member's photos (Foursquare, archived, Immich, PhotoPrism) by date and place. |
| L2 | Classification | Each photo gets a place, a date and a kind; people are never identified. |
| L3 | Provenance | Each photo records where it came from and who owns it; only photos with known provenance can be published. |

## KPIs

All 21 KPIs are worked out in Admin › KPIs, each with its value, a line on how it was counted and its source. Historical
source quality is only partly measured. Targets wait for a month of baseline data, except public privacy incidents,
which must stay at 0.

| Group | KPI | Definition | Source | Measurable |
| --- | --- | --- | --- | --- |
| Archive | Imported media classified | share of imported photos with a place, a date and a kind | photo library (L2) | Yes |
| Archive | Location verification rate | share of check-ins at a place with a provider id | `venues` ids | Yes |
| Archive | Duplicate detection accuracy | share of duplicates merged correctly, in a sampled audit | Admin › KPIs audit of the administrator's own photos | Yes, once audited |
| Archive | Journey reconstruction accuracy | share of inferred trips kept without merging, splitting or hiding; plus a sampled audit | trip edits; Admin › KPIs audit | Yes |
| Archive | Archive completeness | check-ins synced against Foursquare's own count | sync totals | Yes |
| Editorial | Published journeys | approved journeys live on the site | publications | Yes |
| Editorial | Published destinations | countries and cities with at least one approved journey | publications | Yes |
| Editorial | Stories generated and approved | AI drafts created, and how many of those journeys were published | review log | Yes |
| Editorial | Editorial correction rate | corrections per published item | review log | Yes |
| Editorial | Time to produce a travel story | median time from starting a journey to published | publications | Yes |
| Audience | Returning readers | share of visitor visits from browsers seen in the last 30 days | reader counts | Yes |
| Audience | Travel story completion | share of journey views read to the end | reader counts | Yes |
| Audience | Map interactions | map opens, moves and pin clicks per page view | reader counts | Yes |
| Audience | Newsletter subscriptions | confirmed subscribers | newsletter | Yes |
| Audience | Destination discovery | place pages reached from another page on the site | page-to-page step counts | Yes |
| Audience | Referral traffic | visits from other sites, by referring domain | reader counts | Yes |
| Quality | Geographic accuracy | share of sampled places in the country of their nearest reference city | place reference | Yes |
| Quality | Historical source quality | share of published facts with a cited source | place facts' sources; story citations | Partly: stories don't cite sources yet |
| Quality | Media provenance coverage | share of photos with known source and owner | photo library (L3) | Yes |
| Quality | User corrections | place corrections per active member, and reports on published pages | `venue_edits`, reader reports | Yes |
| Quality | Public privacy incidents | anything shown beyond its audience or inside a privacy zone | incident log in Admin › KPIs | Yes |

## Measurement plan (as built)

No third-party analytics, nothing per person, Do Not Track and Global Privacy Control honoured.

1. **The review log** (`publication_events`) feeds the editorial KPIs.
2. **Reader events** on public pages (journey read to the end, map opened, moved or a pin clicked, referring domain),
   counted per day in `ui_daily` with no identifiers, through `POST /api/v1/public/event`.
3. **Returning readers:** a visitor's browser keeps the date of its last visit in local storage for 30 days and sends only
   "returning" or "new", once per visit. Signed-in members aren't counted. The privacy policy and account guide say so.
4. **Audits:** Admin › KPIs offers samples of the administrator's own merged duplicates and found trips to mark right or
   wrong; the last 90 days of answers count.
5. **The incident log** is in Admin › KPIs.
6. Archive and quality figures are read member by member under each member's own row security; only totals leave. The
   report is kept for an hour, and "Work out again" refreshes it.

## Risks and open questions

| Risk | Mitigation |
| --- | --- |
| A published journey reveals a home, a companion or a live location | publish only what the member ticks, at day or month precision; privacy zones and companions stripped; editor checks the preview |
| AI drafts state things that aren't true | drafts cite their sources and always pass editorial review |
| AI and email costs grow with readers | AI behind the existing monthly cap and cost modes; newsletter sends counted against the email plan |
| The newsletter contradicts the privacy policy | update the policy and account guide first; double opt-in; one-click unsubscribe |
| Foursquare's terms limit publishing their data | publish the member's own words, photos and our open place facts; link to Foursquare rather than copying venue data |
| Reader analytics drift toward tracking | aggregate counts only, no identifiers, the returning-reader measure kept in the browser |

- [x] Who are the editors at launch? The administrator, plus members the administrator names.
- [ ] Does a published journey need the consent of people who appear in its photos?
- [x] Which provider sends the newsletter? Resend, one message per subscriber with List-Unsubscribe headers.
- [ ] Is the public site switch turned on for the MVP launch, and when?
- [ ] Should stories be per journey only, or also per destination?
- [ ] Targets for each KPI after the first month of data.

## Parked ideas

Ideas kept for later. None is built, promised or mentioned on the public site.

| Idea | What it would be | Before it can go ahead |
| --- | --- | --- |
| Bring your own AI | A member links their own AI provider (OpenAI, Anthropic or Google) so AI features run on their account instead of ours: off by default, never marketed | Check each provider's terms. Consumer subscriptions (ChatGPT, Claude.ai, Gemini apps) generally can't be used by a third-party service; a member's own API key might be allowed. Build only where the terms clearly allow it, and last, after everything else on the roadmap |
