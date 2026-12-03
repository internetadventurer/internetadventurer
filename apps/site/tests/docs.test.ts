/** The docs stay whole: every page starts with its banner, every banner exists, every relative link resolves. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { banner, check, PAGES, ROOT } from "../scripts/docs.js";

describe("docs", () => {
  it("has a banner first on every page and no broken relative links", () => {
    expect(check()).toEqual([]);
  });
  it("keeps the committed banners in step with the generator", () => {
    for (const p of PAGES) expect(readFileSync(join(ROOT, "docs/assets", `banner-${p.slug}.svg`), "utf8"), p.slug).toBe(banner(p));
  });
});
