/**
 * Friends & interactions and the places breakdown. Everything is computed from the member's own rows (withMember):
 * companions come from the people tagged on checkins ("with"), interactions from likes and comments friends left
 * on them, the friend list, tips and mayorships from the collections synced into fsq_items.
 */
import { sql } from "drizzle-orm";
import { queryOne, queryRows, type Tx } from "../db/client.js";

const LOCAL = sql.raw("to_timestamp(k.created_at + coalesce(k.tz_offset, 0) * 60) at time zone 'UTC'");
const person = (r: any) => ({ id: r.id, name: [r.first, r.last].filter(Boolean).join(" ") || r.id });
const DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Who you travel with, who reacts to your checkins, and your Foursquare friends. */
export async function friends(tx: Tx) {
  const together = await queryRows(tx, sql`
    with w as (select k.id, k.created_at, v.cc, v.city, e->>'id' fid, e->>'firstName' first, e->>'lastName' last
               from checkins k left join venues v on v.id = k.venue_id,
                    jsonb_array_elements(coalesce(k.raw::jsonb->'with', '[]'::jsonb)) e)
    select fid id, max(first) first, max(last) last, count(*)::int checkins, count(distinct cc)::int countries,
           count(distinct city)::int cities, min(created_at) first_at, max(created_at) last_at,
           (array_agg(city order by created_at desc) filter (where city is not null))[1] last_city
    from w where fid is not null group by fid order by checkins desc, fid limit 100`);
  const byYear = await queryRows(tx, sql`
    with w as (select extract(year from to_timestamp(k.created_at))::int y, e->>'id' fid, e->>'firstName' first, e->>'lastName' last
               from checkins k, jsonb_array_elements(coalesce(k.raw::jsonb->'with', '[]'::jsonb)) e),
         c as (select y, fid, max(first) first, max(last) last, count(*)::int n,
                      row_number() over (partition by y order by count(*) desc, fid) r from w group by y, fid)
    select y as year, fid as id, first, last, n as checkins from c where r <= 3 order by y desc, r`);
  const likes = await queryRows(tx, sql`
    select e->>'id' id, max(e->>'firstName') first, max(e->>'lastName') last, count(*)::int n
    from checkins k, jsonb_path_query(k.raw::jsonb, '$.likes.groups[*].items[*]') e
    group by 1 order by n desc, 1 limit 50`);
  const comments = await queryRows(tx, sql`
    select e->'user'->>'id' id, max(e->'user'->>'firstName') first, max(e->'user'->>'lastName') last, count(*)::int n
    from checkins k, jsonb_path_query(k.raw::jsonb, '$.comments.items[*]') e
    group by 1 order by n desc, 1 limit 50`);
  const list = await queryRows(tx, sql`select id, raw from fsq_items where kind = 'friend' order by id`);
  const totals = await queryOne(tx, sql`select
      count(*) filter (where jsonb_array_length(coalesce(raw::jsonb->'with', '[]'::jsonb)) > 0)::int with_friends,
      coalesce(sum((raw::jsonb #>> '{likes,count}')::int), 0)::int likes,
      coalesce(sum((raw::jsonb #>> '{comments,count}')::int), 0)::int comments, count(*)::int checkins from checkins`);

  const friendIds = new Set(list.map((f) => f.id));
  const scores = new Map<string, any>();
  const bump = (r: any, field: string, n: number) => {
    const s = scores.get(r.id) ?? { ...person(r), together: 0, likes: 0, comments: 0, friend: friendIds.has(r.id) };
    s[field] += n;
    scores.set(r.id, s);
  };
  for (const r of together) bump(r, "together", r.checkins);
  for (const r of likes) bump(r, "likes", r.n);
  for (const r of comments) bump(r, "comments", r.n);
  return {
    totals: { ...totals, friends: list.length, companions: together.length },
    companions: together.map((r) => ({ ...person(r), checkins: r.checkins, countries: r.countries, cities: r.cities,
      first_at: r.first_at, last_at: r.last_at, last_city: r.last_city, friend: friendIds.has(r.id) })),
    by_year: byYear.map((r) => ({ year: r.year, ...person(r), checkins: r.checkins })),
    interactions: [...scores.values()].sort((a, b) => (b.together + b.likes + b.comments) - (a.together + a.likes + a.comments)).slice(0, 50),
    friends: list.map((f) => { const u = JSON.parse(f.raw); return { ...person({ id: f.id, first: u.firstName, last: u.lastName }),
      home_city: u.homeCity ?? null, photo: u.photo?.prefix ? `${u.photo.prefix}64x64${u.photo.suffix}` : null }; }),
  };
}

