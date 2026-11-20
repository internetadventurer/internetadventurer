/**
 * One layout for every page: the frame (Layout.tsx .page-frame) sets the width (full, up to 1600px) and the vertical
 * rhythm (index.css), so pages don't set their own. Dialog-like pages (sign-in, the consent screen, an invitation,
 * an error) keep a narrow card.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith(".tsx") ? [join(dir, e.name)] : []));
const DIALOGS = new Set(["Login.tsx", "OAuthConsent.tsx", "Invite.tsx", "ErrorScene.tsx", "SharedJournal.tsx", "Layout.tsx"]);

describe("layout", () => {
  it("no page narrows itself or sets a section gap of its own beyond the scale", () => {
    const bad: string[] = [];
    for (const f of walk("web/src")) {
      if (DIALOGS.has(f.split("/").pop()!)) continue;
      const s = readFileSync(f, "utf8");
      for (const m of s.matchAll(/mx-auto[^"`]*max-w-(xl|2xl|3xl|4xl|5xl|6xl|7xl)|\bspace-y-(10|12|16)\b/g)) bad.push(`${f}: ${m[0]}`);
    }
    expect(bad).toEqual([]);
  });
  it("the frame is full width up to 1600px and stacks pages on the shared rhythm", () => {
    expect(readFileSync("web/src/components/Layout.tsx", "utf8")).toContain('class="page-frame mx-auto w-full max-w-[1600px]');
    const css = readFileSync("web/src/index.css", "utf8");
    expect(css).toMatch(/--space-header: 1\.5rem; --space-section: 2rem; --space-group: 1rem; --space-card: \.75rem;/);
    expect(css).toContain(".page-frame { display: flex; flex-direction: column; gap: var(--space-section); }");
  });
});
