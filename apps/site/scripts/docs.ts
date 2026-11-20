/**
 * The docs' look: one banner per page in the design system's poster style (night ground, atlas glow, mint-bright eyebrow, the compass mark, a topo pattern),
 * and a check that every doc starts with its banner and links only to files that exist.
 *   npx tsx scripts/docs.ts          write docs/assets/banner-*.svg
 *   npx tsx scripts/docs.ts --check  fail on a missing banner or a broken relative link (tests/docs.test.ts runs it too)
 * GitHub shows Markdown with its own fonts and colours, so the banners and the diagrams' palette carry the site's look.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
/** The design system's palette (web/src/index.css, docs/design-system.md). The mark keeps its own colours (sky ring, celadon sun). */
export const PALETTE = { night: "#0B1020", navy: "#0B1F4D", atlas: "#2453E0", sky: "#A9CCFF", mint: "#ACE1AF", emerald: "#6FBF8A", mintBright: "#8FE0B5", ink: "#0A0F1C" };
/** Mermaid diagrams in the docs use the same tokens as the site: atlas-soft nodes, atlas edges on nodes, ink text, ink-muted lines. */
const MERMAID_INIT = '%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#EEF3FF", "primaryTextColor": "#0A0F1C", "primaryBorderColor": "#2453E0", "lineColor": "#586274", "secondaryColor": "#E7F6EE", "tertiaryColor": "#F4F6F9", "fontFamily": "Inter, system-ui, sans-serif"}}}%%';

/** Every doc and its banner: file, title, and the line under it. */
export const PAGES: { file: string; slug: string; title: string; line: string; eyebrow: string }[] = [
  { file: "README.md", slug: "readme", eyebrow: "Open location community", title: "Internet Adventurer", line: "Everywhere you've been. Everything worth seeing. Free and open." },
  { file: "docs/README.md", slug: "docs", eyebrow: "Docs", title: "Documentation", line: "Every guide in one place: using it, building it, running it." },
  { file: "docs/getting-started.md", slug: "getting-started", eyebrow: "Explorers", title: "Getting started", line: "Sign in, let your history arrive, and find your way around." },
  { file: "docs/development.md", slug: "development", eyebrow: "Developers", title: "Development", line: "From a fresh clone to a running site, and how to change it well." },
  { file: "docs/architecture.md", slug: "architecture", eyebrow: "Developers", title: "Architecture", line: "How it's built and why, from the browser down to the bucket." },
  { file: "docs/how-it-works.md", slug: "how-it-works", eyebrow: "Developers", title: "How it works", line: "Sync, trips, scores, regions and the API, in detail." },
  { file: "docs/environment.md", slug: "environment", eyebrow: "Operators", title: "Environment", line: "Keys in the environment, everything else in the admin." },
  { file: "docs/bootstrap.md", slug: "bootstrap", eyebrow: "Developers", title: "Your laptop from zero", line: "A new Mac or Ubuntu laptop, locked down and ready to build, in an hour." },
  { file: "docs/deploy-from-zero.md", slug: "deploy-from-zero", eyebrow: "Operators", title: "From zero to production", line: "Accounts, domain, platforms and keys, in the order that works." },
  { file: "docs/self-hosting.md", slug: "self-hosting", eyebrow: "Operators", title: "Self-hosting", line: "The same site on your own Kubernetes cluster, Vercel optional." },
  { file: "docs/troubleshooting.md", slug: "troubleshooting", eyebrow: "Everyone", title: "Troubleshooting", line: "Symptoms, causes and fixes." },
  { file: "docs/design-system.md", slug: "design-system", eyebrow: "Developers", title: "Design system", line: "One look for the site, the docs and the admin: tokens, type and components." },
  { file: "docs/account-guide.md", slug: "account-guide", eyebrow: "Explorers", title: "Accounts & privacy", line: "Your account, your data and your choices, in plain words." },
  { file: "COMPLIANCE.md", slug: "compliance", eyebrow: "Policy", title: "Foursquare compliance", line: "How the site stays within Foursquare's terms." },
  ...["places", "story", "play", "community", "platform"].map((s) => ({ file: `docs/specs/${s}.md`, slug: `spec-${s}`, eyebrow: "Spec",
    title: { places: "Map & places", story: "Story & stats", play: "Play", community: "Community", platform: "Platform" }[s]!, line: "What it does, for whom, and how we know it works." })),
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
/** The compass mark (web/public/favicon.svg), placed at x, y and scaled. */
const mark = (x: number, y: number, s: number) => `<g transform="translate(${x} ${y}) scale(${s})">
<rect width="40" height="40" rx="11" fill="${PALETTE.navy}" stroke="${PALETTE.sky}" stroke-opacity=".25"/><circle cx="20" cy="20" r="13.5" fill="none" stroke="${PALETTE.sky}" stroke-width="1.2" opacity=".6"/>
<path d="M20 4.5V7.5M20 32.5V35.5M4.5 20H7.5M32.5 20H35.5" stroke="${PALETTE.sky}" stroke-width="1.2" stroke-linecap="round" opacity=".6"/>
<path d="M13 29.5V12" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/><path d="M17.6 29.5L23.4 11L29.2 29.5" fill="none" stroke="#fff" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"/>
<path d="M23.4 5.2L25.4 11L23.4 9.6L21.4 11Z" fill="url(#celadon)"/><path d="M19.8 23.6H27" stroke="url(#celadon)" stroke-width="2.4" stroke-linecap="round"/></g>`;

export function banner(p: (typeof PAGES)[number]) {
  const big = p.slug === "readme", w = 1200, h = big ? 300 : 200;
  const serif = "Inter, -apple-system, 'Segoe UI', system-ui, sans-serif", sans = "Inter, -apple-system, 'Segoe UI', system-ui, sans-serif";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(p.title)}: ${esc(p.line)}">
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${PALETTE.night}"/><stop offset="1" stop-color="${PALETTE.navy}"/></linearGradient>
<linearGradient id="celadon" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${PALETTE.mint}"/><stop offset="1" stop-color="${PALETTE.emerald}"/></linearGradient>
<radialGradient id="glow" cx=".85" cy=".2" r=".6"><stop offset="0" stop-color="${PALETTE.atlas}" stop-opacity=".35"/><stop offset="1" stop-color="${PALETTE.atlas}" stop-opacity="0"/></radialGradient>
</defs>
<rect width="${w}" height="${h}" rx="24" fill="url(#sky)"/><rect width="${w}" height="${h}" rx="24" fill="url(#glow)"/>
<g fill="none" stroke="#fff" stroke-opacity=".07" stroke-width="1.2">${topo(w - 170, h / 2, big ? 9 : 6, p.slug.length)}</g>
${mark(56, big ? 64 : 40, big ? 2.1 : 1.45)}
<text x="${big ? 168 : 132}" y="${big ? 92 : 62}" fill="${PALETTE.mintBright}" font-family="${sans}" font-size="${big ? 18 : 15}" font-weight="600" letter-spacing="3">${esc(p.eyebrow.toUpperCase())}</text>
<text x="${big ? 168 : 132}" y="${big ? 150 : 108}" fill="#fff" font-family="${serif}" font-size="${big ? 60 : 44}" font-weight="600" letter-spacing="-1">${esc(p.title)}</text>
<rect x="${big ? 168 : 132}" y="${big ? 172 : 124}" width="64" height="4" rx="2" fill="url(#celadon)"/>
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
    if (!existsSync(join(ROOT, "docs/assets", `banner-${p.slug}.svg`))) problems.push(`docs/assets/banner-${p.slug}.svg: missing (npx tsx scripts/docs.ts)`);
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
