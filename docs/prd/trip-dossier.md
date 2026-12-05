<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: The trip dossier: a proactive audit of every trip, airports, customs and getting around

5 Dec 2026 · Status: **Draft, backlog** (research, then build). Extends [travel-ready.md](travel-ready.md),
[safety-and-emergencies.md](safety-and-emergencies.md), [tours-and-outdoors.md](tours-and-outdoors.md),
[sports-explore.md](sports-explore.md), [trip-circles.md](trip-circles.md) and [adventurers-academy.md](adventurers-academy.md).

## Problem

A trip fails on details nobody checked: the wrong passport at the wrong line, a pocket knife that's legal at home and
not there, a 40-minute security line at peak season, insurance that excludes the sport, a rental car in a city where it
only costs money. The app knows the trip and (privately) the traveller; it can check everything ahead of time.

## What we build

| # | Slice | What a member sees | Effort |
| --- | --- | --- | --- |
| TD1 | Traveller profile, extended | Private: passports and nationalities (several), trusted-traveller and identity programmes (TSA PreCheck, CLEAR, Global Entry, NEXUS, EU and other e-gates, registered-traveller schemes), insurance held with its limits (travel, health, renters or home cover abroad), accessibility and mobility needs (assistance, extra time), and travel style (daily activity, pace, budget: transit and buffers vs taxis and driving) | M |
| TD2 | The trip dossier | One proactive audit per trip: each traveller's entry and exit requirements, which passport to use where and the fastest flow at each border (a dual national's lines differ by direction), documents, insurance gaps against planned activities, local rules that bite (TD4), weather and conditions, the agenda aligned to all of it; for groups, a status per member | L |
| TD3 | AI audit | An assistant reviews the dossier against the profile and the sources, and lists what's missing or risky, each item with its source; on request only, private, never trains on member data, never a substitute for official confirmation | M |
| TD4 | Rules that surprise | Per country: firearms, knives and other weapons (carry, concealment, transport), drones, medicines, e-cigarettes, food and plants, currency limits, photography; customs allowances and how to declare; common problems travellers hit; official sources, dated | L |
| TD5 | Customs for niches | Sailors (clearing in by sea, cruising permits), private pilots (general declarations, airports of entry), paragliders and other sports gear, firearms for hunting | M |
| TD6 | Airports and ports | A page for every airport and major port of entry: terminals, security and border options (programmes, e-gates), assistance services and how they work, transit to the centre, typical waits by season; live status where open data exists | L |
| TD7 | Leave-home time | Advised time to leave, from home to gate: live airport status and demand, season and holidays, the traveller's programmes, bags (carry-on only vs checked or oversized), accessibility; and an airport plan (check in, then bag drop, curbside where it exists, paid fast-track only when worth it) | M |
| TD8 | Getting around | Per trip, the right mix: walk and transit for a museum city, a car where it really helps; average costs of each; research on where each works; links into the best maps and transit apps | M |
| TD9 | Where to go now | Live weather and forecasts: "where should I go this weekend or today" for my sports and saved spots; propose a conditions-based trip to a circle with a meeting point and emergency procedures | M |
| TD10 | Scenic routes | The world's most beautiful flights, drives (Highway 1, the Rockies, Alberta) and sails, embedded in each niche and in trip planning; pilots as a community | M |
| TD11 | Best apps and communities | Per niche, a canonical list of the best apps, sites and communities (Surfline, Slopes and the like), linked out, never paid placement | S |
| TD12 | Help here, now | Give an address or a point: everything for an emergency there (emergency numbers, nearest hospital, search and rescue for that terrain or coast, mountain and sea rescue services, the member's embassy), from the safety research | M |

## Crossing borders by mode

| # | Slice | What a member sees | Effort |
| --- | --- | --- | --- |
| TD13 | Border crossings | Per land, sea and air crossing: what each mode needs (on foot or by bike vs car vs flying): for a car, ownership papers, insurance valid across the border (green card and equivalents), international driving permit, temporary import permits, carnet de passage, tolls and vignettes, rental contract limits; crossing hours, typical waits, and which crossings accept which travellers | L |
| TD14 | Trips shaped by mode and niche | The dossier and planner adapt to how the trip moves (thru-hike, long-distance bike, road trip, sailing, flying) and to niche tours (group bike, hike or paraglide tours, golf and surf trips): resupply, permits, gear transport, what's expected at each place | M |

## Rules

The profile is private and encrypted, never shared or used for ranking; groups see statuses only. Weapons and customs
content is information from official sources about compliance, dated, never advice on evading rules. Live data uses
open or free sources; paid APIs stay behind their switch.

## Next

Research TD4–TD6 and TD8, TD10–TD12 (official customs and border sources, airport and port data and licences, transit
research, scenic route sources, niche app landscape); then design the dossier and airport pages; then build in slices.
