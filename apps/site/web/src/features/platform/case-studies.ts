/** Case studies in the developer portal (/platform/case-studies/$slug). Plain data, so they prerender and read well anywhere. */
export type CaseStudy = {
  title: string; summary: string; site: string; uses: string[];
  facts: [string, string][];
  sections: { title: string; body: string[]; code?: string; lang?: "bash" | "python" | "typescript" | "json" | "http" }[];
};

export const CASE_STUDIES: Record<string, CaseStudy> = {
  "dustinwhittle-com": {
    title: "dustinwhittle.com: a personal site that left Foursquare",
    summary: "How Dustin Whittle's site moved its travel map, country counts and live location from the Swarm API to Internet Adventurer, and started sending its own location back.",
    site: "https://dustinwhittle.com",
    uses: ["OAuth 2.1 + PKCE", "GET /checkins", "POST /location/points", "Webhooks", "Refresh token rotation"],
    facts: [["Replaced", "Foursquare v2 API (Swarm)"], ["Direction", "Reads check-ins, writes location"], ["Built with", "Astro, Hono, Postgres"]],
    sections: [
      { title: "The problem", body: [
        "dustinwhittle.com shows where Dustin has been: a world map, countries and cities per country, a travel journal and where he is right now. For years that came from the Foursquare v2 API: a daily pull of Swarm check-ins and Foursquare's push API for live ones.",
        "That tied a personal site to one company's API and its rate limits, and it only went one way. Pings from an iPhone Shortcut and a Garmin inReach stayed on the site; check-ins stayed on Foursquare. Neither had the whole trail.",
      ] },
      { title: "The approach", body: [
        "Internet Adventurer already keeps a member's whole Foursquare history, synced on its side, plus check-ins made on Internet Adventurer itself. So the site became an Internet Adventurer app instead of a Foursquare one: it reads check-ins, and it writes its own location pings back.",
        "It was the platform's first app, and the reason several features exist: refresh token rotation, the location write scope, and thin webhooks that say \"something changed\" rather than carrying data.",
      ] },
      { title: "Connecting: OAuth 2.1 with PKCE", body: [
        "The owner clicks Connect in the site's admin. The site makes a PKCE verifier, seals it with the state in a short cookie scoped to the callback, and sends Dustin to the consent screen asking for checkins, places, location and location.write. He can untick any of them.",
        "The callback swaps the code (and the verifier) for an access token that lasts an hour and a refresh token that changes every time it's used. Both are sealed in the site's database. If a refresh token is ever presented twice, Internet Adventurer ends the grant, so a copied token is useless.",
      ], code: `GET https://internetadventurer.com/oauth/authorize
  ?response_type=code&client_id=ia_app_9c2e…
  &redirect_uri=https://dustinwhittle.com/api/v1/integrations/internetadventurer/callback
  &scope=checkins places location location.write
  &state=…&code_challenge=…&code_challenge_method=S256`, lang: "http" },
      { title: "Reading check-ins without duplicating history", body: [
        "The first sync walks the history newest first with GET /checkins?before=, saving its place between 35-second slices so it never outlasts a serverless function. After that it asks only for ?after= the newest check-in it holds.",
        "Check-ins that began on Swarm keep Foursquare's own id, so they landed on exactly the rows the old Swarm sync had written: years of history, zero duplicates. Check-ins made on Internet Adventurer are stored under a new source of their own.",
      ], code: `const page = await ia.checkins(token, after, before); // newest first, up to 500
await fold(page.checkins.map(fromInternetAdventurer));  // city rollups + location points
before = page.next_before;                              // null when done` },
      { title: "Real time with signed webhooks", body: [
        "A webhook on the app's page posts checkin.created, checkins.synced and checkin.deleted to the site. Each is signed the Standard Webhooks way (HMAC-SHA256 over id, timestamp and body), checked in constant time, and refused if it's more than five minutes old.",
        "The events are thin on purpose: they carry ids, not check-ins, so the site always reads through the same API and the same privacy rules. One event queues a sync; a burst of them still queues only one a minute.",
      ] },
      { title: "Sending location back", body: [
        "Every ping the site records from Shortcuts, the Garmin feed or by hand is also posted to POST /location/points. Internet Adventurer drops duplicates and anything inside a privacy zone, and turns the points into days, trips and visits on its side. A missed forward costs a dot on a map, never the site's own record.",
      ], code: `await ia.addPoints(token, [{ t: 1795140000, lat: 27.64, lng: -80.39, acc: 12 }], "iPhone");` },
      { title: "What it changed", body: [
        "One account now holds the whole trail: every check-in, every ping, from every device. The site's travel stats come from data Dustin can export in one NDJSON request, and Swarm became a fallback kept for one release rather than a dependency.",
        "The code is in the site's repository: src/server/integrations/internetadventurer.ts for the client, and the sync in src/server/jobs/sync-travel.ts.",
      ] },
    ],
  },
};
