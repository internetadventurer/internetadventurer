/**
 * Each public page's title and description, in one place: the build prerenders them into the HTML (scripts/snapshot.ts)
 * and the app sets them on every navigation (components/Layout.tsx), along with the canonical address and the social
 * cards. Pure data and string helpers, so both the browser and Node can import it.
 */
export const SITE_NAME = "Internet Adventurer";
export const SITE_ORIGIN = "https://internetadventurer.com";
export const DEFAULT_DESCRIPTION = "The member-owned record of a life's places. Bring your check-ins, timelines, GPS tracks and photos from anywhere into one archive that outlives any app, credits every source, and is shared only as precisely as you choose. Free, open data, private by default.";

export type PageMeta = { title: string; description: string };
export const PAGES: Record<string, PageMeta> = {
  "/": { title: SITE_NAME, description: DEFAULT_DESCRIPTION },
  "/features": { title: "Features", description: "Everything Internet Adventurer does, all free: one archive from every source, your life map and atlas, trips and stats, circles and privacy, the open API and phone app, games and the community." },
  "/use-cases": { title: "Use cases", description: "Rescue a check-in history, rebuild lost timeline years, count days per country across decades, remember every place and who you were with, and share each as precisely as you choose. Free." },
  "/games": { title: "Games", description: "Spin the globe, today's Place of the day, Guess where the world's wonders are, Higher or lower, and live races with friends. Free to play." },
  "/games/guess": { title: "Guess where", description: "Five famous places a day: drop a pin on the globe and see how close you got. The same rounds for everyone, with daily and weekly boards." },
  "/games/higher-lower": { title: "Higher or lower", description: "Taller, older, farther north? Compare real places from the world's wonders and keep your streak going." },
  "/built-with": { title: "Built with", description: "How Internet Adventurer is made and where it's going: SolidJS, Hono, Postgres with row-level security, an OpenAPI platform, an Expo phone app, Vercel and Cloudflare R2, on open data from Wikidata, OpenStreetMap and more." },
  "/open": { title: "About", description: "Internet Adventurer is the member-owned record of a life's places, built in the open: open data in and out, an open API and federation, and open source." },
  "/open/philosophy": { title: "Philosophy", description: "Why Internet Adventurer exists, in the founder's words, and the principles it follows: yours, import not lock-in, open data, private first." },
  "/open/community": { title: "Community", description: "How the Internet Adventurer community works: totals not tracks, opt in, trusted imports with provenance, and safety for your circles." },
  "/open/data": { title: "Open data", description: "The open data Internet Adventurer stands on, credited under each license, and how we'll give our resolved data back as an API and archive." },
  "/open/platform": { title: "Platform", description: "How Internet Adventurer is built and run: lean, resilient, private by row, and built on open data from the start." },
  "/open/source": { title: "Open source", description: "Internet Adventurer is open source under the GNU AGPL v3.0, and its research data is CC0. The code and data on GitHub, and how to contribute." },
  "/open/vision": { title: "Vision", description: "The record of a life's places, owned by the person who lived it: what Internet Adventurer is building, the use cases only an open archive can solve, and the roadmap." },
  "/open/research": { title: "Research: an open location project, or just ask an AI?", description: "An honest comparison of keeping your location history in an open archive versus handing an export to ChatGPT, Claude or Gemini, and how the two work best together." },
  "/platform": { title: "Platform", description: "An open location API: places, check-ins, location trails and trips with the member in charge. Open data without a key, OAuth 2.1, webhooks, NDJSON export and MCP, free." },
  "/platform/documentation": { title: "Developer documentation", description: "Getting started with the Internet Adventurer API: credentials, scopes, OAuth 2.1 with PKCE, errors, rate limits, idempotency, MCP and SDKs." },
  "/platform/documentation/quickstart": { title: "Quick start", description: "From no account to reading and writing your own places and check-ins, in five steps." },
  "/platform/documentation/reference": { title: "API reference", description: "Every Internet Adventurer API operation, from the OpenAPI 3.1 document, with curl, Python and TypeScript examples." },
  "/platform/documentation/examples": { title: "API examples", description: "Syncing check-ins, connecting members with OAuth, checking in, sending location, exporting and verifying webhooks." },
  "/platform/documentation/webhooks": { title: "Webhooks", description: "Every webhook event, its payload, Standard Webhooks signatures and retries." },
  "/platform/guidelines": { title: "App guidelines and developer terms", description: "What every app on Internet Adventurer agrees to before it can reach other members or the gallery." },
  "/platform/gallery": { title: "App gallery", description: "Apps and sites built on the Internet Adventurer API, and how to list yours." },
  "/platform/case-studies/dustinwhittle-com": { title: "Case study: dustinwhittle.com", description: "How a personal site replaced the Foursquare API with Internet Adventurer for its travel map, and started sending its location back." },
  "/open/impact": { title: "Impact", description: "What Internet Adventurer members give back: real OpenStreetMap and Wikidata edits, community facts shared as open data, and the contributors leaderboard." },
  "/places/world": { title: "The place reference", description: "Every country, region and city with sourced facts, rankings, fun facts and where to find more. Every value shows its source, date and licence." },
  "/open/federated": { title: "Federated", description: "Our own check-ins over ActivityPub: members as actors, check-ins as Arrive activities, friends as approved follows." },
  "/legal": { title: "Legal and data flows", description: "Internet Adventurer's whole data pipeline, why each use is defensible, every service and dataset with its terms, and our terms of data." },
  "/data": { title: "Data reference", description: "The canonical reference: every data source and service in detail, the public API, and the data model with provenance." },
  "/community": { title: "Community", description: "The explorers of Internet Adventurer: leaderboards for countries, cities and checkins, the community's best places, stickers and a shared globe." },
  "/privacy-policy": { title: "Privacy Policy", description: "What Internet Adventurer collects, why, who processes it, how long it is kept, and how to see, export or delete it." },
  "/terms-of-use": { title: "Terms of Use", description: "The terms for using Internet Adventurer, a free, non-commercial home for your own location history." },
  "/authentication/login": { title: "Sign in", description: "Sign in to Internet Adventurer to see your own life map." },
  "/authentication/signup": { title: "Create your account", description: "Create a free Internet Adventurer account: bring your history from anywhere and see it as one map." },
};

