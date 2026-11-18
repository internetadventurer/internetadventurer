/**
 * Your own holidays: a private list of the days you're off (member-owned, row-level security), used only to suggest
 * when you could travel: each holiday grows into the weekends and public holidays around it ("4 days off, 9 days away"),
 * and you can hand them to a group trip as the dates that work for you (which shares those dates with that trip only).
 */
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { queryRows, withMember } from "../db/client.js";
import * as seasons from "./seasons.js";
import * as trips from "./trips.js";

const bad = (message: string, status: 400 | 404 | 409 = 400) => new HTTPException(status, { message });
const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
const span = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400_000) + 1;
const MAX = 100;

export const list = (uid: string) => withMember(uid, (tx) => queryRows<any>(tx, sql`select id, start_date, end_date, label from member_holidays
  order by start_date`)).then((rs) => ({ holidays: rs.map((r) => ({ id: r.id, start: r.start_date, end: r.end_date, label: r.label, days: span(r.start_date, r.end_date) })) }));

export async function add(uid: string, b: { start?: string; end?: string; label?: string }) {
  if (!isDate(b.start) || !isDate(b.end ?? b.start)) throw bad("Dates look like 2027-05-14.");
  const end = b.end ?? b.start;
  if (end < b.start) throw bad("The holiday ends before it starts.");
  if (span(b.start, end) > 120) throw bad("A holiday is at most 120 days; add a long break in parts.");
  const id = randomBytes(6).toString("base64url");
  await withMember(uid, async (tx) => {
    const n = await queryRows<{ n: number }>(tx, sql`select count(*)::int n from member_holidays`);
    if (n[0].n >= MAX) throw bad(`Up to ${MAX} holidays; remove an old one first.`, 409);
    await tx.execute(sql`insert into member_holidays(id, start_date, end_date, label, created_at)
      values (${id}, ${b.start}, ${end}, ${b.label ? String(b.label).trim().slice(0, 80) || null : null}, ${Math.floor(Date.now() / 1000)})`);
  });
  return { id };
}

export async function remove(uid: string, id: string) {
  const r = await withMember(uid, (tx) => tx.execute(sql`delete from member_holidays where id = ${id}`));
  if (!r.rowCount) throw bad("No such holiday.", 404);
  return { ok: true };
}

/** Trip windows from your coming holidays: each one stretched over the weekends and public holidays around it. */
export async function windows(uid: string, today = new Date().toISOString().slice(0, 10)) {
  const { holidays } = await list(uid);
  const home = await withMember(uid, async (tx) => ((await trips.cached(tx)).homes ?? []).at(-1) as any);
  const cc: string | null = home?.cc ?? null;
  const pub = new Map<string, string>();
  if (cc) for (const y of [...new Set(holidays.flatMap((h) => [h.start.slice(0, 4), h.end.slice(0, 4)]))].map(Number))
    for (const h of (await seasons.holidays(cc, y)) ?? []) pub.set(h.date, h.name);
  const free = (d: string) => { const w = new Date(`${d}T12:00:00Z`).getUTCDay(); return w === 0 || w === 6 || pub.has(d); };
  const out = [];
  for (const h of holidays.filter((x) => x.end >= today)) {
    let start = h.start, end = h.end;
    for (let i = 0; i < 6 && free(addDays(start, -1)); i++) start = addDays(start, -1);
    for (let i = 0; i < 6 && free(addDays(end, 1)); i++) end = addDays(end, 1);
    const off = Array.from({ length: span(h.start, h.end) }, (_, i) => addDays(h.start, i)).filter((d) => !free(d)).length;
    const extra = [...new Set(Array.from({ length: span(start, end) }, (_, i) => addDays(start, i)).filter((d) => pub.has(d)).map((d) => pub.get(d)!))];
    out.push({ start, end, days: span(start, end), days_off: off, label: h.label, holiday: h.id,
      why: `${off} day${off === 1 ? "" : "s"} off for ${span(start, end)} days away${extra.length ? `, with ${extra.join(" and ")}` : ""}` });
  }
  return { windows: out, home_country: cc };
}
