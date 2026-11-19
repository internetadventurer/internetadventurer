# Publishing, the newsletter, the photo library and KPIs

How the MVP's publication side works: a member's trip becomes a journey, an editor approves it, readers find it on
its destinations, the homepage and the newsletter, and Admin › KPIs measures the whole thing. Requirements and status
are in the [MVP PRD](../prd/product.md).

## Journeys (`server/features/publishing.ts`)

- **From a trip.** "Publish as a journey" on a trip makes a draft. The member chooses what it shows (route, places,
  photos, notes) and the date precision (day or month), and writes a title, a summary and a story.
- **A frozen snapshot.** What is reviewed is a snapshot taken at submission, so what an editor approves is exactly what
  readers see. Places inside the member's privacy zones are left out; times, companions and homes are never included.
  Photo addresses are kept privately in the snapshot and served only through `/api/v1/public/journeys/:slug/photos/:id`.
- **States:** draft → submitted → approved (published) | changes | declined; approved → unpublished. A member can edit
  in draft, changes, declined or unpublished, and unpublish at any time; an unpublished journey answers 410.
- **Editors** are the administrator plus members the administrator names (`editors`). They see `/editorial`: the queue,
  decisions (asking for changes or declining needs a note), corrections (with a note, shown on the page) and reader
  reports. Every decision is in `publication_events`.
- **Readers** reach journeys at `/journey/:slug`, on country and city pages, on the homepage (latest journeys and a
  random published day) and in the sitemap. Anyone can report an error (5 an hour per address).

## AI story drafts (`server/features/ai.ts`)

One guard for every AI call: it needs `ANTHROPIC_API_KEY`, the paid-extras cost mode and room under the monthly AI cap.
Each call reserves its worst-case cost first and settles at the real price. "Suggest a story" sends only the journey's
public snapshot and the member's own notes, and returns a draft with what the member should check; it is stored beside
the journey and is never published until the member uses it and an editor approves.

## The newsletter (`server/features/newsletter.ts`)

- **Double opt-in.** Subscribing sends a confirmation email; links in emails open `/newsletter`, where a button makes
  the change (mail scanners follow links, so nothing happens on a bare GET).
- **Unsubscribe** uses a stable signed token, so old issues keep working, and every issue carries List-Unsubscribe and
  one-click headers (RFC 8058).
- **Issues** are drafted by an editor from published journeys, previewed, then sent once (the draft is claimed
  atomically; at most 5,000 recipients a send).

## The photo library (`server/features/library.ts`)

Every photo a member has (Foursquare check-in photos, linked photo libraries and uploads) by year, with the nearest
place within about 100 m, a date, a kind and its provenance. The kind comes from the member's own label first, then
optional AI labels (thumbnails only, under the AI cap), then the place's category. `photo_labels` is member-owned.

## KPIs (`server/features/kpis.ts`, Admin › KPIs)

- **Reader events** (`POST /api/v1/public/event`): a journey read to its end, a map opened, moved or a pin clicked, the
  referring domain, and returning or new. The browser batches events from the same 10 s into one request with
  `fetchLater()` (or a small stand-in where it's missing), so they arrive even if the reader leaves. Counted per day in
  `ui_daily` with no identifiers; nothing under Do Not Track or Global Privacy Control. The returning measure is a date the visitor's own browser keeps for 30 days.
- **The report** computes the 21 KPIs: archive and quality figures member by member under each member's row security
  (only totals leave), editorial figures from the review log, audience figures from the daily counts. It is cached for
  an hour; "Work out again" refreshes it.
- **The incident log** (`privacy_incidents`) and **accuracy audits** (`kpi_audits`, on the administrator's own merged
  duplicates and found trips) are server-owned tables, reached only under `/api/v1/admin/`.
