<img src="../assets/banner-research.svg" alt="Research: what we found, and where it came from." width="100%" />

# Competitors and completeness

3 December 2026. Who else does what Internet Adventurer does, how well, and what is still missing on our side. Part 1
covers location history and travel apps. Part 2 covers place data and "living here" sites. Then a completeness matrix,
then a ranked list of what to do.

**How this was made.** Web research in December 2026, read against the repository: [the vision](../vision.md), the
[product PRD](../prd/product.md), the [check-ins, circles and privacy PRD](../prd/checkins-circles-privacy.md),
[open data](../open-data.md), the [specs](../README.md#specs) and the data repository's coverage report. Every outside
claim links to where it was read. Where a page did not say something (a price, a date), this page says so rather than
guess. Store pages and help pages change; treat prices as of the date above.

## In short

- **The window is open.** Google moved Timeline onto each phone and some people lost years of history in 2025. Foursquare
  closed City Guide and kept only Swarm. Snap closed Zenly. The CIA stopped publishing the World Factbook. Each left
  people with data and nowhere neutral to keep it.
- **Nobody combines our two halves.** History apps (Swarm, Dawarich, Polarsteps, Been) know where you went but say little
  about places. Place sites (Niche, AreaVibes, BestPlaces, Numbeo) know places but nothing about you, and most sell
  leads or reports.
- **Our edge is provenance.** Almost every place site shows a score without a dated source per value. Our claims carry
  source, licence and checked date. Few competitors do this; we should make it visible everywhere.
- **Our biggest gaps** are address-level answers in the US (utilities, broadband, hazards, schools), US geographies below
  the metro (county, town, tract), live and background location, and a few cheap wins (days per country, climate on
  place pages, freshness labels).
- **Things to avoid:** perception-based crime scores, address-level crime grades, school letter grades sold back to
  schools, lead-generation layouts, and any API use that breaks a provider's terms (Strava's changed in 2024 and 2026).

## Part 1: location history and travel apps

Each entry: what it does well, how deep it goes, how it handles provenance and freshness, how it makes money, what
users complain about, and what we should copy, beat or avoid.

### Swarm (Foursquare)

