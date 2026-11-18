/**
 * Every third party we name, in one place: its site, and (for operators) where it is managed and where its keys come
 * from. Like a building's directory board: one list, so every page that mentions Vercel or Foursquare links the same way.
 */
export type Party = { name: string; site: string; console?: string; keys?: string; billing?: string };
export const PARTIES: Record<string, Party> = {
  vercel: { name: "Vercel", site: "https://vercel.com", console: "https://vercel.com/dustin-whittle/internetadventurer-com", keys: "https://vercel.com/account/settings/tokens", billing: "https://vercel.com/dustin-whittle/~/usage" },
  neon: { name: "Neon", site: "https://neon.tech", console: "https://console.neon.tech", billing: "https://console.neon.tech/app/billing" },
  cloudflare: { name: "Cloudflare R2", site: "https://developers.cloudflare.com/r2/", console: "https://dash.cloudflare.com/?to=/:account/r2/overview", keys: "https://dash.cloudflare.com/?to=/:account/r2/api-tokens", billing: "https://dash.cloudflare.com/?to=/:account/billing" },
  resend: { name: "Resend", site: "https://resend.com", console: "https://resend.com/emails", keys: "https://resend.com/api-keys", billing: "https://resend.com/settings/billing" },
  foursquare: { name: "Foursquare", site: "https://foursquare.com", console: "https://foursquare.com/developers/home", keys: "https://foursquare.com/developers/home", billing: "https://foursquare.com/developers/home" },
  firecrawl: { name: "Firecrawl", site: "https://www.firecrawl.dev", console: "https://www.firecrawl.dev/app", keys: "https://www.firecrawl.dev/app/api-keys", billing: "https://www.firecrawl.dev/app/usage" },
  mapbox: { name: "Mapbox", site: "https://www.mapbox.com", console: "https://console.mapbox.com", keys: "https://console.mapbox.com/account/access-tokens/", billing: "https://console.mapbox.com/account/invoices/" },
  google: { name: "Google Cloud", site: "https://cloud.google.com", console: "https://console.cloud.google.com/apis/credentials", keys: "https://console.cloud.google.com/apis/credentials", billing: "https://console.cloud.google.com/billing" },
  github: { name: "GitHub", site: "https://github.com", console: "https://github.com/dustinwhittle/internetadventurer.com/actions", keys: "https://github.com/settings/personal-access-tokens" },
  domain: { name: "Google Cloud DNS", site: "https://cloud.google.com/dns", console: "https://console.cloud.google.com/net-services/dns/zones" },
  openfreemap: { name: "OpenFreeMap", site: "https://openfreemap.org" },
  protomaps: { name: "Protomaps", site: "https://protomaps.com", console: "https://maps.protomaps.com/builds/" },
  wikidata: { name: "Wikidata", site: "https://www.wikidata.org", console: "https://query.wikidata.org" },
  openstreetmap: { name: "OpenStreetMap", site: "https://www.openstreetmap.org", console: "https://nominatim.org" },
  overture: { name: "Overture Maps", site: "https://overturemaps.org" },
  geoboundaries: { name: "geoBoundaries", site: "https://www.geoboundaries.org" },
  strava: { name: "Strava", site: "https://www.strava.com", console: "https://www.strava.com/settings/api", keys: "https://www.strava.com/settings/api" },
};
/** The environment variable → where to get or rotate it (for Admin › Settings). */
export const KEY_SOURCES: Record<string, string> = {
  FOURSQUARE_CLIENT_ID: "foursquare", FOURSQUARE_CLIENT_SECRET: "foursquare", FOURSQUARE_WEBHOOK_SECRET: "foursquare", FOURSQUARE_PLACES_API_KEY: "foursquare",
  RESEND_API_KEY: "resend", S3_ACCESS_KEY_ID: "cloudflare", S3_SECRET_ACCESS_KEY: "cloudflare", BACKUP_S3_ACCESS_KEY_ID: "cloudflare", BACKUP_S3_SECRET_ACCESS_KEY: "cloudflare",
  MAPBOX_PUBLIC_TOKEN: "mapbox", MAPBOX_SECRET_TOKEN: "mapbox", GOOGLE_CLIENT_ID: "google", GOOGLE_PLACES_API_KEY: "google", FIRECRAWL_API_KEY: "firecrawl",
  GITHUB_TOKEN: "github", VERCEL_API_TOKEN: "vercel", DATABASE_URL: "neon", DATABASE_URL_UNPOOLED: "neon",
  STRAVA_CLIENT_ID: "strava", STRAVA_CLIENT_SECRET: "strava",
};
/** Where the cost providers (server/features/costs.ts ids) are billed. */
export const billingOf = (provider: string) => PARTIES[provider]?.billing ?? PARTIES[provider]?.console ?? null;
