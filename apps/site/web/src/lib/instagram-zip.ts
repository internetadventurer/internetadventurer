/**
 * Read Instagram's "Download your information" ZIP in the browser, without loading it: like using a book's index
 * instead of reading it cover to cover, we read the ZIP's central directory (at the end of the file), then slice out
 * only the posts JSON and the pictures we need, inflating them with the browser's own DecompressionStream.
 * Exports can be several gigabytes and never leave the device: only post facts and resized pictures are uploaded.
 */
export type ZipEntry = { name: string; method: number; csize: number; size: number; offset: number };

const u32 = (v: DataView, o: number) => v.getUint32(o, true);
const u16 = (v: DataView, o: number) => v.getUint16(o, true);
const u64 = (v: DataView, o: number) => Number(v.getBigUint64(o, true));
const view = async (b: Blob, start: number, end: number) => new DataView(await b.slice(start, end).arrayBuffer());

export async function zipEntries(file: Blob): Promise<ZipEntry[]> {
  const tail = Math.min(file.size, 65_557);
  const t = await view(file, file.size - tail, file.size);
  let eocd = -1;
  for (let i = t.byteLength - 22; i >= 0; i--) if (u32(t, i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("That file isn't a ZIP.");
  let count = u16(t, eocd + 10), cdSize = u32(t, eocd + 12), cdOff = u32(t, eocd + 16);
  if (count === 0xffff || cdSize === 0xffffffff || cdOff === 0xffffffff) {   // ZIP64 (exports over 4 GB)
    const loc = eocd - 20;
    if (loc < 0 || u32(t, loc) !== 0x07064b50) throw new Error("Unsupported ZIP.");
    const at = u64(t, loc + 8), z = await view(file, at, at + 56);
    count = u64(z, 32); cdSize = u64(z, 40); cdOff = u64(z, 48);
  }
  const cd = await view(file, cdOff, cdOff + cdSize), utf8 = new TextDecoder();
  const out: ZipEntry[] = [];
  for (let p = 0, n = 0; n < count && p + 46 <= cd.byteLength; n++) {
    if (u32(cd, p) !== 0x02014b50) break;
    const nameLen = u16(cd, p + 28), extraLen = u16(cd, p + 30), commentLen = u16(cd, p + 32);
    let csize = u32(cd, p + 20), size = u32(cd, p + 24), offset = u32(cd, p + 42);
    const name = utf8.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen));
    for (let e = p + 46 + nameLen, end = e + extraLen; e + 4 <= end;) {   // the ZIP64 extra field holds the big numbers
      const id = u16(cd, e), len = u16(cd, e + 2);
      if (id === 1) {
        let q = e + 4;
        if (size === 0xffffffff) { size = u64(cd, q); q += 8; }
        if (csize === 0xffffffff) { csize = u64(cd, q); q += 8; }
        if (offset === 0xffffffff) offset = u64(cd, q);
      }
      e += 4 + len;
    }
    out.push({ name, method: u16(cd, p + 10), csize, size, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

export async function zipRead(file: Blob, e: ZipEntry): Promise<Blob> {
  const h = await view(file, e.offset, e.offset + 30);
  if (u32(h, 0) !== 0x04034b50) throw new Error(`Damaged ZIP entry ${e.name}`);
  const start = e.offset + 30 + u16(h, 26) + u16(h, 28);
  const raw = file.slice(start, start + e.csize);
  if (e.method === 0) return raw;
  if (e.method !== 8) throw new Error(`Unsupported compression in ${e.name}`);
  return new Response(raw.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob();
}

// ------------------------------------------------------------------------------------------------ posts ---
export type IgPost = { key: string; ts: number; caption: string | null; media_type: "IMAGE" | "VIDEO"; lat: number | null; lng: number | null };

/** Instagram's JSON stores UTF-8 bytes as \u00XX characters ("cafÃ©"); turn them back into text ("café"). */
export function fixText(s: unknown): string | null {
  if (typeof s !== "string" || !s.trim()) return null;
  if (![...s].every((c) => c.charCodeAt(0) < 256)) return s;
  try { return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(s, (c) => c.charCodeAt(0))); } catch { return s; }
}

/** Posts (and reels) from the export's JSON files, whichever folder layout this year's export uses. */
export function parsePosts(files: unknown[]): IgPost[] {
  const out = new Map<string, IgPost>();
  const items = (j: any): any[] => Array.isArray(j) ? j : j && typeof j === "object" ? Object.values(j).flatMap((v) => (Array.isArray(v) ? v : [])) : [];
  for (const j of files) for (const it of items(j)) {
    const media: any[] = Array.isArray(it?.media) ? it.media : it?.uri ? [it] : [];
    const first = media.find((m) => typeof m?.uri === "string");
    if (!first) continue;
    const ts = Number(it.creation_timestamp ?? first.creation_timestamp);
    if (!Number.isFinite(ts) || ts <= 0) continue;
    const ex = media.flatMap((m) => m?.media_metadata?.photo_metadata?.exif_data ?? m?.media_metadata?.video_metadata?.exif_data ?? [])
      .find((x: any) => Number.isFinite(x?.latitude) && Number.isFinite(x?.longitude) && (x.latitude || x.longitude));
    const key = String(first.uri);
    out.set(`${ts}|${key}`, { key, ts, caption: fixText(it.title) ?? fixText(first.title),
      media_type: /\.(mp4|mov|m4v|webm)$/i.test(key) ? "VIDEO" : "IMAGE", lat: ex?.latitude ?? null, lng: ex?.longitude ?? null });
  }
  return [...out.values()].sort((a, b) => a.ts - b.ts);
}

export const isPostsFile = (name: string) => /(^|\/)(posts_\d+|reels)\.json$/i.test(name) && !/(liked|saved|recently_deleted)/i.test(name);

/** A picture, resized for the journal and gallery (longest side 1080 px, JPEG, under 480 KB). */
export async function resized(blob: Blob): Promise<{ blob: Blob; width: number; height: number } | null> {
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(blob); } catch { return null; }   // e.g. HEIC, which Chrome can't decode
  for (const [side, q] of [[1080, 0.82], [900, 0.7], [720, 0.6]] as const) {
    const s = Math.min(1, side / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
    const c = new OffscreenCanvas(w, h);
    c.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
    const out = await c.convertToBlob({ type: "image/jpeg", quality: q });
    if (out.size <= 480 * 1024) { bmp.close(); return { blob: out, width: w, height: h }; }
  }
  bmp.close();
  return null;
}
