# Finance: practices

Researched December 2026 (sources inline; [V] page opened, [S] seen in search, [B] background knowledge). General
information, not legal, tax or financial advice. When a source goes out of date, update this file (skill-upkeep).

## 1.1 FinOps for a small cloud service

**Framework basics.** FinOps works in three repeating phases. [Inform](https://www.finops.org/framework/phases/) covers cost and usage data, budgeting, forecasting and unit metrics. Optimize finds efficiency options. Operate carries them out. The same page lists Unit Economics as an Inform activity, next to Allocation, Reporting and Forecasting. A solo project does not need the full framework. It needs a monthly Inform loop, one unit metric and a few hard limits.

**Unit economics.** Divide the month's total cost by a count of something members value. Good candidates are cost per active member, cost per 1,000 place pages served and cost per GB of member history stored. The project's no-tracking stance matters here. Count "active" from data the service already holds, such as an account that imported or exported in the last 30 days. Do not add analytics to get the number. Publish the unit cost on `/open` beside total cost, and show a trend, not only a snapshot.

**Controls on the current vendors.**

| Vendor | What the docs say | Gap to plan for |
|---|---|---|
| Vercel | [Spend Management](https://vercel.com/docs/spend-management) is on Pro and Enterprise (Flex). Budgets can be per team, project or product. Alerts fire at 50%, 75% and 100%, with optional SMS at 100%. "Pause production deployments" is available on team and project budgets. | A budget alone does not stop usage; pausing must be switched on. Checks run every few minutes, so spend can overshoot. A paused project returns 503 to visitors and blocks new builds. Stored resources keep billing. Set the budget below the true maximum. |
| Neon | [No single dollar cap](https://neon.com/faqs/postgres-services-capping-monthly-spend-autoscaling). Controls are max compute units, scale to zero, per-project consumption quotas (compute, storage, transfer) and a monthly dollar alert at 80% and 100%. | The dollar alert is notification only (automatic suspension was "coming soon"). Quotas count usage, not dollars, so convert the budget into units. |
| Cloudflare R2 | [Free tier](https://developers.cloudflare.com/r2/pricing): 10 GB-month, 1M Class A and 10M Class B operations per month. Storage is $0.015/GB-month. No egress charge. | Operations and storage still grow with member backups. Add a storage alert per bucket. |
| Resend, paid APIs | Not checked. | Caps must live in the app. |

**Forecasting.** Keep a simple sheet: fixed costs, variable cost per member, three scenarios (flat, 2x, 10x members). Review monthly with `/open`. Name what breaks first.

## 1.2 Transparent open budgets

- Open Collective hosts show every [budget](https://documentation.opencollective.com/collectives/managing-money/budgets) as a public ledger. The fiscal host holds the money in its own bank account and [pays expenses the project's admins approve](https://documentation.opencollective.com/fiscal-hosts/fiscal-hosts). That separates "who approves" from "who holds", which is the main trust gain over a personal account.
- Before Stage 2, `/open` is self-reported. Make it checkable: publish the vendor invoices or a CSV of line items with the month, vendor, amount, category (hosting, data, email, domain, other) and whether Dustin or donations paid. State the method once.
- Record Dustin's own contributions as in-kind or personal funding in the ledger. This shows true cost and what a foundation would inherit.

## 1.3 Donation and sponsorship mechanics

| Channel | Facts found | Notes |
|---|---|---|
| [GitHub Sponsors](https://docs.github.com/en/sponsors/receiving-sponsorships-through-github-sponsors/about-github-sponsors-for-open-source-contributors) | No fee on sponsorships from personal accounts. Up to 6% on organization sponsorships (3% card, 3% GitHub), and the card part can be avoided by invoice. | Money goes to a person or organization account. Taxes are covered on a separate page not fetched. |
| [Open Source Collective](https://opencollective.com/opensource/updates/fees-arent-changing-but-how-we-show-them-is) | 10% host fee. It is a [501(c)(6)](https://opencollective.com/opensource), and contributions are "not deductible as charitable contributions for U.S. federal income tax purposes." Processor fees not confirmed. | The governance doc lists OSC first, but it cannot give donors a charitable tax receipt. |
| [Software Freedom Conservancy](https://sfconservancy.org/members/apply/) | 10% of revenue. Needs an OSI-approved and DFSG-free licence, an established active community, and generally more than one year of age. Review can take many months. It holds funds, copyrights, trademarks and domains for the project. | CC0 documentation is allowed. The project must be devoted to FOSS, so a member-facing service may be a hard fit (my inference). |
| SPI | The SFC page says SPI charges 5% with fewer services. Not otherwise verified. | |
| [NumFOCUS](https://numfocus.org/projects-overview) | Donations tax-deductible. Requires a scientific focus and public governance. New applications are paused. | Poor fit. Drop it from the list. |
| Liberapay | The page fetched did not state fees. Unverified. | Check the fee page before listing it. |

**Restricted versus unrestricted funds.** A fiscal sponsor under a [Model C grantor-grantee arrangement](https://nonprofitlawblog.com/do-you-really-know-what-fiscal-sponsorship-is/) must regrant for the same charitable purpose, and under Model A the sponsor's board has final authority. Ask the host in writing whether gifts are restricted to the project, who can move them, and what happens on exit. Decide the project's own fund rules: general fund by default, and a named restricted fund only for grants that require one (for example a data-licensing fund). Never mix restricted money into the reserve.

**Host failure is real.** Open Collective Foundation [dissolved at the end of 2024](https://opencollective.com/opensource/updates/regarding-the-announcement-to-dissolve-open-collective-foundation). The OSC statement warns that moving funds from a 501(c)(3) host to a 501(c)(6) host can be constrained. Pick a host after reading its exit and transfer terms.

## 1.4 Reserves and runway

Define the terms: runway = cash in the project's account ÷ average monthly cost over the last 3 months; reserve = money never spent on growth. Add triggers: under 6 months of runway, freeze paid features; under 3, publish a notice and start the wind-down plan. Member export is already the best protection.

## 1.5 Taxes: what a solo maintainer tracks (US-centric, general information)

- **Through a fiscal host.** The host is the legal party. It holds the money, handles taxes and accounting, and reimburses approved expenses. The maintainer should still keep a record of what they submitted and what was reimbursed. Reimbursements for real expenses are different from payments for work, and the host's terms decide which applies. Ask the host about its 1099 practice and about paying the maintainer a stipend.
- **Personally.** The [IRS says](https://irs.gov/newsroom/irs-reminds-taxpayers-of-important-tax-guidelines-involving-contributions-and-distributions-from-online-crowdfunding) crowdfunded money may or may not be taxable income depending on the facts. "Detached and disinterested generosity" can be a gift, but contributions are not automatically gifts. Payment processors may file a 1099-K above reporting thresholds, which does not itself make the money taxable. Keep records for at least three years. Donations to an individual are generally not deductible for the donor, so do not call them "tax-deductible".
- **Own spending.** Whether personal payments are deductible, a loan or a gift to a future foundation is a question for a tax professional. Record each payment with date and invoice.
- **Wording.** Issue receipts only through the host. Avoid "tax-deductible" unless the host is a 501(c)(3) and says so.

