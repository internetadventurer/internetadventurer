# Vision and roadmap

Where Internet Adventurer is going, and the phases that get it there. The full proposal (with research, sources and the
decisions behind each choice) is kept in the product proposal doc; this page is the short version that lives with the code.

## The end goal

**Everywhere you've been, everything worth seeing, and the people you'd go with. Free, open data, yours, and open source from the first public release.**

Members bring their past from anywhere (Foursquare, Google Timeline, Arc, any GPS tracker, KML, GeoJSON, their photo
library). Internet Adventurer turns it into one life map of real places, compares it with the world's parks, wonders,
trails and best-of lists and with a community that chose to share, plans the next trip from what's left, and ticks it off
when they go. Members check in from our own apps, share in circles at the precision each circle deserves, and the whole
platform federates over ActivityPub. Everything we resolve from open data is given back as an API and an archive, and
anyone can run their own copy.

## The ultimate end vision

Ten years from now, Internet Adventurer is the open atlas of human curiosity: the place your whole life of exploring lives,
the friends and family you explore with, and the commons everyone draws from.

- **Your past is complete and yours.** Every place you've ever been, from every app and device you've used, in one timeline you
  can search, replay, correct and take anywhere. It outlives any company, including ours.
- **The world is legible.** Every country, city, neighbourhood, street, park, trail and wonder has a page that gathers the best
  open knowledge about it, every list and award that mentions it, when people go and where they come from, all credited.
- **Your next adventure finds you.** Themed tours you can finish, the best places this weekend for you, the best time to go,
  and trips planned with friends from shared profiles, each ticked off as you go.
- **The people you go with are built in.** Circles share exactly what each person deserves; safety features look after the
  ones out on their own; nobody owns the graph, because it federates.
- **The commons grows.** Everything resolved from open data goes back as open data; fixes go upstream; anyone can run their own
  copy; AI works for the member, on open models, citing every claim.

## Use cases

| Moment | Use cases |
|---|---|
| Remember | Import every source into one timeline · replay any day · on this day · year in review · trip journals · life calendar · then and now · ask your history ("when was I last in Kyoto?", "every park with my dad") |
| Compare | Countries, regions and cities on an atlas · progress on every tour and designation · you against the community · you against people from your home region · city compare · travel twin · overlap with a friend |
| Discover | Place pages from globe to street · best neighbourhoods and iconic streets · best-of lists with links out · this weekend, for you · taste matches · what the community loves here · nature and park systems of the world |
| Plan | Themed tours (battlefields and forts of America, national parks of the world, every MLB ballpark, Route 66, dark sky parks) · the best time to go · day-by-day agendas and checklists · group trips with friends' shared profiles · open in Google Maps, save to Drive and Google Earth |
| Go | Check in from our apps and the watch · offline checklists · tick off tour stops · live trip link for family |
| Share | Circles with precision levels · public explorer page · shared journals · public tours and guides · public check-ins on Mastodon |
| Belong | Opt-in leaderboards by city, list and region · community bests and seasons · members' guides · games built from real places |
| Stay safe | Last-seen page for an emergency circle · Check In timer · SOS live link · friends' reports |
| Give back | Open data API and monthly archive · fixes to Wikidata and OpenStreetMap · run your own copy |

## Product specs

Each area has its own spec, with what's live today and what comes next: [location platform](specs/location.md),
[the world](specs/world.md), [trips, tours and planning](specs/trips.md), [circles, sharing, safety and
federation](specs/circles.md), [map and places](specs/places.md), [story and stats](specs/story.md), [play](specs/play.md),
[community](specs/community.md) and [platform](specs/platform.md).

## Decisions (17 November 2026)

| Decision | Choice |
|---|---|
| Defensible or feature-first | Defensible first; every feature-first use defined as a switch, off by default, with native support built in |
| Place index | Our own, from open data in our bucket; optimise for low running cost (we pay for compute and providers, never data or licenses) |
| Foursquare | An import with the member's permission, refreshed on demand |
| Stickers | Retired; our own badges, milestones and explorer levels relative to the community replace them |
| Existing members | Start fresh: reset production after phase 1 ships, with one squashed migration |
| AI trip research | Claude with a $20 monthly cap now; local on the Mac ops app later |
| Budget | Up to $100 a month |
| Community | Private by default; public page, leaderboards, levels and badges each opt in |

## Principles

