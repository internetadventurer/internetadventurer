<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Check-ins, places, circles and privacy

19 Nov 2026 · Status: built and live. The working copy, with the architecture diagram and comments, is the
[Claude Doc](https://claude.ai/artifact/YAZvSm5HCD4i7VAY1pndcA); the design behind it is
[the frontend spec](../specs/frontend-social.md).

## Summary

Members check in, add and correct places, and choose who sees each thing through one audience model, with one page
that shows everything they share. It shipped on 19 Nov 2026 at internetadventurer.com; this PRD records what it must
do, how we know it works, and what is still open.

**Problem.** Check-ins, circles, federation and privacy grew up as separate cards on `/circles` and `/account`. Each
had its own copy of "who sees it", so a member could not answer "who can see what of mine?" in one place. Adding a
place meant naming it where you stood, with no way to start from Foursquare, OpenStreetMap or Google, and no way to
correct a synced place.

**Context.** Internet Adventurer is a free, open-data travel archive built on each member's Foursquare and Swarm
history. Check-ins made here become ordinary check-ins in the member's own history, so the atlas, trips and stats
count them. In the product MVP this work supports *Travel archive import*, *Geographic metadata*, *Interactive maps*
and *Destination pages*; see the [product PRD](product.md) for the full list.

## Goals, non-goals and principles

**Goals**

1. A member checks in from any page in three steps: place, note, who sees it.
2. Any place can be found near you, searched further on request, or added and corrected inline.
3. Every circle has its own page showing exactly what it sees, before anything is shared.
4. One privacy center answers "who can see what of mine?" and revokes any shared link.
5. Federation works end to end but stays invisible until the member turns it on.

**Non-goals**

- Live location, background check-ins or a native app (later, with the apps).
- Sending corrections to Foursquare or OpenStreetMap on the member's behalf; we only link out.
- Storing Google place details beyond the place id.
- Replies, likes or account moves over ActivityPub.
- A public feed of check-ins outside federation.

**Principles**

- **Private by default, previewed before shared.** Nothing goes to anyone until the member picks an audience, and
  every audience control says in words who that is.
- **One audience model.** Check-ins, circles, followers and links use one vocabulary and one picker.
- **One home per setting.** Each setting is edited in one place; other pages summarise and link to it.
- **Federation is invisible until on.** With it off, no federated control or word appears anywhere except the
  privacy center's switch.
- **A contacts app for places.** A provider fills the card in; from then on the card is the member's to correct, and
  corrections survive every sync.

## Users and user stories

| User | Who | Main need |
| --- | --- | --- |
| Traveller | a long-time Foursquare/Swarm user checking in from the web | log where they are in seconds, with the right people seeing it |
| Circle keeper | someone with friends, family or a crew connected | control exactly how much each group sees |
| Fediverse member | a member with a public name who uses Mastodon | share with followers elsewhere, on their terms |

- As a traveller, I tap Check in on any page and see my own places nearest first, so I can pick one in one tap.
- As a traveller, I search by name and, if it isn't there, search OpenStreetMap or (when allowed) Foursquare or
  Google, then use the result or edit it first.
- As a traveller, I add a new place with a pin, an address filled from the map, a category and a website.
- As a traveller, I correct a place from my Foursquare history and keep the correction after every sync, or go back
  to the original.
- As a traveller, I choose who sees a check-in and can make that my default for next time.
- As a circle keeper, I open a circle, change what it sees and watch a preview of exactly what they get.
- As a circle keeper, I rename and reorder circles, add or remove people, and invite someone straight into one.
- As any member, I open one page that lists who sees what and revoke a shared link there.
- As a fediverse member, I turn on federation, approve followers, put them in circles, and share a check-in publicly
  or with one circle.

## Check-in flow

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| C1 | Global entry point | A Check in button shows in the desktop sidebar and the mobile header when signed in, and nowhere when signed out. |
| C2 | Three steps, one at a time | Steps are Place, Note, Who sees it; only the current one is visible; the step list marks it `aria-current="step"`; its heading takes focus on arrival. |
| C3 | Location on request | Location is asked only when "Places near me" is pressed; a refusal shows a line saying to search by name instead. |
| C4 | Place list | With a location: your places within about 2 km, nearest first, with visit counts; then Foursquare open places within 300 m; then notable places within about 3 km. |
| C5 | Filter as you type | Typing filters all three lists locally after 250 ms; a result count is announced once typing settles (about 700 ms), not per keystroke. |
| C6 | Note | Optional, at most 280 characters; Enter moves to the next step. |
| C7 | Audience | Starts from the remembered audience, else just you; circles in the member's order; Public only with federation on; a summary line says who in words. |
| C8 | Remember the audience | A "Use this for my next check-ins too" box saves it; unticking it forgets a saved one. |
| C9 | Submit | Check in submits the form natively; the button is disabled only while saving; errors show as an alert under the button. |
| C10 | Confirmation | Shows "Checked in at &lt;place&gt;, shared with &lt;audience&gt;" (or "just for you"), links to the place and to Circles, and offers Check in again. |
| C11 | Draft survives | Place, note and audience survive a reload or a detour to add a place (session storage); cleared after a successful check-in. |
| C12 | Joins your history | The check-in is an ordinary check-in (`ia_…`); a shared copy goes only to the chosen circles and, with federation on, to the matching followers. |

### Check-ins with friends (added 19 Nov 2026)

The note step also asks who you were with: people from your circles, or a plain name for someone without an account.
Each member added decides how they take it. Code: `server/features/together.ts`, `web/src/features/social/Together.tsx`.

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| W1 | Who can be added | Members you're connected with who are in one of your circles, up to 10 a check-in, plus plain names; anyone else is refused (403). |
| W2 | Ask first by default | A member added is asked in their privacy center; until they say yes nothing joins their history and nobody sees their name. |
| W3 | Their settings | Overall: ask me first, add me automatically, or don't let anyone add me. Each of their circles can override it; when the author sits in several, "don't" wins, then "automatically", then "ask". "Don't" hides them from the picker and refuses the check-in (409). |
| W4 | Approved | The check-in is copied into their history (`ia_w…`) with the author as company; the author's audience sees their name on it; Friends stats count it both ways. |
| W5 | Decline and remove | Declining changes nothing; the author sees "not added", never "declined". "Remove me" deletes their copy and takes their name off; deleting the copy does the same. The author can take anyone off; the member's copy stays theirs. |
| W6 | Settings live | Privacy center (overall and every circle) and each circle's page (that circle's override). |

