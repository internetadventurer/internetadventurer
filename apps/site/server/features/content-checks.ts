/**
 * What Admin › Content checks before it saves anything: the data files have the shape their loaders read, text files
 * are text, robots.txt additions are robots rules, and images are the format and size the site serves them as. Every
 * check throws an Error whose message says exactly what's wrong and where (features/content.ts turns it into a 400).
 */

// ---------------------------------------------------------------------------------------------- JSON files ---
type Path = string;
const fail = (path: Path, why: string): never => { throw new Error(`${path}: ${why}`); };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, path: Path, opts: { max?: number; pattern?: RegExp; what?: string } = {}) => {
  if (typeof v !== "string" || !v.trim()) fail(path, "text is required here");
  if (opts.max && (v as string).length > opts.max) fail(path, `too long (${opts.max} characters at most)`);
  if (opts.pattern && !opts.pattern.test(v as string)) fail(path, opts.what ?? "not in the expected form");
  return v as string;
};
const num = (v: unknown, path: Path, opts: { int?: boolean; min?: number; max?: number } = {}) => {
  if (typeof v !== "number" || !Number.isFinite(v)) fail(path, "a number is required here");
  if (opts.int && !Number.isInteger(v)) fail(path, "a whole number is required here");
  if (opts.min !== undefined && (v as number) < opts.min) fail(path, `at least ${opts.min}`);
  if (opts.max !== undefined && (v as number) > opts.max) fail(path, `at most ${opts.max}`);
  return v as number;
};
const arr = (v: unknown, path: Path, min = 0) => {
  if (!Array.isArray(v)) fail(path, "a list ([…]) is required here");
  if ((v as unknown[]).length < min) fail(path, `needs at least ${min} item${min === 1 ? "" : "s"}`);
  return v as unknown[];
};
const obj = (v: unknown, path: Path) => (isObj(v) ? v : fail(path, "an object ({…}) is required here"));

/** Where JSON stops being JSON (the parser's own message doesn't always say): a small scanner, run only after a failure. */
function jsonErrorAt(t: string): { at: number; why: string } {
  let i = 0;
  const ws = () => { while (i < t.length && " \t\n\r".includes(t[i])) i++; };
  const stop = (why: string): never => { throw { at: i, why }; };
  const value = (): void => {
    ws();
    const ch = t[i];
    if (ch === "{") {
      i++; ws();
      if (t[i] === "}") { i++; return; }
      for (;;) {
        ws(); if (t[i] !== "\"") stop(t[i] === "}" ? "a property name, not } (remove the comma before it)" : "a property name in double quotes");
        str(); ws(); if (t[i] !== ":") stop("a colon after the property name"); i++; value(); ws();
        if (t[i] === ",") { i++; continue; } if (t[i] === "}") { i++; return; }
        stop("a comma or a closing }");
      }
    }
    if (ch === "[") {
      i++; ws();
      if (t[i] === "]") { i++; return; }
      for (;;) {
        ws(); if (t[i] === "]") stop("a value, not ] (remove the comma before it)"); value(); ws();
        if (t[i] === ",") { i++; continue; } if (t[i] === "]") { i++; return; }
        stop("a comma or a closing ]");
      }
    }
    if (ch === "\"") return str();
    const lit = /^(true|false|null|-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?)/.exec(t.slice(i, i + 64));
    if (lit) { i += lit[0].length; return; }
    stop(i >= t.length ? "more text (it ends too soon)" : "a value (text in double quotes, a number, true, false, null, { or [)");
  };
  const str = () => {
    i++;
    while (i < t.length && t[i] !== "\"") {
      if (t[i] === "\\") { i++; if (!"\"\\/bfnrtu".includes(t[i])) stop("a valid escape after \\"); }
      else if (t.charCodeAt(i) < 32) stop("no line breaks or tabs inside quotes (write \\n or \\t)");
      i++;
    }
    if (i >= t.length) stop("a closing double quote");
    i++;
  };
  try { value(); ws(); if (i < t.length) stop("nothing more after the end"); }
  catch (e: any) { if (typeof e?.at === "number") return e; throw e; }
  return { at: i, why: "valid JSON" };
}