- **Import, not sync, at the product level.** The member's history is theirs; connections only make re-imports easy.
- **Open data first, every fact credited.** Each field keeps its source, license, URL and retrieval date; place pages show them.
- **Defensible by default.** Links out and open data are always on. Risky uses (stored Foursquare ratings, copied editorial
  lists, Places API discovery, Google details beyond place ids, AI summaries of third-party pages) each have an admin switch
  that takes effect in seconds, and a separate purge.
- **Private first.** Nothing public until a member opts in; community data is published only as aggregates above a minimum
  group size.
- **AI in the open.** Open models where possible (the Mac ops app with MLX, or a member's own key), labelled, cited, and never
  trained on member data.

## Layers

1. **Location:** raw points, stays and trips from every import, private, in PostGIS (feature parity with Dawarich).
2. **Resolved places:** each stay matched to our open place index with a confidence, a reason and a member override.
3. **Knowledge:** designations, parks, trails, lists, awards and links, each fact with its source.
4. **Community:** opted-in rankings, visits and lists, as aggregates.
5. **Social:** circles (public, friends, close friends, family, custom) and check-ins over ActivityPub.

## Phases

| Phase | Delivers |
|---|---|
| 1. Ops and admin | Status page and health checks, operations dashboard, feature switches, the admin redesign, place pages from world to city, the sources model |
| 2. Location platform | Raw location layer, resolved places, every import, timeline editing |
| 3. Circles | Our own friend graph, precision levels, live sharing |
| 4. Check-ins | Our own check-ins over ActivityPub |
| 5. Open data out | Public API and monthly archive with a license manifest |
| 6. Mobile apps | A shared Kotlin Multiplatform core, then iOS (SwiftUI) and Android (Jetpack Compose) |
| 7. Mac ops app | SwiftUI console, and a local AI and processing worker on MLX, alongside the web admin |
| 8. Watch apps | watchOS and Wear OS: check in and see friends nearby |

Every API from phase 1 on is designed for the clients that come later: small, offline-first, resumable, and the same for the
web, phones, watches and the Mac ops app. Each phase ships on its own, once the full test gate is green.

## AI features

| Feature | What it does |
|---|---|
| Resolver | Raw points, photo locations and messy exports to places, with a confidence and a reason; dedupes across sources |
| Photo memory | Landmarks and scenes recognised on the member's own machine; nothing uploaded |
| Ask your history | Natural-language questions over your own timeline; answers link the visits |
| Trip planner | Day plans from open sources, community bests and your gaps, every stop cited |
| Taste match | Compare-rankings to places and members you'd like, with the reason |
| Storyteller | Trip and year recaps, captions and photo-book text from your own data |
| Data steward | Proposes fixes to Wikidata and OpenStreetMap from resolved history, for a human to send upstream |
| Source keeper | Checks links out and list freshness |

## Safety, trust and openness

- **Safety:** a last-seen page for an emergency circle (last check-in, live point, photo, import, a friend's report, each with
  time, source and accuracy), Check In with a timer, SOS with a live link; live tracking from phones, watches and every signal
  we already hold comes later. Free, opt-in, and never auto-calls emergency services.
- **Trust and provenance:** imports and visits are trusted; every visit records its source, import or device, when it happened
  and when we got it. Only blatant abuse is held out of community counts (impossible travel, mass check-ins at one moment);
  late offline batches keep their own times and pass.
- **Open by design:** /open/philosophy, /open/community, /open/data, /open/platform, /open/source and /open/federated explain it
  all; /legal maps the whole data pipeline and every provider's terms; /data is the canonical API and data reference.
- **Seasons and vacations:** where people from each region go each month (Europeans in August, Californians in summer,
  New Yorkers in winter), when the community visits any place, and the trip planner's best time to go from community months,
  climate normals (Open-Meteo) and public and school holidays (Nager.Date, OpenHolidays). Opted-in aggregates only.
- **The world's best places:** UNESCO in full (ids from Wikidata, links to UNESCO), a landing page for every best place,
  country pages from the final CIA World Factbook archive and World Bank indicators, neighbourhood comparisons (Who's On First,
  OpenStreetMap) and iconic streets.

## Views

Life map (fog of war, globe, time slider) · completion atlas for any designation · then and now · overlap with a friend
(both opt in) · biomes, climates and elevations you've stood in · distance rings and antipode · life calendar and seasons ·
city compare · the constellation of lists and awards on every place page.
