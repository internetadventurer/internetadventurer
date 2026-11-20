# Open product vision

20 November 2026. This is the one document for Internet Adventurer's vision, use cases, features and roadmap. It is
about the open location project only. Requirements live in the PRDs ([product](prd/product.md),
[check-ins, circles and privacy](prd/checkins-circles-privacy.md)); the research behind it is in the Project as
"Open location project vision", and the public version is at `/open/vision` and `/open/research`.

## The vision

**Internet Adventurer is the member-owned record of a life's places.** One merged archive of check-ins, visits,
trails, photos and trips that outlives any app, says where every fact came from, is shared at a precision the member
chooses for each audience, and can be read by any tool or AI assistant the member authorizes.

Like a library rather than a bookshop: free to use, kept for the long term, and better the more people care for it.
It has two layers:

- **A private layer:** each member's own relationship to places. Private by default, exportable in full, theirs to delete.
- **A public layer:** open knowledge about places, built on open data and improved by people who have actually been there.

AI is a client of both layers, not the product. The better general assistants get, the more a clean, permissioned,
citable archive is worth, because that is the input they lack.

## Why now

- The products people trusted with their location history are silos whose owners can change the rules: check-in
  apps change hands, timelines move onto single devices, exports lose detail, and APIs close or gain a price.
- Open place data is strong on which places exist and weak on who has been there, whether a place is still open,
  portable personal archives, and working federation of check-ins. Those gaps are ours to fill.
- No product we found combines several sources, decades of span, open place identity and the member's authority over
  who sees what. A free, hosted, non-commercial app with full export is an unoccupied position.

## Use cases only we can solve

Each needs at least two of: more than one source, decades of span, open place identity, the member's control of audiences.

| # | Use case | Why only here | Status |
| --- | --- | --- | --- |
| 1 | Rescue a check-in history before its app changes | member-authorized import plus open place data keeps it readable whatever happens upstream | Built for Foursquare/Swarm; fidelity work in Now |
| 2 | Rebuild lost timeline years | check-ins, photo metadata and GPS files act as independent witnesses, each labelled by source | Partly: GPS files and photos import; Google Timeline importer in Now |
| 3 | One event, many witnesses | a check-in, a GPS stop, a workout and photos from one hour merge into one visit with a confidence | Next |
| 4 | Lifetime statistics that really are lifetime | days per country per year and first or last visits need span across providers and stable place identity | Built (stats, atlas, time machine); days-per-country in Now |
| 5 | Personal place memory | "when was I last here, and with whom", across sources and devices, in a browser | Built (my place pages, check-ins with friends) |
| 6 | Assistant access you control | the merged archive, not one vendor's slice, behind scoped, revocable credentials | Built (developer platform, MCP) |
| 7 | Retroactive journeys | publish a trip from years ago from whatever traces exist, redacted per audience | Built (published journeys) |
| 8 | Circles with graded visibility | the same history at different precision for partner, family, friends and the public | Built (circles); delay per circle in Next |
| 9 | Recommendations from people you trust | "places my circle has actually been near here", from real visits, without ads | Next |
| 10 | Federated check-ins and journeys | publish from a canonical archive, so the social surface is replaceable | Built behind the member's own choice (ActivityPub) |
| 11 | A portable legacy | a complete, documented export of a life's places that someone else can open | Partly: full export exists; published schema in Now |
| 12 | Giving back to open place data | confirmations and closures from people who were there, as thresholded aggregates | Later |

## What exists today

Archive (Foursquare/Swarm sync, GPS files, Strava, photo libraries), map, timeline, trips, stats and games; check-ins
here, alone or with friends; places you add and correct; circles and a privacy center; ActivityPub federation; open
place pages at every level; published journeys with editorial review; the newsletter; the photo library; KPIs; the
contact page; and the developer platform (open and member APIs, OpenAPI, MCP, SDKs, apps and credentials).

## Additions that would show the most value

Ranked by whether a window is closing, how directly each shows something incumbents can't do, and how little
autonomous behaviour it needs.

| Rank | Addition | Why |
| --- | --- | --- |
| 1 | High-fidelity check-in rescue import (export file plus the member's own token, places resolved against a held open places release) | time-boxed; say "import before it changes", never claim a shutdown |
| 2 | Google Timeline importer for all export shapes, with format detection | the largest documented loss |
| 3 | A published export schema (GeoJSON and ActivityStreams) and an export that round-trips | the structural trust claim |
| 4 | Provenance on every record and multi-witness merge | the differentiator no product shows |
| 5 | Cited answers over your own archive, with "no record, no answer" | highest-value AI step with the least risk; off unless the member turns it on |
| 6 | Per-circle delay, and privacy zones with published tests (boundary fuzzing) | naive zones are known to fail |
| 7 | Days per country per year | proven appeal; nearly free once data is merged |
| 8 | A quiet digest ("on this day", trip recap), silent when empty | resurfacing across sources needs the merged archive |

Before rank 1 ships more widely: a legal reading of Foursquare's terms on stored check-ins and of mixing ODbL data.

## The AI direction

Three patterns, borrowed from products that do each one well, stacked:

1. **A permission-carrying graph with cited answers.** Places, people, check-ins, trails, photos and trips are nodes;
   every node and edge carries its audience and its source. Answers link to the records they came from, and when
   there is no record there is no answer. For a circle member who can't see a record, it does not exist.
2. **Trips as shared projects.** Tasks, owners, dates and goals ("every national park"); rules such as "a photo with
   GPS and no check-in proposes one"; approval before anything changes an audience, shares, exports or deletes.
3. **A quiet, owned assistant.** Channels you already use, a heartbeat that stays silent unless something matters,
   memory you can read and delete, and your own model. It gets narrow, mostly read-only tools, never broad authority;
   untrusted text in a place description or a friend's note can never trigger sharing or export.

The open seam is the MCP server: the archive is the system of record, any model is a client.

Members will also be able to link their own AI account (OpenAI, Claude or Gemini) for their AI processing. It is off
by default and is not listed publicly as a feature, even once built.

## Roadmap

| | Now | Next | Later |
| --- | --- | --- | --- |
| **Product** | rescue-grade check-in import; Google Timeline import; days per country; published export; developer portal and first apps | per-circle delay; cited answers over your archive; quiet digest; trips as projects with tasks and goals; recommendations from your circles | assistant in chat channels; rules with optional AI steps; shared-trip assistant bounded by who asked; portable legacy hand-over; a developer directory and community showcase |
| **Engineering** | published schema and round-trip export tests; OAuth for third-party apps (today: member-made credentials); webhooks for new check-ins; SDKs on package registries once the source is public | multi-witness merge with confidence; retrieval ranked by distance, recency and company; Arrive, Leave and Travel federation with a Note fallback; privacy zones with published tests | OwnTracks and Overland ingestion; action log and inspectable assistant memory; documented self-host path; personal AI accounts (off by default) |
| **Data** | hold an open places release locally; a place snapshot plus every foreign id on each check-in; per-field source and licence | cross-id concordance (OSM, Overture, Foursquare, Wikidata) for visited places; open place pages with attribution per layer | thresholded "last seen open" aggregates, published openly; member-authorized OSM notes as an upstream path; provenance-bearing best-of lists |

"Now" is deterministic and needs no model. "Next" adds intelligence only on top of a merged, permissioned archive.
"Later" either writes to the world or depends on many members.

## What we measure

The KPIs in Admin › KPIs (archive, editorial, audience, quality) stay. Demand for the twelve use cases is not yet
measured, so the importers and the developer platform are the first things to instrument: which sources members
bring, which use cases they reach for, and which API scopes apps ask for.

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
