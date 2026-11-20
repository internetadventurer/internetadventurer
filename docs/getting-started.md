<img src="assets/banner-getting-started.svg" alt="Getting started: Sign in, let your history arrive, and find your way around." width="100%" />

Internet Adventurer is free, and everything it shows comes from your own location history, imported from the apps
and devices you've used, plus open data about places. Running the
site yourself instead? Start with [Development](development.md).

## Six steps

1. Go to [internetadventurer.com](https://internetadventurer.com) and create an account with your email address.
   Then bring your history in from **Account › Connections**: connect a check-in app such as Swarm, or upload
   files (Google Timeline, GPX, KML, GeoJSON), Strava and photo libraries. Or start fresh by checking in here.
   Nothing is posted anywhere unless you turn that on.
2. The beta is invite-gated: the administrator approves new accounts, usually within a day. You'll get an email.
3. Your history imports in the background. A few thousand check-ins take minutes; tens of thousands, an hour or two.
   The sidebar shows progress; you can browse while it runs.
4. Find your way around with the five hubs (on phones, the bar at the bottom):
   - **Home**: your atlas at a glance, and where to jump back in.
   - **Map & places**: the explore map, best of, atlas, wonders, tastes, next journeys, lists, checkins.
   - **Story & stats**: your story, trips, passport, year in review, time machine, habits, friends.
   - **Play**: games, bingo and quests, labs.
   - **Community**: explorers, leaderboards, features.
   Press **⌘K** (or **/**) anywhere to search places, neighborhoods, landmarks, explorers, lists and pages.
5. **Check in** from the button in the sidebar (or the header on phones): pick a place, add a note and who you were
   with, and choose who sees it. Nobody does unless you pick a circle.
6. In **Account** you can download everything (CSV, JSON, KML, a photo ZIP, a full archive and a PDF of your life in
   places), save an offline copy on your device, choose who sees your profile page, or delete your account.

## Then explore

```mermaid
%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#EEF3FF", "primaryTextColor": "#0A0F1C", "primaryBorderColor": "#2453E0", "lineColor": "#586274", "secondaryColor": "#E7F6EE", "tertiaryColor": "#F4F6F9", "fontFamily": "Inter, system-ui, sans-serif"}}}%%
flowchart LR
  H["Home<br/>your atlas at a glance"] --- P["Map & places<br/>explore · best of · atlas · wonders"]
  H --- S["Story & stats<br/>story · trips · passport · year"]
  H --- G["Play<br/>games · bingo · labs"]
  H --- C["Community<br/>explorers · leaderboards"]
```

| If you want to… | Go to |
|---|---|
| see every place you've been, and where you saved to go | [Explore map](https://internetadventurer.com/explore) |
| colour in countries, states and parks | [Atlas](https://internetadventurer.com/atlas) and [Wonders](https://internetadventurer.com/wonders) |
| relive a trip, with your photos and shouts | [Trips](https://internetadventurer.com/trips) |
| read your travels as a story | [Your story](https://internetadventurer.com/story) and [Year in review](https://internetadventurer.com/year) |
| play with real places | [Games](https://internetadventurer.com/games) |
| check in, alone or with friends | [Check in](https://internetadventurer.com/check-in) |
| share with the people you choose, at the precision you choose | [Circles](https://internetadventurer.com/circles) |
| see everything that decides who sees what, in one place | [Privacy center](https://internetadventurer.com/privacy-center) |
| browse all your photos by place, date and kind | [Photo library](https://internetadventurer.com/photos) |
| publish a trip as a journey (an editor reviews it first) | [Your journeys](https://internetadventurer.com/my-journeys) |
| read your places from your own app, or connect an AI assistant | [Developers](https://internetadventurer.com/platform/developers) |
| ask us something | [Contact](https://internetadventurer.com/contact) |
| download everything, or delete it | [Account](https://internetadventurer.com/account) |

## Good to know

- **Your data stays yours.** You start private. Your profile page (`/u/<username>`) shows each part only to the
  audience you pick for it (public, members, chosen circles or only you), and you can preview it as each one. See
  [Accounts & privacy](account-guide.md) and the [Privacy Policy](https://internetadventurer.com/privacy-policy).
- **It keeps working when things break.** If an import source or the database has a bad day, the site shows a saved copy
  and says plainly what's wrong; changes wait until it's back.
- **Something odd?** [Troubleshooting](troubleshooting.md) lists what you might see and what to do.