## Places

| Started from | Cost | Searched when | Kept | Id kept |
| --- | --- | --- | --- | --- |
| Your places / notable places | free | as you type | everything (ours) | ours |
| Foursquare open places | free | as you type, near you | every field (Apache 2.0) | Foursquare id, so a later Foursquare check-in joins it |
| OpenStreetMap (Nominatim) | free | only when pressed; ≤ 10 a minute per member, ≤ 1 a second per server, cached 10 minutes | every field, credited (ODbL) | `osm:n…` / `w…` / `r…` |
| Foursquare Places API | $15 per 1,000 | only when pressed and Admin allows paid place search | every field | Foursquare id; one search per name and ~1 km area, shared by everyone |
| Google Places | $0.032 per search | only when pressed and Admin allows paid Google calls | the name the member confirms + their own pin | Google's place id only |

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| P1 | Search further | With two or more letters typed, buttons for OpenStreetMap, Foursquare and Google; a blocked provider says why ("paid calls are off", "place search is off", "no Google Places API key", the monthly cap). |
| P2 | Use or edit a result | Any result can be checked in at directly (it becomes one of your places first) or opened in the editor; Google results always open the editor. |
| P3 | Add a new place | "Add a new place" opens the editor with the typed name, your location and the nearest city filled in. |
| P4 | Editor fields | Name (required, ≤ 120), category with suggestions from the open category tree, a map with one draggable pin plus latitude and longitude fields, address (textarea), city, postcode, country code, website. |
| P5 | Validation | Checked when a field is left and on save; each problem beside its field; the first problem takes focus; leaving a field for Save skips the blur check. Messages: "Give the place a name.", "Put the place on the map…", "The country is a two-letter code, like US or FR.", "The website isn't a web address." |
| P6 | Address from the pin | "Fill in the address from the pin" asks OpenStreetMap once (≤ 20 a minute per member) and credits it; not offered for Google-started places. |
| P7 | No personal autofill | Every editor field has autofill off, so the browser never offers the member's own address for a venue. |
| P8 | Your place page | `/my-places/<id>` shows the details, what you changed beside the original, visits (count, first, last), links to Foursquare, Google Maps and OpenStreetMap, and an inline editor. |
| P9 | Corrections survive sync | A correction to a synced Foursquare place stays after a full re-sync; "Go back to the original" removes all corrections. |
| P10 | Suggest upstream | "Suggest this fix on OpenStreetMap / Foursquare" (or "Add it to OpenStreetMap") opens the provider; we send nothing. |
| P11 | Delete | Only for a place you added and never checked in at; otherwise refused with "You've checked in there: remove those check-ins first." |

