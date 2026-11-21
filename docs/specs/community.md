<img src="../assets/banner-spec-community.svg" alt="Community: What it does, for whom, and how we know it works." width="100%" />

**Promise:** *See how far everyone has gone, and show how far you've gone, totals only, and only when you choose to.*
**For:** members (private until they opt in: a public page with totals, and separately their explorer level and badges); visitors deciding whether to join.
**Why it matters:** opt-in pages and levels are how the community grows on trust; never exposing checkins, times or homes is how it keeps it.
**Success:** members opting in to a public page and to levels; visitors who sign up from a profile, a level or the leaderboards.
**Cost:** close to nothing a visit: every public page is prerendered at deploy, its data is CDN-cached aggregates, and a signed-out visitor never starts a function (the session check is answered at the edge). The sitemap is cached for an hour.

## Community (`/community`)
- **How:** the explorers' globe, totals (explorers, countries, checkins), leaderboards by countries, places, distance and
  continent, and the top places across public explorers. Served from the CDN and a deploy-time snapshot, so it loads
  even when the API doesn't.
- **Edge cases:** no public explorers yet; a member turning their page off (gone from every board within minutes).
- **Marketing line:** *A world map drawn by explorers.*

## Profile pages (`/users/<username>`, short alias `/u/<username>`) · Live
- **How:** one page per member that each viewer sees differently (`server/features/profile.ts`, edited at `/profile`).
  Fifteen parts, in four groups:
  - **About:** name and photo, bio, home city, links.
  - **Travel:** totals, countries globe, cities, places.
  - **Activity:** recent check-ins, lists, trips, published journeys, photos from published journeys.
  - **Badges and location:** level and badges, where you are now.
- **Who sees each part:** public, signed-in members, chosen circles (or every circle) or only the member. Stored in
  `profile_blocks`; a missing row is the part's default.
- **Circles respect their own settings:** countries, cities, places, lists, trips and live location show to a circle
  only as far as that circle's precision and switches allow. Recent check-ins keep each check-in's own audience. Privacy
  zones and private homes never show.
- **Defaults:** nothing public. Name and photo go to members; travel detail and activity go to every circle, as each
  circle's settings allow (what `/people/<name>` used to show); published journeys stay public (they already are). The
  bio, links, totals, photos and badges stay with the member. Members who were public before keep their name, home city,
  totals and globe public (and badges, if they showed their level).
- **Never confirms an account:** a viewer who'd see nothing gets the same 404 as for a name nobody has.
- **Preview:** the member sees everything, and a View as switch shows the page as the public, as members or as any one
  circle.
- **Usernames:** members choose their own (3 to 30 characters, once a day). The old one redirects and stays reserved for
  a year (`handle_redirects`). `/people/<name>` redirects here.
- **Community board:** making totals public lists the member there (`is_public`), and public badges show their level
  (`show_level`). The older Account switches set the same parts.
- **Marketing line:** *Your travel résumé, one link, shown to each person as you choose.*

## Progress, levels and badges (`/progress`, community levels) · Live
- **Levels:** nine, from Local explorer to Legend, climbed with experience from milestones and badges; the Progress page
  always shows the nearest next steps ("2 countries to 10 countries"), so every page ends with somewhere new to go.
- **Milestones:** firsts (place, city, state, country, a second continent), country counts up to all of them, all seven
  continents, cities and regions, whole regions (Scandinavia, Benelux, the Baltics, Central America and more), parks,
  UNESCO sites and wonders.
- **Badges:** bronze, silver, gold and platinum for where a member stands in the community (top half, quarter, tenth,
  hundredth) on countries, continents, cities, regions, parks, UNESCO, wonders, distance, years and streaks; fixed
  milestones award the same tiers until the community has at least ten members to compare. Plus Trailblazer (first member
  to reach a city), Off the beaten path (sites two or fewer members have seen) and All seven.
- **Community:** members who opt in are counted by level, and the public ones head the levels board. Opt-in is separate
  from the public page; Swarm stickers are retired and badges replace them.
- **Marketing line:** *From Local explorer to Legend: every new place counts.*

## Compare (`/story/compare/<handle>`)
- **How:** your story side by side with a public explorer's: countries in common, who's been further.
- **Marketing line:** *Where you overlap with your travel twin.*

## Features and use cases (`/features`, `/use-cases`)
- **How:** public, prerendered pages explaining every hub and view, the biggest reasons to join, and that it's free.
