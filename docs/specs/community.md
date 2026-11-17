<img src="../assets/banner-spec-community.svg" alt="Community: What it does, for whom, and how we know it works." width="100%" />

**Promise:** *See how far everyone has gone, and show how far you've gone, totals only, and only while you want to.*
**For:** members (pages are public by default, with totals only; one switch makes them private); visitors deciding whether to join.
**Why it matters:** public pages are how the site grows; never exposing checkins, times or homes is how it keeps trust.
**Success:** public profiles turned on; visitors who sign up from a profile or the leaderboards.
**Cost:** close to nothing a visit: every public page is prerendered at deploy, its data is CDN-cached aggregates, and a signed-out visitor never starts a function (the session check is answered at the edge). The sitemap is cached for an hour.

## Community (`/community`)
- **How:** the explorers' globe, totals (explorers, countries, checkins), leaderboards by countries, places, distance and
  continent, and the top places across public explorers. Served from the CDN and a deploy-time snapshot, so it loads
  even when the API doesn't.
- **Edge cases:** no public explorers yet; a member turning their page off (gone from every board within minutes).
- **Marketing line:** *A world map drawn by explorers.*

## Explorer pages (`/u/<handle>`)
- **How:** a member's public atlas, passport and highlights, never their checkins, times or homes.
- **Marketing line:** *Your travel résumé, one link.*

## Compare (`/story/compare/<handle>`)
- **How:** your story side by side with a public explorer's: countries in common, who's been further.
- **Marketing line:** *Where you overlap with your travel twin.*

## Features and use cases (`/features`, `/use-cases`)
- **How:** public, prerendered pages explaining every hub and view, the biggest reasons to join, and that it's free.