## Circles

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| R1 | Circles list | `/circles` shows each circle as a card (name, what it sees, members) that opens its page, plus requests, the feed shared with you, your people, find people and invite links; Check in and Privacy center buttons at the top. |
| R2 | Circle page | `/circles/<id>` for the owner only; another member or an unknown id gets 404. |
| R3 | What it sees | Precision (nothing, countries, cities, exact places) plus lists, trips and latest check-in; each change confirms ("Family now sees: cities."). |
| R4 | Live preview | "What &lt;circle&gt; sees" shows counts and up to five examples per kind, computed by the server exactly as the viewer gets it; places inside privacy zones never appear. |
| R5 | Rename and order | Rename in place (≤ 40 characters); move up or down; the order is used everywhere, the audience picker included; reordering must list every circle once. |
| R6 | Members | List members with remove; add any connection not yet in it; pending invitations with cancel. |
| R7 | Invite into a circle | Invite by public name or make a one-use link; the person joins this circle only if they say yes; a link is shown once and only its hash is kept. |
| R8 | Its check-ins | The ten most recent check-ins shared with this circle. |
| R9 | Delete | Custom circles only, asked twice inline; people stay connected. |
| R10 | Widest grant | Someone in several circles sees the widest grant among them (stated on the page). |

## Federation and the privacy center

| ID | Requirement | Acceptance criteria |
| --- | --- | --- |
| F1 | One gate | Nothing federated renders anywhere while the member's federation is off; circle pages return `remote: null`. |
| F2 | Turn on | Only with a public name, which becomes `@name@internetadventurer.com`; turning off makes the actor, WebFinger and inbox answer 404. |
| F3 | Followers | Follow requests wait for approve or decline; approved followers can be placed in circles from the privacy center or a circle's page. |
| F4 | Delivery | A public check-in goes to all approved followers; a circle check-in only to the approved followers in that circle, addressed to them alone. |
| F5 | Audience | Public appears in the picker only with federation on, described as "all your followers and your public profile". |
| V1 | Public profile | Says whether the public page is on, what it shows (totals only) and whether level and badges show; links to Account. |
| V2 | Circles table | One row per circle: what it sees, extras (lists, trips, latest check-in), people, plus followers when federation is on; each links to its page. |
| V3 | Default audience | Shows who new check-ins go to and whether it is remembered, with Forget it. |
| V4 | Privacy zones and devices | Counts zones (exact places inside never shown) and recording devices (trail never shown); links to Account. |
| V5 | Links you've shared | Open invite links, trip journal links, plan links and safety alerts, each revocable after an inline "Revoke it?"; no token is ever returned by the API. |
| V6 | Apps that can write | Whether Foursquare writes are on, linking to Account. |
| V7 | One call | `GET /api/v1/privacy` returns the whole summary from the member's own rows. |

## Architecture, API and data

Five pages (Check in, My place, Circles, Circle page, Privacy center) share two feature modules (`social`, `places`);
the server owns every grant, preview and provider rule, so the interface never computes who sees what. Details:
[frontend spec](../specs/frontend-social.md).

| Endpoint (`/api/v1`) | Purpose |
| --- | --- |
| `GET checkin/places?lat&lng&q` | your places, open places and notable places, nearest first |
| `GET checkin/places/osm`, `checkin/places/reverse` | OpenStreetMap search and address at a point (rate-limited, cached) |
| `GET checkin/places/paid?provider=foursquare\|google` | paid search behind Admin's gates; returns `blocked` with a reason |
| `GET checkin/places/open/:id` | one Foursquare open place, every field |
| `POST checkin` | check in at `venue_id` or `place_id`, with note, circles, public |
| `GET/PUT checkin/audience` | the remembered audience; `{forget:true}` clears it |
| `POST my-places`, `GET/PATCH/DELETE my-places/:id`, `DELETE my-places/:id/edits` | add, read, correct, delete, reset a place |
| `GET my-places/categories` | the open category tree, or your own categories as a fallback |
| `GET circles/:id`, `PUT circles/order` | one circle's page (members, addable, remote, preview, links, check-ins); the order |
| `GET privacy` | the privacy center summary |

