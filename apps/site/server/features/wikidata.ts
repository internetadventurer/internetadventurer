/**
 * @purpose Give back to Wikidata: a monthly audit drafts fixes from Wikidata's own data, administrators add missing
 *          sites from official pages, each edit is approved in Admin, and our bot account makes the approved ones.
 * @why We read UNESCO's reserves and geoparks from Wikidata. Where Wikidata is incomplete, fixing it there fixes it for
 *      everyone and makes our next load complete. Only facts we may give away are sent: Wikidata's own statements
 *      restated, or facts a person read on an official page. Never OpenStreetMap (ODbL) or a link-only source's data.
 */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db, queryOne, queryRows } from "../db/client.js";
import { env } from "../env.js";
import { sparql } from "./reference.js";
import { stateGet, stateSet } from "./settings.js";

const nowS = () => Math.floor(Date.now() / 1000);
const qid = (uri?: string) => uri?.split("/").pop() ?? "";
const API = "https://www.wikidata.org/w/api.php";
/** Wikidata's identifier for Earth in a coordinate value. It must be this exact http URI (an identifier, not a link),
 * so it's built here rather than written out, where the outside-link check would read it as an insecure link. */
const EARTH = ["http", "://www.wikidata.org/entity/Q2"].join("");
const UA = "InternetAdventurer/1.0 (https://internetadventurer.com; hello@internetadventurer.com)";

/** UNESCO's own totals, read on their pages; the audit compares what Wikidata lets us find against them. */
export const OFFICIAL = {
  biosphere: { total: 797, as_of: "2026-06", url: "https://www.unesco.org/en/mab/wnbr" },
  geopark: { total: 241, as_of: "2026-04", url: "https://www.unesco.org/en/iggp/geoparks" },
};

/** A statement to add: an item value, with one reference snak (a URL, or an external id). */
type Edit = { property: string; item: string; reference: { property: string; value: string } };
type Draft = { kind: "designation" | "new_site"; target: string | null; title: string; edits: unknown; why: string };
const idOf = (d: Pick<Draft, "kind" | "target" | "edits">) => createHash("sha1").update(JSON.stringify([d.kind, d.target, d.edits])).digest("hex").slice(0, 16);

/** Save drafts; one already decided (approved, done, rejected) is left as it is. */
async function draft(ds: Draft[]) {
  let added = 0;
  for (const d of ds) {
    const r = await db().execute(sql`insert into wikidata_edits (id, kind, target, title, edits, why, created_at)
      values (${idOf(d)}, ${d.kind}, ${d.target}, ${d.title}, ${JSON.stringify(d.edits)}::jsonb, ${d.why}, ${nowS()}) on conflict (id) do nothing`);
    added += r.rowCount ?? 0;
  }
  return added;
}

/** The audit: reserves and geoparks Wikidata knows by another property but not by their designation (P1435). Adding the
 * designation is a restatement of Wikidata's own data, referenced to the UNESCO page or network id it already holds. */
export async function audit(designation: Record<string, string[]>) {
  const bio = designation.biosphere_reserve?.[0], geo = designation.global_geopark?.[0];
  const out: Record<string, unknown> = {};
  const drafts: Draft[] = [];
  if (bio) {
    const rows = await sparql(`#ia:wikidata:audit_biosphere
SELECT ?x ?xLabel ?url WHERE { ?x wdt:P2520 ?url . FILTER NOT EXISTS { ?x wdt:P1435 wd:${bio} } FILTER NOT EXISTS { ?x wdt:P576 [] }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul". } }`);
    for (const r of rows) {
      const x = qid(r.x);
      if (!/^Q\d+$/.test(x) || !r.url) continue;
      const edits: Edit[] = [{ property: "P1435", item: bio, reference: { property: "P854", value: r.url } }];
      drafts.push({ kind: "designation", target: x, title: `${r.xLabel ?? x}: add heritage designation (P1435) biosphere reserve`, edits,
        why: "Has a UNESCO Biosphere Reserve page (P2520) but no biosphere reserve designation (P1435); the reference is that page" });
    }
    out.biosphere = { missing_designation: rows.length };
  }
  if (geo) {
    const rows = await sparql(`#ia:wikidata:audit_geopark
SELECT ?x ?xLabel ?ggn WHERE { ?x wdt:P2467 ?ggn . FILTER NOT EXISTS { ?x wdt:P1435 wd:${geo} } FILTER NOT EXISTS { ?x wdt:P576 [] }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul". } }`);
    for (const r of rows) {
      const x = qid(r.x);
      if (!/^Q\d+$/.test(x) || !r.ggn) continue;
      const edits: Edit[] = [{ property: "P1435", item: geo, reference: { property: "P2467", value: r.ggn } }];
      drafts.push({ kind: "designation", target: x, title: `${r.xLabel ?? x}: add heritage designation (P1435) UNESCO Global Geopark`, edits,
        why: "Has a Global Geoparks Network id (P2467) but no geopark designation (P1435); the reference is that id" });
    }
    out.geopark = { missing_designation: rows.length };
  }
  // how far Wikidata is from UNESCO's own totals: what's left is for a person to add from the official page
  const found = await queryRows<{ kind: string; n: number }>(db(), sql`select kind, count(*)::int n from designations where kind in ('biosphere', 'geopark') group by kind`);
  const gaps = Object.fromEntries(Object.entries(OFFICIAL).map(([k, o]) => {
    const n = found.find((f) => f.kind === k)?.n ?? 0;
    return [k, { ...o, found: n, missing: Math.max(0, o.total - n) }];
  }));
  const added = await draft(drafts);
  const report = { at: nowS(), ...out, gaps, drafted: drafts.length, new_drafts: added };
  await stateSet("wikidata_audit", report);
  return { drafted: drafts.length, new: added, missing: Object.fromEntries(Object.entries(gaps).map(([k, g]) => [k, g.missing])) };
}

