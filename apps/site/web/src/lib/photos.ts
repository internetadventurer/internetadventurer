// Photo history downloads: photos stay hosted by Foursquare; we fetch them one by one through our proxy and zip
// them in the browser (JPEGs are stored, not recompressed), with an index.csv of when and where each was taken.
import { strToU8, zip } from "fflate";
import { get } from "~/lib/api";

type Photo = { id: string; date: string; venue: string | null; city: string | null; cc: string | null; filename: string };
const csvCell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;

export async function downloadPhotos(scope: { year?: number; trip?: string; name: string },
                                     onProgress: (done: number, total: number) => void): Promise<number> {
  const { photos }: { photos: Photo[] } = await get("/api/v1/photos", scope.year ? { year: scope.year } : { trip: scope.trip });
  if (!photos.length) return 0;
  const files: Record<string, [Uint8Array, { level: 0 }]> = {};
  let done = 0, failed = 0;
  const queue = [...photos];
  const worker = async () => {
    for (let p = queue.shift(); p; p = queue.shift()) {
      try {
        const r = await fetch(`/api/v1/photos/${encodeURIComponent(p.id)}`);
        if (!r.ok) throw new Error(String(r.status));
        files[`photos/${p.filename}`] = [new Uint8Array(await r.arrayBuffer()), { level: 0 }];
      } catch { failed++; }
      onProgress(++done, photos.length);
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  const index = ["file,date,place,city,country"].concat(photos.map((p) =>
    [`photos/${p.filename}`, p.date, p.venue, p.city, p.cc].map(csvCell).join(","))).join("\n") + "\n";
  files["index.csv"] = [strToU8(index), { level: 0 }];
  const blob = await new Promise<Blob>((ok, bad) => zip(files as any, (err, out) =>
    err ? bad(err) : ok(new Blob([out as BlobPart], { type: "application/zip" }))));
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${scope.name}.zip` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
  return photos.length - failed;
}
