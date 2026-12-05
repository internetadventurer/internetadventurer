#!/usr/bin/env bash
# Every Internet Adventurer API operation as a curl command. Generated from the OpenAPI document by scripts/sdks.ts.
# export IA_TOKEN=ia_key_…   (a key from https://internetadventurer.com/platform/dashboard, or an OAuth access token)
# Ids below are placeholders: take real ones from the list calls.
set -euo pipefail
IA=${IA_BASE:-https://internetadventurer.com/api/external/v1}


# ---- Open data
# Search the open place reference
curl -sS "$IA/open/search?q=…"
# One place's page: facts with their sources
curl -sS "$IA/open/places/${SLUG:-lisbon-q597}"
# Published journeys
curl -sS "$IA/open/journeys"

# ---- Your account
# What this credential may do
curl -sS "$IA/me" \
  -H "Authorization: Bearer $IA_TOKEN"

# ---- Places
# Places you've checked in at
curl -sS "$IA/places" \
  -H "Authorization: Bearer $IA_TOKEN"
# The same places as GeoJSON points
curl -sS "$IA/places.geojson" \
  -H "Authorization: Bearer $IA_TOKEN"

# ---- Check-ins
# Your check-in history, newest first
curl -sS "$IA/checkins" \
  -H "Authorization: Bearer $IA_TOKEN"
# Check in
curl -sS -X POST "$IA/checkins" \
  -H "Authorization: Bearer $IA_TOKEN" \
  -H "Idempotency-Key: $(uuidgen)" \
  -H "Content-Type: application/json" -d '{}'
# Places near a point, to check in at
curl -sS "$IA/checkins/places" \
  -H "Authorization: Bearer $IA_TOKEN"
# Remove a check-in made here
curl -sS -X DELETE "$IA/checkins/${ID:-ID}" \
  -H "Authorization: Bearer $IA_TOKEN"
# One check-in
curl -sS "$IA/checkins/${ID:-ID}" \
  -H "Authorization: Bearer $IA_TOKEN"
# Edit a check-in made here
curl -sS -X PATCH "$IA/checkins/${ID:-ID}" \
  -H "Authorization: Bearer $IA_TOKEN" \
  -H "Content-Type: application/json" -d '{}'

# ---- Lists
# Your lists and saved places
curl -sS "$IA/lists" \
  -H "Authorization: Bearer $IA_TOKEN"
# Create a list
curl -sS -X POST "$IA/lists" \
  -H "Authorization: Bearer $IA_TOKEN" \
  -H "Idempotency-Key: $(uuidgen)" \
  -H "Content-Type: application/json" -d '{}'
# One list's places
curl -sS "$IA/lists/${ID:-ID}" \
  -H "Authorization: Bearer $IA_TOKEN"
# Rename or describe a list made here
curl -sS -X PATCH "$IA/lists/${ID:-ID}" \
  -H "Authorization: Bearer $IA_TOKEN" \
  -H "Content-Type: application/json" -d '{}'
# Delete a list made here
curl -sS -X DELETE "$IA/lists/${ID:-ID}" \
  -H "Authorization: Bearer $IA_TOKEN"

# ---- Trips and stats
# Trips found in your history
curl -sS "$IA/trips" \
  -H "Authorization: Bearer $IA_TOKEN"

# ---- Location
# Your GPS trail
curl -sS "$IA/location/points" \
  -H "Authorization: Bearer $IA_TOKEN"
# Add points to your trail
curl -sS -X POST "$IA/location/points" \
  -H "Authorization: Bearer $IA_TOKEN" \
  -H "Idempotency-Key: $(uuidgen)" \
  -H "Content-Type: application/json" -d '{}'

# ---- Export
# Every check-in, as NDJSON
curl -sS "$IA/export/checkins.ndjson" \
  -H "Authorization: Bearer $IA_TOKEN"
# Every place, as NDJSON
curl -sS "$IA/export/places.ndjson" \
  -H "Authorization: Bearer $IA_TOKEN"

# ---- Trips and stats
# Your totals
curl -sS "$IA/stats" \
  -H "Authorization: Bearer $IA_TOKEN"
# Your haunts: most common places and when you go
curl -sS "$IA/haunts" \
  -H "Authorization: Bearer $IA_TOKEN"

# ---- Places
# The map around a box: your layers and the community's
curl -sS "$IA/map?bbox=…" \
  -H "Authorization: Bearer $IA_TOKEN"

# ---- Trips and stats
# The most popular places this week, month or year
curl -sS "$IA/popular" \
  -H "Authorization: Bearer $IA_TOKEN"

# ---- Circles and privacy
# The social timeline
curl -sS "$IA/feed" \
  -H "Authorization: Bearer $IA_TOKEN"

# ---- Proposals
# Propose a change to a check-in
curl -sS -X POST "$IA/checkins/${ID:-ID}/proposals" \
  -H "Authorization: Bearer $IA_TOKEN" \
  -H "Idempotency-Key: $(uuidgen)" \
  -H "Content-Type: application/json" -d '{}'

# ---- Places
# One place
curl -sS "$IA/places/${ID:-ID}" \
  -H "Authorization: Bearer $IA_TOKEN"

# ---- Proposals
# Propose a correction to a place
curl -sS -X POST "$IA/places/${ID:-ID}/proposals" \
  -H "Authorization: Bearer $IA_TOKEN" \
  -H "Idempotency-Key: $(uuidgen)" \
  -H "Content-Type: application/json" -d '{}'
# Your app's proposals to this member, and their answers
curl -sS "$IA/proposals" \
  -H "Authorization: Bearer $IA_TOKEN"

# ---- Lists
# Add a place to a list
curl -sS -X POST "$IA/lists/${ID:-ID}/places" \
  -H "Authorization: Bearer $IA_TOKEN" \
  -H "Idempotency-Key: $(uuidgen)" \
  -H "Content-Type: application/json" -d '{}'
# Take a place off a list
curl -sS -X DELETE "$IA/lists/${ID:-ID}/places/${PLACE_ID:-ID}" \
  -H "Authorization: Bearer $IA_TOKEN"

# ---- Trips and stats
# One trip, with its check-in ids (with the checkins scope)
curl -sS "$IA/trips/${ID:-ID}" \
  -H "Authorization: Bearer $IA_TOKEN"
# Rename a trip
curl -sS -X PATCH "$IA/trips/${ID:-ID}" \
  -H "Authorization: Bearer $IA_TOKEN" \
  -H "Content-Type: application/json" -d '{}'
# Days per country, year by year
curl -sS "$IA/stats/countries" \
  -H "Authorization: Bearer $IA_TOKEN"

# ---- Location
# Visits found in your location history, by month
curl -sS "$IA/visits" \
  -H "Authorization: Bearer $IA_TOKEN"

# ---- Circles and privacy
# Your circles and who is in each
curl -sS "$IA/circles" \
  -H "Authorization: Bearer $IA_TOKEN"
# Your privacy zones
curl -sS "$IA/privacy-zones" \
  -H "Authorization: Bearer $IA_TOKEN"
# Add a privacy zone
curl -sS -X POST "$IA/privacy-zones" \
  -H "Authorization: Bearer $IA_TOKEN" \
  -H "Idempotency-Key: $(uuidgen)" \
  -H "Content-Type: application/json" -d '{}'
# Remove a privacy zone
curl -sS -X DELETE "$IA/privacy-zones/${ID:-ID}" \
  -H "Authorization: Bearer $IA_TOKEN"

# ---- Journeys
# Your journeys and where each stands
curl -sS "$IA/journeys" \
  -H "Authorization: Bearer $IA_TOKEN"
