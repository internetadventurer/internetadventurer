# Check-ins, circles, federation and privacy: the frontend

**Promise:** *You always know who will see something before you share it, and you can change it in one place.*
**For:** members checking in from the web, people managing their circles, and anyone who turns on federation.
**Why it matters:** these features grew up as cards on `/circles` and `/account`, each with its own copy of the same
ideas (pills, two-step buttons, "who sees it"). This spec gives them one model, one set of components and one home
per setting.
**Success:** check-ins started from the header and finished; places added or corrected; circles opened and tuned;
the privacy center visited after a setting changed.

Status: **Built** (web). Server pieces: [Circles](circles.md) and [Places](places.md); code map in
[Architecture › Circles](../architecture.md#14b-circles).

## 1. Principles

- **Private by default, previewed before shared.** Nothing a member makes goes to anyone until they pick an audience,
  and every audience control shows, in words, who that is ("Close friends and Family: 6 people") and what they see.
- **One audience model.** Check-ins, circles, followers and links all speak the same vocabulary (section 2). One
  `AudiencePicker` and one `WhatTheySee` preview are used everywhere an audience is chosen or explained.
- **One home per setting, many doors.** Each setting is edited in exactly one place; other pages show a summary and
  link there. The privacy center (`/privacy-center`) is the map of all of them.
- **Federation is invisible until it's on.** With it off, no federated control, word or request appears anywhere;
  the only trace is "On other servers: off" in the privacy center. With it on, remote followers are people like any
  other: they sit in circles and appear in the same lists, marked with their server.
- **Like a contacts app for places.** A place can be started from another provider; the provider fills the card in,
  and from then on the card is the member's to correct. Corrections are private and survive every sync.

## 2. The audience model

Who can see something is always one of these, from narrowest to widest:

| Audience | Who | Where it's set |
|---|---|---|
| Just you | nobody else | the default everywhere |
| Circles | members you connected with, plus remote followers you placed there | per check-in; each circle's own page |
| Link holders | anyone with an unlisted link you made (invites, trip journals, plans, safety alerts) | where the link was made; listed and revocable in `/privacy-center` |
| Public | your public profile, leaderboards, and with federation on, every approved follower | Account › Privacy; federation in `/privacy-center` |

How much a circle sees is its **precision** (nothing, countries, cities, exact places) plus three switches (lists,
trips, latest check-in). Someone in several circles sees the widest grant among them. Exact places never include
anything inside a privacy zone. The frontend never computes a grant: it shows what the server returns
(`/api/v1/circles/:id` → `preview`), so the preview is exactly what the viewer gets.

In code (`web/src/features/social/audience.ts`):

```ts
type Audience = { circles: string[]; public: boolean };   // [] and false: just you
describe(a, circles, fedOn) // "Just you" | "Close friends" | "Close friends and Family" | "Public: all your followers"
```

## 3. Modules

```
web/src/features/
  social/
    api.ts            query keys (qk.*), typed fetchers, act() mutation helper with the invalidation map
    audience.ts       the Audience type, describe(), sameAudience()
    people.tsx        Avatar, PersonName (local or @remote), Sure (ask-twice button), Pill
    AudiencePicker.tsx  circles in your order, Public only with federation on, "remember for next time"
    WhatTheySee.tsx     one circle's view: counts and examples, at its precision
    federation.ts     useFederation(): { enabled, address } (one cached query, ["federation"])
  places/
    api.ts            find, osm, reverse, paid, create, get, edit, reset, remove, categories
    PlaceFinder.tsx   places near you first, inline search, "search further" providers, "add a new place"
    PlaceEditor.tsx   the inline editor: name, category, address, city, postcode, country, website, pin
    PinMap.tsx        MapLibre map with one draggable pin; tap to move it; fills the address from the pin
web/src/routes/
  CheckIn.tsx         /check-in
  MyPlace.tsx         /my-places/$id
  Circles.tsx         /circles          (list, people, find people, invite links)
  Circle.tsx          /circles/$id
  PrivacyCenter.tsx   /privacy-center
```

Rules the modules follow:
- **Server state lives in TanStack Query**, keyed by `qk` (`qk.circles`, `qk.circle(id)`, `qk.audience`,
  `qk.place(id)`, `qk.privacy`, `qk.federation`, `qk.feed`). Mutations go through `act()`, which invalidates by one
  table (`INVALIDATES`), so a circle change refreshes the circles list, that circle's page and the privacy center
  together.
- **Searches are fetched into signals**, not queries: a disabled Solid query suspends whatever reads it, and a search
  starts disabled. A sequence number drops answers that arrive out of order.
- **UI state is local signals.** The check-in draft (place, note, audience) is kept in `sessionStorage` so a reload or
  a detour to add a place doesn't lose it; it's cleared on success.
- **Pages are lazy** (`page(() => import(...))`); MapLibre loads only when a map is on screen.

## 4. Routes

| Route | What | Data |
|---|---|---|
| `/check-in` | the three-step check-in | `checkin/places*`, `checkin/audience`, `POST checkin` |
| `/my-places/$id` | one of your places: details, edit, visits, links out, suggest a fix, reset, delete | `my-places/:id` |
| `/circles` | your circles (each links to its page), people, find people, invite links, feed | `circles`, `circles/feed` |
| `/circles/$id` | one circle: rename, order, what they see with a live preview, members, add people, invite into it, links, its check-ins, delete | `circles/:id` |
| `/privacy-center` | the privacy center | `privacy`, `federation`, `privacy-zones` |

A **Check in** button sits in the sidebar (under search) and the mobile header, on every page, for signed-in members.

## 5. Check-in

```mermaid
stateDiagram-v2
  direction LR
  [*] --> Place
  Place --> Note: pick a place
  Place --> NewPlace: "add a new place" / start from a result
  NewPlace --> Note: saved (becomes yours)
  Note --> Audience
  Audience --> Done: Check in
  Done --> [*]
  Note --> Place: back
  Audience --> Note: back
```

- **Step 1, place.** On arrival it asks for the location once (a button, not on load). The list is *your places
  nearest first* (with your visit count), then *Foursquare open places* around you, then *notable places* from the
  reference. Typing filters all three locally, as you type. Below the list, **Search further** runs only when pressed:
  OpenStreetMap (free, rate-limited), and Foursquare or Google when Admin allows paid searches (otherwise the button
  says why). Any result can be checked in at directly, or **edited first** in the inline editor.
- **Step 2, note.** Optional, up to 280 characters.
- **Step 3, who sees it.** The `AudiencePicker`, starting from the remembered audience (or just you), with a summary
  line and a "remember for next time" switch. Check in submits the form natively, so Enter works with IMEs.
- **Done.** A status line ("Checked in at Corner Café, shared with Close friends"), a link to the place, and
  **Check in again**.

Each step is its own section (a `<form>` where it has a button that moves on), with its heading focused on arrival; inactive steps are `hidden`; the step list marks the
current one with `aria-current="step"`.

## 6. Places

What each provider may leave behind (the provider's terms decide):

| Started from | Kept | Id kept |
|---|---|---|
| Your places / notable places | everything (ours) | ours |
| Foursquare open places | every field (Apache 2.0) | Foursquare id, so a later Foursquare check-in joins it |
| Foursquare Places API (paid) | every field | Foursquare id |
| OpenStreetMap | every field, credited (ODbL) | `osm:n…`/`w…`/`r…` |
| Google (paid) | the name you confirm, your pin | Google's place id only; address and location are not taken |

- **The editor** validates on blur and on submit, shows each problem beside its field, focuses the first one, and
  never disables Save to block validation (only while saving). Leaving a field for Save doesn't check it on blur (the
  message appearing would move Save from under the pointer); Save checks everything. The address is a `<textarea>`;
  autofill is off on every field, because the browser would offer the member's own home address for a place. The
  postcode is optional; the category is a text field with suggestions from the open category tree. After the pin
  is placed, **Fill in the address from the pin** asks OpenStreetMap once (not for places started from Google).
- **`/my-places/$id`** shows the place, what you changed (with the original beside it), your visits, links to
  Foursquare, Google and OpenStreetMap, **Suggest this fix** (opens OSM's editor or Foursquare's flag page), **Go back
  to the original**, and **Delete** for places you added and never checked in at.

## 7. Circles

- **`/circles`** lists your circles as cards (name, precision, how many people) that open their page, plus requests,
  your people (with circle pills), find people, invite links and the feed. Check-in moved to `/check-in`.
- **`/circles/$id`**: rename in place; move up or down (the order is used everywhere, the audience picker included);
  precision pills and the three switches with **What they see** updating after each change; members (with remove),
  people you could add, pending invitations, **Invite someone into this circle** by name or link; its recent
  check-ins; delete (custom circles only, asked twice). With federation on, approved remote followers appear among
  the members and can be added from the same list.

## 8. Federation (behind the member's switch)

`useFederation()` is the only gate. With `enabled` false nothing below renders and nothing federated is fetched
beyond the status.

- **Turning it on** lives in `/privacy-center › On other servers`, with the address it creates and what will leave.
- **Followers** wait for a yes there; once approved they're placed in circles like anyone else (also from a circle's
  page).