/** Parse JSON, or say at which line and column it stops being JSON and what was expected there. */
export function parseJson(text: string): unknown {
  try { return JSON.parse(text); }
  catch {
    const { at, why } = jsonErrorAt(text);
    const before = text.slice(0, at), line = before.split("\n").length, col = at - before.lastIndexOf("\n");
    throw new Error(`Not valid JSON at line ${line}, column ${col}: expected ${why}.`);
  }
}

/** server/data/rankings.json: ranking facts (reference.ts loadRankings). */
export function checkRankings(data: unknown) {
  const d = obj(data, "the file");
  arr(d.rankings, "rankings", 1).forEach((r, i) => {
    const p = `rankings[${i}]`, o = obj(r, p);
    str(o.source, `${p}.source`, { pattern: /^[a-z0-9_]+$/, what: "lowercase letters, digits and _ (it names the source)" });
    str(o.edition, `${p}.edition`, { max: 40 });
    str(o.citation, `${p}.citation`, { pattern: /^https:\/\//, what: "a https:// link to where the ranking was published" });
    str(o.level, `${p}.level`, { pattern: /^(countries|regions|cities)$/, what: "countries, regions or cities" });
    const seen = new Set<string>();
    arr(o.entries, `${p}.entries`, 1).forEach((e, j) => {
      const q = `${p}.entries[${j}]`, x = obj(e, q);
      str(x.place, `${q}.place`, { pattern: /^Q\d+$/, what: "a Wikidata id like Q33" });
      str(x.name, `${q}.name`, { max: 200 });
      num(x.rank, `${q}.rank`, { int: true, min: 1 });
      if (x.score !== undefined && x.score !== null) num(x.score, `${q}.score`);
      if (seen.has(x.place as string)) fail(`${q}.place`, `${x.place} is listed twice in this ranking`);
      seen.add(x.place as string);
    });
  });
}

/** server/data/mappings.json: the value map's reviewed defaults (mapping.ts). `keep` are domains the code reads. */
export function checkMappings(data: unknown, keep: string[]) {
  const d = obj(data, "the file"), domains = obj(d.domains, "domains");
  for (const [name, v] of Object.entries(domains)) {
    const p = `domains.${name}`;
    if (!/^[a-z][a-z0-9_]*$/.test(name)) fail(p, "domain names are lowercase letters, digits and _");
    const o = obj(v, p);
    str(o.what, `${p}.what`, { max: 500 });
    str(o.source, `${p}.source`, { pattern: /^[a-z0-9_]+$/, what: "a source id (lowercase letters, digits and _)" });
    for (const [raw, canonical] of Object.entries(obj(o.map, `${p}.map`)))
      if (canonical === undefined || (typeof canonical === "object" && canonical !== null && !Array.isArray(canonical)))
        fail(`${p}.map["${raw}"]`, "a value or a list of values");
  }
  const gone = keep.filter((k) => !(k in domains));
  if (gone.length) fail("domains", `keep ${gone.join(", ")}: the site reads ${gone.length > 1 ? "these domains" : "this domain"}`);
}

/** server/data/collections.json: the curated collections (collections.ts ensureCurated). `keys` are the curated collections. */
export function checkCollections(data: unknown, keys: string[]) {
  const d = obj(data, "the file");
  num(d.version, "version", { int: true, min: 1 });
  const seen = new Set<string>();
  arr(d.collections, "collections", 1).forEach((c, i) => {
    const p = `collections[${i}]`, o = obj(c, p);
    const key = str(o.key, `${p}.key`);
    if (!keys.includes(key)) fail(`${p}.key`, `"${key}" isn't a curated collection (one of ${keys.join(", ")})`);
    if (seen.has(key)) fail(`${p}.key`, `"${key}" appears twice`);
    seen.add(key);
    str(o.title, `${p}.title`, { max: 120 }); str(o.group, `${p}.group`, { max: 60 }); str(o.source, `${p}.source`, { max: 200 });
    if (o.drill !== undefined) str(o.drill, `${p}.drill`, { pattern: /^(country|state)$/, what: "country or state" });
    const names = new Set<string>();
    arr(o.sites, `${p}.sites`, 1).forEach((s, j) => {
      const q = `${p}.sites[${j}]`, x = obj(s, q);
      const name = str(x.name, `${q}.name`, { max: 200 });
      if (names.has(name)) fail(`${q}.name`, `"${name}" is listed twice in ${key}`);
      names.add(name);
      str(x.cc, `${q}.cc`, { pattern: /^[A-Z]{2}$/, what: "a two-letter country code like US" });
      if (x.state !== undefined) str(x.state, `${q}.state`, { max: 100 });
      num(x.lat, `${q}.lat`, { min: -90, max: 90 }); num(x.lng, `${q}.lng`, { min: -180, max: 180 });
      num(x.r, `${q}.r`, { min: 0.05, max: 500 });
      if (x.rank !== undefined) num(x.rank, `${q}.rank`, { int: true, min: 1 });
      if (x.group !== undefined) str(x.group, `${q}.group`, { max: 60 });
    });
  });
  const gone = keys.filter((k) => !seen.has(k));
  if (gone.length) fail("collections", `keep ${gone.join(", ")} (an empty collection still needs its entry)`);
}

// ---------------------------------------------------------------------------------------------- text files ---
/** Plain text served as a file: not empty, no control characters, a sensible size. */
export function checkText(text: string, maxKb = 64) {
  if (!text.trim()) throw new Error("The file is empty. To go back to the file in the repository, use Reset to default.");
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text)) throw new Error("The text has control characters in it; paste it as plain text.");
  if (Buffer.byteLength(text) > maxKb * 1024) throw new Error(`Too long (${maxKb} KB at most).`);
}

