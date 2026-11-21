/**
 * Deploy-time public cache. Runs after the web build (see vercel.json buildCommand):
 *
 * 1. JSON snapshots of every public endpoint (home, community, leaderboards, places, stickers, globe, numbers, the
 *    community roll-up and every public explorer's profile) under web/dist/snapshot/, served by the CDN. The app
 *    falls back to them when the API can't answer, and serves them first in minimal mode.
 * 2. Prerendered HTML for the public pages (Home, Community, Games, Built with, Privacy, Terms and every public
 *    profile): real headings and numbers in the page before any JavaScript runs, with per-page titles and
 *    descriptions. The SPA replaces the prerendered block as soon as it starts. Other routes use app.html.
 *
 * It never fails the build: without a database (or if it's unreachable) it writes the app shell and an empty manifest.
 */
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { fullTitle, jsonLd, ldScript, PAGES, SITE_ORIGIN as SITE, type PageMeta } from "../web/src/lib/seo.js";
import { PUBLIC_FLOWS as FLOWS, KIND_LABEL, PUBLIC_API } from "../web/src/lib/dataflows.js";

const DIST = join(dirname(fileURLToPath(import.meta.url)), "..", "web", "dist");
const write = (rel: string, body: string) => { const p = join(DIST, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, body); };
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const nf = new Intl.NumberFormat("en");
const n = (x: unknown) => (typeof x === "number" ? nf.format(x) : esc(x ?? "—"));

