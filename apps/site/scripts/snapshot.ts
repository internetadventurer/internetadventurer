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

const DIST = join(dirname(fileURLToPath(import.meta.url)), "..", "web", "dist");
const SITE = "https://internetadventurer.com";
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
  const page = (path: string, o: { title: string; description: string; body: string; people?: boolean; image?: string }) => {
    let html = shell
      .replace(/<title>[^<]*<\/title>/, `<title>${esc(o.title)}</title>`)
      .replace(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${esc(o.description)}" />`)
      .replace(/<meta name="robots" content="[^"]*" \/>/, `<meta name="robots" content="${robots(Boolean(o.people))}" />`)
      .replace(/<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${SITE}${path === "/" ? "/" : path}" />`)
      .replace(/<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${esc(o.title)}" />`)
      .replace(/<meta property="og:description" content="[^"]*" \/>/, `<meta property="og:description" content="${esc(o.description)}" />`)
      .replace(/<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${SITE}${path}" />`)
      .replace('<div id="root"></div>', `<div id="root"><main class="prerender" data-prerendered="${esc(manifest.generated_at)}">${o.body}</main></div>`);
    if (o.image) html = html.replace(/<meta property="og:image" content="[^"]*" \/>/, `<meta property="og:image" content="${esc(o.image)}" />`);
    write(path === "/" ? "index.html" : `${path.slice(1)}.html`, html);
    manifest.files.push(path === "/" ? "index.html" : `${path.slice(1)}.html`);
  };
  const nav = `<nav class="prerender-nav"><a href="/">Home</a> · <a href="/community">Community</a> · <a href="/games">Games</a> · <a href="/features">Features</a> · <a href="/use-cases">Use cases</a> · <a href="/built-with">Built with</a> · <a href="/authentication/login">Sign in</a></nav>`;
  const t = community?.totals ?? {};
  const h = home?.headline?.reach ?? {};
  page("/", { title: "Internet Adventurer", description: "Your Foursquare & Swarm checkins as a living atlas: every country and city on a 3D globe, the places you lived and loved, the world's wonders you've seen, games, and your next trip planned day by day.",
    body: `${nav}<h1>Map everywhere you've ever been.</h1><p>Internet Adventurer turns years of Foursquare &amp; Swarm checkins into a living atlas.</p>`
      + (home?.featured ? `<h2>${esc(home.featured.name)}'s atlas</h2><ul><li>${n(h.countries)} countries</li><li>${n(h.cities)} cities</li><li>${n(h.checkins)} checkins</li></ul>` : "")
      + `<p>${n(numbers?.explorers)} explorers · ${n(numbers?.checkins)} checkins · ${n(numbers?.countries)} countries · ${n(numbers?.sites)} reference places in ${n(numbers?.collections)} collections.</p>` });
  const lead = (boards.countries?.rows ?? []).slice(0, 20);
  page("/community", { title: "Community · Internet Adventurer", description: `${n(t.members)} explorers, ${n(t.checkins)} checkins across ${n(t.countries)} countries: leaderboards, the community's best places and stickers.`,
    body: `${nav}<h1>Explorers</h1><p>${n(t.members)} explorers · ${n(t.checkins)} checkins · ${n(t.countries)} countries</p><h2>Most countries</h2><ol>`
      + (Array.isArray(lead) ? lead : []).map((r: any) => `<li><a href="/u/${esc(r.handle)}">${esc(r.name)}</a>: ${n(r.countries)} countries</li>`).join("")
      + `</ol><h2>The community's best places</h2><ol>${((places?.rows ?? places?.places ?? []) as any[]).slice(0, 20).map((p: any) => `<li>${esc(p.Name ?? p.name)}${p.City || p.city ? `, ${esc(p.City ?? p.city)}` : ""}</li>`).join("")}</ol>`
      + (stickers?.rarest?.length ? `<h2>Rarest stickers</h2><p>${stickers.rarest.slice(0, 12).map((s: any) => esc(s.name)).join(" · ")}</p>` : "") });
  page("/games", { title: "Games · Internet Adventurer", description: "Spin the globe, today's Place of the day, Guess where the world's wonders are, Higher or lower, and live races with friends. Free to play.",
    body: `${nav}<h1>Play the world</h1><ul><li>Spin the globe for your next adventure</li><li>Place of the day: one mystery place, same for everyone</li><li>Guess where: pin five famous places</li><li>Higher or lower: taller, older, farther north?</li><li>Race friends live</li></ul>` });
  page("/built-with", { title: "Built with · Internet Adventurer", description: "How Internet Adventurer is made: SolidJS, Hono, Postgres with row-level security, Vercel, Cloudflare R2 backups, open data from Wikidata, OpenStreetMap and more.",
    body: `${nav}<h1>Built with</h1><p>A small, non-commercial app on SolidJS, Hono, Neon Postgres (row-level security), Vercel Functions, Queues and Cron, Cloudflare R2 backups and Resend email, standing on open data from Wikidata, OpenStreetMap, geoBoundaries, Natural Earth and Wikimedia Commons.</p>` });
  page("/features", { title: "Features · Internet Adventurer", description: "Everything Internet Adventurer does with your Foursquare and Swarm history, and it's all free: maps, atlas, trips, passport, year in review, games, search, exports and offline.",
    body: `${nav}<h1>Everything Internet Adventurer does, and it's all free.</h1><h2>Map &amp; places</h2><p>Explore map, best of, atlas, wonders, tastes, next journeys, lists, checkins.</p><h2>Story &amp; stats</h2><p>Your story, trips with journals and photos, passport, year in review, time machine, habits, friends.</p><h2>Play</h2><p>Daily guess, higher or lower, live races, challenges, bingo and quests, labs.</p><h2>Community</h2><p>The explorers' globe, leaderboards and public explorer pages.</p><h2>Under the hood</h2><p>Self-syncing, ⌘K search, every export, offline copies, row-level security, free.</p>` });
  page("/use-cases", { title: "Use cases · Internet Adventurer", description: "Never lose a decade of travel, see your whole world at once, relive trips automatically, plan the next one, and play with real places. Free.",
    body: `${nav}<h1>Your travel history, finally doing something for you.</h1><ul><li>Never lose a decade of travel</li><li>See your whole world at once</li><li>Relive trips, automatically</li><li>Plan the next one from what you saved</li><li>Play with real places</li><li>Share as much or as little as you like</li></ul><p>All of it is free.</p>` });
  page("/privacy-policy", { title: "Privacy Policy · Internet Adventurer", description: "What Internet Adventurer collects, why, who processes it, and how to delete it.", body: `${nav}<h1>Privacy Policy</h1><p>Loading the full policy…</p>` });
  page("/terms-of-use", { title: "Terms of Use · Internet Adventurer", description: "The terms for using Internet Adventurer.", body: `${nav}<h1>Terms of Use</h1><p>Loading the full terms…</p>` });
  for (const [handle, p] of Object.entries(profiles)) {
    if (!p) continue;
    const u = p.explorer ?? {}, s = { ...u, ...(p.headline?.reach ?? {}) };
    page(`/u/${handle}`, { people: true, image: u.photo ?? undefined, title: `${u.name ?? handle} · Internet Adventurer`,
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
