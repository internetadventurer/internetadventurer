/// <reference lib="webworker" />
/**
 * Reads photos on the device: the time and GPS from EXIF (or from a Google Photos Takeout .json sidecar), a SHA-256 of
 * the file as its id, and a small WebP thumbnail. Only these leave the device; the original never does.
 */
import exifr from "exifr";

type Out = { id: string; name: string; taken_at: number | null; lat: number | null; lng: number | null; thumb: Blob | null; from: "exif" | "takeout" };
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const sha = async (data: ArrayBuffer | Uint8Array<ArrayBuffer>) => hex(await crypto.subtle.digest("SHA-256", data));
const base = (name: string) => name.split("/").pop()!.toLowerCase();

/** Takeout writes "<photo>.json" or "<photo>.supplemental-metadata.json" beside each photo. */
function sidecarKey(name: string) { return base(name).replace(/(\.supplemental-metadata)?(\(\d+\))?\.json$/, ""); }
function readSidecar(j: any) {
  const t = Number(j?.photoTakenTime?.timestamp ?? j?.creationTime?.timestamp);
  const g = j?.geoData && (j.geoData.latitude || j.geoData.longitude) ? j.geoData : j?.geoDataExif && (j.geoDataExif.latitude || j.geoDataExif.longitude) ? j.geoDataExif : null;
  return { title: String(j?.title ?? ""), taken_at: Number.isFinite(t) && t > 0 ? t : null, lat: g ? Number(g.latitude) : null, lng: g ? Number(g.longitude) : null };
}

async function thumbOf(file: File): Promise<Blob | null> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 320 / Math.max(bmp.width, bmp.height));
    const c = new OffscreenCanvas(Math.round(bmp.width * scale), Math.round(bmp.height * scale));
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    for (const q of [0.72, 0.55, 0.4]) { const b = await c.convertToBlob({ type: "image/webp", quality: q }); if (b.size <= 100_000) return b; }
    return null;
  } catch { return null; }
}

self.onmessage = async (e: MessageEvent<{ files: File[] }>) => {
  const files = e.data.files;
  const sidecars = new Map<string, ReturnType<typeof readSidecar>>();
  for (const f of files.filter((f) => f.name.toLowerCase().endsWith(".json"))) {
    try { const s = readSidecar(JSON.parse(await f.text())); sidecars.set(s.title ? s.title.toLowerCase() : sidecarKey(f.name), s); } catch { /* not a sidecar */ }
  }
  const images = files.filter((f) => /^image\//.test(f.type) || /\.(jpe?g|heic|heif|png|webp|tiff?|dng)$/i.test(f.name));
  const out: Out[] = [];
  let i = 0;
  for (const f of images) {
    i++;
    const buf = await f.arrayBuffer();
    const meta = await exifr.parse(buf, { gps: true, pick: ["DateTimeOriginal", "CreateDate", "OffsetTimeOriginal", "latitude", "longitude"] }).catch(() => null);
    const side = sidecars.get(base(f.name));
    sidecars.delete(base(f.name));
    const when = meta?.DateTimeOriginal ?? meta?.CreateDate;
    const exifT = when instanceof Date ? Math.floor(when.getTime() / 1000) : null;
    const lat = Number.isFinite(meta?.latitude) ? meta.latitude : side?.lat ?? null, lng = Number.isFinite(meta?.longitude) ? meta.longitude : side?.lng ?? null;
    out.push({ id: await sha(buf), name: f.name, taken_at: exifT ?? side?.taken_at ?? null, lat, lng, thumb: await thumbOf(f), from: exifT ? "exif" : "takeout" });
    if (i % 10 === 0) postMessage({ progress: i, of: images.length });
  }
  // Takeout sidecars whose photo wasn't selected still say when and where
  for (const [title, s] of sidecars) if (s.taken_at) out.push({ id: await sha(new TextEncoder().encode(`takeout:${title}:${s.taken_at}`)), name: title, taken_at: s.taken_at, lat: s.lat, lng: s.lng, thumb: null, from: "takeout" });
  postMessage({ done: out });
};
