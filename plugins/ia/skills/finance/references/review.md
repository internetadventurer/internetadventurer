# Finance: review checklist, red flags, questions

Researched December 2026 (sources inline; [V] page opened, [S] seen in search, [B] background knowledge). General
information, not legal, tax or financial advice. When a source goes out of date, update this file (skill-upkeep).


**(a) Checklist for reviewing a plan or change**
1. Does it add a recurring cost? Is the cost, the cap and the switch that turns it off written down?
2. Is any paid API behind its admin switch, off by default, with a monthly cap enforced in code and tested?
3. Does a vendor-side budget or alert exist for each paid vendor, and does it pause or only notify?
4. Is the change's effect on the unit cost (per active member) estimated?
5. Does `/open` still reconcile to invoices? Does a new cost need a new category?
6. Would a 10x traffic spike or scraper hit a cap before the wallet?
7. Does it touch donations or receipts? Is the host involved and the "not advice" note present?
8. Does copy promise tax treatment, donor perks or restricted funds?

**(b) Red flags**
- A budget set in a dashboard that only emails (Neon dollar alert, a Vercel budget without pause) described as a "cap".
- Donations to a personal account described as "held by the project".
- "Tax-deductible" next to a 501(c)(6) host or a person.
- Paying for data or licences (against the repo rule), or a vendor credit that needs a logo or exclusivity the project cannot honour.
- Runway not computed. A reserve spent on features.
- Unit cost rising for two months with no explanation.
- A tracking tool added "just to count members".

**(c) Questions to ask the maintainer**
- What is this month's total cost, and how much did you pay personally?
- What is the most you will pay out of pocket per month before something is switched off?
- Which host have you spoken to, and have you read its exit and fund-transfer terms?
- Have you asked a tax professional how your own payments and any stipend will be treated?
- Who else can see the bank account, the vendor billing pages and the domain registrar?

---

