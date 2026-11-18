/**
 * Ask your history: plain questions answered exactly from your own check-ins and visits, with the records behind each
 * answer. Understood today:
 *   when was I last in / at X · when did I first go to X · how many times have I been to X
 *   where was I on <date> · which countries (or cities) did I visit in <year> · how many countries / cities
 *   every <kind of place> (in X), e.g. "every park in Madrid", "all museums"
 * Anything else gets the list of questions it understands, never a guess.
 */
import { sql } from "drizzle-orm";
import { queryRows, withMember, type Tx } from "../db/client.js";

type Answer = { intent: string; text: string; items: { label: string; when?: number | null; detail?: string | null }[] };
const EXAMPLES = ["When was I last in Kyoto?", "How many times have I been to Paris?", "Where was I on 2019-07-14?",
  "Which countries did I visit in 2023?", "Every park in Madrid", "How many cities have I been to?"];
const fmt = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
const clean = (s: string) => s.trim().replace(/[?.!]+$/, "").replace(/^(the)\s+/i, "").trim();
const like = (x: string) => `%${x.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
/** Rows of yours matching a place: a city, region, country or venue name. */
const where = (x: string) => sql`(v.city ilike ${x} or v.state ilike ${x} or v.country ilike ${x} or v.cc ilike ${x} or v.name ilike ${like(x)})`;

async function visitsAt(tx: Tx, x: string, order: "asc" | "desc", limit = 5) {
  return queryRows(tx, sql`select k.created_at t, v.name, v.city, v.country from checkins k join venues v on v.id = k.venue_id
    where ${where(x)} order by k.created_at ${sql.raw(order)} nulls last limit ${limit}`);
}

export async function ask(uid: string, q: string): Promise<Answer> {
  const s = q.trim().slice(0, 200).replace(/[?.!\s]+$/, "");
  let m: RegExpMatchArray | null;
  return withMember(uid, async (tx): Promise<Answer> => {
    if ((m = s.match(/^when (?:was|were) (?:i|we) last (?:in|at|to)\s+(.+)$/i)) || (m = s.match(/^last time (?:i was )?(?:in|at)\s+(.+)$/i))) {
      const x = clean(m[1]), rows = await visitsAt(tx, x, "desc");
      if (!rows.length) return { intent: "last", text: `No check-ins in or at ${x} yet.`, items: [] };
      return { intent: "last", text: `Last time: ${fmt(rows[0].t)}, at ${rows[0].name}${rows[0].city ? ` in ${rows[0].city}` : ""}.`,
        items: rows.map((r) => ({ label: r.name, when: r.t, detail: [r.city, r.country].filter(Boolean).join(", ") })) };
    }
    if ((m = s.match(/^when did (?:i|we) first (?:go|travel|get) to\s+(.+)$/i)) || (m = s.match(/^first time (?:i was )?(?:in|at)\s+(.+)$/i))) {
      const x = clean(m[1]), rows = await visitsAt(tx, x, "asc");
      if (!rows.length) return { intent: "first", text: `No check-ins in or at ${x} yet.`, items: [] };
      return { intent: "first", text: `First time: ${fmt(rows[0].t)}, at ${rows[0].name}${rows[0].city ? ` in ${rows[0].city}` : ""}.`,
        items: rows.map((r) => ({ label: r.name, when: r.t, detail: [r.city, r.country].filter(Boolean).join(", ") })) };
    }
    if ((m = s.match(/^how many (?:times|days) (?:have|did) (?:i|we) (?:been|gone|go|went|visit(?:ed)?) (?:to|in)\s+(.+)$/i))) {
      const x = clean(m[1]);
      const [r] = await queryRows(tx, sql`select count(distinct to_char(to_timestamp(k.created_at + coalesce(k.tz_offset, 0) * 60), 'YYYY-MM-DD'))::int days,
        count(*)::int checkins, min(k.created_at) first, max(k.created_at) last from checkins k join venues v on v.id = k.venue_id where ${where(x)}`);
      if (!r.checkins) return { intent: "count", text: `No check-ins in or at ${x} yet.`, items: [] };
      return { intent: "count", text: `${r.days} ${r.days === 1 ? "day" : "days"} in ${x} (${r.checkins} check-ins), from ${fmt(r.first)} to ${fmt(r.last)}.`, items: [] };
    }
    if ((m = s.match(/^where (?:was|were) (?:i|we) on\s+(\d{4}-\d{2}-\d{2})$/i))) {
      const d = m[1], lo = Date.parse(`${d}T00:00:00Z`) / 1000;
      if (!Number.isFinite(lo)) return { intent: "day", text: "Use a date like 2019-07-14.", items: [] };
      const rows = await queryRows(tx, sql`select k.created_at t, v.name, v.city, v.country from checkins k join venues v on v.id = k.venue_id
        where to_char(to_timestamp(k.created_at + coalesce(k.tz_offset, 0) * 60) at time zone 'UTC', 'YYYY-MM-DD') = ${d}
          and k.created_at between ${lo - 86400} and ${lo + 2 * 86400} order by k.created_at`);
      const vs = await queryRows(tx, sql`select start_t t, name, city from visits where user_id = current_setting('app.user_id', true)
        and to_char(to_timestamp(start_t) at time zone 'UTC', 'YYYY-MM-DD') = ${d} order by start_t`);
      const items = [...rows.map((r) => ({ label: r.name, when: r.t, detail: [r.city, r.country].filter(Boolean).join(", ") })),
        ...vs.map((r) => ({ label: r.name ?? "A visit", when: r.t, detail: r.city }))].sort((a, b) => (a.when ?? 0) - (b.when ?? 0));
      const cities = [...new Set(rows.map((r) => r.city).filter(Boolean))];
      return { intent: "day", text: items.length ? `${d}: ${items.length} ${items.length === 1 ? "place" : "places"}${cities.length ? ` in ${cities.join(", ")}` : ""}.` : `Nothing recorded on ${d}.`, items };
    }
    if ((m = s.match(/^(?:which|what) (countries|cities) did (?:i|we) (?:visit|go to|see) in\s+(\d{4})$/i))) {
      const col = m[1].toLowerCase() === "countries" ? sql`v.country` : sql`v.city`, y = Number(m[2]);
      const rows = await queryRows(tx, sql`select ${col} name, count(*)::int n, min(k.created_at) first from checkins k join venues v on v.id = k.venue_id
        where ${col} is not null and k.created_at >= ${Date.UTC(y, 0, 1) / 1000} and k.created_at < ${Date.UTC(y + 1, 0, 1) / 1000} group by 1 order by first`);
      return { intent: "year", text: rows.length ? `${rows.length} ${m[1].toLowerCase()} in ${y}.` : `No check-ins in ${y}.`,
        items: rows.map((r) => ({ label: r.name, when: r.first, detail: `${r.n} check-ins` })) };
    }
    if ((m = s.match(/^how many (countries|cities) (?:have|did) (?:i|we) (?:been to|visited|visit|go to|gone to)(?: in\s+(\d{4}))?$/i))) {
      const col = m[1].toLowerCase() === "countries" ? sql`v.country` : sql`v.city`;
      const y = m[2] ? Number(m[2]) : null;
      const [r] = await queryRows(tx, sql`select count(distinct ${col})::int n from checkins k join venues v on v.id = k.venue_id where ${col} is not null
        ${y ? sql`and k.created_at >= ${Date.UTC(y, 0, 1) / 1000} and k.created_at < ${Date.UTC(y + 1, 0, 1) / 1000}` : sql``}`);
      return { intent: "total", text: `${r.n} ${m[1].toLowerCase()}${y ? ` in ${y}` : ""}.`, items: [] };
    }
    if ((m = s.match(/^(?:every|all|all the|list (?:my|all))\s+(.+?)(?:\s+(?:in|at)\s+(.+))?$/i))) {
      const kind = clean(m[1]).replace(/s$/i, ""), x = m[2] ? clean(m[2]) : null;
      const rows = await queryRows(tx, sql`select v.name, v.city, v.country, v.category, count(*)::int n, max(k.created_at) last from checkins k join venues v on v.id = k.venue_id
        where v.category ilike ${like(kind)} ${x ? sql`and ${where(x)}` : sql``} group by v.id, v.name, v.city, v.country, v.category order by n desc, last desc limit 200`);
      return { intent: "every", text: rows.length ? `${rows.length} ${kind}${rows.length === 1 ? "" : "s"}${x ? ` in ${x}` : ""} you've checked in at.` : `No ${kind}s${x ? ` in ${x}` : ""} yet.`,
        items: rows.map((r) => ({ label: r.name, when: r.last, detail: [r.category, r.city, r.country].filter(Boolean).join(" · ") + ` · ${r.n}×` })) };
    }
    return { intent: "unknown", text: `I can answer questions like: ${EXAMPLES.join(" · ")}`, items: [] };
  });
}
