/**
 * Content overrides: everything an administrator can change from Admin › Content without a deploy. The data files the
 * loaders read (rankings, mappings, curated collections), the public text files (llms.txt, humans.txt, extra robots.txt
 * rules), the site's own pages (Privacy, Terms, the Open pages) and email templates in Markdown, and the images (the
 * logo, the social preview, the icons).
 *
 * Like a building's noticeboard over a printed sign: the file in the repository is the printed sign and stays the
 * default and the fallback; a notice pinned over it (an override) is what people read until it's taken down ("reset to
 * default"). Every change is a version in content_versions with who made it, when and why, so any two can be compared
 * and any one restored. Text is kept in the database; images go to the primary bucket under content/ (content-addressed,
 * so restoring an old version reuses its file). Reads go through current(): a short in-process cache (30 seconds, cleared
 * on this server when it saves), and the default whenever the database or the bucket can't answer.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { db, queryOne, queryRows } from "../db/client.js";
import { nowInt } from "../db/kv.js";
import * as offline from "./offline.js";
import * as storage from "./storage.js";
import { stateGet, stateSet } from "./settings.js";
import { EMAIL_TEMPLATES, checkTemplate, type EmailTemplate } from "./email-templates.js";
import { checkCollections, checkImage, checkMappings, checkRankings, checkRobots, checkText, IMAGE_TYPES, parseJson, type ImageRule } from "./content-checks.js";
import { diff } from "./diff.js";

type Kind = "json" | "text" | "markdown" | "email" | "image";
type Group = "data" | "public" | "pages" | "email" | "images";
export type Item = {
  key: string; kind: Kind; group: Group; label: string; help: string;
  file?: string;                  // the default, in the repository (none: built into the app, or empty)
  builtin?: string;               // what the default is when it's built into the app rather than a file
  url?: string;                   // where the public sees it
  type: string;                   // the content type it's served as
  image?: ImageRule; template?: EmailTemplate;
  check?: (text: string) => void;
  changed?: () => Promise<unknown>;
};
const GROUPS: { id: Group; label: string; help: string }[] = [
  { id: "pages", label: "Site pages", help: "Markdown that replaces a page's built-in text. Reset to default brings the built-in page back." },
  { id: "email", label: "Email templates", help: "A Subject: line, a blank line, then the message in Markdown. {{placeholders}} are filled in when it's sent; required ones can't be removed." },
  { id: "public", label: "Public text files", help: "Served at the site's root for people and crawlers." },
  { id: "images", label: "Images", help: "The logo, the social preview and the icons. Each is checked for its format and size before it's used." },
  { id: "data", label: "Data files", help: "The reference data the site loads, as JSON. Each save is checked for the shape the loader reads." },
];

const ROOT = new URL("../../", import.meta.url);
/** A default from the repository; a missing file (a deployment that left it out) is logged and reads as empty. */
function repoFile(file: string) {
  try { return readFileSync(new URL(file, ROOT)); }
  catch (e) { console.error(`content: the default ${file} is missing from this deployment`, String(e).slice(0, 120)); return null; }
}
const repoText = (file: string) => repoFile(file)?.toString("utf8") ?? "";
const repoBytes = (file: string) => { const b = repoFile(file); return b ? new Uint8Array(b) : null; };
const defaults = new Map<string, string>();
/** The text in the repository (or "" when the default is built in). */
const defaultText = (it: Item) => {
  if (!it.file) return it.template?.text ?? "";
  if (!defaults.has(it.key)) defaults.set(it.key, repoText(it.file));
  return defaults.get(it.key)!;
};
const jsonOf = (it: Item) => JSON.parse(defaultText(it));

const page = (key: string, label: string, url: string, builtin: string): Item => ({ key, kind: "markdown", group: "pages", label, url, type: "text/markdown",
  help: `Replaces the built-in text of ${url}. Start from the built-in page to keep its sections, then change what you need.`, builtin });
const icon = (key: string, label: string, file: string, size: number, help: string): Item => ({ key, kind: "image", group: "images", label, file, url: `/${file.split("/").pop()}`,
  type: "image/png", help, image: { formats: ["png"], width: size, height: size, maxBytes: 512 * 1024 } });

