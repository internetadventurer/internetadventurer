/** The environment's canonical list (server/config.ts) stays true: every name the code reads is declared, every declared key
 * is read (or marked planned), docs/environment.md matches it, and every "steps" link lands on a real heading. */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ENVIRONMENT, RUNTIME_ENV } from "../server/config.js";
import { render } from "../scripts/env-doc.js";

const ROOT = resolve(import.meta.dirname, "..");
const files = (dir: string): string[] => readdirSync(join(ROOT, dir)).flatMap((f) => {
  const p = join(dir, f);
  return statSync(join(ROOT, p)).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
});
const SOURCES = [...files("server"), ...files("api"), ...files("bin"), "middleware.ts"].filter((f) => f !== join("server", "config.ts"));
const text = SOURCES.map((f) => readFileSync(join(ROOT, f), "utf8")).join("\n");
const declared = new Set([...ENVIRONMENT.map((e) => e.name), ...RUNTIME_ENV.map((r) => r.name)]);

describe("environment", () => {
  it("declares every name the code reads", () => {
    const read = new Set<string>();
    for (const m of text.matchAll(/(?:\b(?:env|key|has)\(\s*"([A-Z][A-Z0-9_]{2,})"|process\.env\.([A-Z][A-Z0-9_]{2,})|process\.env\[\s*"([A-Z][A-Z0-9_]{2,})"\s*\])/g))
      read.add(m[1] ?? m[2] ?? m[3]);
    const undeclared = [...read].filter((n) => !declared.has(n)).sort();
    expect(undeclared, "add these to ENVIRONMENT or RUNTIME_ENV in server/config.ts").toEqual([]);
  });

  it("reads every key it declares, unless it's marked planned", () => {
    const unread = ENVIRONMENT.filter((e) => !e.planned && !text.includes(`"${e.name}"`) && !text.includes(`env.${e.name}`)).map((e) => e.name);
    expect(unread, "nothing reads these: remove them, or mark them planned").toEqual([]);
    const planned = ENVIRONMENT.filter((e) => e.planned && text.includes(`"${e.name}"`)).map((e) => e.name);
    expect(planned, "these are read now: drop planned").toEqual([]);
  });

  it("has no duplicates, and each key says where it comes from", () => {
    const names = ENVIRONMENT.map((e) => e.name);
    expect(new Set(names).size).toBe(names.length);
    for (const e of ENVIRONMENT) {
      expect(e.from.length, e.name).toBeGreaterThan(3);
      if (e.how) expect(e.how, e.name).toMatch(/^https:\/\//);
    }
  });

  it("keeps docs/environment.md generated from it", () => {
    const doc = readFileSync(join(ROOT, "docs/environment.md"), "utf8");
    expect(render(doc) === doc, "run: npx tsx scripts/env-doc.ts").toBe(true);
  });

  it("links each key to a heading that exists", () => {
    const slug = (h: string) => h.toLowerCase().trim().replace(/[^\w\s-]/g, "").replace(/\s/g, "-");
    // Guides in the operations repository are checked against a checkout beside this one, when there is one.
    const OPS = "https://github.com/dustinwhittle/internetadventurer-operations/blob/main/";
    const opsRoot = join(ROOT, "..", "internetadventurer-operations");
    for (const e of ENVIRONMENT) {
      const [file, anchor] = e.guide.split("#");
      const path = file.startsWith(OPS) ? join(opsRoot, file.slice(OPS.length)) : join(ROOT, "docs", file);
      if (file.startsWith(OPS) && !existsSync(path)) continue;
      const doc = readFileSync(path, "utf8");
      if (anchor) expect(doc.split("\n").filter((l) => /^#{1,6} /.test(l)).map((l) => slug(l.replace(/^#+ /, ""))), `${e.name} → ${e.guide}`).toContain(anchor);
    }
  });
});