- `venues` (per member, key `user_id, id`) gains corrections from `venue_edits` (same key, one nullable column per
  editable field); the sync's upsert prefers the member's correction. Row-level security is forced on `venue_edits`,
  and it is in the account export.
- Place ids: Foursquare ids as is; `osm:<n|w|r><id>`; `ia:<random>` for new places; Google keeps only its id beside
  an `ia:` place.
- The remembered audience is one key-value row per member (`checkin_audience`).

## Non-functional requirements

| Area | Requirement |
| --- | --- |
| Privacy | Just you by default everywhere; exact places never shown inside privacy zones; shared links listed without tokens; nobody sees which circles they are in. |
| Provider terms | Google: store only the place id. OpenStreetMap: credit ODbL, search only on an explicit action, ≤ 1 request a second, a real User-Agent. Foursquare open places: Apache 2.0 credit. |
| Paid calls | Off by default; each needs Admin's master switch, the feature's switch, the cost mode and a monthly dollar cap reserved before the call; one paid Foursquare search per name and ~1 km area, shared by everyone. |
| Accessibility | Visible labels; errors beside their field with `aria-invalid` and `aria-describedby`, the first one focused; one debounced polite status for results; step headings focused; two-step inline confirms, no browser dialogs; searches in `<search>` with autocorrect and spellcheck off. |
| Performance | Local place search answers as you type (250 ms debounce); MapLibre (about 300 kB gzipped) loads only when a map is on screen; each page is its own lazy chunk. |
| Security | Row-level security forced on `venue_edits`; every circle, link and follower call checks the caller owns it; per-member rate limits on OpenStreetMap (10 a minute), reverse geocoding (20) and paid search (6). |
| Cost | No new environment keys; Nominatim free; paid lookups capped monthly in Admin. |

## Success metrics, rollout and testing

This work moves six of the product KPIs directly; zero public privacy incidents is the one hard target, and the rest
need baselines before targets are set.

| Product KPI (group) | What this work measures | Source | Target |
| --- | --- | --- | --- |
| Public privacy incidents (Quality) | anything shown beyond its audience or a privacy zone | incident log, support | 0 |
| User corrections (Quality) | places corrected per active member; share of corrections reset | `venue_edits` | baseline first |
| Geographic accuracy (Quality) | share of new places with a pin set by the member or a provider, not a guess | `venues` + source | baseline first |
| Location verification rate (Archive) | share of new check-ins at a place with a provider id (Foursquare, OSM) | `venues` ids | baseline first |
| Duplicate detection accuracy (Archive) | repeat adds of the same OSM or Foursquare place that resolve to the existing one | `my-places` responses (`existing:true`) | baseline first |
| Map interactions (Audience) | pins dragged and maps opened in the editor | page beacon | baseline first |

Feature measures: check-ins started vs completed, share using Search further and which provider, paid search spend
against its cap, circle pages opened, and privacy center visits after a setting change.

**Rollout.** Shipped to production on 19 Nov 2026 for all approved members, with paid search and federation off by
default. No new environment keys; the `venue_edits` migration ran in the deploy build.

**Testing.** `tests/checkin-places.test.ts` and `tests/privacy-center.test.ts` cover finding, provider gates, adding,
correcting and resetting places, the remembered audience, circle pages, ordering, remote members and the privacy
summary. The Playwright circles journey covers narrowing a circle and watching the preview, checking in from the
header at a new place (with a validation error caught and focused), the other member's feed, correcting the place,
and turning federation on.

## Risks and open questions

| Risk | Mitigation |
| --- | --- |
| A new surface shows a place inside a privacy zone | every preview and feed comes from the server's one grant function, which filters zones; tested |
| Google or Nominatim terms change | provider rules live in one server module (`myplaces.ts`); Google keeps ids only; OSM is on-demand and credited |
| Paid search spend runs away | off by default, monthly cap reserved before each call, one search per name and area shared by everyone |
| Corrections confuse members when Foursquare changes the original | the original shows beside each change, with a one-click reset |
| Federation leaks a circle check-in | circle posts go only to approved followers in that circle, never public or "all followers"; tested against a second Fedify server |

- [ ] Targets for the five "baseline first" KPIs once a month of data exists.
- [ ] Should places added from OpenStreetMap or by members also offer "Go back to the original" (today only synced
  Foursquare places do)?
- [ ] Keep `/privacy-center`, or move the policy and use `/privacy` for the center?
- [ ] Should the check-in page also offer a recent or frequent places list before location is shared?
- [ ] Is a public, non-federated check-in feed ever wanted, or does Public stay federation-only?