export const ITEMS: Item[] = [
  // site pages
  page("privacy", "Privacy Policy", "/privacy-policy", "web/src/routes/Privacy.tsx"),
  page("terms", "Terms of Use", "/terms-of-use", "web/src/routes/Terms.tsx"),
  page("open", "Open: overview (about)", "/open", "web/src/routes/Open.tsx"),
  page("open-philosophy", "Open: philosophy", "/open/philosophy", "web/src/routes/Open.tsx"),
  page("open-community", "Open: community", "/open/community", "web/src/routes/Open.tsx"),
  page("open-data", "Open: data", "/open/data", "web/src/routes/Open.tsx"),
  page("open-platform", "Open: platform", "/open/platform", "web/src/routes/Open.tsx"),
  page("open-source", "Open: source", "/open/source", "web/src/routes/Open.tsx"),
  page("open-federated", "Open: federated", "/open/federated", "web/src/routes/Open.tsx"),
  page("open-impact", "Open: impact", "/open/impact", "web/src/routes/Open.tsx"),
  page("open-vision", "Open: vision", "/open/vision", "web/src/routes/Open.tsx"),
  page("open-research", "Open: research", "/open/research", "web/src/routes/Open.tsx"),
  // email templates
  ...EMAIL_TEMPLATES.map((t): Item => ({ key: t.key, kind: "email", group: "email", label: t.label, help: t.when, type: "text/markdown", template: t,
    builtin: "server/features/email-templates.ts", check: (text) => checkTemplate(t, text) })),
  // public text files
  { key: "llms", kind: "text", group: "public", label: "llms.txt", file: "web/public/llms.txt", url: "/llms.txt", type: "text/plain; charset=utf-8",
    help: "What the site is and where things are, for AI assistants (llmstxt.org).", check: (t) => checkText(t) },
  { key: "humans", kind: "text", group: "public", label: "humans.txt", file: "web/public/humans.txt", url: "/humans.txt", type: "text/plain; charset=utf-8",
    help: "Who builds the site and with what (humanstxt.org).", check: (t) => checkText(t) },
  { key: "robots", kind: "text", group: "public", label: "robots.txt additions", url: "/robots.txt", type: "text/plain; charset=utf-8", builtin: "server/features/settings.ts",
    help: "Extra rules added after the site's own (for example a crawler to keep out). Only added while search indexing is on: with it off, robots.txt keeps everything out.",
    check: (t) => checkRobots(t) },
  // images
  { key: "logo", kind: "image", group: "images", label: "Logo", url: "/api/v1/public/content/logo", type: "image/svg+xml", builtin: "web/src/components/Logo.tsx",
    file: "server/data/logo.svg",   // the built-in mark as a file, so the editor can preview, compare and reset to it
    help: "The mark in the sidebar, the header and the sign-in page. Square, SVG, PNG or WebP.", image: { formats: ["svg", "png", "webp"], square: true, min: 64, maxBytes: 512 * 1024 } },
  { key: "og-image", kind: "image", group: "images", label: "Social preview image", file: "web/public/og.png", url: "/og.png", type: "image/png",
    help: "The picture shown when someone shares a link to the site. 1200 × 630 (or the same shape), PNG or JPEG.",
    image: { formats: ["png", "jpeg"], ratio: [1200, 630], min: 600, maxBytes: 1536 * 1024 } },
  { key: "favicon", kind: "image", group: "images", label: "Favicon", file: "web/public/favicon.svg", url: "/favicon.svg", type: "image/svg+xml",
    help: "The browser tab icon, also the picture on the page shown while the site is switched off. A square SVG with no scripts or outside links.",
    image: { formats: ["svg"], square: true, maxBytes: 100 * 1024 } },
  icon("apple-touch-icon", "Home screen icon (Apple)", "web/public/apple-touch-icon.png", 180, "Added to an iPhone or iPad home screen. 180 × 180 PNG."),
  icon("icon-192", "App icon, 192", "web/public/icon-192.png", 192, "The installed app's icon (web app manifest). 192 × 192 PNG."),
  icon("icon-512", "App icon, 512", "web/public/icon-512.png", 512, "The installed app's large icon and splash screen. 512 × 512 PNG."),
  icon("icon-maskable-512", "App icon, maskable", "web/public/icon-maskable-512.png", 512, "The icon Android crops to a circle or squircle: keep the mark inside the middle 80%. 512 × 512 PNG."),
  // data files
  { key: "rankings", kind: "json", group: "data", label: "Rankings", file: "server/data/rankings.json", type: "application/json",
    help: "Ranking facts on places (rank, edition and citation only). Loaded into the place reference on its next refresh.",
    check: (t) => checkRankings(parseJson(t)),
    changed: async () => { const st = await stateGet<any>("reference_progress", {}); delete st.rankings; await stateSet("reference_progress", st); } },
  { key: "mappings", kind: "json", group: "data", label: "Value mappings", file: "server/data/mappings.json", type: "application/json",
    help: "The reviewed defaults for the mapping table (Admin › Sources › Mappings). Rows an administrator set there are never replaced.",
    check: (t) => checkMappings(parseJson(t), Object.keys(jsonOf(byKey("mappings")).domains)),
    changed: async () => (await import("./mapping.js")).seed() },
  { key: "collections", kind: "json", group: "data", label: "Curated collections", file: "server/data/collections.json", type: "application/json",
    help: "National parks, wonders, monuments, museums and gardens we curate. Members' visits are recounted on their next sync.",
    check: (t) => checkCollections(parseJson(t), jsonOf(byKey("collections")).collections.map((c: any) => c.key)) },
];
const BY_KEY = new Map(ITEMS.map((i) => [i.key, i]));
const byKey = (key: string) => BY_KEY.get(key)!;
/** An item by key, or a 404 that lists what there is. */
export function item(key: string): Item {
  const it = BY_KEY.get(key);
  if (!it) throw Object.assign(new Error(`There's no content called "${key}".`), { status: 404 });
  return it;
}
const bad = (message: string, status = 400) => Object.assign(new Error(message), { status });

