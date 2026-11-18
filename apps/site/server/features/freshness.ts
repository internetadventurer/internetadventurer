/**
 * Data freshness: every piece of data Internet Adventurer depends on, how old it is, and how to bring it up to date
 * (Admin › Data, `ia data`).
 *
 * Like the expiry dates on a pantry shelf, each item says when it was last refreshed and how long it should keep:
 *   bundled    reference data shipped with each deploy (GeoNames, Natural Earth, curated collections), listed in
 *              server/data/manifest.json; refreshing means rebuilding the file and deploying, so the action is a command
 *   database   open data the app refreshes itself (Wikidata collections, OSM Nominatim, Overture, FSQ OS Places) and
 *              paid Foursquare answers stored once; forcing marks them stale for the next run
 *   hosted     map tiles on R2 (a monthly GitHub Action), backups, and the offline cache
 *   live       sources read on demand (Foursquare check-ins, OpenFreeMap, Mapbox): always current, health shown instead
 * Where a newer upstream release exists (npm or PyPI), the item says so; those lookups are cached for a day.
 */
import { readFileSync } from "node:fs";
import { setting } from "../config.js";
import { env, siteUrl, USER_AGENT } from "../env.js";
import { stateGet, stateSet } from "./settings.js";
import * as content from "./content.js";
import * as datasources from "./datasources.js";
import * as paid from "./paidplaces.js";
import * as archive from "./archive.js";
import * as offline from "./offline.js";
import * as basemap from "./basemap.js";
import * as fsqos from "./fsqos.js";

type Manifest = { datasets: { id: string; name: string; file: string; source: string; license: string; upstream: string | null; refreshed: string; cadence_days: number; refresh: string }[] };
const manifest = (): Manifest => JSON.parse(readFileSync(new URL("../data/manifest.json", import.meta.url), "utf8"));

export type Item = { id: string; group: "bundled" | "database" | "hosted" | "live"; name: string; source: string; updated: number | null;
  cadence_days: number | null; status: "fresh" | "due" | "stale" | "unknown" | "live" | "off"; detail?: string; upstream_version?: string | null;
  action?: { kind: "refresh" | "workflow" | "backup"; label: string } | null; how: string;
  content?: string | null };   // editable in Admin › Content (its key)

const DAY = 86400;
const statusOf = (updated: number | null, cadence: number | null): Item["status"] => {
  if (!updated) return "unknown";
  if (!cadence) return "fresh";
  const age = Date.now() / 1000 - updated;
  return age > 2 * cadence * DAY ? "stale" : age > cadence * DAY ? "due" : "fresh";
};
const epoch = (d: string) => Math.floor(Date.parse(`${d}T00:00:00Z`) / 1000);

