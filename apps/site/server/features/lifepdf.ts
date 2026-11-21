/**
 * "Your life on Foursquare": a PDF made on the server from the archive alone (no Foursquare, no map tiles, no
 * fonts to fetch), so it can be made and kept even if everything else is gone. A cover, the numbers, a world map of
 * every place (drawn from coordinates), your passport, homes, trips, favourite places and cities, year by year,
 * your collections and your stickers.
 */
import PDFDocument from "pdfkit";
import { sql } from "drizzle-orm";
import { queryRows, type Tx } from "../db/client.js";
import { countryName } from "../geo/taxonomy.js";
import { summary as collectionSummary, visits } from "./collections.js";
import * as fun from "./fun.js";
import * as insights from "./insights.js";
import * as stickers from "./stickers.js";
import * as story from "./story.js";
import * as trips from "./trips.js";

const NAVY = "#0E0B24", BLUE = "#5B4BFF", PINK = "#C04BFF", MINT = "#14C79A", MUTED = "#5A5B70", PAPER = "#FBF8F3";
const nf = new Intl.NumberFormat("en");
const n = (x: any) => (typeof x === "number" || typeof x === "bigint" ? nf.format(Number(x)) : String(x ?? "—"));
const ymd = (t?: number | null) => (t ? new Date(Number(t) * 1000).toISOString().slice(0, 10) : "—");
// Helvetica (built into PDF) covers Western European text; anything else becomes "?" rather than garbage
const safe = (s: any) => String(s ?? "").normalize("NFC").replace(/[^\u0000-ÿ–—‘’“”•…]/g, "?");