// ------------------------------------------------------------------------------------------------- reading ---
type Row = { version: number; action: string; body: string | null; object_key: string | null; content_type: string; bytes: number;
  sha256: string | null; width: number | null; height: number | null; revert_of: number | null; author: string | null; reason: string; created_at: number };
const COLS = sql`version, action, body, object_key, content_type, bytes, sha256, width, height, revert_of, author, reason, created_at`;
const TTL = 30_000;
const cache = new Map<string, { at: number; row: Row | null }>();
const blobs = new Map<string, Uint8Array>();
/** Drop what this server remembers (after a save, and in tests). */
export const forget = (key?: string) => { if (key) cache.delete(key); else cache.clear(); };

/** The version the site uses now, or null for the default (no override, the last change was a reset, or the database is down). */
export async function current(key: string): Promise<Row | null> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.row;
  if (offline.isDown()) return hit?.row ?? null;
  try {
    const row = await queryOne<Row | undefined>(db(), sql`select ${COLS} from content_versions where key = ${key} order by version desc limit 1`);
    const live = row && row.action !== "reset" ? row : null;
    cache.set(key, { at: Date.now(), row: live });
    return live;
  } catch (e) {
    if (offline.isDbError(e)) offline.markDown();
    cache.set(key, { at: Date.now() - TTL + 5_000, row: hit?.row ?? null });   // try again in a few seconds
    return hit?.row ?? null;
  }
}

/** The text the site uses: the override, else the repository's (or built-in default) text. */
export async function text(key: string): Promise<string> {
  const it = item(key), row = await current(key);
  return row?.body ?? defaultText(it);
}

/** A page's override (Markdown), or null when the built-in page applies. */
export async function pageOverride(key: string) {
  const it = item(key);
  if (it.group !== "pages") throw bad(`"${key}" isn't a page.`, 404);
  const row = await current(key);
  return row?.body ? { markdown: row.body, version: row.version, updated_at: row.created_at } : null;
}

const read = async (objectKey: string) => {
  if (blobs.has(objectKey)) return blobs.get(objectKey)!;
  const r = await storage.get(objectKey);
  if (!r) return null;
  const b = new Uint8Array(await r.arrayBuffer());
  if (blobs.size > 40) blobs.clear();
  blobs.set(objectKey, b);
  return b;
};
const sha = (b: Uint8Array | string) => createHash("sha256").update(b).digest("hex");

/** An image as served: the override from the bucket, else the repository file; null when there's neither (the built-in logo). */
export async function image(key: string, version?: number | "default"): Promise<{ bytes: Uint8Array; type: string; etag: string; version: number | null } | null> {
  const it = item(key);
  if (it.kind !== "image") throw bad(`"${key}" isn't an image.`, 404);
  const row = version === "default" ? null : typeof version === "number" ? await versionRow(key, version) : await current(key);
  if (row?.object_key) {
    try {
      const b = await read(row.object_key);
      if (b) return { bytes: b, type: row.content_type, etag: `"${(row.sha256 ?? sha(b)).slice(0, 32)}"`, version: row.version };
    } catch (e) { console.error(`content: ${key} v${row.version} unreadable, serving the default`, String(e).slice(0, 200)); }
  }
  const b = it.file ? repoBytes(it.file) : null;
  if (!b) return null;
  return { bytes: b, type: it.type, etag: `"${sha(b).slice(0, 32)}"`, version: null };
}

