/** Google Maps hand-offs: directions links (Google allows ~10 points per link) and KML layers for Google My Maps. */
export type Pt = { name: string; lat: number; lng: number; note?: string };

const ll = (p: Pt) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;

/** Directions through the points, split into links of at most 10 points (each link starts where the last ended). */
export function directionLinks(pts: Pt[], mode: "driving" | "walking" | "transit" = "driving"): { label: string; url: string }[] {
  const out: { label: string; url: string }[] = [];
  if (pts.length === 1) return [{ label: pts[0].name, url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ll(pts[0]))}` }];
  for (let i = 0; i < pts.length - 1; i += 9) {
    const seg = pts.slice(i, i + 10);
    const u = new URL("https://www.google.com/maps/dir/");
    u.searchParams.set("api", "1");
    u.searchParams.set("origin", ll(seg[0]));
    u.searchParams.set("destination", ll(seg.at(-1)!));
    if (seg.length > 2) u.searchParams.set("waypoints", seg.slice(1, -1).map(ll).join("|"));
    u.searchParams.set("travelmode", mode);
    out.push({ label: `${seg[0].name} → ${seg.at(-1)!.name}`, url: u.toString() });
  }
  return out;
}

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);

/** A KML document: one folder per group, numbered placemarks, and a line along the route. */
export function kml(name: string, groups: { name: string; points: Pt[] }[]): string {
  const all = groups.flatMap((g) => g.points);
  let i = 0;
  const folders = groups.map((g) => `<Folder><name>${esc(g.name)}</name>${g.points.map((p) =>
    `<Placemark><name>${++i}. ${esc(p.name)}</name>${p.note ? `<description>${esc(p.note)}</description>` : ""}<styleUrl>#stop</styleUrl>`
    + `<Point><coordinates>${p.lng},${p.lat},0</coordinates></Point></Placemark>`).join("")}</Folder>`).join("");
  const line = all.length > 1 ? `<Placemark><name>Route</name><styleUrl>#route</styleUrl><LineString><tessellate>1</tessellate><coordinates>${
    all.map((p) => `${p.lng},${p.lat},0`).join(" ")}</coordinates></LineString></Placemark>` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(name)}</name>`
    + `<Style id="stop"><IconStyle><color>ff6ad312</color></IconStyle></Style><Style id="route"><LineStyle><color>ff6ad312</color><width>3</width></LineStyle></Style>`
    + `${folders}${line}</Document></kml>\n`;
}

export function download(name: string, body: string, type = "application/vnd.google-earth.kml+xml") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([body], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export const MY_MAPS = "https://www.google.com/maps/d/";
