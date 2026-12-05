<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: The map home, live activity and what's popular

5 Dec 2026 · Status: **Built** · Extends: [mobile.md](mobile.md), [checkins-circles-privacy.md](checkins-circles-privacy.md),
[circles-sharing.md](circles-sharing.md) · Research: [two journeys](../research/journeys.md)

## Problem

Swarm's best moment was opening the app and seeing the map around you: where you've been, what's good nearby, where
people are right now, and one button to check in. We have the data for all of it, spread over a dozen pages. The phone
app opens on numbers; the website has no single map of "here".

## Users and jobs

- **The check-in member:** "Open the app, see where I am, check in with one tap, and see what I haven't done nearby."
- **The explorer:** "What's good near here? What did I save around here and never visit? Where is it busy tonight?"
- **The returning member:** "What's been popular this week, with everyone and with me?"

## What we build

| # | Requirement | Acceptance criteria |
|---|---|---|
| M1 | Map home on the phone | The app opens on a full-screen map centred on you (when you allow location), with a check-in button over it and a layer switcher. Built with MapLibre and the same open basemap as the website; it needs a development build. Built. |
| M2 | Map page on the website | `/map`: the same map and layers, full width, with a list of what's in view beside it and a check-in button. It is the first link in the main navigation. |
| M3 | Your layers | Visited (places you've checked in at), Saved (on your saved, liked or own lists), To visit (saved and never visited), Rated (your places with a rating). Each only you can see. |
| M4 | Discover nearby | The community's places in view: name, category and how many explorers have been, only where at least 2 members have (the rule the rest of the site uses). |
| M5 | Activity (community) | Where people check in, last 30 days, as soft heat over cells of about 1 km, only where at least 3 different people did. |
| M6 | Activity (your circles) | Your circles' check-ins you're allowed to see, last 30 days, as a heat layer. |
| M7 | Live | The last 3 hours: fuzzy bubbles where at least 3 different people checked in, and places where 3 or more did highlighted. No single person is ever shown. |
| M8 | Timeline and social timeline | Your timeline (your check-ins, newest first) and a social timeline: your circles' check-ins in full, and public members' check-ins at city level. |
| M9 | What's popular | A dashboard of the most popular places this week, month and year: with everyone (distinct people, at least 3) and for you (your own check-ins). |
| P1 | The privacy view near home | Privacy Center › Near home: apps see your places with your privacy zones left out (default), a wider area around them left out (1 to 50 km), or nothing left out. Homes are never shown. |
| P2 | Raw on request | An app may ask `privacy=raw` only if you allow it (off by default); your own pages can show either. |
| P3 | Every endpoint | Places, check-ins, stats, haunts, the map and popular all go through the same view. Filtered stats are counted from the check-ins it keeps, so "most visited park" never points at the one by your home. |
| P4 | Haunts | `/haunts` and `GET /haunts`: your most visited places with a pattern in words ("Usually Saturday mornings", from local times), your kinds of place, regular cities and a week-by-hour grid, for all time, this year or the last 90 days. |
| P5 | Counted or not | "Count my check-ins in community activity" in Privacy Center; off removes your rows at once. |

## Privacy rules

- Community layers (M4, M5, M7, M9 "everyone") count a member only if their profile is public or they turned on
  "count my check-ins in community activity" (Privacy Center); anyone can turn it off, and their rows go at once.
- Private places (homes) and check-ins marked private are never counted. Held-out check-ins (trust checks) are left out.
- Activity is counted per cell or place by distinct people, never by check-ins alone, and shown only at or above the
  threshold. Rows older than 400 days are deleted.
- Your own layers never leave your account; circle layers show only what each person already shares with you.

## Data

`community_checkins` holds one row per counted check-in (member, place, time, city, country, position), refreshed from
each member's history after a sync pass and when they check in. Everything else reads existing tables: venues, lists,
shared check-ins and community votes.

## API

`GET /api/v1/map?bbox=w,s,e,n&layers=…` for the website, `GET /api/external/v1/map` for apps (personal layers need the
`places` scope), `GET /api/v1/popular?period=week|month|year&scope=community|me`, and the social timeline at
`GET /api/v1/circles/feed`.

## Tests

- A member's saved-but-not-visited places appear on To visit and not on Visited.
- A cell with two people is hidden; with three it shows. Turning community activity off removes a member's rows.
- The live layer never returns a person or a single check-in.
- The social timeline shows a circle's check-in in full and a public stranger's at city level only.