/** The full title shown in the tab and in search results. */
export const fullTitle = (title: string) => (title === SITE_NAME ? SITE_NAME : `${title} · ${SITE_NAME}`);

/** Structured data (schema.org JSON-LD) for a page: the site and its publisher everywhere, plus the page itself. */
export function jsonLd(path: string, meta: PageMeta, extra?: { person?: { name: string; image?: string | null; homeCity?: string | null } }) {
  const url = `${SITE_ORIGIN}${path}`;
  const site = { "@type": "WebSite", "@id": `${SITE_ORIGIN}/#website`, url: `${SITE_ORIGIN}/`, name: SITE_NAME, inLanguage: "en",
    publisher: { "@id": `${SITE_ORIGIN}/#organization` } };
  const org = { "@type": "Organization", "@id": `${SITE_ORIGIN}/#organization`, name: SITE_NAME, url: `${SITE_ORIGIN}/`, logo: `${SITE_ORIGIN}/icon-512.png` };
  const crumbs = path === "/" ? [] : [{ "@type": "BreadcrumbList", itemListElement: [
    { "@type": "ListItem", position: 1, name: SITE_NAME, item: `${SITE_ORIGIN}/` },
    { "@type": "ListItem", position: 2, name: meta.title, item: url }] }];
  const page = extra?.person
    ? { "@type": "ProfilePage", "@id": url, url, name: fullTitle(meta.title), description: meta.description, isPartOf: { "@id": `${SITE_ORIGIN}/#website` },
        mainEntity: { "@type": "Person", name: extra.person.name, ...(extra.person.image ? { image: extra.person.image } : {}),
          ...(extra.person.homeCity ? { homeLocation: { "@type": "Place", name: extra.person.homeCity } } : {}) } }
    : { "@type": "WebPage", "@id": url, url, name: fullTitle(meta.title), description: meta.description, isPartOf: { "@id": `${SITE_ORIGIN}/#website` } };
  return { "@context": "https://schema.org", "@graph": [site, org, page, ...crumbs] };
}

/** JSON-LD as a script tag body: `<` escaped so the data can never close the tag. */
export const ldScript = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");
