# PRD: Internet Adventurer MVP and KPIs

19 Nov 2026. The working copy, with the publishing diagram, status dropdowns and comments, is the
[Claude Doc](https://claude.ai/artifact/6TqXvdqLwDLexz5ssnphuy). Check-ins, places, circles and privacy have their own
PRD: [checkins-circles-privacy.md](checkins-circles-privacy.md).

## Summary

Of the 13 MVP items, 6 are built, 4 are partly built and 3 are not started. All three missing items are about
publishing: AI story suggestions, editorial review and the newsletter. The archive side is largely in place; the
readers' side is not.

Internet Adventurer today is a private-first archive: members import their Foursquare and Swarm history (plus GPS
files, Strava and photo libraries) and get a map, a timeline, trips, stats and games. The MVP and KPI notes describe
the next step, a travel publication built on that archive. Journeys and destinations get published, stories are
drafted with AI and approved by an editor, and readers return through maps and a newsletter.

## MVP scope and status

| MVP item | Status | What exists | What's missing |
| --- | --- | --- | --- |
| Public homepage | Built | prerendered public home, community, features and use-case pages served from the CDN | an editorial front page (latest journeys, stories, destinations); the public site switch is currently off |
| Random travel day | Partly built | "On this day" (`/day`) replays any date of a member's life, city by city, with playback | a random pick, and a public version built from published journeys |
| Travel archive import | Built | Foursquare/Swarm sync with push, GPS file imports, Strava, Immich and PhotoPrism | — |
| Photo library | Partly built | Foursquare photos on check-ins and journals, a nightly media archive, linked Immich and PhotoPrism libraries | a library view, classification, provenance per photo |
| Geographic metadata | Built | countries, regions and cities per place; open place facts (OSM, Overture, Foursquare open places); the place reference | — |
| Travel timeline | Built | `/timeline`, `/day`, `/time-machine` | — |
| Journey creation | Partly built | trips inferred from check-ins (rename, merge, split, hide), trip journals shareable by unlisted link, the planner | publishing a journey publicly, with editing beyond the inferred trip |
| AI story suggestions | Not started | only an AI first draft of a planner agenda, behind `ANTHROPIC_API_KEY` and a monthly cap | story drafting from a journey |
| Editorial review | Not started | versioned content overrides in Admin › Content | a review queue: draft, review, approve, publish, correct |
| Interactive maps | Built | explore map, location map, atlas, place maps (MapLibre, self-hosted tiles) | — |
| Destination pages | Partly built | the place reference at every level (country to street) with sourced facts and rankings | editorial content and published journeys on each destination |
| Newsletter | Not started | transactional email only (Resend); the privacy policy says "No newsletters or marketing" | subscriptions, consent, issues, unsubscribe; a policy change |
| Admin dashboard | Built | Admin: overview, members, analytics, data, costs, security, backups, settings | editorial and KPI views |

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

Of the 21 KPIs, 3 can be measured today, 7 partly and 11 not yet. Targets wait for a month of baseline data, except
public privacy incidents, which must stay at 0.

| Group | KPI | Definition | Source | Measurable today |
| --- | --- | --- | --- | --- |
| Archive | Imported media classified | share of imported photos with a place, a date and a kind | photo library (L2) | No |
| Archive | Location verification rate | share of check-ins at a place with a provider id or coordinates confirmed by the member | `venues` ids, `venue_edits` | Yes |
| Archive | Duplicate detection accuracy | share of duplicates merged correctly, in a sampled audit | imports, photos, points; a monthly sample | Partly |
| Archive | Journey reconstruction accuracy | share of inferred trips kept without merging, splitting or hiding | trip edits | Partly |
| Archive | Archive completeness | check-ins synced against Foursquare's own count, per member | sync totals | Yes |
| Editorial | Published journeys | approved journeys live on the site | publishing pipeline | No |
| Editorial | Published destinations | destination pages with at least one approved journey or story | publishing pipeline | No |
| Editorial | Stories generated and approved | AI drafts created, and the share approved | story drafts, review log | No |
| Editorial | Editorial correction rate | corrections per published item | review log | No |
| Editorial | Time to produce a travel story | median time from "Suggest a story" to published | review log | No |
| Audience | Returning readers | share of readers back within 30 days | reader analytics | No |
| Audience | Travel story completion | share of story views that reach the end | reader analytics | No |
| Audience | Map interactions | map opens, pans and pin clicks per visit | page counts today; interaction events needed | Partly |
| Audience | Newsletter subscriptions | confirmed subscribers, net of unsubscribes | newsletter | No |
| Audience | Destination discovery | visits to destination pages reached from another page on the site | page-to-page step counts | Yes |
| Audience | Referral traffic | visits from other sites, by referring domain | reader analytics | No |
| Quality | Geographic accuracy | share of places inside their stated city and country, plus location corrections | place reference boundaries, `venue_edits` | Partly |
| Quality | Historical source quality | share of published facts with a cited primary or reputable source | place facts' sources; story citations | Partly |
| Quality | Media provenance coverage | share of published photos with known source and owner | photo library (L3) | No |
| Quality | User corrections | place corrections per active member, and error reports per published page | `venue_edits`; reports (E3) | Partly |
| Quality | Public privacy incidents | anything shown beyond its audience or inside a privacy zone | an incident log (to be kept) | Partly |

## Measurement plan

No third-party analytics, nothing per person, Do Not Track and Global Privacy Control honoured.

1. **A review log** feeds every editorial KPI.
2. **Reader events** on public pages only (story read to the end, map opened, panned or a pin clicked, referring
   domain), counted per day and page with no identifiers.
3. **Returning readers** from a per-browser random value kept in local storage for 30 days, sent only as "seen
   before: yes/no"; needs a privacy policy line first.
4. **Audits** of merged duplicates and inferred trips each month (sample size to agree).
5. **An incident log** in Admin › Security for public privacy incidents.

Admin gets one KPI view with the 21 KPIs, each with its last value, trend and source.

## Risks and open questions

| Risk | Mitigation |
| --- | --- |
| A published journey reveals a home, a companion or a live location | publish only what the member ticks, at day or month precision; privacy zones and companions stripped; editor checks the preview |
| AI drafts state things that aren't true | drafts cite their sources and always pass editorial review |
| AI and email costs grow with readers | AI behind the existing monthly cap and cost modes; newsletter sends counted against the email plan |
| The newsletter contradicts the privacy policy | update the policy and account guide first; double opt-in; one-click unsubscribe |
| Foursquare's terms limit publishing their data | publish the member's own words, photos and our open place facts; link to Foursquare rather than copying venue data |
| Reader analytics drift toward tracking | aggregate counts only, no identifiers, the returning-reader measure kept in the browser |

- [ ] Who are the editors at launch: the administrator only, or named members?
- [ ] Does a published journey need the consent of people who appear in its photos?
- [ ] Which provider sends the newsletter: Resend broadcasts, or a separate list tool?
- [ ] Is the public site switch turned on for the MVP launch, and when?
- [ ] Should stories be per journey only, or also per destination?
- [ ] Targets for each KPI after the first month of data.