- **Audience:** **Public** appears in the picker, described as "all your followers and your public profile".
- **Following out** by address, also there; their posts appear in the circles feed marked with their server.

## 9. The privacy center (`/privacy-center`)

One page that answers "who can see what of mine?", each section linking to where it's changed:

1. **Your public profile**: on or off, level and badges, leaderboards (Account).
2. **Your circles**: one row each: what it sees, how many people (and followers), latest-check-in on or off (its page).
3. **New check-ins go to**: the remembered audience, with forget.
4. **Privacy zones**: how many, and that exact places inside them are never shown (Account › Devices).
5. **On other servers**: off, or the address, followers waiting, followers and following, with turn on/off.
6. **Links you've shared**: open invite links, trip journal links, plan links and safety alerts, each revocable here.
7. **Apps that can write**: Foursquare writes on or off (Account).

Server: `GET /api/v1/privacy` returns the summary in one call (no secrets, only the member's own rows); revoking uses
the existing endpoints.

## 10. Tests

- **Vitest** (`tests/checkin-places.test.ts`, `tests/privacy-center.test.ts`): finding, providers and their gates,
  adding, correcting and resetting places, the remembered audience, a circle's page, ordering, remote members, the
  privacy summary.
- **Playwright** (`e2e/journeys.spec.ts`): open a circle's page, narrow it and watch the preview and the other person's
  view change; check in from the header at a new place (a bad website is caught and focused first) shared with that
  circle, and see it in their feed; correct the place; turn federation on from the privacy center.