/** The logo override's address (for the app's public config), or null for the built-in mark. */
export async function logoUrl() {
  const row = await current("logo");
  return row?.object_key ? `/api/v1/public/content/logo?v=${row.version}` : null;
}

// ------------------------------------------------------------------------------------------------- history ---
const versionRow = async (key: string, version: number) =>
  (await queryOne<Row | undefined>(db(), sql`select ${COLS} from content_versions where key = ${key} and version = ${version}`)) ?? null;

const meta = (r: Row) => ({ version: r.version, action: r.action, content_type: r.content_type, bytes: r.bytes, sha256: r.sha256, width: r.width, height: r.height,
  revert_of: r.revert_of, author: r.author, reason: r.reason, at: r.created_at });
const describe = (it: Item) => ({ key: it.key, kind: it.kind, group: it.group, label: it.label, help: it.help, file: it.file ?? null, builtin: it.builtin ?? null,
  url: it.url ?? null, image: it.image ?? null, vars: it.template?.vars ?? null, required: it.template?.required ?? null, sample: it.template?.sample ?? null });

/** Everything editable, with its state: default or overridden, and the last change (who, when, why). */
export async function overview() {
  const last = await queryRows<Row & { key: string; versions: number }>(db(), sql`select distinct on (key) key, ${COLS},
    count(*) over (partition by key)::int versions from content_versions order by key, version desc`);
  const by = new Map(last.map((r) => [r.key, r]));
  return { groups: GROUPS, storage: storage.configured(), items: ITEMS.map((it) => {
    const r = by.get(it.key);
    return { ...describe(it), overridden: Boolean(r && r.action !== "reset"), version: r && r.action !== "reset" ? r.version : null,
      versions: r?.versions ?? 0, last: r ? meta(r) : null };
  }) };
}

/** One item for its editor: what the site uses now, the default, and every version (newest first). */
export async function detail(key: string) {
  const it = item(key);
  const rows = await queryRows<Row>(db(), sql`select ${COLS} from content_versions where key = ${key} order by version desc`);
  const live = rows[0] && rows[0].action !== "reset" ? rows[0] : null;
  return { item: describe(it), overridden: Boolean(live), version: live?.version ?? null,
    text: it.kind === "image" ? null : live?.body ?? defaultText(it), default_text: it.kind === "image" || it.kind === "markdown" ? null : defaultText(it),
    history: rows.map(meta), storage: storage.configured() };
}

/** One version's text (images: its details). "default" is the repository's text. */
export async function version(key: string, v: number | "default") {
  const it = item(key);
  if (v === "default") return { version: null, text: it.kind === "image" ? null : defaultText(it) };
  const r = await versionRow(key, v);
  if (!r) throw bad(`${it.label} has no version ${v}.`, 404);
  return { ...meta(r), text: r.body };
}

/** The difference between two versions (a number, "default", or "current" for what the site uses now). */
export async function compare(key: string, from: string, to: string) {
  const it = item(key);
  if (it.kind === "image") throw bad("Images are compared side by side, not line by line.");
  const textOf = async (v: string) => {
    if (v === "default") return defaultText(it);
    if (v === "current") return text(key);
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1) throw bad(`"${v}" isn't a version: use a number, default or current.`);
    const r = await versionRow(key, n);
    if (!r) throw bad(`${it.label} has no version ${n}.`, 404);
    return r.action === "reset" ? defaultText(it) : r.body ?? "";
  };
  return { from, to, ...diff(await textOf(from), await textOf(to)) };
}

// ------------------------------------------------------------------------------------------------- writing ---
type By = { id: string | null; name: string | null };
const reasonOf = (raw: unknown) => {
  const r = String(raw ?? "").trim();
  if (r.length < 3) throw bad("Say why (a few words): it goes in the change log with your name.");
  if (r.length > 500) throw bad("Keep the reason under 500 characters.");
  return r;
};
const normalise = (t: string) => t.replace(/\r\n?/g, "\n");

/** Check text for an item without saving it (the editor's live check). Returns nothing, or throws a readable 400. */
export function check(key: string, raw: unknown) {
  const it = item(key);
  if (it.kind === "image") throw bad("Upload an image instead.");
  if (typeof raw !== "string") throw bad("Send the text to check.");
  const t = normalise(raw);
  if (it.kind === "markdown") { if (!t.trim()) throw bad("The page is empty. To bring back the built-in page, use Reset to default."); checkText(t, 200); }
  try { it.check?.(t); } catch (e: any) { throw bad(e.message); }
  return t;
}

