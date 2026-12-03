/**
 * @purpose Copy the repository's docs (../../docs) into apps/site/docs, where the server function can read them.
 * @why  Vercel builds from apps/site and bundles only files under it; the docs stay one copy at the repository root, and
 *       this staged copy (git-ignored) is what ships. Admin › Docs reads it (server/features/docs.ts).
 *
 *   tsx scripts/stage-docs.ts     (the site's build step; Vercel's build command runs it too)
 */
import { cpSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";

const SITE = join(import.meta.dirname, "..");
const from = join(SITE, "..", "..", "docs");
const to = join(SITE, "docs");
if (!existsSync(from)) { console.error(`stage-docs: ${from} is missing; run this from a full checkout`); process.exit(1); }
rmSync(to, { recursive: true, force: true });
cpSync(from, to, { recursive: true, filter: (p) => !p.includes("/assets/") || p.endsWith(".svg") });
console.log("stage-docs: copied docs/ into apps/site/docs");
