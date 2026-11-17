/**
 * What the "lost explorer" error pages say: the in-app 404 and error views (router.tsx) and the static 404.html and
 * 500.html (errorpage.tsx) all read from here, so every error looks and talks the same. Pure data and string helpers.
 */

export type ErrorKind = "not-found" | "server" | "update" | "offline";

export const SCENES: Record<ErrorKind, { eyebrow: string; title: string; body: string }> = {
  "not-found": { eyebrow: "404 · Off the map", title: "You've wandered off the map",
    body: "This trail doesn't lead anywhere. The page may have moved, or the link has a typo. Even great explorers take a wrong turn." },
  server: { eyebrow: "500 · Storm ahead", title: "Our expedition hit a storm",
    body: "Something broke on our side, not yours. Give it a moment and try again. If it keeps happening, send us the reference below." },
  update: { eyebrow: "New map", title: "A fresh map just arrived",
    body: "Internet Adventurer was updated while you were exploring. Reload to pick up the latest version." },
  offline: { eyebrow: "No signal", title: "No signal out here",
    body: "We can't reach Internet Adventurer right now. Check your connection, then try again." },
};

/** Where a lost explorer can go next. Every path is a real route (tests/lost.test.ts checks them against the router). */
export const DESTINATIONS = [
  { to: "/", label: "Home base", hint: "Your atlas and overview" },
  { to: "/games", label: "Games", hint: "Guess where, higher or lower" },
  { to: "/community", label: "Community", hint: "Leaderboards and explorers" },
  { to: "/features", label: "Features", hint: "Everything the app can do" },
] as const;

/** Short, true travel facts: one per visit, so a wrong turn still teaches something. */
export const FACTS = [
  "Vatican City is the world's smallest country, at about 0.44 km².",
  "Russia spans 11 time zones.",
  "France has 12 time zones, the most of any country, thanks to its overseas territories.",
  "Canada has the longest coastline of any country.",
  "Istanbul sits on two continents, split by the Bosphorus.",
  "Australia is wider from east to west than the Moon.",
  "Africa is the only continent in all four hemispheres.",
  "Lake Baikal holds about a fifth of the world's unfrozen fresh surface water.",
  "The scheduled flight from Westray to Papa Westray in Orkney takes under two minutes.",
  "Nepal's flag is the only national flag that isn't a rectangle.",
  "Venice is built on more than 100 small islands linked by bridges.",
  "Iceland has no native mosquitoes.",
  "The Sahara is nearly as large as the United States.",
  "Mount Everest still rises a few millimetres a year.",
];

export const pickFact = (random = Math.random) => FACTS[Math.floor(random() * FACTS.length) % FACTS.length];

/** Edit distance between two strings (Levenshtein), on a single rolling row. */
export function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length];
}

/**
 * The known page closest to a mistyped path ("/atals" → "/atlas"), or null when nothing is close enough. Paths with
 * parameters ($id) can't be guessed and are skipped; a match must be within a third of the path's length.
 */
export function closest(path: string, known: readonly string[]): string | null {
  const p = path.toLowerCase().replace(/\/+$/, "") || "/";
  let best: string | null = null, score = Infinity;
  for (const k of known) {
    if (k.includes("$") || k === p) continue;
    const d = distance(p, k);
    if (d < score) { best = k; score = d; }
  }
  return best && score <= Math.max(2, Math.floor(p.length / 3)) ? best : null;
}

/** Which scene an error gets: a stale build after a deploy, no network, or a plain failure. */
export function kindOf(error: unknown, online = typeof navigator === "undefined" ? true : navigator.onLine): ErrorKind {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  if (/dynamically imported module|Importing a module script failed|error loading dynamically imported/i.test(msg)) return "update";
  if (!online || /Failed to fetch|NetworkError|Load failed|network request failed/i.test(msg)) return "offline";
  return "server";
}

/** A request reference worth showing: Vercel fills ::vercel:REQUEST_ID:: in static pages, and an unfilled token is none. */
export const usableRef = (ref: string | null | undefined) => (ref && !ref.includes("::vercel:") ? ref.trim() || null : null);

/** Whether a path is one of the app's pages, given the router's patterns ("/lists/$listId" matches "/lists/abc"). */
export function isKnownPath(path: string, known: readonly string[]): boolean {
  const p = path.replace(/\/+$/, "") || "/";
  return known.some((k) => new RegExp(`^${k.replace(/[.*+?^{}()|[\]\\]/g, "\\$&").replace(/\$[A-Za-z_]+/g, "[^/]+")}$`).test(p));
}
