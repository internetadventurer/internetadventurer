<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: Federation (next steps)

3 Dec 2026 · Status: **Built**: opt-in ActivityPub with Fedify, followers approved and placed in circles, check-ins as
`Note` with a `Place`, Delete on removal, following out ([circles spec](../specs/circles.md)). **Backlog:** `Arrive`,
`Leave` and `Travel` with a `Note` fallback, account `Move`, replies and likes, published journeys over ActivityPub,
delayed delivery per circle.

## Problem

We publish a canonical archive so the social surface is replaceable (vision use case 10). Today we flatten everything
to `Note` because most apps only show notes. Location-aware fediverse apps need the real activity types, and members
need to move accounts in and out.

## Users and jobs

- **Fediverse member:** "My followers see my check-ins in Mastodon, and location apps see them as places."
- **Member leaving or joining:** "Move my followers to or from another server."

## Scope

**In:** `Arrive` (and `Leave`, `Travel` for trips) carrying the `Place`, with an embedded `Note` for apps that don't
understand them (content negotiation by the receiver's software where known, else both); `Move` in and out; replies
and likes received and shown only to the member (no public counters); journeys as `Article` with places; delays per
circle ([circles-sharing.md](circles-sharing.md) CS1).

**Not in:** a public timeline, boosts of others, moderation of other servers beyond blocking.

## What others do

Mastodon (notes only), Pixelfed (photos with place), Bonfire and Mobilizon (events), checkin.swf.pub-style experiments
with `Arrive`. None carries circles' precision.

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| FD1 | Arrive with fallback | A check-in is sent as `Arrive` with `location: Place` and `object: Note` content; Mastodon shows the note (tested against a Mastodon-compatible inbox). |
| FD2 | Move out | Setting `movedTo` and sending `Move` to followers; our actor answers with the new address. |
| FD3 | Move in | Accept `Move` from an `alsoKnownAs` account the member set; followers transfer after their servers follow. |
| FD4 | Replies and likes | Received, stored per member, shown only to the member; deleted with the post. |
| FD5 | Journeys | A published journey can be sent as an `Article` to followers (opt-in per journey). |
| FD6 | Precision | Remote followers in a circle get that circle's precision and delay; public gets public precision. |

## Data sources

ActivityPub peers.

## Data model

`fed_posts.kind` (`arrive|note|article`); `fed_replies` (member table): `post_id`, `actor`, `kind`, `content`, `at`;
`fed_accounts.moved_to`, `also_known_as`.

## Code

`server/features/federation.ts`, `server/features/fed/`, `tests/federation.test.ts` (second Fedify server).

## API

ActivityPub endpoints (built); `GET /api/v1/federation/replies`.

## Web

Privacy center › On other servers: Move settings; check-in page: replies only the member sees.

## Privacy and abuse

Replies from blocked actors dropped; no public counters; Move requires sign-in within the last day.

## Costs

None notable.

## Plan

1. FD1, FD6; 2. FD4; 3. FD2, FD3; 4. FD5.

## Acceptance tests

- Unit: an `Arrive` delivery validates against the AS2 vocabulary and includes a Note; a reply from a blocked actor is dropped; `Move` updates followers.
- Browser: a reply appears on the member's own check-in page and nowhere public.

## Open questions

- [ ] Which receivers understand `Arrive` well enough to skip the Note?
