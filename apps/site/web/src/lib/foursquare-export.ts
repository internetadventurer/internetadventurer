/**
 * @purpose Reads a Foursquare data export in the browser: the zip Foursquare sends (photos and all, often gigabytes),
 *   or its JSON files picked one by one. Only checkinsN.json and venueRatings.json are read; nothing else leaves the
 *   device, not even the rest of the zip.
 * @why A whole export is too big to upload and full of things we don't need (contact details, devices, payments). The
 *   zip's directory sits at its end, so we read that, then just the entries we want, unpacked with the browser's own
 *   DecompressionStream. No library, works in a worker. Rows match server/features/foursquare-export.ts.
 */

export type ExportRow =
  | { k: "checkin"; id: string; t: number; tz: number | null; lat: number | null; lng: number | null; hacc: number | null;
      venue: { id: string; name: string; canonicalName?: string | null } | null; shout?: string | null; private?: boolean;
      visibility?: string | null; event?: { id?: string; name?: string } | null }
  | { k: "like"; venue: { id: string; name: string } };

export type ExportSummary = { checkins: number; likes: number; first: number | null; last: number | null; venues: number; countries?: number };

type Entry = { name: string; method: number; size: number; offset: number };
const WANTED = /(^|\/)(checkins\d+|venueRatings)\.json$/i;

/** The entries of a zip, from its central directory (zip64 included). */
export async function zipEntries(file: Blob): Promise<Entry[]> {
  const tail = new DataView(await file.slice(Math.max(0, file.size - 66_000)).arrayBuffer());
  let eocd = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("This isn't a zip file, or it's damaged.");
  let count = tail.getUint16(eocd + 10, true), cdSize = tail.getUint32(eocd + 12, true), cdOffset = tail.getUint32(eocd + 16, true);
  const loc = eocd - 20;
  if (loc >= 0 && tail.getUint32(loc, true) === 0x07064b50) {           // zip64 end-of-directory locator
    const at = Number(tail.getBigUint64(loc + 8, true));
    const z = new DataView(await file.slice(at, at + 56).arrayBuffer());
    count = Number(z.getBigUint64(32, true)); cdSize = Number(z.getBigUint64(40, true)); cdOffset = Number(z.getBigUint64(48, true));
  }
  const cd = new DataView(await file.slice(cdOffset, cdOffset + cdSize).arrayBuffer());
  const dec = new TextDecoder(), out: Entry[] = [];
  for (let p = 0, i = 0; i < count && p + 46 <= cd.byteLength; i++) {
    if (cd.getUint32(p, true) !== 0x02014b50) break;
    const method = cd.getUint16(p + 10, true), nameLen = cd.getUint16(p + 28, true), extraLen = cd.getUint16(p + 30, true), commentLen = cd.getUint16(p + 32, true);
    let size = cd.getUint32(p + 20, true), offset = cd.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen));
    // zip64 extra field: the 0xffffffff sizes and offset live there, in order
    for (let e = p + 46 + nameLen; e + 4 <= p + 46 + nameLen + extraLen;) {
      const id = cd.getUint16(e, true), len = cd.getUint16(e + 2, true);
      if (id === 0x0001) {
        let q = e + 4;
        if (cd.getUint32(p + 24, true) === 0xffffffff) q += 8;                       // uncompressed size
        if (size === 0xffffffff) { size = Number(cd.getBigUint64(q, true)); q += 8; }
        if (offset === 0xffffffff) offset = Number(cd.getBigUint64(q, true));
      }
      e += 4 + len;
    }
    out.push({ name, method, size, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

/** One entry's text. */
export async function zipText(file: Blob, e: Entry): Promise<string> {
  const h = new DataView(await file.slice(e.offset, e.offset + 30).arrayBuffer());
  if (h.getUint32(0, true) !== 0x04034b50) throw new Error(`Couldn't read ${e.name} from the zip.`);
  const start = e.offset + 30 + h.getUint16(26, true) + h.getUint16(28, true);
  const data = file.slice(start, start + e.size);
  if (e.method === 0) return data.text();
  if (e.method !== 8) throw new Error(`${e.name} is packed in a way we can't read.`);
  return new Response(data.stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
}

/** "2026-11-12 22:47:48.000000" (UTC, as the export writes it) or seconds, to seconds. */
export function exportTime(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return Math.round(v > 1e11 ? v / 1000 : v);
  const m = String(v ?? "").match(/^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d):(\d\d)/);
  return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) / 1000) : null;
}

const fin = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const venueOf = (v: any) => (v && typeof v.id === "string" ? { id: v.id, name: String(v.name ?? ""), ...(v.canonicalName ? { canonicalName: String(v.canonicalName) } : {}) } : null);

/** Rows from one parsed file of the export (by its name). */
export function rowsOf(name: string, json: any): ExportRow[] {
  if (/venueRatings\.json$/i.test(name)) return (json?.venueLikes ?? []).map((v: any) => venueOf(v)).filter(Boolean).map((venue: any) => ({ k: "like" as const, venue }));
  const out: ExportRow[] = [];
  for (const c of json?.items ?? []) {
    const t = exportTime(c?.createdAt);
    if (!c?.id || t == null) continue;
    out.push({ k: "checkin", id: String(c.id), t, tz: fin(c.timeZoneOffset), lat: fin(c.lat), lng: fin(c.lng), hacc: fin(c.hacc),
      venue: venueOf(c.venue), shout: typeof c.shout === "string" ? c.shout : null, private: c.private === true,
      visibility: typeof c.visibility === "string" ? c.visibility : null,
      event: c.event?.name ? { id: c.event.id, name: c.event.name } : null });
  }
  return out;
}

/** Everything we need from the export: a zip, or the JSON files chosen together. */
export async function readExport(files: File[]): Promise<{ rows: ExportRow[]; summary: ExportSummary }> {
  const parts: [string, () => Promise<string>][] = [];
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      for (const e of await zipEntries(f)) if (WANTED.test(e.name)) parts.push([e.name, () => zipText(f, e)]);
    } else if (WANTED.test(f.name)) parts.push([f.name, () => f.text()]);
  }
  if (!parts.some(([n]) => /checkins\d+\.json$/i.test(n)))
    throw new Error("No check-ins found. Choose the zip Foursquare sent you, or its checkins1.json, checkins2.json… files.");
  const rows: ExportRow[] = [], seen = new Set<string>();
  for (const [name, read] of parts)
    for (const r of rowsOf(name, JSON.parse(await read()))) {
      const key = r.k === "checkin" ? `c:${r.id}` : `l:${r.venue.id}`;
      if (!seen.has(key)) { seen.add(key); rows.push(r); }
    }
  // oldest first, likes last: an interrupted import resumes in order
  rows.sort((a, b) => (a.k === "like" ? 1 : 0) - (b.k === "like" ? 1 : 0) || (a.k === "checkin" && b.k === "checkin" ? a.t - b.t : 0));
  const cs = rows.filter((r): r is Extract<ExportRow, { k: "checkin" }> => r.k === "checkin");
  return { rows, summary: { checkins: cs.length, likes: rows.length - cs.length, first: cs[0]?.t ?? null, last: cs.at(-1)?.t ?? null,
    venues: new Set(cs.map((c) => c.venue?.id).filter(Boolean)).size } };
}
