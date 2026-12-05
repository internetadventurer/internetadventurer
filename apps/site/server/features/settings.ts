/** App-wide settings in app_state (owner connection): search indexing for the site and for people pages. */
import { sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { nowInt } from "../db/kv.js";
import { setting } from "../config.js";

export async function stateGet<T = any>(k: string, fallback: T): Promise<T> {
  const r = (await db().execute(sql`select v from app_state where k = ${k}`)).rows[0] as any;
  return (r?.v ?? fallback) as T;
}
export async function stateSet(k: string, v: unknown): Promise<void> {
  if (k === "indexing") memo = null;
  await db().execute(sql`insert into app_state(k, v, at) values (${k}, ${JSON.stringify(v)}::jsonb, ${nowInt()})
    on conflict (k) do update set v = excluded.v, at = excluded.at`);
}

/** Search engines: off for everything until the administrator turns it on; people pages have their own switch. */
export type Indexing = { site: boolean; people: boolean };
// read on every page view (robots tag): kept in memory for a few seconds per instance (one row; the administrator's
// change clears it on the instance that saved it, and every other instance picks it up within 5 s)
let memo: { at: number; v: Promise<Indexing> } | null = null;
export const indexing = (): Promise<Indexing> => {
  if (!memo || Date.now() - memo.at > 5_000) memo = { at: Date.now(), v: stateGet<Indexing>("indexing", { site: false, people: false }).catch((e) => { memo = null; throw e; }) };
  return memo.v;
};

/** Pages about members: public profiles, community boards, comparisons, shared journals. */
const PEOPLE_PATHS = ["/users/", "/u/", "/community", "/story/compare/"];
/** Never indexed: private share links and signed-in pages. */
const PRIVATE_PATHS = ["/api/", "/integrations/", "/j/", "/account", "/admin", "/administration", "/authentication/"];

/** Search indexing as it applies right now: everything off while the public site is disabled (Admin › Settings › Public site). */
export async function effectiveIndexing(): Promise<Indexing> {
  const ix = await indexing();
  return setting<boolean>("site.disabled") ? { ...ix, site: false, people: false } : ix;
}

/** robots.txt: the site's own rules, then the administrator's additions (Admin › Content), which apply only while indexing is on. */
export function robotsTxt(ix: Indexing, origin: string, extra = ""): string {
  if (!ix.site) return "# Search indexing is turned off for this site.\nUser-agent: *\nDisallow: /\n";
  const lines = ["User-agent: *", "Allow: /", ...PRIVATE_PATHS.map((p) => `Disallow: ${p}`)];
  if (!ix.people) lines.push(...PEOPLE_PATHS.map((p) => `Disallow: ${p}`));
  const more = extra.replace(/\r\n?/g, "\n").trim();
  return `${lines.join("\n")}\n\nSitemap: ${origin}/sitemap.xml\n${more ? `\n# Added in Admin › Content\n${more}\n` : ""}`;
}

/** The public content pages, for the sitemap (and the prerender), with how often each changes. */
const CONTENT_PAGES: { path: string; changefreq: "daily" | "weekly" | "monthly"; priority: number; people?: boolean }[] = [
  { path: "/", changefreq: "daily", priority: 1 },
  { path: "/features", changefreq: "monthly", priority: 0.8 },
  { path: "/use-cases", changefreq: "monthly", priority: 0.8 },
  { path: "/games", changefreq: "daily", priority: 0.7 },
  { path: "/games/guess", changefreq: "daily", priority: 0.5 },
  { path: "/games/higher-lower", changefreq: "monthly", priority: 0.5 },
  { path: "/built-with", changefreq: "monthly", priority: 0.6 },
  ...["/open", "/open/philosophy", "/open/community", "/open/data", "/open/platform", "/open/source", "/open/federated", "/open/impact", "/open/vision", "/open/research", "/places/world", "/worlds-best", "/map", "/popular", "/places/lists", "/places/streets", "/places/heritage", "/places/parks", "/places/trails",
    "/places/world/africa", "/places/world/asia", "/places/world/europe", "/places/world/north-america", "/places/world/south-america", "/places/world/oceania", "/places/world/antarctica",
    "/legal", "/data"]
    .map((path) => ({ path, changefreq: "monthly" as const, priority: 0.5 })),
  { path: "/community", changefreq: "daily", priority: 0.7, people: true },
  { path: "/privacy-policy", changefreq: "monthly", priority: 0.3 },
  { path: "/terms-of-use", changefreq: "monthly", priority: 0.3 },
  { path: "/contact", changefreq: "monthly", priority: 0.3 },
  { path: "/platform", changefreq: "monthly", priority: 0.6 },
  { path: "/platform/documentation", changefreq: "monthly", priority: 0.5 },
  { path: "/platform/documentation/quickstart", changefreq: "monthly", priority: 0.5 },
  { path: "/platform/documentation/reference", changefreq: "monthly", priority: 0.5 },
  { path: "/platform/documentation/examples", changefreq: "monthly", priority: 0.4 },
  { path: "/platform/documentation/webhooks", changefreq: "monthly", priority: 0.4 },
  { path: "/platform/guidelines", changefreq: "monthly", priority: 0.3 },
  { path: "/platform/gallery", changefreq: "weekly", priority: 0.4 },
  { path: "/platform/case-studies/dustinwhittle-com", changefreq: "monthly", priority: 0.4 },
];

/** sitemap.xml: the content pages and (when people pages may be indexed) every public explorer, nothing while indexing is off. */
export function sitemapXml(ix: Indexing, origin: string, explorers: { handle: string; updated: number | null }[], places: { slug: string; updated: number | null }[] = [],
  pages: string[] = []): string {
  const x = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
  const url = (loc: string, extra = "") => `<url><loc>${x(origin + loc)}</loc>${extra}</url>`;
  const urls = !ix.site ? [] : [
    ...CONTENT_PAGES.filter((p) => !p.people || ix.people).map((p) => url(p.path, `<changefreq>${p.changefreq}</changefreq><priority>${p.priority}</priority>`)),
    ...(ix.people ? explorers.map((e) => url(`/users/${encodeURIComponent(e.handle)}`,
      `${e.updated ? `<lastmod>${new Date(e.updated * 1000).toISOString().slice(0, 10)}</lastmod>` : ""}<changefreq>weekly</changefreq><priority>0.4</priority>`)) : []),
    ...pages.map((p) => url(p, "<changefreq>monthly</changefreq><priority>0.5</priority>")),   // landing pages built from data (world.ts)
    ...places.map((p) => url(`/place/${encodeURIComponent(p.slug)}`, `${p.updated ? `<lastmod>${new Date(p.updated * 1000).toISOString().slice(0, 10)}</lastmod>` : ""}<changefreq>weekly</changefreq><priority>0.5</priority>`)),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}${urls.length ? "\n" : ""}</urlset>\n`;
}

/** The page rules, served to the app so it sets each page's robots tag from one definition. */
export const PATHS = { people_paths: PEOPLE_PATHS, private_paths: PRIVATE_PATHS };
