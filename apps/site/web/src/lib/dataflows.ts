/**
 * Every outside service and dataset Internet Adventurer touches, in one registry: what flows in or out, what we keep,
 * under which license or terms, and which admin switch (if any) can turn it off. /legal draws the map from it and /data
 * lists it as the canonical reference, so the two can never disagree. Pure data, shared by the app and the prerender.
 *
 * Like a building's utility plan: every pipe and wire that enters, where it goes, who supplies it, and which valve shuts it.
 */
export type Kind = "member" | "open" | "api" | "link" | "infra";
export type Flow = {
  id: string; name: string; url: string; kind: Kind; status: "live" | "planned" | "optional";
  /** What we receive or send, in a few words. */
  what: string;
  /** What we keep, and for how long. */
  kept: string;
  /** The license or terms that govern it, with a link. */
  terms: { label: string; url: string }[];
  /** Feature switch in Admin that turns this use off, if it's one of the risky ones. */
  switch?: string;
  /** Why this use is defensible. */
  basis: string;
};

export const KIND_LABEL: Record<Kind, string> = {
  member: "Your own data, imported with your permission",
  open: "Open data, credited under its license",
  api: "Services we call",
  link: "Links out only (nothing copied)",
  infra: "Where the app runs",
};

const FLOWS: Flow[] = [
  // ------------------------------------------------------------------------------------------- member data
  { id: "foursquare", name: "Foursquare & Swarm", url: "https://foursquare.com", kind: "member", status: "live",
    what: "Your checkins, lists, likes, tips, photos and stickers, through the official API with your own sign-in",
    kept: "Your copy, in your account, until you delete it; exportable at any time",
    terms: [{ label: "Consumer Services Terms", url: "https://foursquare.com/legal/" },
      { label: "Developer Master Terms", url: "https://foursquare.com/legal/terms/developermasterterms/" }],
    basis: "Your own data, fetched with your permission, shown only to you unless you opt in to community totals" },
  { id: "fsq-ratings", name: "Foursquare ratings and popularity", url: "https://foursquare.com", kind: "member", status: "live",
    what: "Ratings, rating counts, price and popularity that come with places in your history",
    kept: "On your places, while the switch is on; a purge removes them for everyone",
    terms: [{ label: "Developer Master Terms", url: "https://foursquare.com/legal/terms/developermasterterms/" }],
    switch: "features.stored_ratings",
    basis: "Kept for best-of lists; behind an instant switch and a purge, because Places data has caching limits" },
  { id: "fsq-places", name: "Foursquare Places API", url: "https://foursquare.com/legal/terms/apilicenseagreement", kind: "api", status: "optional",
    what: "Rating-sorted place searches around members' cities (discovery), off by default for paid calls",
    kept: "Discovered lists, while the switch is on",
    terms: [{ label: "Places API EULA", url: "https://foursquare.com/legal/terms/apilicenseagreement" },
      { label: "Usage guidelines", url: "https://developer.foursquare.com/docs/usage-guidelines" }],
    switch: "features.places_discovery",
    basis: "Searched once per city and shared; behind an instant switch and a purge" },
  { id: "google-drive", name: "Google Drive (your account)", url: "https://developers.google.com/drive/api/terms", kind: "member", status: "live",
    what: "Exports you choose to save to your own Drive (KML, CSV), only files the app creates",
    kept: "Nothing on our side; the file lives in your Drive",
    terms: [{ label: "Google APIs Terms", url: "https://developers.google.com/terms/" },
      { label: "API Services User Data Policy", url: "https://developers.google.com/terms/api-services-user-data-policy" },
      { label: "Drive API terms", url: "https://developers.google.com/drive/api/terms" }],
    basis: "Least access: the app sees only files it created, at your request" },
  // --------------------------------------------------------------------------------------------- open data
  { id: "fsq-os", name: "Foursquare Open Source Places", url: "https://opensource.foursquare.com/os-places/", kind: "open", status: "live",
    what: "About 106 million places with categories: the backbone of our place index",
    kept: "Our own copy in our bucket, refreshed monthly",
    terms: [{ label: "Apache 2.0", url: "https://www.apache.org/licenses/LICENSE-2.0" }],
    basis: "Openly licensed for reuse and redistribution with notice" },
  { id: "overture", name: "Overture Maps", url: "https://overturemaps.org", kind: "open", status: "live",
    what: "Place names, aliases and categories that label photos and power search",
    kept: "Matched fields on places, with credit",
    terms: [{ label: "Attribution and licensing", url: "https://docs.overturemaps.org/attribution/" }],
    basis: "CDLA-Permissive 2.0 places (some Apache 2.0 or CC0); ODbL for OpenStreetMap-derived themes" },
  { id: "osm", name: "OpenStreetMap", url: "https://www.openstreetmap.org/copyright", kind: "open", status: "live",
    what: "Neighbourhoods, state parks, outlines and place lookups (Nominatim, Overpass), trail and route links (relation ids, distance tags), and the map under every map",
    kept: "Derived fields with credit; anything we republish from it ships under ODbL in its own layer",
    terms: [{ label: "Copyright and license (ODbL)", url: "https://www.openstreetmap.org/copyright" },
      { label: "Nominatim usage policy", url: "https://operations.osmfoundation.org/policies/nominatim/" }],
    basis: "Open Database License: attribution and share-alike, kept to its own layer" },
  { id: "wikidata", name: "Wikidata", url: "https://www.wikidata.org", kind: "open", status: "live",
    what: "UNESCO sites, parks, landmarks, awards (Michelin stars), and the ids that link every source together",
    kept: "Facts and ids on places, with the Wikidata id",
    terms: [{ label: "CC0 licensing", url: "https://www.wikidata.org/wiki/Wikidata:Licensing" }],
    basis: "Public domain dedication: free to use and republish" },
  { id: "nps", name: "US National Park Service", url: "https://www.nps.gov/subjects/developer/get-started.htm", kind: "open", status: "live",
    what: "US national parks and park units",
    kept: "Unit facts with the park code",
    terms: [{ label: "NPS developer guide", url: "https://www.nps.gov/subjects/developer/get-started.htm" }],
    basis: "US government work, in the public domain" },
  { id: "geoboundaries", name: "geoBoundaries", url: "https://www.geoboundaries.org", kind: "open", status: "live",
    what: "Country, region and county boundaries",
    kept: "Boundaries in our bucket, with credit",
    terms: [{ label: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/" }],
    basis: "Attribution license" },
  { id: "natural-earth", name: "Natural Earth", url: "https://www.naturalearthdata.com", kind: "open", status: "live",
    what: "The globe and country shapes",
    kept: "Bundled shapes",
    terms: [{ label: "Terms of use", url: "https://www.naturalearthdata.com/about/terms-of-use/" }],
    basis: "Public domain" },
  { id: "wikimedia", name: "Wikipedia and Wikimedia Commons", url: "https://commons.wikimedia.org", kind: "open", status: "live",
    what: "State park lists where OpenStreetMap has gaps, and photos of places in the games",
    kept: "Facts with credit; photos linked with each file's own license",
    terms: [{ label: "Reusing Commons content", url: "https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia" },
      { label: "Wikipedia copyrights", url: "https://en.wikipedia.org/wiki/Wikipedia:Copyrights" }],
    basis: "CC BY-SA and other free licenses, credited per file" },
  { id: "world-bank", name: "World Bank Open Data", url: "https://data.worldbank.org", kind: "open", status: "planned",
    what: "Country indicators for quality of life, infrastructure, internet, health and environment",
    kept: "Indicators with their year and source",
    terms: [{ label: "Data licenses (CC BY 4.0)", url: "https://datacatalog.worldbank.org/all-licenses" }],
    basis: "Attribution license" },
  { id: "factbook", name: "The World Factbook (final edition)", url: "https://en.wikipedia.org/wiki/The_World_Factbook", kind: "open", status: "live",
    what: "Country profiles from the last edition before it was discontinued in February 2026",
    kept: "A dated archive, labelled as such",
    terms: [{ label: "US government work", url: "https://en.wikipedia.org/wiki/The_World_Factbook" }],
    basis: "Public domain" },
  { id: "wof", name: "Who's On First", url: "https://whosonfirst.org", kind: "open", status: "live",
    what: "Neighbourhood and city outlines for place pages, what's in a neighbourhood, and comparisons",
    kept: "Simplified outlines whose own source allows it (CC0, CC BY, public domain), with credit and the license link, refreshed every 180 days; geometry from OpenStreetMap (share-alike) is not kept",
    terms: [{ label: "Licenses", url: "https://whosonfirst.org/docs/licenses/" }],
    basis: "Open data with required license link" },
  { id: "open-meteo", name: "Open-Meteo", url: "https://open-meteo.com", kind: "open", status: "live",
    what: "Climate normals for seasons on place pages and best times in the trip planner, and the coming weekend's forecast for This weekend, for you (fetched when you look)",
    kept: "Monthly normals per place, with credit; nothing from forecasts",
    terms: [{ label: "Licence (CC BY 4.0)", url: "https://open-meteo.com/en/licence" }],
    basis: "Attribution license; the free API is for non-commercial use" },
  { id: "holidays", name: "Nager.Date and OpenHolidays", url: "https://github.com/nager/Nager.Date", kind: "open", status: "live",
    what: "Public holidays (100+ countries) for crowds on a trip's dates and long weekends in This weekend; school holidays (about 36 countries) are still to come",
    kept: "Holiday calendars by country and region",
    terms: [{ label: "Nager.Date (MIT)", url: "https://github.com/nager/Nager.Date" }, { label: "OpenHolidays", url: "https://www.openholidaysapi.org" }],
    basis: "Open-source data" },
  // ---------------------------------------------------------------------------------------------- services
  { id: "google-maps-urls", name: "Google Maps and Earth links", url: "https://developers.google.com/maps/documentation/urls/guide", kind: "link", status: "live",
    what: "\"Open in Google Maps\" links for places, searches and directions",
    kept: "Nothing; links are built from our own data",
    terms: [{ label: "Maps URLs guide", url: "https://developers.google.com/maps/documentation/urls/guide" }],
    basis: "Maps URLs need no API key and copy nothing" },
  { id: "google-places", name: "Google Places (place ids only)", url: "https://developers.google.com/maps/documentation/places/web-service/policies", kind: "api", status: "optional",
    what: "With a key, each place is matched once to its Google place id (the no-charge ids-only lookup)",
    kept: "The place id only, which Google allows to be stored",
    terms: [{ label: "Places API policies", url: "https://developers.google.com/maps/documentation/places/web-service/policies" },
      { label: "Maps Service Terms", url: "https://cloud.google.com/maps-platform/terms/maps-service-terms/" }],
    basis: "Place ids are exempt from Google's caching limits" },
  { id: "editorial", name: "Michelin, The Infatuation and Zagat, The New York Times, Eater", url: "https://guide.michelin.com", kind: "link", status: "live",
    what: "Links from places and lists to the publishers' own pages; Michelin stars come from Wikidata's award records",
    kept: "Links and open facts only; no reviews, rankings or full lists copied",
    terms: [{ label: "NYT API terms", url: "https://developer.nytimes.com/docs/faq" },
      { label: "The Infatuation terms", url: "https://www.theinfatuation.com/terms" }],
    basis: "Linking out copies nothing; awards come from open data" },
  { id: "unesco-wdpa", name: "UNESCO and Protected Planet (WDPA)", url: "https://whc.unesco.org", kind: "link", status: "live",
    what: "Links to official site pages for World Heritage sites, Tentative Lists, Biosphere Reserves, Geoparks and protected areas; ids come from Wikidata (P757, P809)",
    kept: "Ids and links only",
    terms: [{ label: "Protected Planet terms", url: "https://protectedplanet.net/c/terms-and-conditions" }],
    basis: "Their terms restrict redistribution, so we link instead of copying" },
  { id: "mapbox", name: "Mapbox", url: "https://www.mapbox.com", kind: "api", status: "optional",
    what: "Optional map styles and live place search (shown, never stored)",
    kept: "Capped one-time neighbourhood lookups",
    terms: [{ label: "Terms of service", url: "https://www.mapbox.com/legal/tos" }],
    basis: "Used as licensed, off unless a key is set" },
  { id: "firecrawl", name: "Firecrawl", url: "https://www.firecrawl.dev", kind: "api", status: "live",
    what: "A weekly research run on a credit budget: source health checks and Wikipedia fills",
    kept: "Findings for admin review",
    terms: [{ label: "Terms of service", url: "https://firecrawl.dev/terms-of-service" }],
    switch: "features.scraped_catalogs",
    basis: "Source health checks and open-encyclopedia fills, on a fixed credit budget" },
  // ------------------------------------------------------------------------------------------------- infra
  { id: "vercel", name: "Vercel", url: "https://vercel.com", kind: "infra", status: "live",
    what: "Hosting, functions, queues, cron and the firewall", kept: "Request logs, briefly",
    terms: [{ label: "Terms", url: "https://vercel.com/legal/terms" }], basis: "Processor under its terms" },
  { id: "neon", name: "Neon Postgres", url: "https://neon.com", kind: "infra", status: "live",
    what: "The database, with row-level security per member", kept: "Your data, until you delete it",
    terms: [{ label: "Terms of service", url: "https://neon.com/terms-of-service" }], basis: "Processor under its terms" },
  { id: "r2", name: "Cloudflare R2", url: "https://developers.cloudflare.com/r2/", kind: "infra", status: "live",
    what: "Media, offline copies, map tiles and backups in two separate buckets", kept: "Backups by retention; deleted accounts leave within 30 days",
    terms: [{ label: "Terms", url: "https://www.cloudflare.com/terms/" }], basis: "Processor under its terms" },
  { id: "resend", name: "Resend", url: "https://resend.com", kind: "infra", status: "live",
    what: "Account emails and sign-in links", kept: "Delivery logs",
    terms: [{ label: "Terms of service", url: "https://resend.com/legal/terms-of-service" }], basis: "Processor under its terms" },
];

/** Our own public API: the endpoints anyone may call, what they return, and the data model behind them. */
export const PUBLIC_API: { path: string; what: string }[] = [
  { path: "GET /api/v1/public/numbers", what: "Live totals: explorers, checkins, places, countries, sites, collections" },
  { path: "GET /api/v1/public/archive/community.json", what: "Every community aggregate the site publishes, in one file you can keep" },
  { path: "GET /api/v1/community/leaderboard", what: "Opted-in explorers ranked by countries, cities, checkins and collections" },
  { path: "GET /api/v1/community/places", what: "The community's best places (aggregates of opted-in members' favourites)" },
  { path: "GET /api/v1/community/globe", what: "Countries the community has been to, for the explorers' globe" },
  { path: "GET /api/v1/community/explorers/:handle", what: "A public explorer page (totals only)" },
  { path: "GET /api/v1/public/profiles/:handle", what: "A member profile, filtered to what the viewer may see (per part: public, members, circles or only them)" },
  { path: "GET /api/v1/places/open/:id", what: "One place from our open index (Foursquare Open Source Places), redirects followed" },
  { path: "GET /api/v1/places/open/near?lat&lng&radius", what: "Open places near a point" },
  { path: "GET /api/v1/places/open/categories", what: "The open category tree" },
  { path: "GET /api/v1/public/journals/:token", what: "A trip journal its owner chose to share by link" },
];

/** The records behind every page, and the provenance each carries. */
export const MODEL: { name: string; what: string; provenance: string }[] = [
  { name: "Visit (checkin)", what: "You were at a place at a time", provenance: "source (Foursquare, import, our app), source id, local time and offset, when we received it" },
  { name: "Place", what: "A real place with a name, location and category", provenance: "ids in every source (Foursquare, Overture, OpenStreetMap, Wikidata, Google place id), each field's source" },
  { name: "List", what: "Saved, liked, your own, or a best-of list", provenance: "where it came from (Foursquare, your import, built here), when it was synced" },
  { name: "Trip", what: "A run of days away from home, found in your history", provenance: "computed from your visits; your edits kept separately" },
  { name: "Collection site", what: "A park, UNESCO site, wonder or landmark", provenance: "the dataset and id it came from (Wikidata, NPS, OpenStreetMap), retrieval date" },
  { name: "Community aggregate", what: "Totals and favourites across opted-in members", provenance: "opted-in members only, refreshed after each import" },
];

/** What the public pages (Legal, Data, Open and the prerender) describe: every use that is always on. Uses governed by
 * an admin setting are documented in Admin, not in the public narrative. */
export const PUBLIC_FLOWS = FLOWS.filter((f) => !f.switch);