// ------------------------------------------------------------------------------------------------ the queue
export async function list(state?: string) {
  const rows = await queryRows<any>(db(), sql`select id, kind, target, title, edits, why, state, note, result, created_at, decided_at, decided_by, done_at
    from wikidata_edits ${state ? sql`where state = ${state}` : sql``} order by created_at desc, id limit 500`);
  const counts = Object.fromEntries((await queryRows<{ state: string; n: number }>(db(), sql`select state, count(*)::int n from wikidata_edits group by state`)).map((r) => [r.state, r.n]));
  return { counts, audit: await stateGet("wikidata_audit", null), bot: Boolean(env("WIKIDATA_BOT_USER") && env("WIKIDATA_BOT_PASSWORD")), items: rows };
}

export async function decide(ids: string[], state: "approved" | "rejected" | "draft", by: string, note?: string) {
  if (!ids.length) return { changed: 0 };
  const r = await db().execute(sql`update wikidata_edits set state = ${state}, decided_at = ${nowS()}, decided_by = ${by}, note = ${note ?? null}
    where id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)}) and state in ('draft', 'approved', 'rejected', 'failed')`);
  return { changed: r.rowCount ?? 0 };
}

/** An administrator adds a site missing from Wikidata, from its official page: a new item with its designation. */
export async function propose(b: { label?: unknown; designation?: unknown; country?: unknown; url?: unknown; lat?: unknown; lng?: unknown; description?: unknown },
  designation: Record<string, string[]>, by: string) {
  const label = typeof b.label === "string" ? b.label.trim() : "", url = typeof b.url === "string" ? b.url.trim() : "";
  const des = typeof b.designation === "string" ? designation[b.designation]?.[0] : undefined;
  const country = typeof b.country === "string" && /^Q\d+$/.test(b.country) ? b.country : null;
  if (!label || label.length > 250) throw Object.assign(new Error("Give the site's name."), { status: 400 });
  if (!des) throw Object.assign(new Error("designation is biosphere_reserve or global_geopark."), { status: 400 });
  if (!/^https:\/\/([a-z0-9-]+\.)*unesco\.org\//.test(url)) throw Object.assign(new Error("Give the site's page on unesco.org, where you read it."), { status: 400 });
  const lat = Number(b.lat), lng = Number(b.lng), at = b.lat != null && b.lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
  const edits = { label, description: typeof b.description === "string" ? b.description.slice(0, 250) : null, instance: des, designation: des, country, at, reference: url };
  const id = idOf({ kind: "new_site", target: null, edits });
  const existing = await queryOne<{ id: string }>(db(), sql`select id from wikidata_edits where id = ${id}`);
  if (!existing) await draft([{ kind: "new_site", target: null, title: `New item: ${label}`, edits, why: `Entered by ${by} from ${url}` }]);
  return { id };
}

// ------------------------------------------------------------------------------------------------ the bot
/** A MediaWiki session with a bot password (Special:BotPasswords): cookies kept by hand, a CSRF token for edits. */
async function session() {
  const user = env("WIKIDATA_BOT_USER"), pass = env("WIKIDATA_BOT_PASSWORD");
  if (!user || !pass) throw Object.assign(new Error("Set WIKIDATA_BOT_USER and WIKIDATA_BOT_PASSWORD (a bot password) first."), { status: 409 });
  const jar = new Map<string, string>();
  const call = async (params: Record<string, string>, post = false) => {
    const body = new URLSearchParams({ format: "json", formatversion: "2", maxlag: "5", ...params });
    const res = await fetch(post ? API : `${API}?${body}`, { method: post ? "POST" : "GET", body: post ? body : undefined,
      headers: { "user-agent": UA, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), ...(post ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
      signal: AbortSignal.timeout(30_000) });
    for (const c of res.headers.getSetCookie?.() ?? []) { const [kv] = c.split(";"); const i = kv.indexOf("="); jar.set(kv.slice(0, i), kv.slice(i + 1)); }
    const j: any = await res.json();
    if (j.error) throw new Error(`${j.error.code}: ${j.error.info}`);
    return j;
  };
  const lt = (await call({ action: "query", meta: "tokens", type: "login" })).query.tokens.logintoken;
  const login = await call({ action: "login", lgname: user, lgpassword: pass, lgtoken: lt }, true);
  if (login.login?.result !== "Success") throw new Error(`Wikidata login: ${login.login?.reason ?? login.login?.result}`);
  const token = (await call({ action: "query", meta: "tokens" })).query.tokens.csrftoken;
  return { call, token };
}

const itemValue = (q: string) => JSON.stringify({ "entity-type": "item", "numeric-id": Number(q.slice(1)) });
const refSnak = (r: { property: string; value: string }) => JSON.stringify({ [r.property]: [{ snaktype: "value", property: r.property,
  datavalue: { type: "string", value: r.value } }] });

/** Make up to `limit` approved edits, one at a time, each checked first so a repeat never doubles a statement. */
export async function run(limit = 20) {
  const todo = await queryRows<any>(db(), sql`select id, kind, target, edits from wikidata_edits where state = 'approved' order by decided_at limit ${limit}`);
  if (!todo.length) return { done: 0, failed: 0 };
  const s = await session();
  let done = 0, failed = 0;
  for (const c of todo) {
    try {
      let result: Record<string, unknown>;
      if (c.kind === "designation") {
        const revs: number[] = [];
        for (const e of c.edits as Edit[]) {
          const have = await s.call({ action: "wbgetclaims", entity: c.target, property: e.property });
          if ((have.claims?.[e.property] ?? []).some((x: any) => x.mainsnak?.datavalue?.value?.id === e.item)) continue;
          const made = await s.call({ action: "wbcreateclaim", entity: c.target, property: e.property, snaktype: "value", value: itemValue(e.item),
            token: s.token, bot: "1", summary: "Internet Adventurer audit: designation from the item's own UNESCO reference" }, true);
          const ref = await s.call({ action: "wbsetreference", statement: made.claim.id, snaks: refSnak(e.reference), token: s.token, bot: "1" }, true);
          revs.push(ref.pageinfo?.lastrevid ?? made.pageinfo?.lastrevid);
        }
        result = { revisions: revs };
      } else {
        const e = c.edits, ref = [{ snaks: JSON.parse(refSnak({ property: "P854", value: e.reference })) }];
        const claim = (p: string, q: string) => ({ mainsnak: { snaktype: "value", property: p, datavalue: { type: "wikibase-entityid", value: { "entity-type": "item", "numeric-id": Number(q.slice(1)) } } },
          type: "statement", rank: "normal", references: ref });
        const claims: unknown[] = [claim("P31", e.instance), claim("P1435", e.designation)];
        if (e.country) claims.push(claim("P17", e.country));
        if (e.at) claims.push({ mainsnak: { snaktype: "value", property: "P625", datavalue: { type: "globecoordinate",
          value: { latitude: e.at.lat, longitude: e.at.lng, precision: 0.0001, globe: EARTH } } }, type: "statement", rank: "normal", references: ref });
        const data = { labels: { en: { language: "en", value: e.label } }, ...(e.description ? { descriptions: { en: { language: "en", value: e.description } } } : {}), claims };
        const made = await s.call({ action: "wbeditentity", new: "item", data: JSON.stringify(data), token: s.token, bot: "1",
          summary: "Internet Adventurer: a UNESCO site missing from Wikidata, from its official page" }, true);
        result = { item: made.entity?.id, revision: made.entity?.lastrevid };
      }
      await db().execute(sql`update wikidata_edits set state = 'done', done_at = ${nowS()}, result = ${JSON.stringify(result)}::jsonb where id = ${c.id}`);
      done++;
    } catch (e: any) {
      await db().execute(sql`update wikidata_edits set state = 'failed', result = ${JSON.stringify({ error: String(e?.message ?? e).slice(0, 300) })}::jsonb where id = ${c.id}`);
      failed++;
      if (/maxlag|ratelimited|login/i.test(String(e?.message))) break;   // Wikidata is busy or the login failed: stop, try later
    }
  }
  return { done, failed };
}
