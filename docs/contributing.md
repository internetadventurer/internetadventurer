<img src="assets/banner-contributing.svg" alt="Contributing: add what you know, with its source, as open data." width="100%" />

# Contributing as an expert or a local

Lawyers, accountants, utility workers, teachers, public servants and locals know who handles what. This page explains
how that knowledge becomes open data. The site has the same guide in five languages at `/open/solutions`.

## The flow

1. **Say what you know** at `/open/contribute` (Expertise). It's self-declared, shown to reviewers with your
   suggestions, and counted publicly only in groups of 5 or more. Clear it at any time.
2. **Suggest who handles a topic** on any place's guide (`/place/<slug>/guide`): the office or company, what it does
   there, its phone and website, and the official page that shows it. No source, no suggestion.
3. **An editor reviews it** in Admin (pending claims). They open the source; if it doesn't show the fact, it's declined.
4. **Accepted suggestions export** from `GET /api/v1/admin/opendata/guide-export` (format `ia-guide-contributions/1`).
   A maintainer of `internetadventurer/data` adds each one as an authority and responsibility, following that
   repository's `CONTRIBUTING.md` ("From the site"). The next release carries it for everyone.

## What we accept

- One office or company, one topic, one place, with the official page that shows it.
- Contact details as the official page gives them.
- Plain words about what they do for people who live or work there.

## What we never accept

- Anything about a person: clients, patients, neighbours or the contributor.
- Advice. We record who does what and where it says so.
- Copied text, paid data, or a source whose terms forbid reuse.

## Research from other projects

Our own research runs and Alyrova's research contribute the same way: values read on an official page, each with its
source, added to `internetadventurer/data` as a run. Nothing about a customer, family, advisor or member ever leaves
those projects. See [giving back](giving-back.md).

## Endpoints

| Endpoint | Who | What |
|---|---|---|
| `GET /api/v1/public/contributors/roles` | anyone | The kinds of expert we ask for, the guide sections each knows, member counts (floor of 5) and suggestion totals |
| `GET`, `PUT /api/v1/me/expertise` | the member | Read or set your own expertise; `PUT` with no roles clears it |
| `POST /api/v1/places/:id/guide-suggest` | members | `{ topic, authority, what?, phone?, website?, source_url }` |
| `GET /api/v1/admin/opendata/guide-export` | administrators | Accepted suggestions for the data repository |