/** How you use places: loyalty, regulars, places you've stopped visiting, firsts, category habits, tips, mayorships. */
export async function breakdown(tx: Tx) {
  const visits = sql.raw(`(select venue_id, count(*)::int n, min(created_at) first_at, max(created_at) last_at
    from checkins group by venue_id)`);
  const loyalty = await queryRows(tx, sql`
    select case when n = 1 then 'once' when n < 5 then '2–4' when n < 10 then '5–9' when n < 25 then '10–24' else '25+' end bucket,
           count(*)::int places, sum(n)::int checkins
    from ${visits} x group by 1`);
  const order = ["once", "2–4", "5–9", "10–24", "25+"];
  const regulars = await queryRows(tx, sql`
    select v.id, v.name, v.city, v.cc, v.category, x.n visits, x.first_at, x.last_at
    from ${visits} x join venues v on v.id = x.venue_id where x.n >= 10 and v.is_private = 0
    order by x.n desc, v.id limit 30`);
  const newest = (await queryOne(tx, sql`select max(created_at) m from checkins`))?.m ?? 0;
  const lapsed = await queryRows(tx, sql`
    select v.id, v.name, v.city, v.cc, v.category, x.n visits, x.last_at
    from ${visits} x join venues v on v.id = x.venue_id
    where x.n >= 5 and x.last_at < ${newest - 3 * 365 * 86400} and v.is_private = 0
    order by x.n desc, v.id limit 30`);
  const firstCountries = await queryRows(tx, sql`
    select distinct on (v.cc) v.cc, v.country, k.created_at at, v.name venue, v.city
    from checkins k join venues v on v.id = k.venue_id where v.cc is not null
    order by v.cc, k.created_at`);
  const firstCities = await queryRows(tx, sql`
    with f as (select distinct on (v.cc, v.city) v.cc, v.city, k.created_at at, v.name venue
               from checkins k join venues v on v.id = k.venue_id where v.city is not null order by v.cc, v.city, k.created_at)
    select * from f order by at desc limit 30`);
  const habits = await queryRows(tx, sql`
    with h as (select coalesce(cat.top_name, v.category, 'Other') cat, extract(dow from ${LOCAL})::int dow, extract(hour from ${LOCAL})::int hr
               from checkins k join venues v on v.id = k.venue_id left join categories cat on cat.id = v.category_id
               where v.is_private = 0),
         t as (select cat, count(*)::int n from h group by cat order by n desc limit 10),
         d as (select cat, dow, count(*) c, row_number() over (partition by cat order by count(*) desc, dow) r from h group by cat, dow),
         r as (select cat, hr, count(*) c, row_number() over (partition by cat order by count(*) desc, hr) r from h group by cat, hr)
    select t.cat category, t.n checkins, d.dow peak_dow, r.hr peak_hour
    from t join d on d.cat = t.cat and d.r = 1 join r on r.cat = t.cat and r.r = 1 order by t.n desc`);
  const newVsRepeat = await queryRows(tx, sql`
    with k as (select extract(year from to_timestamp(c.created_at))::int y, c.created_at = x.first_at is_new
               from checkins c join ${visits} x on x.venue_id = c.venue_id)
    select y as year, count(*) filter (where is_new)::int as new, count(*) filter (where not is_new)::int as repeat from k group by y order by y`);
  const tips = await queryRows(tx, sql`select f.id, f.created_at, f.raw, v.name venue, v.city, v.cc
    from fsq_items f left join venues v on v.id = f.venue_id where f.kind = 'tip' order by f.created_at desc nulls last limit 100`);
  const mayorships = await queryRows(tx, sql`select v.id, v.name, v.city, v.cc, v.category
    from fsq_items f join venues v on v.id = f.venue_id where f.kind = 'mayorship' order by v.name`);
  return {
    loyalty: order.map((b) => loyalty.find((r) => r.bucket === b) ?? { bucket: b, places: 0, checkins: 0 }),
    regulars, lapsed, first_countries: firstCountries, first_cities: firstCities,
    habits: habits.map((h) => ({ ...h, peak_day: DOW[h.peak_dow] })),
    new_vs_repeat: newVsRepeat,
    tips: tips.map((t) => { const r = JSON.parse(t.raw); return { id: t.id, created_at: t.created_at, text: r.text ?? "",
      agrees: r.agreeCount ?? 0, venue: t.venue, city: t.city, cc: t.cc }; }),
    mayorships,
  };
}
