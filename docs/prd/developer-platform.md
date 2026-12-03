<img src="../assets/banner-prd.svg" alt="Product requirements: what we're building next, and how." width="100%" />

# PRD: API, SDKs and MCP (next steps)

3 Dec 2026 · Status: **Built**: open and member APIs from one operation list (`server/features/extapi-spec.ts`),
OpenAPI 3.1, MCP, OAuth 2.1, webhooks, proposals, seven SDKs, the `/platform` section ([API](../api.md),
[SDKs](../sdks.md)). **Backlog:** place data operations for the new sections, the street lookup operation, SDKs on
package registries (after the source goes public), a developer directory and showcase.

## Problem

Everything new on place pages must be reachable by apps and assistants, or the platform drifts behind the site. MCP is
the open seam for AI: assistants should answer "who supplies water at this address" or "how do I register a car in
Florida" from our sourced data.

## Users and jobs

- **Developer:** "One call for a place's sections, guide and the lookup, with provenance."
- **Assistant user:** "My assistant uses Internet Adventurer's tools and cites them."

## Scope

**In:** open-tier operations `getPlaceSection`, `getPlaceGuide`, `lookupStreet`, `getRanking` (parameters),
`getAuthority`, `listPlaceSchools`, `getPlaceRepresentatives`; provenance in every response; MCP tools for each; an
MCP prompt "working with this place"; open-tier keys for higher limits; registry releases when the repository is public;
a developer directory (Later).

**Not in:** paid tiers, reselling third-party data, operations that expose `link`-mode values.

## What others do

Census Reporter API (raw tables), Walk Score API (paid, restrictive), Google Places (paid), Overture (bulk only).

## Requirements

| ID | Requirement | Acceptance |
| --- | --- | --- |
| DP1 | New operations | Each listed operation is one entry in `extapi-spec.ts`; `mise run sdk` regenerates SDKs; `tests/sdks.test.ts` passes. |
| DP2 | Provenance | Responses carry the provenance shape ([claims-and-sources.md](claims-and-sources.md) S1); the OpenAPI document defines it once as a component. |
| DP3 | Lookup operation | `lookupStreet` posts the address in the body, requires an open-tier key, keeps nothing, counts usage without the body. |
| DP4 | MCP | Each operation is an MCP tool (automatic); `lookup_street` and `get_place_guide` have descriptions that ask the assistant to cite the source fields. |
| DP5 | Open-tier keys | Anyone can create a key for open data without being a member? Proposed: members only (keys need an account), 600 an hour. |
| DP6 | Registries | When the repository becomes public (AGPL-3.0), SDKs publish to npm, PyPI, Packagist, Go and RubyGems ([release how-to](../../ops/docs/release-sdks.md)). |
| DP7 | No link-mode leak | A test asserts no open operation returns a value from a `link` source. |

## Data sources

Our own API over the data in the other PRDs.

## Data model

None new (`api_usage` gains operations).

## Code

`server/features/extapi-spec.ts`, `server/features/extapi2.ts` (handlers calling the place features), `sdks/`,
`web/src/features/platform/snippets.ts` (examples).

## API

As listed.

## Web

Reference pages render automatically; a new recipe "Answer questions about an address" in examples.

## Privacy and abuse

DP3 as the lookup; per-key limits; Vercel firewall.

## Costs

None beyond the features themselves.

## Plan

1. DP1, DP2 for sections and guide; 2. DP3, DP4; 3. DP6 at public release.

## Acceptance tests

- Unit: `extapi.test.ts`: `getPlaceGuide` for Vero Beach returns sections with provenance; `lookupStreet` with a stand-in geocoder keeps nothing (shared test); DP7.
- Browser: the reference page lists `lookupStreet` with a console that posts a body.

## Open questions

- [ ] DP5: open-tier keys without an account?
