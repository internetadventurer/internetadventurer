<img src="assets/banner-giving-back.svg" alt="Giving back: the open map communities we build on, and how we return the favour." width="100%" />

# Giving back

We build on open map data, so we give back to it: fixes, research and, once the foundation exists, membership. The
product plan is in the [giving-back PRD](prd/giving-back.md); this page covers the organizations and the rules.

| Organization | What we use | How we give back | Membership |
|---|---|---|---|
| **Overture Maps Foundation** | Places, divisions and the GERS ids that join our sources | Report data issues and schema ideas on Overture's public GitHub; share GERS matches from our place index; offer our sourced "who does what" research where it fits their schema | Contributor is $3,000 a year plus Linux Foundation Silver (from $5,000). Qualified non-profits and governments pay nothing and may skip the Silver requirement, so we apply once the foundation exists. A draft application is kept for that day |
| **OpenStreetMap Foundation** | Boundaries, parks, streets, Nominatim and Overpass | Members' fixes go to OSM as notes or their own edits (never by us on their behalf); credit "© OpenStreetMap contributors" on every map; follow the tile and Nominatim usage policies | Individuals can join free as active contributors. Corporate Supporter is €750 a year; we apply when there's budget. Never paid without the owner's approval |
| **Wikidata / Wikimedia** | Ids, facts, photos | Add the sourced values our research reads (with references) through members' own accounts | None needed |
| **OpenTopography** | Elevation (Copernicus 30 m, SRTM, USGS 3DEP) for place heights and trail profiles | Cite OpenTopography and each dataset's DOI wherever elevation shows; share issues we find | Free API key (`OPENTOPOGRAPHY_API_KEY`, environment only, never in code). Non-academic limits apply; a paid tier only with the owner's approval |

## Rules

- **Credit everything,** on the page where the fact appears and on Built with.
- **Members edit, we don't.** Edits to OSM or Wikidata are made by members, from their own accounts, after they
  review them. We link and prefill; we never write on their behalf.
- **Only sourced facts go back.** Our research, Alyrova's public research and community contributions go back only as
  values read on an official page, each with its source. Nothing about a member, customer or any other person.
- **Aggregates have a floor.** Counts drawn from members (for example "last seen open") are shared only at 5 or more,
  shown as "fewer than 5" below that.
- **No paid membership without approval.** The owner decides and pays; nobody else signs for the project.

## Where research comes from

1. Our own research runs (`internetadventurer/data`, `research/PROMPT.md`).
2. Alyrova: public facts its research reads on official pages (authorities, rates, deadlines), contributed to the data
   repository with their sources. Never customer, family or advisor data.
3. The community: corrections and expert contributions through the site ([contributing](contributing.md)), reviewed
   before they reach a release.
