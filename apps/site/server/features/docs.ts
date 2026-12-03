/**
 * Admin › Docs: the repository's documentation, readable inside the admin. The files ship with the server function
 * (vercel.json includeFiles) and are served only under /api/v1/admin/, so nothing here is public. Each admin section
 * names the guide that explains it (GUIDES), which is how the dashboards link to the docs.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { HTTPException } from "hono/http-exception";

// The docs live at the repository root. A deployed function has only apps/site, so the build copies them into
// apps/site/docs (scripts/stage-docs.ts); in a checkout the root copy is read, so edits show at once.
const ROOT = [new URL("../../../../docs/", import.meta.url), new URL("../../docs/", import.meta.url)].find((u) => existsSync(u)) ?? new URL("../../docs/", import.meta.url);
const GROUPS: [string, RegExp][] = [
  ["Start here", /^(README|getting-started|how-it-works|vision)\.md$/],
  ["Run it", /^(environment|troubleshooting|development)\.md$/],
  ["Members and policy", /^(account-guide)\.md$/],
  ["Build on it", /^(api|sdks|mobile|open-data|architecture|design-system)\.md$/],
  ["Product requirements", /^prd\//],
  ["Specs", /^specs\//],
];
/** The guide behind each admin section: a doc, and the heading to open it at when there is one. */
const GUIDES: Record<string, { doc: string; anchor?: string; label: string }> = {
  overview: { doc: "how-it-works.md", label: "How it works" },
  setup: { doc: "environment.md", label: "Environment and settings" },
  members: { doc: "account-guide.md", label: "Accounts and privacy" },
  analytics: { doc: "specs/publishing.md", anchor: "kpis-server-features-kpis-ts-admin-kpis", label: "What is counted" },
  kpis: { doc: "prd/product.md", anchor: "kpis", label: "KPIs and how each is measured" },
  developers: { doc: "api.md", label: "The API and developer platform" },
  operations: { doc: "troubleshooting.md", label: "Troubleshooting" },
  data: { doc: "architecture.md", label: "Architecture" },
  sources: { doc: "architecture.md", label: "Architecture" },
  costs: { doc: "architecture.md", label: "Architecture" },
  security: { doc: "architecture.md", label: "Architecture" },
  backups: { doc: "troubleshooting.md", label: "Troubleshooting" },
  content: { doc: "development.md", label: "Development" },
  settings: { doc: "environment.md", label: "Environment and settings" },
};

/** A doc with neither a heading nor a banner is named after its file, in sentence case. */
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
type Doc = { path: string; title: string; group: string; words: number };
let memo: { docs: Doc[]; text: Map<string, string> } | null = null;
function load() {
  if (memo) return memo;
  const text = new Map<string, string>();
  const walk = (dir: string) => {
    const at = new URL(dir, ROOT);
    if (!existsSync(at)) return;
    for (const e of readdirSync(at, { withFileTypes: true })) {
      if (e.isDirectory()) { if (e.name !== "assets") walk(`${dir}${e.name}/`); }
      else if (e.name.endsWith(".md")) text.set(`${dir}${e.name}`, readFileSync(new URL(`${dir}${e.name}`, ROOT), "utf8"));
    }
  };
  walk("");
  const docs = [...text].map(([path, t]) => ({ path, title: /^#\s+(.+)$/m.exec(t)?.[1]?.trim() ?? /^<img [^>]*alt="([^":]+)/.exec(t)?.[1]?.replace(/&amp;/g, "&").trim() ?? sentence(path.replace(/\.md$/, "").replace(/[-/]/g, " ")),
    group: GROUPS.find(([, re]) => re.test(path))?.[0] ?? "More", words: t.split(/\s+/).length }));
  const order = (d: Doc) => GROUPS.findIndex(([g]) => g === d.group);
  docs.sort((a, b) => (order(a) + 99) % 99 - (order(b) + 99) % 99 || a.path.localeCompare(b.path));
  return (memo = { docs, text });
}

export const list = () => ({ docs: load().docs, groups: [...GROUPS.map(([g]) => g), "More"], guides: GUIDES });
export function read(path: string) {
  const t = load().text.get(path);
  if (t == null) throw new HTTPException(404, { message: "No such doc." });
  // banners are decoration that lives in the repository; relative images can't be served from here
  return { path, title: load().docs.find((d) => d.path === path)!.title, markdown: t.replace(/^<img [^>]*>\s*$/gm, "").replace(/^!\[[^\]]*\]\((?!https?:)[^)]*\)\s*$/gm, "") };
}
/** Find a phrase across every doc: the lines it appears on, under their nearest heading. */
export function search(q: string) {
  const term = q.trim().toLowerCase().slice(0, 80);
  if (term.length < 2) return { hits: [] };
  const hits: { path: string; title: string; heading: string; line: string }[] = [];
  for (const d of load().docs) {
    let heading = d.title;
    for (const line of load().text.get(d.path)!.split("\n")) {
      const h = /^#{1,4}\s+(.+)$/.exec(line);
      if (h) heading = h[1].trim();
      if (line.toLowerCase().includes(term) && hits.length < 60) hits.push({ path: d.path, title: d.title, heading, line: line.trim().slice(0, 220) });
    }
  }
  return { hits };
}