export async function lifePdf(tx: Tx, who: { name: string | null; handle: string | null }): Promise<Buffer> {
  // one transaction is one connection, so these run in turn
  const ov = await insights.overview(tx), pass = await fun.passport(tx), st = await story.cached(tx).catch(() => null);
  const tr = await trips.cached(tx), sk = await stickers.mine(tx).catch(() => null);
  const pts = await queryRows(tx, sql`select v.lat, v.lng, count(*)::int n from checkins k join venues v on v.id = k.venue_id where v.lat is not null group by v.lat, v.lng`);
  const v = await visits(tx);
  const cols = (await collectionSummary(tx, v)).filter((c) => c.visited > 0).sort((a, b) => b.visited - a.visited);
  const years = (await queryRows(tx, sql`select to_char(to_timestamp(k.created_at) at time zone 'UTC', 'YYYY') y, count(*)::int checkins,
      count(distinct k.venue_id)::int places, count(distinct v.cc)::int countries from checkins k left join venues v on v.id = k.venue_id group by y order by y`));
  const t = ov.totals ?? {};

  const doc = new PDFDocument({ size: "A4", margin: 48, info: { Title: `${safe(who.name)}: a life on Foursquare`, Author: "Internet Adventurer", Creator: "internetadventurer.com" } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((ok) => doc.on("end", () => ok(Buffer.concat(chunks))));
  const W = doc.page.width, H = doc.page.height, M = 48;
  const h1 = (s: string) => { doc.moveDown(0.6).fillColor(NAVY).font("Helvetica-Bold").fontSize(22).text(safe(s)); doc.moveDown(0.3); };
  const h2 = (s: string) => { doc.moveDown(0.5).fillColor(BLUE).font("Helvetica-Bold").fontSize(13).text(safe(s)); doc.moveDown(0.2); };
  const p = (s: string, color = NAVY, size = 10) => doc.fillColor(color).font("Helvetica").fontSize(size).text(safe(s));
  const page = () => doc.addPage();
  const table = (rows: (string | number)[][], widths: number[]) => {
    for (const r of rows) {
      if (doc.y > H - 70) page();
      const y = doc.y; let x = M;
      r.forEach((c, i) => { doc.font(i === 0 ? "Helvetica" : "Helvetica").fontSize(9).fillColor(NAVY).text(safe(c), x, y, { width: widths[i] - 6, lineBreak: false, ellipsis: true }); x += widths[i]; });
      doc.moveDown(0.25); doc.x = M;
    }
  };

  // cover
  doc.rect(0, 0, W, H).fill(NAVY);
  doc.fillColor("#E9D18A").font("Helvetica-Bold").fontSize(12).text("INTERNET ADVENTURER", M, 90, { characterSpacing: 4 });
  doc.fillColor("#FFFFFF").fontSize(40).text(safe(who.name ?? "Explorer"), M, 140, { width: W - 2 * M });
  doc.fontSize(20).fillColor("#C9C2FF").text("A life on Foursquare", M, doc.y + 8);
  doc.fontSize(12).fillColor("#FFFFFF").text(`${ymd(t.first)} to ${ymd(t.last)}`, M, doc.y + 20);
  // the world in dots
  const mx = M, my = 330, mw = W - 2 * M, mh = mw / 2;
  doc.rect(mx, my, mw, mh).fill("#0A1A45");
  const max = Math.max(1, ...pts.map((x) => x.n));
  for (const q of pts) {
    const x = mx + ((Number(q.lng) + 180) / 360) * mw, y = my + ((90 - Number(q.lat)) / 180) * mh;
    doc.circle(x, y, 0.6 + 2.2 * Math.sqrt(q.n / max)).fillOpacity(0.75).fill(q.n > 20 ? "#FFC233" : "#6FF2CF");
  }
  doc.fillOpacity(1);
  doc.fillColor("#FFFFFF").fontSize(11).text(`${n(t.checkins)} checkins · ${n(t.venues)} places · ${n(t.cities)} cities · ${n(t.countries)} countries · ${n(t.years)} years`, M, my + mh + 18);
  doc.fillColor("#C9C2FF").fontSize(9).text(`Made ${new Date().toISOString().slice(0, 10)} from the Internet Adventurer archive${who.handle ? ` · internetadventurer.com/users/${who.handle}` : ""}`, M, H - 80);

  // the numbers
  page(); doc.rect(0, 0, W, H).fill(PAPER); doc.x = M; doc.y = M;
  h1("The numbers");
  const tiles: [string, string][] = [["Checkins", n(t.checkins)], ["Places", n(t.venues)], ["Cities", n(t.cities)], ["Countries", n(t.countries)],
    ["Days with a checkin", n(t.days)], ["Longest streak", `${n(ov.streak?.days)} days`], ["Trips", n(tr.totals?.trips)], ["Days away", n(tr.totals?.days)]];
  const top0 = doc.y, cw = (W - 2 * M) / 4;
  tiles.forEach(([k, val], i) => {
    const x = M + (i % 4) * cw, y = top0 + Math.floor(i / 4) * 56;
    doc.fillColor(PINK).font("Helvetica-Bold").fontSize(20).text(val, x, y, { width: cw - 8, lineBreak: false });
    doc.fillColor(MUTED).font("Helvetica").fontSize(9).text(k, x, y + 24, { width: cw - 8, lineBreak: false });
  });
  doc.y = top0 + 120; doc.x = M;
  if (ov.busiest_day) p(`Busiest day: ${ov.busiest_day.d}, ${n(ov.busiest_day.n)} checkins${ov.busiest_day.where ? ` in ${ov.busiest_day.where}` : ""}.`);
  if (ov.busiest_year) p(`Busiest year: ${ov.busiest_year.y} (${n(ov.busiest_year.n)} checkins). Peak time: ${ov.peak_dow}s around ${String(ov.peak_hour).padStart(2, "0")}:00.`);
  h2("Year by year");
  table([["Year", "Checkins", "Places", "Countries"], ...years.map((y) => [y.y, n(y.checkins), n(y.places), n(y.countries)])], [100, 120, 120, 120]);

  // passport
  page(); doc.x = M; doc.y = M;
  h1(`Passport: ${pass.stamps.length} countries, ${pass.continents.length} continents`);
  table([["#", "Country", "First visit", "First place", "Checkins"], ...pass.stamps.map((s: any) => [s.n, s.country, ymd(s.first), [s.first_place, s.first_city].filter(Boolean).join(", "), n(s.checkins)])],
    [28, 130, 80, 220, 60]);
  if (pass.homes.length) { h2("Homes"); table(pass.homes.map((h: any) => [h.name, h.country ?? "", `${h.from} to ${h.to}`]), [200, 140, 160]); }

  // trips
  const top = [...(tr.trips ?? [])].filter((x: any) => !x.hidden).sort((a: any, b: any) => b.days - a.days).slice(0, 40);
  if (top.length) {
    page(); doc.x = M; doc.y = M;
    h1(`Trips: ${n(tr.totals?.trips)}, ${n(tr.totals?.days)} days away`);
    p("The longest forty:", MUTED);
    table([["Trip", "From", "Days", "Countries", "km"], ...top.map((x: any) => [x.name, x.start, x.days, (x.countries ?? []).join(", "), n(x.km)])], [190, 70, 40, 150, 50]);
  }

  // favourites
  if (st) {
    page(); doc.x = M; doc.y = M;
    h1("Favourites");
    const t20 = (st as any).lists?.top20 ?? [];
    if (t20.length) { h2("Your top 20 places"); table(t20.map((x: any, i: number) => [i + 1, x.name, [x.city, countryName(x.cc)].filter(Boolean).join(", "), `${n(x.checkins)} checkins`]), [28, 220, 180, 80]); }
    const lc = (st as any).loved_cities ?? [];
    if (lc.length) { h2("Cities you loved"); table(lc.slice(0, 15).map((x: any) => [x.city ?? x.name ?? "", x.country ?? countryName(x.cc), `${n(x.n ?? x.checkins)} checkins`]), [200, 160, 100]); }
  }

  // collections and stickers
  page(); doc.x = M; doc.y = M;
  h1("Collections");
  if (cols.length) table([["Collection", "Visited", "Of", "%"], ...cols.map((c) => [c.title, n(c.visited), n(c.total), `${c.pct}%`])], [250, 70, 70, 60]);
  else p("No collection places yet.", MUTED);
  if (sk?.total) {
    h2(`Swarm stickers: ${n(sk.total)} unlocked, used ${n(sk.uses)} times`);
    table(sk.stickers.slice(0, 30).map((s: any) => [s.name, `${n(s.uses)}×`, s.first_at ? `since ${ymd(s.first_at)}` : ""]), [200, 80, 140]);
  }
  doc.moveDown(2);
  p("This PDF was made from your Internet Adventurer archive. Your full record (every checkin with Foursquare's raw data, places, lists, trips and photos) is in your archive ZIP.", MUTED, 8);
  doc.fillColor(MINT);
  doc.end();
  return done;
}