/** Extra robots.txt rules: robots directives and comments only (they're added after the site's own rules). */
export function checkRobots(text: string) {
  if (Buffer.byteLength(text) > 8 * 1024) throw new Error("Too long (8 KB at most).");
  text.replace(/\r\n?/g, "\n").split("\n").forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    const m = /^(User-agent|Allow|Disallow|Sitemap|Crawl-delay|Content-Signal)\s*:\s*(.*)$/i.exec(line);
    if (!m) throw new Error(`Line ${i + 1}: "${line.slice(0, 60)}" isn't a robots.txt rule (User-agent, Allow, Disallow, Sitemap, Crawl-delay or a # comment).`);
    const [, field, value] = m;
    if (/^(allow|disallow)$/i.test(field) && value && !value.startsWith("/") && !value.startsWith("*")) throw new Error(`Line ${i + 1}: a path starts with / (or *).`);
    if (/^sitemap$/i.test(field) && !/^https?:\/\/\S+$/.test(value)) throw new Error(`Line ${i + 1}: a sitemap is a full https:// address.`);
    if (/^crawl-delay$/i.test(field) && !/^\d+(\.\d+)?$/.test(value)) throw new Error(`Line ${i + 1}: a crawl delay is a number of seconds.`);
    if (/^user-agent$/i.test(field) && !value) throw new Error(`Line ${i + 1}: name the crawler (or * for all).`);
  });
}

// ------------------------------------------------------------------------------------------------- images ---
export type ImageFormat = "png" | "jpeg" | "webp" | "svg";
export const IMAGE_TYPES: Record<ImageFormat, string> = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp", svg: "image/svg+xml" };
export type ImageRule = { formats: ImageFormat[]; maxBytes: number; width?: number; height?: number; min?: number; ratio?: [number, number]; square?: boolean };