async function append(key: string, row: Omit<Row, "version" | "created_at" | "author" | "reason">, by: By, reason: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await queryOne<{ version: number }>(db(), sql`insert into content_versions(key, version, action, body, object_key, content_type, bytes, sha256,
          width, height, revert_of, author_id, author, reason, created_at)
        select ${key}, coalesce(max(version), 0) + 1, ${row.action}, ${row.body}, ${row.object_key}, ${row.content_type}, ${row.bytes}, ${row.sha256},
          ${row.width}, ${row.height}, ${row.revert_of}, ${by.id}, ${by.name}, ${reason}, ${nowInt()}
        from content_versions where key = ${key} returning version`);
      forget(key);
      await item(key).changed?.().catch((e) => console.error(`content: after ${key} changed`, e));
      return r.version;
    } catch (e: any) {
      if (e?.code === "23505" && attempt < 3) continue;   // two saves at once: the next version number
      throw e;
    }
  }
}

/** Save new text for an item (checked first). Returns the item's detail. */
export async function saveText(key: string, raw: unknown, reasonRaw: unknown, by: By) {
  const it = item(key), reason = reasonOf(reasonRaw);
  const t = check(key, raw);
  const now = await current(key);
  if (t === (now?.body ?? (it.kind === "markdown" ? null : defaultText(it)))) throw bad("Nothing changed: that's already what the site uses.");
  await append(key, { action: "save", body: t, object_key: null, content_type: it.type, bytes: Buffer.byteLength(t), sha256: sha(t),
    width: null, height: null, revert_of: null }, by, reason);
  return detail(key);
}

/** Upload a new image for an item: checked for format and size, stored in the primary bucket. */
export async function upload(key: string, bytes: Uint8Array, reasonRaw: unknown, by: By) {
  const it = item(key), reason = reasonOf(reasonRaw);
  if (it.kind !== "image" || !it.image) throw bad(`${it.label} is text: edit it instead.`);
  let info;
  try { info = checkImage(bytes, it.image); } catch (e: any) { throw bad(e.message); }
  const hash = sha(bytes), now = await current(key);
  const def = it.file ? repoBytes(it.file) : null;
  if (now?.sha256 === hash || (!now && def && sha(def) === hash)) throw bad("Nothing changed: that's already the image the site uses.");
  if (!storage.configured()) throw bad("Object storage isn't set up (Admin › Backups › Storage): uploaded images are kept there.", 409);
  const ext = info.format === "jpeg" ? "jpg" : info.format, objectKey = `content/${key}/${hash.slice(0, 32)}.${ext}`;
  await storage.put(objectKey, bytes, IMAGE_TYPES[info.format]);
  await append(key, { action: "upload", body: null, object_key: objectKey, content_type: IMAGE_TYPES[info.format], bytes: bytes.length, sha256: hash,
    width: info.width || null, height: info.height || null, revert_of: null }, by, reason);
  return detail(key);
}

/** Make an earlier version current again (as a new version, so the history keeps both). */
export async function revert(key: string, v: unknown, reasonRaw: unknown, by: By) {
  const it = item(key), reason = reasonOf(reasonRaw), n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw bad("Say which version to restore.");
  const r = await versionRow(key, n);
  if (!r) throw bad(`${it.label} has no version ${n}.`, 404);
  if (r.action === "reset") return reset(key, reason, by);
  const now = await current(key);
  if (now && now.sha256 === r.sha256) throw bad(`Version ${n} is already what the site uses.`);
  await append(key, { action: "revert", body: r.body, object_key: r.object_key, content_type: r.content_type, bytes: r.bytes, sha256: r.sha256,
    width: r.width, height: r.height, revert_of: n }, by, reason);
  return detail(key);
}

/** Back to the file in the repository (or the built-in default): the override is removed, its history kept. */
export async function reset(key: string, reasonRaw: unknown, by: By) {
  const it = item(key), reason = reasonOf(reasonRaw);
  if (!(await current(key))) throw bad(`${it.label} already uses the default.`);
  await append(key, { action: "reset", body: null, object_key: null, content_type: it.type, bytes: 0, sha256: null, width: null, height: null, revert_of: null }, by, reason);
  return detail(key);
}
