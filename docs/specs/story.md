# Spec: Story & stats

**Promise:** *Your travels, told back to you as a story, without lifting a finger.*
**For:** anyone who has checked in for years and forgotten most of it.
**Why it matters:** nostalgia is the reason people come back; stories are what people share.
**Success:** shares of passport and year in review; trip journals opened; time-machine visits.

## Your story (`/story`)
- **How:** your travel personality (rolled up from your habits), stickers unlocked, milestones and collections, with a
  compare view against another public explorer (`/story/compare/<handle>`).
- **Edge cases:** small histories (a gentler personality with fewer claims); stickers from Foursquare vs earned here.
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