/** The newest release of a package upstream (npm or PyPI), checked at most once a day. */
async function latest(registry: "npm" | "pypi", name: string): Promise<string | null> {
  const k = `upstream:${registry}:${name}`;
  const hit = await stateGet<{ at: number; v: string | null } | null>(k, null).catch(() => null);
  if (hit && Date.now() - hit.at < DAY * 1000) return hit.v;
  const url = registry === "npm" ? `${env("NPM_REGISTRY_URL") ?? "https://registry.npmjs.org"}/${name}/latest` : `${env("PYPI_URL") ?? "https://pypi.org"}/pypi/${name}/json`;
  const v = await fetch(url, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": USER_AGENT } })
    .then(async (r) => (r.ok ? (registry === "npm" ? (await r.json()).version : (await r.json()).info?.version) : null)).catch(() => null);
  await stateSet(k, { at: Date.now(), v }).catch(() => {});
  return v ?? null;
}
const UPSTREAM: Record<string, ["npm" | "pypi", string]> = { globe: ["npm", "world-atlas"], countries: ["pypi", "geonamescache"], admin1: ["pypi", "reverse_geocode"] };

/** When the self-hosted planet tiles were last replaced (the object's Last-Modified). */
async function tilesAge(): Promise<number | null> {
  const raw = setting("map.tiles_path");
  if (!raw) return null;
  const u = raw.startsWith("/") ? `${siteUrl()}${raw}` : raw;   // same-origin tiles: ask our own /tiles/ route
  const r = await fetch(u, { method: "HEAD", signal: AbortSignal.timeout(5000) }).catch(() => null);
  const lm = r?.headers.get("last-modified");
  return lm ? Math.floor(Date.parse(lm) / 1000) : null;
}

export async function overview(): Promise<{ items: Item[]; offline: Awaited<ReturnType<typeof offline.summary>> }> {
  const items: Item[] = [];
  // bundled reference data
  for (const d of manifest().datasets) {
    const up = UPSTREAM[d.id] ? await latest(...UPSTREAM[d.id]) : null;
    // a file Admin › Content can replace: its override, when there is one, is what counts
    const editable = content.ITEMS.find((i) => i.file === d.file), o = editable ? await content.current(editable.key) : null;
    const updated = o ? o.created_at : epoch(d.refreshed);
    items.push({ id: d.id, group: "bundled", name: d.name, source: `${d.source} (${d.license})`, updated, cadence_days: d.cadence_days,
      status: statusOf(updated, d.cadence_days), upstream_version: up, action: null, content: editable?.key ?? null,
      how: o ? `edited in Admin › Content (version ${o.version}, by ${o.author ?? "an administrator"}); ${d.file} is the default` : editable ? `${d.refresh}, or edit it in Admin › Content` : d.refresh });
  }
  // open data refreshed by the app
  const o = await datasources.overview();
  const newestWd = Math.max(0, ...o.wikidata.sources.map((s: any) => Number(s.at) || 0)) || null;
  const failing = o.wikidata.sources.filter((s: any) => s.status !== "ok").length;
  items.push({ id: "wikidata", group: "database", name: "Wikidata collections (UNESCO, parks, museums…)", source: "Wikidata SPARQL (CC0)", updated: newestWd,
    cadence_days: o.wikidata.refresh_days, status: failing ? "due" : statusOf(newestWd, o.wikidata.refresh_days),
    detail: `${o.wikidata.sources.length} sources${failing ? `, ${failing} failing` : ""}`, how: "rebuilt by the next member sync after it's marked stale",
    action: { kind: "refresh", label: "Refresh all" } });
  items.push({ id: "nominatim", group: "database", name: "Neighborhoods and localities", source: "OpenStreetMap Nominatim (ODbL)", updated: o.open_places.nominatim.newest,
    cadence_days: o.open_places.refresh_days, status: statusOf(o.open_places.nominatim.oldest ?? o.open_places.nominatim.newest, o.open_places.refresh_days * 2),
    detail: `${o.open_places.nominatim.covered.toLocaleString()} of ${o.open_places.places.toLocaleString()} places`, how: o.open_places.runner,
    action: { kind: "refresh", label: "Refresh all" } });
  items.push({ id: "open", group: "database", name: "Place facts (categories, aliases, closed)", source: "Overture Maps (CDLA/ODbL) + Foursquare Open Source Places (Apache 2.0)",
    updated: o.open_places.open.newest, cadence_days: o.open_places.refresh_days, status: statusOf(o.open_places.open.oldest ?? o.open_places.open.newest, o.open_places.refresh_days * 2),
    detail: `${o.open_places.open.covered.toLocaleString()} places`, how: o.open_places.runner, action: { kind: "workflow", label: "Run enrichment now" } });
  const p = await paid.overview().catch(() => null);
  items.push({ id: "foursquare_paid", group: "database", name: "Paid Foursquare place data (stored once, shared)", source: "Foursquare Places API",
    updated: null, cadence_days: null, status: p?.settings.enabled ? "fresh" : "off",
    detail: p ? `${p.stored.places.toLocaleString()} places, ${p.stored.discovery_cities} cities, ${p.stored.sites} sites stored · paid calls ${p.settings.enabled ? "on" : "off"}` : undefined,
    how: "never refreshed on its own; Admin › Data › Paid place data re-syncs after a cost estimate", action: null });
  // hosted copies
  const map = await basemap.chosen().catch(() => "openfreemap");
  const tiles = await tilesAge();
  items.push({ id: "tiles", group: "hosted", name: "Self-hosted map tiles (Protomaps planet)", source: "Protomaps daily build of OpenStreetMap (ODbL), in the primary bucket's tiles/",
    updated: tiles, cadence_days: 31, status: setting("map.tiles_path") ? statusOf(tiles, 31) : "off",
    detail: `map in use: ${map}${setting("map.tiles_path") ? "" : " · no Protomaps tiles path set"}`, how: "ia-protomaps in the operations repository on the 3rd (ia data refresh tiles)",
    action: setting("map.tiles_path") ? { kind: "workflow", label: "Refresh tiles now" } : null });
  const world = await fsqos.status();
  items.push({ id: "fsq_os", group: "hosted", name: "Foursquare Open Source Places, the whole world", source: "Foursquare OS Places on Hugging Face (Apache 2.0), as Parquet in the primary bucket's places/",
    updated: world.imported ? world.imported_at : null, cadence_days: 31, status: world.imported ? statusOf(world.imported_at, 45) : "unknown",
    detail: world.imported ? `release ${world.release} · ${world.places.toLocaleString()} places in ${world.countries} countries · ${world.categories.toLocaleString()} categories`
      : "not imported yet", how: "ia-fsq-os in the operations repository on the 12th", action: { kind: "workflow", label: "Import now" } });
  const backups = await archive.index().catch(() => [] as any[]);
  const lastData = backups.find((b) => b.scope !== "app");
  items.push({ id: "backups", group: "hosted", name: "Backups (database and members' archives)", source: "Cloudflare R2", updated: lastData?.at ?? null, cadence_days: 1,
    status: statusOf(lastData?.at ?? null, 7), detail: `${backups.length} kept`, how: "Admin › Backups schedule (ia backup start)", action: { kind: "backup", label: "Back up now" } });
  const off = await offline.summary();
  items.push({ id: "offline", group: "hosted", name: "Offline cache (read-only copy of every page served)", source: off.store, updated: null, cadence_days: null,
    status: off.objects ? "live" : "unknown", detail: `${off.objects.toLocaleString()} saved reads · ${(off.bytes / 1e6).toFixed(1)} MB${off.offline ? " · OFFLINE NOW" : ""}`,
    how: "written as pages are served (at most every 6 hours per page and viewer); used automatically when the database is down", action: null });
  // live sources
  const fsqDown = await archive.foursquareDown().catch(() => false);
  items.push({ id: "foursquare", group: "live", name: "Foursquare / Swarm check-ins", source: "Foursquare API v2 (real-time push + scheduled refresh)", updated: null, cadence_days: null,
    status: fsqDown ? "stale" : "live", detail: fsqDown ? "not answering: disaster mode (email sign-in, archives)" : "answering", how: "members sync on their own; Admin › Operations › Sync fleet", action: null });
  return { items, offline: off };
}

/** Start a refresh for one item. GitHub workflows need GITHUB_TOKEN (Actions: write) on the project. */
export async function refresh(id: string, source?: string): Promise<{ ok: boolean; message: string }> {
  if (id === "wikidata" || id === "nominatim") {
    const r = await datasources.forceRefresh(id, source);
    return { ok: true, message: `Marked ${r.marked.toLocaleString()} for refresh: ${r.when}.` };
  }
  if (id === "open" || id === "tiles" || id === "fsq_os") {
    const workflow = { open: "ia-places.yml", tiles: "ia-protomaps.yml", fsq_os: "ia-fsq-os.yml" }[id];   // jobs live in the operations repository
    if (id === "open") await datasources.forceRefresh("open");
    const token = env("GITHUB_TOKEN"), repo = setting("ops.repository");
    if (!token) return { ok: id === "open", message: `${id === "open" ? "Marked every place for refresh. " : ""}To start it now, give GITHUB_TOKEN Actions: write on ${repo}, or run: gh workflow run ${workflow} -R ${repo}` };
    const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`, { method: "POST",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2026-03-10", "User-Agent": USER_AGENT },
      body: JSON.stringify({ ref: "main" }), signal: AbortSignal.timeout(8000) }).catch(() => null);
    return r?.ok ? { ok: true, message: `Started the ${workflow} workflow on GitHub.` } : { ok: false, message: `GitHub didn't start ${workflow} (${r?.status ?? "no answer"}).` };
  }
  if (id === "backups") { await archive.start("backup", { scope: "data+app", tags: ["manual"], by: "ops" }); return { ok: true, message: "Backup started." }; }
  const d = manifest().datasets.find((x) => x.id === id);
  if (d) return { ok: false, message: `Bundled with the app: ${d.refresh}` };
  return { ok: false, message: `Nothing to refresh for “${id}”.` };
}
