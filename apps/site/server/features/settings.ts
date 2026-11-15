/** App-wide settings in app_state (owner connection): search indexing for the site and for people pages. */
import { sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { nowInt } from "../db/kv.js";

export async function stateGet<T = any>(k: string, fallback: T): Promise<T> {
  const r = (await db().execute(sql`select v from app_state where k = ${k}`)).rows[0] as any;
  return (r?.v ?? fallback) as T;
}
export async function stateSet(k: string, v: unknown): Promise<void> {
  await db().execute(sql`insert into app_state(k, v, at) values (${k}, ${JSON.stringify(v)}::jsonb, ${nowInt()})
    on conflict (k) do update set v = excluded.v, at = excluded.at`);
}

/** Search engines: off for everything until the administrator turns it on; people pages have their own switch. */
export type Indexing = { site: boolean; people: boolean };
export const indexing = () => stateGet<Indexing>("indexing", { site: false, people: false });

/** Pages about members: public profiles, community boards, comparisons, shared journals. */
export const PEOPLE_PATHS = ["/u/", "/community", "/story/compare/"];
/** Never indexed: private share links and signed-in pages. */
const PRIVATE_PATHS = ["/api/", "/integrations/", "/j/", "/account", "/admin", "/authentication/"];

export function robotsTxt(ix: Indexing): string {
  if (!ix.site) return "# Search indexing is turned off for this site.\nUser-agent: *\nDisallow: /\n";
  const lines = ["User-agent: *", "Allow: /", ...PRIVATE_PATHS.map((p) => `Disallow: ${p}`)];
  if (!ix.people) lines.push(...PEOPLE_PATHS.map((p) => `Disallow: ${p}`));
  return `${lines.join("\n")}\n`;
}

/** Whether a page may be indexed (drives the robots meta tag the app sets and X-Robots-Tag on public APIs). */
export const indexable = (ix: Indexing, path: string) => ix.site && !PRIVATE_PATHS.some((p) => path.startsWith(p))
  && (ix.people || !PEOPLE_PATHS.some((p) => path.startsWith(p)));