/** What an image file really is (from its bytes, not its name), and its size in pixels. */
function inspectImage(b: Uint8Array): { format: ImageFormat; width: number; height: number } | null {
  const u32 = (o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  const u16 = (o: number) => (b[o] << 8) | b[o + 1], le16 = (o: number) => b[o] | (b[o + 1] << 8);
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && String.fromCharCode(...b.subarray(12, 16)) === "IHDR")
    return { format: "png", width: u32(16), height: u32(20) };
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    for (let o = 2; o + 9 < b.length;) {
      if (b[o] !== 0xff) { o++; continue; }
      const marker = b[o + 1], len = u16(o + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { format: "jpeg", width: u16(o + 7), height: u16(o + 5) };
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { o += 2; continue; }
      o += 2 + len;
    }
    return null;
  }
  if (b.length > 30 && String.fromCharCode(...b.subarray(0, 4)) === "RIFF" && String.fromCharCode(...b.subarray(8, 12)) === "WEBP") {
    const kind = String.fromCharCode(...b.subarray(12, 16));
    if (kind === "VP8X") return { format: "webp", width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
    if (kind === "VP8 ") return { format: "webp", width: le16(26) & 0x3fff, height: le16(28) & 0x3fff };
    if (kind === "VP8L") { const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24); return { format: "webp", width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }; }
    return null;
  }
  const head = new TextDecoder().decode(b.subarray(0, Math.min(b.length, 4096))).replace(/^﻿/, "").trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(head)) {
    const tag = /<svg\b[^>]*>/i.exec(head)?.[0] ?? "";
    const attr = (n: string) => new RegExp(`\\s${n}\\s*=\\s*["']\\s*([\\d.]+)(px)?\\s*["']`, "i").exec(tag)?.[1];
    const vb = /\sviewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/i.exec(tag);
    const width = Number(attr("width") ?? vb?.[1] ?? 0), height = Number(attr("height") ?? vb?.[2] ?? 0);
    return { format: "svg", width: Math.round(width), height: Math.round(height) };
  }
  return null;
}

/** An SVG that's only a picture: no scripts, event handlers, embedded documents or outside references. */
function checkSvg(text: string) {
  const bad: [RegExp, string][] = [
    [/<script\b/i, "a script"], [/\son[a-z]+\s*=/i, "an event handler (onload=…)"], [/<foreignObject\b/i, "embedded HTML (foreignObject)"],
    [/<(iframe|embed|object|audio|video|use)\b[^>]*\b(href|src)\s*=\s*["']\s*(?!#)/i, "an embedded outside document"],
    [/javascript:/i, "a javascript: link"], [/<!ENTITY/i, "an XML entity"], [/<!DOCTYPE/i, "a DOCTYPE"],
    [/\b(href|src)\s*=\s*["']\s*(https?:|\/\/)/i, "a link to another site (images must be self-contained)"],
    [/@import|url\(\s*["']?\s*(https?:|\/\/)/i, "a style that loads from another site"],
  ];
  for (const [re, what] of bad) if (re.test(text)) throw new Error(`This SVG has ${what}; upload a plain image (export it again as a plain SVG, or use a PNG).`);
}

/** Check an uploaded image against an item's rule. Returns what it is; throws a readable error otherwise. */
export function checkImage(bytes: Uint8Array, rule: ImageRule) {
  if (!bytes.length) throw new Error("The file is empty.");
  if (bytes.length > rule.maxBytes) throw new Error(`The file is ${(bytes.length / 1024).toFixed(0)} KB; this one can be ${(rule.maxBytes / 1024).toFixed(0)} KB at most.`);
  const info = inspectImage(bytes);
  const names = rule.formats.map((f) => f.toUpperCase()).join(" or ");
  if (!info) throw new Error(`That isn't an image we recognise. Upload ${names}.`);
  if (!rule.formats.includes(info.format)) throw new Error(`That's ${info.format.toUpperCase()}; this one must be ${names}.`);
  if (info.format === "svg") checkSvg(new TextDecoder().decode(bytes));
  const { width: w, height: h } = info, size = `${w} × ${h}`;
  if (info.format !== "svg" || w || h) {
    if (rule.width && rule.height && (w !== rule.width || h !== rule.height) && info.format !== "svg")
      throw new Error(`It's ${size} pixels; this one must be exactly ${rule.width} × ${rule.height}.`);
    if (rule.min && info.format !== "svg" && (w < rule.min || h < rule.min)) throw new Error(`It's ${size} pixels; at least ${rule.min} × ${rule.min} is needed.`);
    if (rule.square && w && h && Math.abs(w / h - 1) > 0.02) throw new Error(`It's ${size}; this one must be square.`);
    if (rule.ratio && w && h) {
      const want = rule.ratio[0] / rule.ratio[1];
      if (Math.abs(w / h / want - 1) > 0.05) throw new Error(`It's ${size}; this one should be ${rule.ratio[0]} × ${rule.ratio[1]} (or the same shape, within 5%).`);
    }
  }
  return info;
}
