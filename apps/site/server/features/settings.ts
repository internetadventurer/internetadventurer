/** App-wide settings in app_state (owner connection): search indexing for the site and for people pages. */
import { sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { nowInt } from "../db/kv.js";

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
const PEOPLE_PATHS = ["/u/", "/community", "/story/compare/"];
/** Never indexed: private share links and signed-in pages. */
const PRIVATE_PATHS = ["/api/", "/integrations/", "/j/", "/account", "/admin", "/administration", "/authentication/"];

export function robotsTxt(ix: Indexing): string {
  if (!ix.site) return "# Search indexing is turned off for this site.\nUser-agent: *\nDisallow: /\n";
  const lines = ["User-agent: *", "Allow: /", ...PRIVATE_PATHS.map((p) => `Disallow: ${p}`)];
  if (!ix.people) lines.push(...PEOPLE_PATHS.map((p) => `Disallow: ${p}`));
  return `${lines.join("\n")}\n`;
}

/** The page rules, served to the app so it sets each page's robots tag from one definition. */
export const PATHS = { people_paths: PEOPLE_PATHS, private_paths: PRIVATE_PATHS };
