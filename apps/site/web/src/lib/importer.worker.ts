/// <reference lib="webworker" />
/** Parses a location file off the main thread and hands back its points as one flat Float64Array
 * (t, lat, lng, acc, alt, speed per point; NaN where unknown), so millions of points move without copying. */
import { detect, parse, summary, type Kind } from "./importers";

self.onmessage = async (e: MessageEvent<{ file: File; kind?: Kind }>) => {
  try {
    const text = await e.data.file.text();
    const kind = e.data.kind ?? detect(e.data.file.name, text);
    if (!kind) { postMessage({ error: "We don't recognise this file. Try Google Timeline (Records.json or Timeline.json), GPX, KML, GeoJSON, CSV or Arc." }); return; }
    const ps = parse(kind, text).sort((a, b) => a[0] - b[0]);
    const flat = new Float64Array(ps.length * 6);
    ps.forEach((p, i) => p.forEach((v, j) => { flat[i * 6 + j] = v == null ? NaN : v; }));
    postMessage({ kind, summary: summary(ps), flat }, { transfer: [flat.buffer] });
  } catch (x: any) {
    postMessage({ error: `Couldn't read the file: ${String(x?.message ?? x).slice(0, 200)}` });
  }
};
