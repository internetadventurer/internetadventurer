# Business: practices

Researched December 2026 (sources inline; [V] page opened, [S] seen in search, [B] background knowledge). General
information, not legal, tax or financial advice. When a source goes out of date, update this file (skill-upkeep).

## 2.1 Sustainability models for a non-commercial service

**Donations** are the base, but small-donor income for a niche service is slow. A realistic plan treats donations as a floor that covers hosting, not salary.

**Grants.** Fit is the deciding factor, so test it before writing anything.

| Funder | What the pages say | Fit for Internet Adventurer |
|---|---|---|
| [NLnet / NGI](https://nlnet.nl/news/2026/20260903-call.html) | The Commons Fund page says its 13th call was the final one (closed 1 June 2026). NLnet's call of 3 November 2026 lists open funds Restack and CodeSupply, next deadline 3 January 2027, as NGI moves to the "Open Internet Stack". First proposals may ask for up to [EUR 50k](https://nlnet.nl/useroperated/guideforapplicants/). Primary objective must be R&D. Outputs must be open licensed. Reviewers weigh technical excellence 30%, relevance and impact 40%, cost effectiveness 30%. | Possible for a concrete R&D piece (for example the open place data pipeline, import formats, federation). Weak for running costs. **Mostly LLM-generated work is already ineligible**, and a revised GenAI policy is coming. A project built with AI agents needs to document human design and review. Check which fund is currently open for places or data. |
| [Sovereign Tech Fund](https://sovereign.tech/programs/fund) | Needs estimated costs above EUR 50,000, an existing open source component with an established history and community, and a technology that benefits more than one product, with named dependents. About six months to contract. Software must be OSI or FSF free. Docs may not use NC or ND licences. | Not yet. Revisit when other projects depend on the SDKs or the data. |
| Alfred P. Sloan Foundation | Better Software for Science is [closed to new proposals](https://sloan.org/programs/digital-technology/better-software-for-science), with past grants of about $24k to $249k to universities and nonprofits. Sloan also has open-source-in-science calls (seen only in search results, unverified). | Research-software focus. Only a fit with an academic partner. |
| Mozilla | Foundation grant pages were not retrievable (unverified). Search showed an AI-for-communities funding call and a Technology Fund page. | Check the current call. Do not plan on it. |

**In-kind cloud credits.** All of these require a recognised open source licence, and most are small.

- [Vercel Open Source Program](https://vercel.com/open-source-program): $3,600 in credits over three years plus a starter pack. Applications were closed when fetched. Needs a code of conduct and hosting on Vercel.
- [Neon Open Source Program](https://neon.com/programs/open-source): a monthly cash sponsorship via GitHub Sponsors for six months (Neon sets the amount, renewal not automatic), plus optional credits up to $5,000. Needs an OSI licence, active development, GitHub Sponsors enabled, and a visible "Sponsored by Neon" logo. Neon asks for no exclusivity or roadmap input. Check that the logo and the project's no-endorsement stance fit.
- [Cloudflare Project Alexandria](https://blog.cloudflare.com/expanding-our-support-for-oss-projects-with-project-alexandria/): benefits are tailored, may include higher R2 limits, and larger projects get annual credits. Needs non-profit operation or alignment with the mission, and an OSS licence. The post says niche projects can run on free tiers.
- [AWS open source credits](https://aws.amazon.com/blogs/opensource/aws-cloud-credits-for-open-source-projects-affirming-our-commitment): OSI licence, not dominated by one vendor, actively maintained. No credits are issued in December. Only useful if AWS is used.

Credits lower costs but create lock-in and expiry. Record each credit's end date in the forecast, and show the "without credits" cost on `/open`.

## 2.2 Stewardship and governance milestones

Turn the five stages into tests that can be checked. Suggested gates:

- Stage 2 gate: a host chosen after reading its terms; written exit plan; `/open` reconciles to invoices for 3 months; a second person holds recovery access to domains, accounts and the vault.
- Stage 3 gate: 12 consecutive months of donations at or above costs, reserve funded, recorded in the ledger.
- Stage 4 gate: at least 3 people ready for a board; conflict-of-interest and succession policies written; a legal professional has reviewed the asset assignment (name, domains, trademark, copyright Dustin holds).
- Also decide what the project does if no gate is reached in a long time, including a funded, dated shutdown plan.

The governance doc says each stage is announced on `/open`. Add a "gate evidence" link per stage so progress can be checked.

## 2.3 Community growth metrics without tracking people

[Open Source Guides](https://opensource.guide/metrics/) frame four questions: discovery, usage, retention and maintainer responsiveness. Map these onto privacy-safe numbers:

- **Activation:** share of new accounts that complete a first import within 7 days. Computed from server data the service already needs. No behavioural trackers.
- **Retention:** share of members with any export, backup or import in each of the last 3 months. A cohort table, not per-person timelines.
- **Contribution retention:** first-time versus repeat contributors, and time to first response on issues and pull requests.
- **Health of the money:** donors as a share of active members, and monthly recurring income as a share of cost.
- Publish only aggregates, with a minimum group size (for example, hide any cell under 10). Never join these numbers to place or location data.
- Treat single indicators with care: research found that [individual context-free health indicators fail to identify sustainability](https://arxiv.org/pdf/2309.12120). Read the set together.

## 2.4 Partnerships

Prefer partners who add data, hosting or review without taking control (the open map bodies in the governance doc, universities, other fiscal-hosted projects). Write a one-page note for each: what is exchanged, licence, who can end it, any money or credit. Logo, exclusivity or roadmap conditions go to a decision record first.

## 2.5 Writing a grant application

From NLnet's guide and the Sovereign Tech Fund process:
1. Check fit first: goals, eligibility, whether individuals can apply, deadline, licence rules.
2. State the problem, who it affects and why existing projects do not solve it.
3. Split work into small milestones, each with a deliverable and a justified cost. Reviewers ask about cost rates and how claims are validated.
4. Show open outputs from day one and how the work stays sustainable afterward.
5. Disclose AI use: what was generated, what a human designed and reviewed.
6. Answer second-stage questions quickly.

## 2.6 Decision records and roadmap practice

Use [MADR](https://adr.github.io/madr): context, drivers, options, outcome, consequences, "when to revisit". Write one for each money or governance choice (host, accepted fee, vendor credits, first board seats). Keep them in `docs/decisions/`, immutable once accepted, superseded by new records. The roadmap's Now/Next/Later with "done when" is good practice; add an owner, a last-review date and a "not doing" list.

## 2.7 Risks: bus factor and burnout

The Linux Foundation's [maintainer lessons](https://www.linuxfoundation.org/blog/lessons-from-maintainers-of-the-worlds-most-critical-software) recommend limiting unpaid admin work, automating, setting boundaries, taking breaks, mentoring likely successors, and decentralising decisions. One maintainer who took over Storybook aimed to "actively design himself out of his role."

Mitigations for this project:
- Quarterly bus-factor drill: a second person (or a written procedure) completes a deploy, a restore and a key rotation without Dustin.
- A second owner on GitHub, Vercel, Neon, Cloudflare, the registrar and the host, plus a sealed recovery note. No secrets in the repository.
- An "away" policy: how long the service runs unattended, who can pause paid APIs, who may announce a shutdown.
- Workload limits: a monthly hours cap, a "no" list, one rest week per quarter.
- AI agents ease load but do not replace a human reviewer for money, secrets or legal text.

