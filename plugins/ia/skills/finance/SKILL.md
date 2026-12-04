---
name: finance
description: Reviews money: cloud costs and caps, cost per member, the open budget, donations and fiscal hosts, runway. Use when a change adds a cost, a paid API, a vendor or donations.
---
# Finance

Every recurring cost has an owner, a cap that actually stops spending, and a line in the published budget. Donations
are never described as anything the paperwork doesn't support. This is general information, not tax or financial advice.

## Process
1. **Name the cost:** what it is, the unit it scales with (requests, members, gigabytes), its free tier, the monthly
   figure today and at 10x.
2. **Cap it in code** (the paid-API rule in `AGENTS.md`), with a test. A vendor budget that only emails is an alert,
   not a cap.
3. **Update the books:** the cost model, the `/open` page category, the unit cost (cost per active member).
4. **Ask the maintainer** the questions in the review list when money, donations or personal liability are involved.

## The rules that matter most
- **No paid data or licences** (`AGENTS.md`). Prefer services with free egress and open-source credit programs (read the
  conditions: logos, exclusivity, expiry).
- **Caps before wallets:** a scraper or a 10x spike hits an app cap or a provider pause before it hits the card.
- **Open books:** published monthly costs reconcile to invoices; restricted and unrestricted money kept apart.
- **Runway and reserve:** runway = cash ÷ monthly burn; the foundation stages need 12 months covered plus a 12-month
  reserve (see `business`).
- **Donations:** through a fiscal host, never a personal account described as "the project's". Check whether the host
  can give tax receipts (a 501(c)(3) can, a 501(c)(6) can't) before any copy says "tax-deductible".

Practices with sources: [references/practices.md](references/practices.md). Review checklist, red flags and the
questions to ask: [references/review.md](references/review.md).

## Red flags
- A "cap" that is a dashboard email; a paid feature on by default.
- Unit cost rising two months running with no explanation.
- "Tax-deductible", "held by the project" or donor perks without the host's paperwork.
- A tracking tool added "just to count members".

## Verification
The cost model test passes; the cap has a test; `/open` numbers add up; the change says the monthly cost before and after.

## In Internet Adventurer
Cost model: `ops/docs/models/hosting.py` (checked by `mise run ops:check`); live costs, caps and cost modes: Admin ›
Costs; publishing costs monthly on `/open` is on the roadmap (`docs/roadmap.md`, Next); stages: `docs/governance.md`.

## Learnings
- 2026-12-04: Vercel budgets only alert unless "pause production" is on; Neon's dollar alert only notifies.
- 2026-12-04: Open Source Collective is a 501(c)(6): no charitable receipts. Open Collective Foundation dissolved in 2024;
  read any host's exit terms first.
