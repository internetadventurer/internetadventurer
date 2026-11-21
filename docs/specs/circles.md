# Circles, sharing, safety and federation

**Promise:** *Share exactly as much as each person deserves, find each other when it matters, and never depend on one company to do it.*
**For:** friends, close friends and family; anyone heading out alone; people who run their own server.
**Why it matters:** the Foursquare friend graph was someone else's. Ours is built in, granular, and works across servers.
**Success:** circles created; group trips planned; Check Ins started and completed; follows across servers.
**Cost:** small; live location is short-lived and never stored long-term.

Status: **Next** in the coming phases · **Later** with the apps.

## Circles · Built
- **Circles:** everyone starts with Friends (cities), Close friends and Family (exact places), and can add custom ones.
- **Per circle:** history precision (none, country, city, exact place), the latest check-in (at that precision), lists
  and trips. A connection in several circles sees the widest grant among them. Exact places never include anything
  inside the member's privacy zones.
- **Connecting needs a yes.** An invitation (into one of my circles) or a request (to see yours) waits for the other
  person; a crossing invitation and request connect at once. Invite links are made by the member, shared by them, used
  once by default and kept only as a hash; we never contact anyone. Each side places the other in its own circles,
  and nobody sees which.
- **Foursquare is a suggestion, never a dependency.** While the friend graph is on, Foursquare friends who are members
  can be invited and the rest get a link the member sends. Turning the graph off stops reading friend lists; purging
  deletes them. Connections and circles stay.
- **Each circle has its own page** (`/circles/<id>`): rename, order, what it sees with a live preview, members (and
  followers from other servers, with federation on), invitations straight into it, and its check-ins.
- **The privacy center** (`/privacy-center`) shows who can see what in one place, and revokes shared links.
- **Code:** `server/features/circles.ts`, `server/features/privacy.ts`, `server/routes/circles.ts`, `/circles`,
  `/circles/<id>`, `/privacy-center`, `/users/<name>` (the profile page; `/u/<name>` and `/people/<name>` redirect there), `/invite/<token>`.
- **Still to come here:** live location from the phone for a set time, and tours.

## Our own check-ins · Built (web)
- **How:** check in from the web (**Check in**, in the sidebar and the phone header, opens `/check-in`): a place of
  yours near you or by name, Foursquare's open places around you, a notable place from the place reference, a result
  from OpenStreetMap (or Foursquare and Google when Admin allows paid searches), or a new place, edited inline first if
  you like. Your places can be corrected at `/my-places/<id>`; corrections are yours and survive every sync. The
  interface: [Check-ins, circles, federation and privacy: the frontend](frontend-social.md). It becomes an ordinary
  check-in in your own history (`ia_…`), so the atlas, trips and stats count it.
- **Who sees it:** nobody by default. Choosing circles copies it, and only it, to `shared_checkins` for exactly those
  people, who see it in "From your circles" for two months. Removing it removes both.
- **Code:** `server/features/checkin.ts`, `server/features/myplaces.ts`, `web/src/routes/CheckIn.tsx`, `web/src/features/places/`. Our own pages may ask for the browser's
  location (`Permissions-Policy: geolocation=(self)`); nothing else can.
- **Federated (built):** each check-in is sent as a `Note` with its `Place` as the location, addressed to the circles
  you chose (public ones to all followers). `Note` rather than `Arrive`, because Mastodon and most apps only show posts.

## Federation · Built
- **Opt-in per member** (Privacy center › On other servers), only with a public name, which becomes `@name@internetadventurer.com`.
  Off: the member's actor, WebFinger and inbox answer 404.
- **Followers need a yes.** Approved remote followers can be placed in circles. Public check-ins go to all followers;
  a circle check-in goes only to the approved remote followers in that circle, addressed to them alone (never public,
  never "all followers") and fetchable by no one. Removing a check-in sends a Delete to the same people.
- **Following out:** by address (`@name@server`) or profile link; their posts (public, or to followers) appear under
  "From your circles". Only posts from people a member follows are kept.
- **Code:** `server/features/federation.ts` (Fedify: actors, keys, inbox, followers, outbox, notes, follows),
  `server/features/fed/` (encrypted keys, Postgres cache), `web/src/components/Federation.tsx`. Tested against a second
  Fedify server over HTTP (`tests/federation.test.ts`).
- **Not yet:** moving accounts (`Move`), replies and likes, and a profile banner.

## Safety · Built
- **Code:** `server/features/safety.ts`, `/safety`, `/safety/<name>` (the circle's view), `/seen/<token>` (alert links).
  Plans past their time and grace are swept by the scheduler and alert once; marking safe turns their link off.
- **Not yet:** battery and app activity from the phone (with the apps), and live points beyond what trackers send.

## Safety · Design
- **Last seen:** for an emergency circle you choose, one page with every recent signal: last check-in, last live point, last photo location, last import, battery and app activity where the phone sends it, and friends' reports ("saw her at the trailhead at 9"), each with its time, source and accuracy.
- **Check In:** "back by 6 from Half Dome"; if you don't mark yourself safe, your emergency circle gets the last-seen page and your plan.
- **SOS:** one action sends a live link and the last-seen page to the emergency circle. We never call emergency services and say so plainly.
- **Privacy:** off until you set up an emergency circle; links expire; you see every view of your page.

## Live tracking · Later
- **How:** phone and watch GPS plus every signal we already hold (imports, check-ins, photos, friends' reports), fused into one last-known position with its confidence.
