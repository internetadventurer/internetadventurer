/**
 * Days per country per year: how many calendar days you were in each country, each year, counting a day once however
 * many check-ins or stays it holds. Witnesses: check-ins (on the local date they were made, using their UTC offset) and
 * visits found in your location history (every UTC day a stay touches). Each day says which witnesses saw it, so a
 * day backed only by GPS reads differently from one you checked in on. Read under the member's own RLS (withMember).
 */
import { sql } from "drizzle-orm";
import { queryRows, type Tx } from "../db/client.js";

type Row = { year: number; cc: string; country: string | null; days: number; checkin_days: number; visit_days: number; first: string; last: string };

export async function byYear(tx: Tx) {
  const rows = await queryRows<Row>(tx, sql`with d as (
      select to_char(to_timestamp(k.created_at + coalesce(k.tz_offset, 0) * 60) at time zone 'UTC', 'YYYY-MM-DD') dy, upper(v.cc) cc, v.country, 'checkin' src
        from checkins k join venues v on v.id = k.venue_id where k.created_at is not null and v.cc is not null and v.cc <> ''
      union all
      select to_char(g, 'YYYY-MM-DD') dy, upper(s.cc) cc, null, 'visit'
        from visits s, generate_series(date_trunc('day', to_timestamp(s.start_t) at time zone 'UTC'), date_trunc('day', to_timestamp(s.end_t) at time zone 'UTC'), interval '1 day') g
        where s.cc is not null and s.cc <> '' and s.end_t - s.start_t < 60 * 86400
    )
    select substr(dy, 1, 4)::int as year, cc, max(country) country, count(distinct dy)::int days,
      count(distinct dy) filter (where src = 'checkin')::int checkin_days, count(distinct dy) filter (where src = 'visit')::int visit_days,
      min(dy) first, max(dy) last
    from d group by 1, 2 order by 1 desc, 4 desc, 2`);
  const years = [...new Set(rows.map((r) => r.year))];
  const total = new Map<string, { cc: string; country: string | null; days: number; years: number }>();
  for (const r of rows) {
    const t = total.get(r.cc) ?? { cc: r.cc, country: r.country, days: 0, years: 0 };
    t.days += r.days; t.years += 1; t.country ??= r.country; total.set(r.cc, t);
  }
  return {
    years: years.map((y) => {
      const rs = rows.filter((r) => r.year === y);
      return { year: y, days: rs.reduce((n, r) => n + r.days, 0), countries: rs.map(({ year: _y, ...r }) => r) };
    }),
    countries: [...total.values()].sort((a, b) => b.days - a.days),
    note: "A day counts once per country. A day in two countries (a flight, a border crossing) counts in both.",
  };
}
