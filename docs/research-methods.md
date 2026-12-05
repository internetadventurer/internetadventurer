<img src="assets/banner-research-methods.svg" alt="Research methods: How we find, check and source every value, and where AI helps." width="100%" />

# How we research, check and source place data

Every value in the open place data has a source anyone can open. This page says how values get in, how they're checked,
and where AI helps and where it doesn't. The data lives in the public, CC0 repository
[internetadventurer/data](https://github.com/internetadventurer/data); its own rules are in `research/PROMPT.md` there.

## The rules

1. **Every value has a source:** the official page it came from, and the date it was read.
2. **`read` means read:** a value's status is `read` only when the page was opened and shows it. Anything else is
   `unverified` or empty. A blank is better than a guess.
3. **Official first:** governments, agencies, courts, park services, election offices, utilities' own filings. Wikidata
   (CC0) finds candidates and identifiers; it's rarely the only source for a fact we show.
4. **Licences decide what we keep:** open data (public domain, CC0, CC BY with credit) is stored; ODbL data
   (OpenStreetMap) stays in a layer with attribution and never enters the CC0 repository; sources that forbid storing are
   linked, never copied. `sources.yaml` in the data repository records each publisher's mode.
5. **History is kept:** a merged research run is never edited; a newer run supersedes it and the most recently checked
   value wins. Every change is in git.

## How a value gets in

1. **Plan:** a batch of places and topics with gaps (for example "voting office, postal operator and park fees for the
   Florida seed counties").
2. **Research:** a research agent opens official pages and writes a run file: each value, its URL, the date, and what
   the page says. It may write only research files, nothing else.
3. **Check:** a separate checker agent that never saw the research re-opens a sample of the `read` values and confirms
   each is on the page. A batch with a wrong value goes back.
4. **Review:** a person reads the summary of the batch and merges it. The repository's check (`ia-data check`) refuses
   a value without a source or a run that edits a merged one.
5. **Publish:** the site loads the merged data on its next build; every value shows its source and date.

## Where AI is used

- **Finding and reading:** agents search for the official page and copy what it says, with the URL. They don't write
  facts from memory: a value without a page that shows it is left empty.
- **Checking:** a second agent checks a sample, independently. Agreement between two agents is not proof; the page is.
- **Summaries and copy:** guide summaries are written from the stored, sourced values only, and say so.
- **Never:** inventing numbers, ranking places by a model's opinion, or filling a gap so a page looks complete.

## How rankings are made

Rankings use stated methods over sourced values: the world's best list ([open data](open-data.md#the-worlds-best)),
"best places to start fresh" (each criterion normalised and weighted, shown on the page), and community counts only above
the minimum group size, so no member can be singled out.

## Auditing

- Every value links to its source and the run that added it.
- The data repository's history shows who (or which agent run) added or changed it, and when.
- Anyone can report a wrong value from the page; a report opens a correction for review.