/** The file a snapshot of `path?query` lives in: the same rule the app uses to find it (keys sorted). */
export function snapshotFile(path: string, params: Record<string, string> = {}) {
  const q = Object.entries(params).filter(([, v]) => v !== "" && v != null).sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`).join("&");
  return `snapshot${path}${q ? `__${q.replace(/[^A-Za-z0-9=&_.-]/g, "_")}` : ""}.json`;
}

async function main() {
  if (!existsSync(join(DIST, "index.html"))) { console.log("snapshot: no web build, skipped"); return; }
  const shell = readFileSync(join(DIST, "index.html"), "utf8");
  // every route that isn't prerendered is served the plain app shell
  writeFileSync(join(DIST, "app.html"), shell);
  const manifest: { generated_at: string; files: string[]; error?: string } = { generated_at: new Date().toISOString(), files: [] };
  if (!process.env.DATABASE_URL) { manifest.error = "no DATABASE_URL at build"; write("snapshot/index.json", JSON.stringify(manifest)); console.log("snapshot: no database, shell only"); return; }

  (await import("../server/config.js")).override("limits.rate_limit_scale", 0);   // no rate limits for the prerender itself (never saved)
  const { createApp } = await import("../server/app.js");
  const { BOARD_METRICS } = await import("../server/routes/helpers.js");
  const { db } = await import("../server/db/client.js");
  const { sql } = await import("drizzle-orm");
  const app = createApp();
  const get = async (path: string, params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    try {
      const r = await app.request(`${SITE}${path}${qs ? `?${qs}` : ""}`, { headers: { "x-real-ip": "build" } });
      if (!r.ok) return null;
      const body = await r.text();
      write(snapshotFile(path, params), body);
      manifest.files.push(snapshotFile(path, params));
      return JSON.parse(body);
    } catch (e) { console.warn(`snapshot: ${path} failed:`, String(e).slice(0, 120)); return null; }
  };

  const [home, community, numbers, places, stickers] = await Promise.all([get("/api/v1/public/home"), get("/api/v1/community"),
    get("/api/v1/public/numbers"), get("/api/v1/community/places", { limit: "50" }), get("/api/v1/community/stickers")]);
  await get("/api/v1/community/globe");
  await get("/api/v1/public/archive/community.json");
  const boards: Record<string, any> = {};
  for (const by of BOARD_METRICS) boards[by] = await get("/api/v1/community/leaderboard", { by });
  const indexing = await get("/api/v1/public/indexing").catch(() => null);
  const handles = (await db().execute(sql`select handle from "user" where is_public = true and role in ('admin', 'member')
    and coalesce(banned, false) = false and handle is not null order by created_at limit 5000`).catch(() => ({ rows: [] }))).rows.map((r: any) => r.handle as string);
  const profiles: Record<string, any> = {};
  for (const h of handles) profiles[h] = await get(`/api/v1/community/explorers/${encodeURIComponent(h)}`);

  // ---------------------------------------------------------------- prerendered pages
  const robots = (people: boolean) => (indexing?.site && (!people || indexing?.people) ? "index, follow" : "noindex, nofollow");
  /** One prerendered page: its own title, description, canonical address, social cards and structured data, and real content. */
  const page = (path: string, o: { title?: string; description?: string; body: string; people?: boolean; image?: string;
    person?: { name: string; image?: string | null; homeCity?: string | null } }) => {
    const meta: PageMeta = { title: o.title ?? PAGES[path]?.title ?? "Internet Adventurer", description: o.description ?? PAGES[path]?.description ?? "" };
    const title = fullTitle(meta.title);
    let html = shell
      .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
      .replace(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${esc(meta.description)}" />`)
      .replace(/<meta name="robots" content="[^"]*" \/>/, `<meta name="robots" content="${robots(Boolean(o.people))}" />`)
      .replace(/<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${SITE}${path === "/" ? "/" : path}" />`)
      .replace(/<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${esc(title)}" />`)
      .replace(/<meta property="og:description" content="[^"]*" \/>/, `<meta property="og:description" content="${esc(meta.description)}" />`)
      .replace(/<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${SITE}${path}" />`)
      .replace(/<meta property="og:type" content="[^"]*" \/>/, `<meta property="og:type" content="${o.person ? "profile" : "website"}" />`)
      .replace(/<meta name="twitter:title" content="[^"]*" \/>/, `<meta name="twitter:title" content="${esc(title)}" />`)
      .replace(/<meta name="twitter:description" content="[^"]*" \/>/, `<meta name="twitter:description" content="${esc(meta.description)}" />`)
      .replace("</head>", `  <script type="application/ld+json" id="ld-json">${ldScript(jsonLd(path, meta, o.person ? { person: o.person } : undefined))}</script>\n  </head>`)
      .replace('<div id="root"></div>', `<div id="root"><main class="prerender" data-prerendered="${esc(manifest.generated_at)}">${o.body}</main></div>`);
    if (o.image) html = html.replace(/<meta property="og:image" content="[^"]*" \/>/, `<meta property="og:image" content="${esc(o.image)}" />`)
      .replace(/<meta name="twitter:image" content="[^"]*" \/>/, `<meta name="twitter:image" content="${esc(o.image)}" />`);
    write(path === "/" ? "index.html" : `${path.slice(1)}.html`, html);
    manifest.files.push(path === "/" ? "index.html" : `${path.slice(1)}.html`);
  };
  const nav = `<nav class="prerender-nav"><a href="/">Home</a> · <a href="/community">Community</a> · <a href="/games">Games</a> · <a href="/features">Features</a> · <a href="/use-cases">Use cases</a> · <a href="/built-with">Built with</a> · <a href="/open">About</a> · <a href="/legal">Legal</a> · <a href="/authentication/login">Sign in</a></nav>`;
  const t = community?.totals ?? {};
  const h = home?.headline?.reach ?? {};
  page("/", { body: `${nav}<h1>Everywhere you've been. Everything worth seeing.</h1><p>Internet Adventurer is the member-owned record of a life's places: bring your past from every app and device into one archive that's yours for good, see it as one map of real places, and share it only as precisely as you choose. Free, open data, private by default.</p><p><a href="/authentication/signup">Create your free account</a> · <a href="/authentication/login">Sign in</a></p>`
      + (home?.featured ? `<h2>${esc(home.featured.name)}'s atlas</h2><ul><li>${n(h.countries)} countries</li><li>${n(h.cities)} cities</li><li>${n(h.checkins)} checkins</li></ul>` : "")
      + `<p>${n(numbers?.explorers)} explorers · ${n(numbers?.checkins)} checkins · ${n(numbers?.countries)} countries · ${n(numbers?.sites)} reference places in ${n(numbers?.collections)} collections.</p>` });
  const lead = (boards.countries?.rows ?? []).slice(0, 20);
  page("/community", { description: `${n(t.members)} explorers, ${n(t.checkins)} checkins across ${n(t.countries)} countries: leaderboards, the community's best places and stickers.`,
    body: `${nav}<h1>Explorers</h1><p>${n(t.members)} explorers · ${n(t.checkins)} checkins · ${n(t.countries)} countries</p><h2>Most countries</h2><ol>`
      + (Array.isArray(lead) ? lead : []).map((r: any) => `<li><a href="/users/${esc(r.handle)}">${esc(r.name)}</a>: ${n(r.countries)} countries</li>`).join("")
      + `</ol><h2>The community's best places</h2><ol>${((places?.rows ?? places?.places ?? []) as any[]).slice(0, 20).map((p: any) => `<li>${esc(p.Name ?? p.name)}${p.City || p.city ? `, ${esc(p.City ?? p.city)}` : ""}</li>`).join("")}</ol>`
      + (stickers?.rarest?.length ? `<h2>Rarest stickers</h2><p>${stickers.rarest.slice(0, 12).map((s: any) => esc(s.name)).join(" · ")}</p>` : "") });
  page("/games", { body: `${nav}<h1>Play the world</h1><ul><li>Spin the globe for your next adventure</li><li>Place of the day: one mystery place, same for everyone</li><li>Guess where: pin five famous places</li><li>Higher or lower: taller, older, farther north?</li><li>Race friends live</li></ul>` });
  page("/built-with", { body: `${nav}<h1>Built with</h1><p>The member-owned record of a life's places, as a small, non-commercial app: SolidJS, Hono, Neon Postgres (row-level security), an OpenAPI platform with client libraries and MCP, an Expo phone app, Vercel Functions, Queues and Cron, Cloudflare R2 and Resend, on open data from Wikidata, OpenStreetMap, Overture, geoBoundaries, Natural Earth and Wikimedia Commons. Imports from Foursquare are Powered by Foursquare.</p>` });
  page("/features", { body: `${nav}<h1>Everything Internet Adventurer does, and it's all free.</h1><h2>Map &amp; places</h2><p>Explore map, best of, atlas, wonders, tastes, next journeys, lists, checkins.</p><h2>Story &amp; stats</h2><p>Your story, trips with journals and photos, passport, year in review, time machine, habits, friends.</p><h2>Play</h2><p>Daily guess, higher or lower, live races, challenges, bingo and quests, labs.</p><h2>Community</h2><p>The explorers' globe, leaderboards and public explorer pages.</p><h2>Under the hood</h2><p>Self-importing with every source kept, an open API and phone app, ⌘K search, every export, offline copies, row-level security, free.</p>` });
  page("/use-cases", { body: `${nav}<h1>What a record of your places is for.</h1><ul><li>Bring your history, keep it forever</li><li>Lifetime stats that really are lifetime</li><li>Remember every place, and who was there</li><li>Share each part as precisely as you choose</li><li>Your archive, for the tools you choose</li><li>Play with real places</li></ul><p>All of it is free.</p>` });
  // /open, /legal and /data: what each says, readable without the app
  for (const path of ["/open", "/open/philosophy", "/open/community", "/open/data", "/open/platform", "/open/source", "/open/federated", "/open/impact"])
    page(path, { body: `${nav}<h1>${esc(PAGES[path].title)}</h1><p>${esc(PAGES[path].description)}</p><p><a href="/open">Open</a> · <a href="/legal">Legal &amp; data flows</a></p>` });
  const flows = (Object.keys(KIND_LABEL) as (keyof typeof KIND_LABEL)[]).map((k) => `<h2>${esc(KIND_LABEL[k])}</h2><ul>${FLOWS.filter((f) => f.kind === k)
    .map((f) => `<li><a href="${esc(f.url)}">${esc(f.name)}</a>: ${esc(f.what)}. Terms: ${f.terms.map((t) => `<a href="${esc(t.url)}">${esc(t.label)}</a>`).join(", ")}</li>`).join("")}</ul>`).join("");
  page("/legal", { body: `${nav}<h1>Where every byte comes from, and the terms behind it</h1><p>${esc(PAGES["/legal"].description)}</p>${flows}<p><a href="/data">Data reference</a> · <a href="/privacy-policy">Privacy Policy</a> · <a href="/terms-of-use">Terms of Use</a></p>` });
  page("/data", { body: `${nav}<h1>The canonical data and API reference</h1>${flows}<h2>Public API</h2><ul>${PUBLIC_API.map((a) => `<li><code>${esc(a.path)}</code>: ${esc(a.what)}</li>`).join("")}</ul>` });
  // the legal pages: their sections as a table of contents, read from the page source (the full text loads with the app)
  // (or, when Admin › Content has replaced a page, the headings of its Markdown)
  const legal = async (file: string, path: string, h1: string, key: string) => {
    const o = await Promise.resolve(app.request(`${SITE}/api/v1/public/content/page/${key}`, { headers: { "x-real-ip": "build" } }))
      .then((r: Response) => (r.ok ? r.json() : null)).catch(() => null) as { markdown?: string | null } | null;
    if (o?.markdown) {
      const heads = [...o.markdown.matchAll(/^##\s+(.+?)\s*#*$/gm)].map((m) => m[1].replace(/[*_`]/g, ""));
      page(path, { body: `${nav}<h1>${esc(h1)}</h1><p>${esc(PAGES[path].description)}</p><ol>${heads.map((h) => `<li>${esc(h)}</li>`).join("")}</ol>` });
      return;
    }
    const src = readFileSync(join(DIST, "..", "src", "routes", file), "utf8");
    const secs = [...src.matchAll(/\{ id: "([a-z0-9-]+)", h: "([^"]+)"/g)];
    page(path, { body: `${nav}<h1>${esc(h1)}</h1><p>${esc(PAGES[path].description)}</p><ol>${secs.map((m) => `<li><a href="${path}#${m[1]}">${esc(m[2])}</a></li>`).join("")}</ol>` });
  };
  await legal("Privacy.tsx", "/privacy-policy", "Privacy Policy", "privacy");
  await legal("Terms.tsx", "/terms-of-use", "Terms of Use", "terms");
  page("/games/guess", { body: `${nav}<h1>Guess where</h1><p>${esc(PAGES["/games/guess"].description)}</p><p><a href="/games">More games</a></p>` });
  page("/games/higher-lower", { body: `${nav}<h1>Higher or lower</h1><p>${esc(PAGES["/games/higher-lower"].description)}</p><p><a href="/games">More games</a></p>` });
  for (const [handle, p] of Object.entries(profiles)) {
    if (!p) continue;
    const u = p.explorer ?? {}, s = { ...u, ...(p.headline?.reach ?? {}) };
    page(`/users/${handle}`, { people: true, image: u.photo ?? undefined, title: u.name ?? handle, person: { name: u.name ?? handle, image: u.photo, homeCity: u.home_city },
      description: `${u.name ?? handle}'s travels: ${n(s.countries)} countries, ${n(s.cities)} cities, ${n(s.checkins)} checkins.`,
      body: `${nav}<h1>${esc(u.name ?? handle)}</h1>${u.home_city ? `<p>${esc(u.home_city)}</p>` : ""}<ul><li>${n(s.countries)} countries</li><li>${n(s.cities)} cities</li><li>${n(s.checkins)} checkins</li></ul>` });
  }
  write("snapshot/index.json", JSON.stringify(manifest));
  console.log(`snapshot: ${manifest.files.length} files (${handles.length} profiles)`);
  process.exit(0);
}

main().catch((e) => {
  console.warn("snapshot: failed, keeping the app shell only:", String(e?.message ?? e).slice(0, 300));
  try { if (existsSync(join(DIST, "index.html")) && !existsSync(join(DIST, "app.html"))) copyFileSync(join(DIST, "index.html"), join(DIST, "app.html")); } catch { /* */ }
  process.exit(0);
});
