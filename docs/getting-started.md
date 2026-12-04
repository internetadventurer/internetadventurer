<img src="assets/banner-getting-started.svg" alt="Getting started: Sign in, let your history arrive, and find your way around." width="100%" />

Internet Adventurer is your life in places, and the open guide to every place. It's free. It shows your own location
history, imported from the apps and devices you've used, and open data about places, each fact with its source. Running the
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
   - **Map & places**: the explore map, best of, atlas, wonders, tastes, next journeys, lists, checkins, and the street lookup.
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
%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#e6f3fc", "primaryTextColor": "#0d1321", "primaryBorderColor": "#155e95", "lineColor": "#4a5262", "secondaryColor": "#e9f6ee", "tertiaryColor": "#f6f8fb", "fontFamily": "Atkinson Hyperlegible Next, system-ui, sans-serif"}}}%%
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
| read your places from your own app, or connect an AI assistant | [Developers](https://internetadventurer.com/platform) |
| ask us something | [Contact](https://internetadventurer.com/contact) |
| download everything, or delete it | [Account](https://internetadventurer.com/account) |

## Look up any place

You don't need an account for this.

- **A state or city guide:** open a place's page and choose **Working with this place** (for example
  [Florida](https://internetadventurer.com/place/florida-q812/guide)). It lists who handles what, nearest office first,
  with the official page and the day we checked it.
- **A street address:** [Places › Street lookup](https://internetadventurer.com/places/street) names the power, gas and
  water providers, the flood zone and the districts for any US address. We keep nothing you type.
- **Know something we don't?** [Contribute](https://internetadventurer.com/open/contribute): add who handles what, with
  its source. The site's language picker is in the footer.

## Good to know

- **Your data stays yours.** You start private. Your profile page (`/users/<username>`) shows each part only to the
  audience you pick for it (public, members, chosen circles or only you), and you can preview it as each one. See
  [Accounts & privacy](account-guide.md) and the [Privacy Policy](https://internetadventurer.com/privacy-policy).
- **It keeps working when things break.** If an import source or the database has a bad day, the site shows a saved copy
  and says plainly what's wrong; changes wait until it's back.
- **Something odd?** [Troubleshooting](troubleshooting.md) lists what you might see and what to do.
