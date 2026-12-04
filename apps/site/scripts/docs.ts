/**
 * The docs' look: one banner per page in the design system's poster style (night ground lit by the horizon colours, the mark, a topo pattern),
 * and a check that every doc starts with its banner and links only to files that exist.
 *   pnpm exec tsx scripts/docs.ts          write docs/assets/banner-*.svg
 *   pnpm exec tsx scripts/docs.ts --check  fail on a missing banner or a broken relative link (tests/docs.test.ts runs it too)
 * GitHub shows Markdown with its own fonts and colours, so the banners and the diagrams' palette carry the site's look.
 */
import { existsSync, readdirSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");   // the repository root: docs/, README.md, COMPLIANCE.md
/** The design system's palette (web/src/index.css, docs/design-system.md): the night ground and the horizon gradient. */
export const PALETTE = { night: "#0E0B24", indigo: "#5B4BFF", violet: "#C04BFF", coral: "#FF6A4D", sky: "#C9C2FF", ink: "#0B0B1A" };
/** Mermaid diagrams in the docs use the same tokens as the site: atlas-soft nodes, atlas edges on nodes, ink text, ink-muted lines. */
const MERMAID_INIT = '%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#EEEDFF", "primaryTextColor": "#0B0B1A", "primaryBorderColor": "#5B4BFF", "lineColor": "#5A5B70", "secondaryColor": "#E3F8F2", "tertiaryColor": "#F5F5FA", "fontFamily": "Inter, system-ui, sans-serif"}}}%%';

/** Every doc and its banner: file, title, and the line under it. */
export const PAGES: { file: string; slug: string; title: string; line: string; eyebrow: string }[] = [
  { file: "README.md", slug: "readme", eyebrow: "Open location community", title: "Internet Adventurer", line: "Everywhere you've been. Everything worth seeing. Free and open." },
  { file: "docs/README.md", slug: "docs", eyebrow: "Docs", title: "Documentation", line: "Every guide in one place: using it, building it, running it." },
  { file: "docs/getting-started.md", slug: "getting-started", eyebrow: "Explorers", title: "Getting started", line: "Sign in, let your history arrive, and find your way around." },
  { file: "docs/development.md", slug: "development", eyebrow: "Developers", title: "Development", line: "From a fresh clone to a running site, and how to change it well." },
  { file: "docs/architecture.md", slug: "architecture", eyebrow: "Developers", title: "Architecture", line: "How it's built and why, from the browser down to the bucket." },
  { file: "docs/how-it-works.md", slug: "how-it-works", eyebrow: "Developers", title: "How it works", line: "Sync, trips, scores, regions and the API, in detail." },
  { file: "docs/sdks.md", slug: "sdks", eyebrow: "Developers", title: "Client libraries", line: "Seven languages from one OpenAPI document, tested in each, released together." },
  { file: "docs/open-data.md", slug: "open-data", eyebrow: "Data", title: "Open place research", line: "Criteria, sourced values, rankings, moving, authorities and the atlas, from our own open data repository." },
  { file: "docs/mobile.md", slug: "mobile", eyebrow: "Developers", title: "The phone app", line: "Sign in, check in and look back, on iPhone and Android, through the public API." },
  { file: "docs/environment.md", slug: "environment", eyebrow: "Operators", title: "Environment", line: "Keys in the environment, everything else in the admin." },
  { file: "docs/troubleshooting.md", slug: "troubleshooting", eyebrow: "Everyone", title: "Troubleshooting", line: "Symptoms, causes and fixes." },
  { file: "docs/design-system.md", slug: "design-system", eyebrow: "Developers", title: "Design system", line: "One look for the site, the docs and the admin: tokens, type and components." },
  { file: "docs/account-guide.md", slug: "account-guide", eyebrow: "Explorers", title: "Accounts & privacy", line: "Your account, your data and your choices, in plain words." },
  { file: "docs/api.md", slug: "api", eyebrow: "Developers", title: "The API", line: "open data, your own history, and apps that act for you." },
  { file: "docs/vision.md", slug: "vision", eyebrow: "Product", title: "Vision", line: "what we're building, and the rules we keep while building it." },
  { file: "docs/governance.md", slug: "governance", eyebrow: "Policy", title: "Governance", line: "who owns what, who runs it, and where it's going." },
  { file: "docs/giving-back.md", slug: "giving-back", eyebrow: "Data", title: "Giving back", line: "the open map communities we build on, and how we return the favour." },
  { file: "docs/engineering.md", slug: "engineering", eyebrow: "Contributors", title: "How we build", line: "small checked steps, separate builders and reviewers, standards for every layer." },
  { file: "docs/contributing.md", slug: "contributing", eyebrow: "Everyone", title: "Contributing", line: "add what you know, with its source, as open data." },
  { file: "docs/localization.md", slug: "localization", eyebrow: "Developers", title: "Localization", line: "the site in your language." },
  { file: "COMPLIANCE.md", slug: "compliance", eyebrow: "Policy", title: "Foursquare compliance", line: "How the site stays within Foursquare's terms." },
  ...["places", "story", "play", "community", "platform"].map((s) => ({ file: `docs/specs/${s}.md`, slug: `spec-${s}`, eyebrow: "Spec",
    title: { places: "Map & places", story: "Story & stats", play: "Play", community: "Community", platform: "Platform" }[s]!, line: "What it does, for whom, and how we know it works." })),
  // every PRD and research note shares one banner per folder
  ...(["prd", "research"] as const).flatMap((dir) => (existsSync(join(ROOT, "docs", dir)) ? readdirSync(join(ROOT, "docs", dir)) : []).filter((f) => f.endsWith(".md")).sort()
    .map((f) => dir === "prd"
      ? { file: `docs/prd/${f}`, slug: "prd", eyebrow: "PRD", title: "Product requirements", line: "what we're building next, and how." }
      : { file: `docs/research/${f}`, slug: "research", eyebrow: "Research", title: "Research", line: "what we found, and where it came from." })),
];

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
/** A topographic pattern: wobbly concentric rings, the same every time (no randomness). */
function topo(cx: number, cy: number, rings: number, seed: number) {
  const out: string[] = [];
  for (let r = 1; r <= rings; r++) {
    const pts: string[] = [];
    for (let a = 0; a <= 64; a++) {
      const t = (a / 64) * Math.PI * 2;
      const k = r * 26 * (1 + 0.12 * Math.sin(3 * t + seed + r * 0.7) + 0.06 * Math.cos(5 * t - seed));
      pts.push(`${(cx + Math.cos(t) * k * 1.6).toFixed(1)},${(cy + Math.sin(t) * k).toFixed(1)}`);
    }
    out.push(`<polyline points="${pts.join(" ")}"/>`);
  }
  return out.join("");
}
/** The mark (web/public/favicon.svg: a trail of dots to a pin on the horizon gradient), placed at x, y and scaled. */
const mark = (x: number, y: number, s: number) => `<g transform="translate(${x} ${y}) scale(${s})">
<rect width="64" height="64" rx="18" fill="url(#horizon)"/>
<path d="M14 48c6 0 8-6 13-9s11-1 15-6 2-11 2-11" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="3.2" stroke-linecap="round" stroke-dasharray="0.1 7"/>
<circle cx="14" cy="48" r="3.4" fill="#fff"/>
<path d="M44 9.5c-6.1 0-11 4.8-11 10.8 0 7.6 9.4 15.1 10.1 15.7.5.4 1.3.4 1.8 0 .7-.6 10.1-8.1 10.1-15.7 0-6-4.9-10.8-11-10.8Z" fill="#fff"/>
<circle cx="44" cy="20.3" r="4.2" fill="url(#horizon)"/></g>`;

export function banner(p: (typeof PAGES)[number]) {
  const big = p.slug === "readme", w = 1200, h = big ? 300 : 200;
  const display = "'Bricolage Grotesque', Inter, -apple-system, 'Segoe UI', system-ui, sans-serif", sans = "Inter, -apple-system, 'Segoe UI', system-ui, sans-serif";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(p.title)}: ${esc(p.line)}">
<defs>
<linearGradient id="horizon" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${PALETTE.indigo}"/><stop offset=".55" stop-color="${PALETTE.violet}"/><stop offset="1" stop-color="${PALETTE.coral}"/></linearGradient>
<radialGradient id="l1" cx=".9" cy="0" r=".7"><stop offset="0" stop-color="${PALETTE.violet}" stop-opacity=".5"/><stop offset="1" stop-color="${PALETTE.violet}" stop-opacity="0"/></radialGradient>
<radialGradient id="l2" cx="0" cy="1" r=".8"><stop offset="0" stop-color="${PALETTE.indigo}" stop-opacity=".55"/><stop offset="1" stop-color="${PALETTE.indigo}" stop-opacity="0"/></radialGradient>
<radialGradient id="l3" cx="1" cy="1" r=".5"><stop offset="0" stop-color="${PALETTE.coral}" stop-opacity=".4"/><stop offset="1" stop-color="${PALETTE.coral}" stop-opacity="0"/></radialGradient>
</defs>
<rect width="${w}" height="${h}" rx="24" fill="${PALETTE.night}"/><rect width="${w}" height="${h}" rx="24" fill="url(#l2)"/><rect width="${w}" height="${h}" rx="24" fill="url(#l1)"/><rect width="${w}" height="${h}" rx="24" fill="url(#l3)"/>
<g fill="none" stroke="#fff" stroke-opacity=".07" stroke-width="1.2">${topo(w - 170, h / 2, big ? 9 : 6, p.slug.length)}</g>
${mark(56, big ? 64 : 40, big ? 1.3 : 0.9)}
<text x="${big ? 168 : 132}" y="${big ? 92 : 62}" fill="${PALETTE.sky}" font-family="${sans}" font-size="${big ? 18 : 15}" font-weight="700" letter-spacing="3">${esc(p.eyebrow.toUpperCase())}</text>
<text x="${big ? 168 : 132}" y="${big ? 150 : 108}" fill="#fff" font-family="${display}" font-size="${big ? 62 : 46}" font-weight="800" letter-spacing="-1.5">${esc(p.title)}</text>
<rect x="${big ? 168 : 132}" y="${big ? 172 : 124}" width="72" height="5" rx="2.5" fill="url(#horizon)"/>
<text x="${big ? 168 : 132}" y="${big ? 214 : 158}" fill="#fff" fill-opacity=".78" font-family="${sans}" font-size="${big ? 22 : 18}">${esc(p.line)}</text>
${big ? `<text x="168" y="256" fill="${PALETTE.sky}" font-family="${sans}" font-size="17">internetadventurer.com</text>` : ""}
</svg>
`;
}

/** The Markdown that starts each page: its banner (with alt text) linking home. */
export const header = (p: (typeof PAGES)[number]) => {
  const rel = relative(dirname(join(ROOT, p.file)), join(ROOT, "docs/assets", `banner-${p.slug}.svg`));
  return `<img src="${rel}" alt="${esc(p.title)}: ${esc(p.line)}" width="100%" />`;
};

/** Problems with the docs: a page without its banner, a diagram off the design system's palette, or a relative link to a file that doesn't exist. */
export function check(): string[] {
  const problems: string[] = [];
  for (const p of PAGES) {
    const path = join(ROOT, p.file);
    if (!existsSync(path)) { problems.push(`${p.file}: missing`); continue; }
    const md = readFileSync(path, "utf8");
    if (!md.startsWith(header(p))) problems.push(`${p.file}: doesn't start with its banner (${header(p)})`);
    for (const m of md.matchAll(/%%\{init:.*?\}%%/g)) if (m[0] !== MERMAID_INIT) problems.push(`${p.file}: a diagram uses its own colours; use the design system's (MERMAID_INIT in scripts/docs.ts)`);
    if (!existsSync(join(ROOT, "docs/assets", `banner-${p.slug}.svg`))) problems.push(`docs/assets/banner-${p.slug}.svg: missing (pnpm exec tsx scripts/docs.ts)`);
    for (const m of md.matchAll(/\]\((?!https?:|mailto:|#)([^)\s]+)\)|src="(?!https?:)([^"]+)"/g)) {
      const target = (m[1] ?? m[2]).split("#")[0];
      if (target && !existsSync(resolve(dirname(path), target))) problems.push(`${p.file}: broken link ${target}`);
    }
  }
  return problems;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  if (process.argv.includes("--check")) {
    const problems = check();
    for (const x of problems) console.error(x);
    process.exit(problems.length ? 1 : 0);
  }
  mkdirSync(join(ROOT, "docs/assets"), { recursive: true });
  for (const p of PAGES) writeFileSync(join(ROOT, "docs/assets", `banner-${p.slug}.svg`), banner(p));
  console.log(`wrote ${PAGES.length} banners to docs/assets/`);
}
