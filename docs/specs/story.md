<img src="../assets/banner-spec-story.svg" alt="Story &amp; stats: What it does, for whom, and how we know it works." width="100%" />

**Promise:** *Your travels, told back to you as a story, without lifting a finger.*
**For:** anyone who has checked in for years and forgotten most of it.
**Why it matters:** nostalgia is the reason people come back; stories are what people share.
**Success:** shares of passport and year in review; trip journals opened; time-machine visits.
**Cost:** compute only: stories, trips and the passport are computed from synced data in Postgres and cached per member, so a member's return visit costs a cache read, not a recomputation. Photos stay on Foursquare's CDN. Neon compute (scales to zero) is the driver, about $0.11 per active hour.

## Your story (`/story`)
- **How:** your travel personality (rolled up from your habits), your explorer level and next step (from Progress),
  milestones and collections, with a compare view against another public explorer (`/story/compare/<handle>`).
- **Edge cases:** small histories (a gentler personality with fewer claims, and the first milestones within reach).
- **Marketing line:** *Find out what kind of traveller you really are.*

## Trips (`/trips`)
- **Problem:** Foursquare has no idea what a trip is.
- **How:** trips found automatically: runs of checkins away from your home areas, split at long gaps; each with a
  written day-by-day journal, photos labelled with landmark and neighborhood, the route, who you were with, and a
  one-tap route to Google Maps. Rename, merge, split, hide; share one journal at an unlisted link.
- **Edge cases:** moving house (homes learned per period), layovers, day trips, trips with no photos, shared journals
  revoked (link stops working).
- **Marketing line:** *Every trip you've taken, written up for you, photos included.*

## Passport (`/passport`)
- **How:** a stamp for every country, dated by first visit; download as an image to share.
- **Marketing line:** *The passport that never runs out of pages.*

## Year in review (`/year`)
- **How:** "wrapped" for any year: totals, top places, new countries, longest trip, busiest month, a shareable card.
- **Edge cases:** years with checkins but no trips; partial years; the current year (so far).
- **Marketing line:** *Wrapped, for every year you've travelled.*

## On this day (`/day`)
- **Why:** a single day is how people remember travel: "the day we took the train to Kyoto".
- **How:** pick any date, or a past year of the same calendar day, and step to the previous or next day with checkins.
  The day reads like an itinerary: the cities in order, then every place with its local time (that day's own time
  zone), the gap since the last stop, distance, shouts, who you were with and photos.
- **Waking days, not calendar days:** a day runs from the first checkin after a sleep (5 hours with no checkins) to the
  last one before the next sleep, so the 1 am ramen stays with the evening it ended, and day length is first to last.
- **Replay:** press play and a clock runs from the first checkin to the last (15 minutes, an hour or 4 hours a
  second); the route draws itself, the current place is ringed on the map and highlighted in the agenda. Scrub, or tap
  any stop to jump there. The Time machine's *Replay this day* opens whatever date its slider is on.

## Time machine (`/time-machine`)
- **How:** where you were on this day, one, five, ten years ago.
- **Marketing line:** *This day, years ago, wherever you were.*

## Habits (`/habits`)
- **How:** favourite days and hours, regular places, streaks, firsts.
- **Marketing line:** *Your rhythms, spotted for you.*

## Friends (`/friends`)
- **How:** who you check in with most, where and when; only names Foursquare shares with you.
- **Edge cases:** friends who are private (shown as initials).
- **Marketing line:** *The people behind your best trips.*

## Home dashboard (`/`)
- **How:** a "jump back in" row (latest trip, this day, next journeys, explore), then your headline numbers, homes,
  a daily play strip, the calendar heatmap, weekly rhythm, distance travelled and year-by-year charts.
- **Marketing line:** *Your atlas at a glance.*