- **Does well:** fast check-ins with friends and photos, a personal timeline by day, week and year, badges and streaks.
  New in 2026: trips grouped from out-of-town stops, check-in suggestions found by scanning the photo library on the
  phone, and a "confirm new places" flow for its Placemaker editors ([App Store listing](https://apps.apple.com/us/app/id870161082)).
- **Depth:** venue level, worldwide. Region and country only as labels on venues.
- **Provenance and freshness:** venues are edited by the community through Placemaker; the open copy of the places data
  is released under Apache 2.0 with about 27 million edits proposed in a year ([Foursquare](https://foursquare.com/resources/blog/data/evolving-fsq-open-source-places/)).
  Your own history has no source labels because it has one source.
- **Business model:** Foursquare sells place data and location services; the consumer app is free. The store listing's
  privacy label says location and identifiers may be used to track you, including for third-party advertising
  ([App Store](https://apps.apple.com/us/app/id870161082)).
- **Complaints:** check-ins that time out and are lost, support that only links to help articles, an ad added to shared
  posts ([App Store reviews](https://apps.apple.com/us/app/id870161082)). Long-term: the company closed its City Guide
  app in December 2024 to focus on Swarm ([Engadget](https://www.engadget.com/social-media/foursquare-is-killing-its-city-guide-app-to-focus-on-the-check-in-app-swarm-191054153.html)),
  which is the kind of change our "rescue" use case answers.
- **Copy:** trips from history (we have them), check-in suggestions from photos (we have photo import; suggesting a
  check-in from a photo is in the vision's AI direction). **Beat:** full export, other sources, no ad tracking.
  **Avoid:** claiming Swarm is closing; it is not. Say "import before it changes".

### Dawarich

- **Does well:** the open, self-hosted Google Timeline replacement. Version 1.0 shipped in March 2026 with about a dozen
  import formats, points, routes, heatmap, fog of war and a globe, day replay, trips with photos along the route, family
  sharing by consent, GPX and GeoJSON export, and an official Android app ([Dawarich 1.0](https://dawarich.app/blog/dawarich-1-0/)).
- **Depth:** points and visits; places are coarse (reverse geocoding). No place facts.
- **Provenance:** each point keeps its import; no per-fact sourcing beyond that.
- **Business model:** free and open source to self-host, plus a hosted cloud for people who do not want to run a server;
  the 1.0 post gives no prices ([Dawarich](https://dawarich.app/blog/dawarich-1-0/)).
- **Complaints:** the usual self-host costs (setup, upgrades, Docker build times were long enough to be worth a
  contributor's fix).
- **Copy:** we already target parity ([location spec](../specs/location.md)). Still missing on our side: live tracking
  from open trackers (OwnTracks, Overland), and a phone app that records in the background. **Beat:** place identity,
  check-ins, circles, open place pages, no server to run. **Avoid:** competing on self-hosting alone.

### Google Maps Timeline

- **Does well:** automatic, zero-effort history for hundreds of millions of phones.
- **What changed:** Timeline moved from Google's servers to each device. Cloud backup exists but must be turned on per
  device, and people who switched phones without it lost years ([9to5Google](https://9to5google.com/2025/09/07/google-maps-maimed-timelines-worse-than-abandonment/)).
  In March 2025 Google confirmed a technical issue deleted Timeline data for some people; those without encrypted
  backups could not recover it ([Android Authority](https://www.androidauthority.com/google-accidentally-delete-maps-timeline-data-3537615)).
- **Provenance:** none shown to the user; inferred visits with no reason given.
- **Business model:** part of Google Maps (ads, local commerce).
- **Complaints:** silent loss, poor notice, a feeling of starting over ([9to5Google](https://9to5google.com/2025/09/07/google-maps-maimed-timelines-worse-than-abandonment/)).
- **Copy:** nothing to copy in features. **Beat:** we already read Takeout `Records.json`, the phone's `Timeline.json`
  and Semantic Location History ([location spec](../specs/location.md)). Make it a named, well-explained rescue path
  and merge exports from several phones. **Avoid:** promising recovery of data Google already deleted.

### Polarsteps

- **Does well:** automatic trip tracking on the phone, a route drawn on a map, itineraries, and printed travel books;
  it claims more than 22 million travellers ([Polarsteps](https://www.polarsteps.com/news/polarsteps-unpacked-and-2025-travel-report-the-year-in-travel)).
- **Depth:** trips and steps; places are labels.
- **Privacy, a warning:** in September 2026 Polarsteps answered a Follow the Money investigation. It said only public and
  followers-only data was reached, partly through accounts that auto-accept followers; it removed photo location
  metadata from its API in two steps and expired all secret links in August 2026 ([Polarsteps statement](https://www.polarsteps.com/comment-follow-the-money)).
- **Business model:** the app is free; the site links to a paid "Plus" tier and printed books, without revenue detail
  ([Polarsteps](https://www.polarsteps.com/comment-follow-the-money)).
- **Copy:** a printed or PDF trip book (we have a PDF of your life on the map; a per-journey book is a small step).
  **Beat and avoid:** never auto-accept followers (we already need a yes), expire secret links by default, strip photo
  GPS from anything public, rate-limit public profile reads.

### Been and Visited

- **Does well:** simple maps of countries, states and cities you have been to, shared as an image. Been adds a 3D globe,
  regions in 25+ countries and a chronological map in premium ([Been](https://apps.apple.com/us/app/680148327)).
  Visited adds 150+ lists (parks, heritage, food) and printed posters ([Visited](https://apps.apple.com/us/app/visited-map-where-ive-been/id846983349)).
- **Depth:** country, state, region, city; all entered by hand.
- **Provenance:** none; the user is the source.
- **Business model:** freemium. Been sells a yearly premium around $20; Visited sells Pro, yearly and monthly plans and
  a row of one-off unlocks, and its privacy label lists data linked to you for advertising
  ([Been](https://apps.apple.com/us/app/680148327), [Visited](https://apps.apple.com/us/app/visited-map-where-ive-been/id846983349)).
- **Complaints:** re-entering trips by hand, missing cities, data lost after an update, a whole country coloured for
  one visit ([Been reviews](https://apps.apple.com/us/app/680148327), [Visited reviews](https://apps.apple.com/us/app/visited-map-where-ive-been/id846983349)).
- **Copy:** the shareable map image and percent-of-world numbers (we have the atlas). **Beat:** filled in from real
  history, no typing; regions and cities from points. **Avoid:** paywalls on your own map.

### Wanderlog

- **Does well:** collaborative itineraries on a map, route order, travel times, offline plans, budgets and bill
  splitting, bookings imported by forwarding email, and "import from anywhere" from a link or a reel
  ([App Store](https://apps.apple.com/app/id1476732439)).
- **Depth:** places for a trip; no history.
- **Business model:** free with a Pro subscription; Gmail linking is Pro ([App Store](https://apps.apple.com/app/id1476732439)).
- **Complaints:** email import of hotels not always reliable; wanting printable plans ([App Store reviews](https://apps.apple.com/app/id1476732439)).
- **Copy:** our planner (`/plans`) and group trips exist; add bill splitting only if members ask. Forwarding booking
  emails is a strong pattern but means handling private mail: keep it out until a privacy design exists. **Beat:**
  plans that tick themselves off when an import shows you went.

### TripIt

- **Does well:** itineraries built from forwarded booking emails; flight alerts in Pro; travel stats by year (days,
  trips, countries, cities, distance) ([TripIt help](https://help.tripit.com/en/support/solutions/articles/103000063417-travel-stats));
  Pro adds visa and safety guidance per country ([SAP Concur](https://www.concur.com/tripit-pro)).
- **Business model:** consumer Pro subscription and business travel through SAP Concur; the Concur page lists no price.
- **Copy:** days per country per year, which TripIt shows from bookings and we can show from real visits (vision rank 7).
  **Beat:** history that includes trips nobody booked.

### Life360, Find My, Zenly, Snap Map, Bumble BFF

- **Life360:** family location sharing with paid safety extras (driving reports, roadside help). It sold precise location
  data to brokers and said in January 2022 it would stop; it has faced stalking-related lawsuits and criticism, and added
  "Bubbles" for approximate sharing ([Wikipedia](https://en.wikipedia.org/wiki/Life360)). **Avoid:** anything that reads
  as surveillance; **copy:** approximate sharing (we have precision per circle).
- **Apple Find My:** announced in June 2026 that people can share location for a set time or until a date, and pause
  sharing with someone until the end of the day ([Apple](https://www.apple.com/newsroom/2026/06/apple-unveils-innovative-features-and-intelligence-experiences-across-services/)).
  **Copy:** time-boxed sharing and pause, when we build live location.
- **Zenly (closed):** Snap shut it down in 2022 as part of cost cuts despite about 35 million monthly users; people liked
  seeing friends on a map and finding places where friends often go ([TechCrunch](https://techcrunch.com/2022/09/01/zenly-is-still-hugely-popular-so-whys-snap-shutting-it-down)).
  **Lesson:** a social map owned by one company can vanish; our federation and exports answer that.
- **Snap Map:** "Footsteps" shows how much of the world you have explored, visible only to you, built first from saved
  Snaps and then from live location ([TechCrunch](https://techcrunch.com/2024/09/30/snapchats-new-footsteps-feature-tracks-your-location-history)).
  In July 2026 Snap expanded arrival alerts to anywhere, kept Home Safe, and began testing tags for places creators visited
  ([Snap](https://newsroom.snap.com/location-sharing-redefining-friends-connect)). **Copy:** arrival alerts for an
  emergency circle fit our Check In. **Avoid:** creator visit tags (public location of individuals).
- **Bumble BFF:** relaunched in September 2025 around groups and events; it shows no location features
  ([TechCrunch](https://techcrunch.com/2025/09/18/bumble-bffs-revamped-app-is-here-focusing-on-friend-groups-and-community-building)).
  Not a direct competitor.

### Strava

- **Does well:** activities, segments, global heatmaps, privacy zones.
- **Changes that touch us:** since the November 2024 API agreement, third-party apps may show a user's activity data only
  to that user and may not use API data in AI models; from June 2026 Standard-tier developers need a Strava subscription
  ([TechRepublic](https://www.techrepublic.com/article/news-strava-api-scraping-crackdown/)). New terms from
  1 January 2026 add AI features that may use location data, and routes and segments may stay visible after an account is
  deleted ([BikeRadar](https://www.bikeradar.com/news/strava-2026-policies)). Strava also sued Garmin in October 2025 over
  heatmap and segment patents ([DC Rainmaker](https://www.dcrainmaker.com/2025/10/strava-sues-garmin-demands-stop-selling-devices.html)).
- **What it means here:** our Strava import must keep Strava-sourced points out of AI story drafts, community aggregates,
  public journeys and federation, unless Strava says in writing that this is allowed. Check this now.
- **Avoid:** heatmaps of everyone's routes (patent risk and privacy risk).

### Immich and PhotoPrism

- **Immich** reverse-geocodes photos offline from GeoNames loaded into its own database ([Immich docs](https://docs.immich.app/features/reverse-geocoding)).
- **PhotoPrism** sends a fuzzed location cell to its own places service rather than to OpenStreetMap ([PhotoPrism docs](https://docs.photoprism.app/developer-guide/metadata/geocoding/)).
- **For us:** both are sources we already link (time and GPS read, thumbnails kept). **Copy:** PhotoPrism's fuzzed cell is
  a good pattern for any lookup we make from a member's point.

### Atlas Obscura, Wikivoyage, Hoodmaps, Nomad List

- **Atlas Obscura:** 20,000+ unusual places; anyone can submit, editors review every entry; it sells trips and
  experiences ([FAQ](https://www.atlasobscura.com/faq)). We link to it only. **Copy:** editorial review of community
  submissions (our `/editorial` does this for journeys).
- **Wikivoyage:** CC BY-SA travel guide in 27 languages with about 1,900 recently active users across all
  ([Wikipedia](https://en.wikipedia.org/wiki/Wikivoyage)). Share-alike means we link, never copy (as today).
- **Hoodmaps:** a crowdsourced map where people tag city areas as touristy, rich, hip or offices
  ([Product Hunt](https://www.producthunt.com/newsletter/360-explore-your-city-on-hoodmaps)). Fun and fast, but unsourced
  opinion. **Avoid:** labelling neighbourhoods by opinion; **copy:** the one-glance city overview, built from our facts.
- **Nomad List (nomads.com):** began as a crowdsourced sheet, then moved to UN, WHO, IMF and World Bank data because
  crowd figures were inconsistent; it drops outliers and discounts old values; paid membership adds chat and meetups
  ([Nomads FAQ](https://nomads.com/faq/what-is-the-source-of-your-data-9823519)). **Copy:** discounting old values
  and showing sample size. **Beat:** sources per value, free.

### Newcomers, 2025 and 2026

- **Mapling** (iPhone): automatic recording, imports Google Timeline from the phone or Takeout, private by default, but
  syncs to the developer's servers after 14 days ([App Store](https://apps.apple.com/app/id6794524903)).
- **Scoria** (iPhone): logs location on the device only, exports CSV and GPX, free ([App Store](https://apps.apple.com/us/app/scoria-private-location-log/id6448646570?uo=4)).
- Many small "where was I" apps appeared after the Timeline change. Each is a single-device logger. **Our place:** be
  the archive these loggers export into, through GPX, GeoJSON and CSV (which we read already) and, later, OwnTracks.

## Part 2: place data and "living here" sites

Depth uses five levels: country, state, city, neighbourhood, street or address.

### Niche

- **Does well:** grades and rankings for schools, colleges, cities and neighbourhoods, with huge review volume (it
  reported over 140 million reviews and ratings in 2020) ([Wikipedia](https://en.wikipedia.org/wiki/Niche_(company))).
- **Depth:** US only; state, city, neighbourhood, school.
- **Provenance:** federal and state school data plus user reviews; grades are Niche's own formula.
- **Business model:** free to readers; paid marketing from schools and colleges, and data sold to others such as real
  estate firms ([Wikipedia](https://en.wikipedia.org/wiki/Niche_(company))).
- **Complaints:** critics worry that selling neighbourhood data to real estate reinforces income and ethnic divides.
- **Avoid:** letter grades for schools paid for by the graded. **Copy:** linking each place to its schools, without grades.

### AreaVibes

- **Does well:** a published methodology. Nine categories (amenities, commute, cost of living, crime, employment, health
  and safety, housing, schools, user ratings), each with weights and named sources: ACS, FBI, NCES, EPA, OpenStreetMap
  ([AreaVibes](https://www.areavibes.com/methodology/)).
- **Depth:** over 45,000 cities, neighbourhoods and addresses in the US and Canada.
- **Freshness:** the page gives source years (2024 ACS) but no update schedule.
- **Copy:** this level of openness about weights, which our rankings already match. **Beat:** per-value sources and dates.

### NeighborhoodScout

- **Does well:** deep US neighbourhood data. Crime from about 18,000 agencies, assigned to communities and modelled
  below the ZIP code with 80 formulas; address-level risk maps through a sister product ([help](https://help.neighborhoodscout.com/support/solutions/articles/25000001994-where-do-you-get-your-crime-data-)).
- **Depth:** to the address.
- **Provenance:** modelled estimates; methods proprietary.
- **Business model:** expensive. Plans run from about $112 to $360 a month, and crime reports from $1,000 a year
  ([plans](https://www.neighborhoodscout.com/get-started/choose-subscription-plan)).
- **Avoid:** modelled address-level crime. **Beat:** free, open, sourced, and honest about what is unknown.

### City-Data

- **Does well:** detailed government data for cities, counties, ZIP codes and neighbourhoods, plus large forums.
- **Problem:** it publishes consumer names and street addresses from public records, and its opt-out only breaks the link
  between them ([Wikiwand](https://www.wikiwand.com/en/articles/City-Data)).
- **Avoid:** anything about named private people at an address. **Copy:** forums are out of scope; local Q&A is not
  something we should host.

### BestPlaces (Sperling)

- **Does well:** comparisons across 80,000+ US places: cost of living, crime, climate, housing, economy, schools, with a
  cost calculator and a relocation quiz ([BestPlaces](https://bestplaces.net/llms.txt)).
- **Provenance:** a data source page exists, but the summary does not tie values to sources.
- **Copy:** climate on every place page and a "compare two cities" calculator. We hold climate normals already (for
  seasons) but do not show them as a place fact.

### Numbeo

- **Does well:** cost of living and "quality of life" indexes for most cities in the world.
- **Weakness:** anyone can add figures, unreviewed; the operator adds figures from official sites about twice a year and
  weights them more. Its crime index is a perception survey; one person once made Lund look like the world's most
  dangerous city, and police disputed a viral Bradford claim ([Wikipedia](https://en.wikipedia.org/wiki/Numbeo)).
- **Business model:** ads and paid API access.
- **Avoid:** perception indexes presented as measured facts; never cite Numbeo crime. **Copy:** global reach for
  everyday prices, if a sourced alternative exists (the World Bank price level we use is country-level only).

### Walk Score

- **Does well:** one number for walking, transit and cycling at any address in the US, Canada and Australia; owned by
  Redfin since 2014 ([Wikipedia](https://en.wikipedia.org/wiki/Walk_Score)).
- **Weakness:** ignores sidewalks, lane crossings, crime and weather, and counts a liquor store the same as a grocer
  ([Wikipedia](https://en.wikipedia.org/wiki/Walk_Score)).
- **For us:** we cannot store its scores. **Copy:** count what is in walking distance from open data (OSM, Overture),
  and say what is not counted.

### Teleport

- Once a free city comparison with scores for cost, safety, health, education and environment and a public API. It was
  bought by MOVE Guides in 2017 ([GlobeNewswire](https://www.globenewswire.com/news-release/2017/04/03/1224996/0/en/MOVE-Guides-Acquires-Teleport.html)).
  Today the site works only in part and is no longer developed ([whereTOemigrate](https://wheretoemigrate.pages.dev/compare/alternatives-to-teleport)).
  **Lesson:** do not depend on its API; its users are looking for a replacement.

### Data USA and Census Reporter

- **Data USA:** free visual reports from 21 open US sources, by Deloitte, MIT and Datawheel; code and data on GitHub
  under AGPL-3.0 ([Wikiwand](https://wikwiand-revamp.pages.dev/en/DataUSA)).
- **Census Reporter:** an independent non-profit that makes the American Community Survey easy to read; it uses the
  2019 to 2023 five-year ACS and does not keep past releases ([about](https://cdn.censusreporter.org/about)).
- **Copy:** both show that ACS by place, county and tract can be presented plainly and for free. ACS is public domain.
  This is how we get below the metro in the US.
- **Risk:** several federal datasets and dashboards were removed or stopped in 2025 ([Editor and Publisher](https://www.editorandpublisher.com/stories/when-government-data-vanishes-communities-pay-the-price,258676)).
  Keep a dated copy of every public dataset we use.

### Zillow and Redfin neighbourhood pages

- **Zillow** removed First Street climate risk scores from over a million listings in late 2025 after agent complaints;
  it now links out to First Street ([TechCrunch](https://techcrunch.com/2025/12/01/zillow-drops-climate-risk-scores-after-agents-complained-of-lost-sales)).
- **Redfin and Realtor.com** removed crime data from listings in 2021, citing bias and incomplete reporting
  ([NAR](https://www.nar.realtor/magazine/real-estate-news/realtorcom-redfin-remove-crime-data-on-listings)).
- **Lesson:** sellers have reasons to hide hazard data; a neutral, non-commercial site can show it. Show public hazard
  indexes (FEMA, NOAA) at the place level with source and date. Treat crime with care (below).

### US News Best Places to Live

- Ranks US places on job market, value, quality of life and desirability, with weights set by a public survey; sources
  include BLS, Census, FBI, FEMA and NOAA. The 2026-2027 list was published 19 May 2026 ([press release](https://www.wboc.com/online_features/press_releases/u-s-news-announces-the-2026-2027-best-places-to-live-rankings/article_ddf76feb-84dd-5ec7-851e-8bf294674fd2.html)).
- **Copy:** we keep rankings as rank, year and citation and link out (already in `rankings.json`). **Beat:** "your own
  weights" (already built at `/places/best`).

### Movoto and Moving.com

- City guides and "safest places" lists exist to bring buyers to agents; Movoto matches buyers with agents. Reviews
  complain about stale listings and pushy follow-ups ([Best Company](https://bestcompany.com/real-estate-search/movoto-real-estate?page=1)).
- **Avoid:** lead capture. **Beat:** a moving checklist with no sales call.

### Utility and broadband finders

- **FCC National Broadband Map:** providers, technology and advertised speeds at each location from the Broadband Data
  Collection, with a public challenge process; it does not show price or real speed ([FCC help](https://help.bdc.fcc.gov/hc/en-us/articles/10476040597787-How-to-File-an-Availability-Challenge)).
- **BroadbandNow:** starts from public FCC data, adds provider feeds and staff checks, audits 2,800+ providers quarterly,
  and is paid by commissions from some providers ([methodology](https://broadbandnow.com/methodology)). HighSpeedInternet
  works the same way.
- **Electricity:** NREL publishes the utility and average rates for each ZIP code each year, from EIA Form 861, under
  CC BY 4.0; the 2024 file was published in November 2025 ([data.gov](https://catalog.data.gov/dataset/u-s-electric-utility-companies-and-rates-look-up-by-zip-code-2024)).
  Rates are utility averages, not tariffs.
- **Copy:** "who provides power and internet here", from public data, with a link to the FCC challenge page.
  **Avoid:** commissions and sign-up buttons.

### Crime maps: SpotCrime, CrimeMapping, Crimegrade

- **CrimeMapping:** incidents supplied by subscribing agencies, updated daily, about 180 days kept; agencies that do not
  subscribe are missing ([FAQ](https://crimemapping.com/FAQ)).
- **Crimegrade:** letter grades estimated for every area, even where police sent no data; updated once a year; a paid
  business product scores single addresses ([about](https://crimegrade.org/about-crimegrade-data/)).
- **SpotCrime:** incident maps and alerts from police feeds and news (the Wikipedia page could not be opened here).
- **The data underneath:** national FBI reporting through NIBRS covered about 83% of the population by 2024, below the
  old system's 98%, with large states lagging and big-city series breaking ([Council on Criminal Justice](https://www.counciloncj.org/crime-trends-working-group/final-report/3-completeness)).
- **Our position:** keep crime at the state level as we do now, with its year and coverage; link to the local agency's
  own map; no grades, no address scores, no crime in fun facts (already a rule in [world](../specs/world.md)).

### Government "who to contact" portals

- **USA.gov** lists, state by state, links to state, county and city sites, but does not say which office handles what
  ([USA.gov](https://www.usa.gov/local-governments)).
- **Our authorities archive** already does what USA.gov does not: who handles driver licences, boating, flying, company
  registration and more, with sources ([open data](../open-data.md)). Coverage today: 58 jurisdictions, 86 authorities
  and 91 responsibilities, mostly one topic (driver licensing) per US state (data repository, `dist/ia-research.json`).
- **Copy:** USA.gov's breadth (every state and territory, county links). **Beat:** "who does what" by topic, sourced.

### Open data underneath: Wikidata, OpenStreetMap, Overture, Foursquare

- **OpenStreetMap:** over 10 million registered users and 10 billion nodes by August 2025 ([OSM wiki](https://wiki.openstreetmap.org/wiki/Stats));
  ODbL share-alike, so we link and never store geometry (as today).
- **Overture:** about 88 million places under CDLA Permissive 2.0 or Apache 2.0, with no OSM data in the places theme,
  an existence confidence per place, and stable GERS ids ([Overture](https://docs.overturemaps.org/guides/places)).
  In July 2026 it reached 50 members and pitched itself as the reference that keeps AI grounded in real places
  ([Linux Foundation](https://www.linuxfoundation.org/press/overture-maps-foundation-reaches-50-members-as-industry-converges-on-open-data-to-ground-ai)).
- **Foursquare Open Source Places:** Apache 2.0, monthly, now served from a portal, Snowflake and Hugging Face
  ([Foursquare](https://foursquare.com/resources/blog/data/evolving-fsq-open-source-places/)).
- **World Factbook:** the CIA ended it in February 2026 without giving a reason ([WTOP](https://wtop.com/government/2026/02/cia-ends-publication-of-its-popular-world-factbook-reference-tool/)).
  Our country pages use the final archive; they need a successor plan.
- **For us:** these are our foundations, not rivals. Overture's GERS ids are the natural join key for the cross-id
  concordance the vision puts in Next.

## Completeness matrix

**Has** = built and live or ready to ship. **Partial** = some of it, or one region. **No** = absent. Columns are the
strongest competitor in each group. Ours comes from the repository (specs, PRDs, data repository coverage).

| Capability | Us | Swarm | Dawarich | Google Timeline | Polarsteps | Life360 / Find My | Niche | NeighborhoodScout | BestPlaces | Numbeo / Nomad List | Wikidata / OSM | Our status (from the repo) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| History import | Has | No | Has | No | No | No | No | No | No | No | No | Swarm sync, Takeout and phone Timeline, GPX, KML, GeoJSON, CSV, Arc, Strava, Immich, PhotoPrism, Google saved lists ([location](../specs/location.md)) |
| Automatic recording | No | Partial | Has | Has | Has | Has | No | No | No | No | No | Phone app asks location only while open; OwnTracks and Overland are Later |
| Map of your history | Has | Has | Has | Has | Has | No | No | No | No | No | No | Points, routes, heatmap, fog of war, globe, replay, explore map |
| Trips | Has | Has | Has | Partial | Has | No | No | No | No | No | No | Trips from every source, tours, weekend, group trips, planner ([trips](../specs/trips.md)) |
| Stats | Has | Has | Has | Partial | Partial | No | No | No | No | No | No | Story, passport, year, atlas, habits; days per country per year is in Now, not built |
| Social and circles | Has | Has | Partial | No | Partial | Has | No | No | No | Partial | No | Circles with precision, privacy center, ActivityPub ([PRD](../prd/checkins-circles-privacy.md)) |
| Personal safety | Partial | No | Partial | No | No | Has | No | No | No | No | No | Last seen, Check In, SOS on the web; no live location, no arrival alerts |
| Place facts: country | Has | No | No | No | No | No | No | No | Partial | Has | Has | Factbook archive, World Bank, UNESCO, researched criteria ([world](../specs/world.md)) |
| Place facts: state | Has | No | No | No | No | No | Has | Has | Has | Partial | Has | US states: taxes, fees, costs, hazards, crime rate (data repository) |
| Place facts: city | Partial | Partial | No | No | No | No | Has | Has | Has | Has | Has | Wikidata facts and designations; researched values only for 25 US metros |
| Place facts: neighbourhood | Partial | Partial | No | No | No | No | Has | Has | Partial | No | Partial | Who's On First and Wikidata neighbourhoods, compare; no census figures |
| Place facts: street or address | Partial | Partial | No | No | No | No | No | Has | No | No | Partial | Famous streets only; no address lookups |
| Rankings | Has | No | No | No | No | No | Has | Has | Has | Has | No | `/places/best`: countries, US states, US metros, world cities, your weights |
| Moving advice | Partial | No | No | No | No | No | Partial | Partial | Has | Has | No | `/places/move` at country level (visa, prices, language, distance) |
| Who does what (contacts) | Partial | No | No | No | No | No | No | No | No | No | Partial | 58 jurisdictions; mostly driver licensing per US state, plus Spain and Catalonia |
| Utilities and providers by address | No | No | No | No | No | No | No | No | No | Partial | No | Broadband coverage as a state figure only |
| Safety by address (crime, hazards) | No | No | No | No | No | No | Partial | Has | Partial | Partial | No | Crime and FEMA risk at state level; NRI also at metro |
| Schools | No | No | No | No | No | No | Has | Has | Has | No | Partial | None |
| Cost of living | Partial | No | No | No | No | No | Partial | Has | Has | Has | No | World Bank price level (countries), RPP for states and metros, median rent (states) |
| Climate | Partial | No | No | No | No | No | No | Partial | Has | Has | No | Climate normals used for seasons and weekend picks, not shown as a place fact |
| Open data and API | Has | Partial | Has | No | No | No | No | Partial | No | Partial | Has | CC0 release, open and member APIs, OpenAPI, MCP, SDKs ([API](../api.md)) |
| Privacy | Has | Partial | Has | Partial | Partial | Partial | Partial | Partial | Partial | Partial | Has | Private by default, zones, per-circle precision, full export and delete |

Notes on the cells: "Partial" for Swarm stats means personal stats with no cross-source span. Life360 "Has" on safety
counts its paid extras. Polarsteps "Partial" on privacy reflects its own September 2026 statement. Numbeo and Nomad List
"Partial" on utilities means internet speed samples, not providers. Wikidata and OSM "Partial" on schools means school
locations, not quality.

## What to do next, in order

Ranked by: a closing window or legal risk first, then what shows our difference most for the least work, then larger
builds. Effort: S is days, M is weeks, L is a month or more. "Living-here PRD" means a new PRD for place data and moving,
which does not exist yet; today that work is described only in [open data](../open-data.md) and the
[world spec](../specs/world.md).

| # | What | Why | Effort | PRD |
|---|---|---|---|---|
| 1 | Check the Strava import against Strava's 2024 and 2026 API terms: Strava points shown only to their owner, kept out of AI drafts, community counts, public journeys and federation; confirm our access tier | Strava now forbids AI use of API data and display to others, and charges Standard-tier developers from June 2026 | S | Product |
| 2 | Turn the Google Timeline import into a named rescue path: one page that explains each export shape, merges exports from several phones, and dedupes overlapping days | Timeline is now per device, and people lost years in 2025; this is the vision's rank 2 | M | Product |
| 3 | Apply the Polarsteps lessons: shared links expire by default, photo GPS stripped from anything public, public profile reads rate-limited, an audit test for each | Polarsteps' 2026 incident came from auto-accepted followers, secret links and photo metadata | S | Check-ins, circles and privacy |
| 4 | Days per country per year, with first and last visit, on stats and the atlas | TripIt, Been and Visited sell versions of this; ours is automatic and cross-source; vision rank 7 | S | Product |
| 5 | A "checked on" date and source on every fact shown, a stale mark when past its freshness rule, and "report a stale value" | Competitors rarely date values; Nomad List discounts old values; this is our clearest edge | S | Living-here PRD |
| 6 | Show climate normals (temperature, rain, sun by month) on city and region pages | We already fetch them for seasons; BestPlaces and Nomad List lead with climate | S | Living-here PRD |
| 7 | Publish the export schema (GeoJSON and ActivityStreams) and a round-trip test | Every lost history (Timeline, Zenly, City Guide) argues for a documented export; vision rank 3 | M | Product |
| 8 | A written crime policy: state and agency level only, with year and NIBRS coverage; link to the agency's own map; no grades or address scores | National data covers about 83% of people; Redfin and Realtor.com dropped crime data over bias | S | Living-here PRD |
| 9 | A "moving to X" checklist that joins the authorities archive with costs: driver licence transfer, vehicle and voter registration, power and internet providers | No competitor does this without selling leads; our authorities archive is half of it | M | Living-here PRD |
| 10 | US geographies below the metro from ACS (counties, towns, ZCTAs, tracts): income, rent, home value, commute, age, with year and margin | Census Reporter and Data USA show it can be free and plain; our city level is our weakest | L | Living-here PRD |
| 11 | "Here" card for a US point or ZIP: electric utility and average rate (NREL, CC BY), broadband providers (FCC, with the challenge link), FEMA hazard score; never stored per member | Address answers are where Niche, Scout and BroadbandNow earn money; public data covers most of it | M | Living-here PRD |
| 12 | Replace the frozen Factbook with a maintained source list (World Bank, UN, ITU) and mark Factbook fields as "as of February 2026" | The CIA ended the Factbook in 2026; country pages will age | M | Living-here PRD |
| 13 | Schools as links only: the state report card and NCES page for each district, no grades | Families ask first about schools; grades are Niche's business and a bias risk | S | Living-here PRD |
| 14 | Time-boxed live sharing with an emergency circle, pause until tonight, and arrival alerts, in the phone app | Find My and Snap Map set this expectation in 2026; it completes our safety design | M | Check-ins, circles and privacy |
| 15 | Background recording in the phone app, plus OwnTracks and Overland ingestion | Dawarich 1.0 and every newcomer record automatically; we rely on imports | L | Product |
| 16 | Multi-witness merge: one visit from a check-in, a GPS stay and photos, with confidence and sources shown | The differentiator no product shows; vision rank 4 | L | Product |
| 17 | Import Swarm's new trips and keep parity with its photo-based check-in suggestions | Swarm added trips in September 2026; members will expect them to come across | S | Product |
| 18 | Overture GERS ids on resolved places, as the key of the cross-id concordance | Stable ids across releases; Overture is positioning them for AI grounding | M | Product (Data, Next) |
| 19 | Walking-distance counts (groceries, parks, transit stops) from OSM and Overture, with what is not counted | Walk Score is the habit people have; we can do an open, explained version | M | Living-here PRD |
| 20 | Give back upstream: member-approved OSM notes and Wikidata statements from what members confirm | Closes the loop with our foundations; vision Later | M | Product |

## Open questions

- Is a "Living-here" PRD wanted, or should this work stay in the world spec and open data guide?
- How far below the state should crime go, if at all? This page recommends no further than the reporting agency.
- Should the "Here" card take a typed address, or only a map point, to avoid storing what people search for?
- Does Strava's subscription rule apply to our access tier? Only Strava can answer that.

Read next: [Vision and roadmap](../vision.md) · [Product PRD](../prd/product.md) ·
[Check-ins, circles and privacy PRD](../prd/checkins-circles-privacy.md) · [Open place research](../open-data.md)
