# Legal: practices

Researched December 2026 (sources inline; [V] page opened, [S] seen in search, [B] background knowledge). General
information, not legal, tax or financial advice. When a source goes out of date, update this file (skill-upkeep).

## 1. Data protection: GDPR, UK GDPR, US states

**Facts.**
- GDPR applies to a non-EU controller offering services to people in the EU. An Art 27 representative is needed unless processing is occasional and low risk; UK has a parallel rule [B]. With no EU establishment, any member state authority can act [B].
- **Bases** [B]: contract for the archive itself; consent for newsletter, AI, federation, public profile and any sensitive inference; legitimate interests (written balancing test) for security logs and aggregate counts.
- **Records (Art 30)**: the small-firm exemption fails for non-occasional or risky processing, so keep one [B].
- **DPIA**: the ICO lists geolocation tracking as high risk when combined with another criterion [V: ico.org.uk examples page]. Large-scale location data, profiling, AI and sensitive inference qualify. Keep one DPIA, updated per feature.
- **Rights**: one month to answer [B]. UK: acknowledge complaints within 30 days; searches need only be "reasonable and proportionate"; the clock can stop for clarification [V: ico.org.uk DUAA].
- **Breach**: authority within 72 hours unless unlikely to cause risk; members if high risk; keep a log [B].
- **Processors**: a DPA on file for Vercel, Neon, Cloudflare, Resend, Anthropic and GitHub.
- **Transfers**: the General Court upheld the EU-US Data Privacy Framework on 3 Sep 2025; an appeal was lodged 31 Oct 2025 [V: WilmerHale, Dec 2025]. I did not check for a later CJEU ruling. Keep SCCs as fallback and note which vendors are DPF-certified.
- **Digital Omnibus** is not law: the Council kept the Art 4(1) definition and Parliament has no position [V: IAPP, 22 Oct 2026].
- **CCPA/CPRA**: revenue threshold $26,625,000 from 1 Jan 2025 [V: cppa.ca.gov/regulations/cpi_adjustment.html]; 100,000 consumers or 50% of revenue from selling or sharing are statutory [B]. A non-commercial project is probably not a "business". Precise geolocation is sensitive data in California and most state laws [B].
- **Children**: GDPR Art 8 digital-consent age is 13 to 16 by state [S: fra.europa.eu]. UK Age Appropriate Design Code covers services children are likely to use [S: ico.org.uk]. The 18+ rule is the safe stance.

**(a) Checklist**
- New field, source, recipient, purpose or retention? Update Privacy.tsx, the Art 30 record and the DPIA in the same commit.
- Name a lawful basis for each purpose. Consent features default off.
- New vendor? Confirm DPA, region, DPF or SCC status, and no training on member data.
- Sensitive inference (health, religion, sexuality, children)? Minimise, aggregate or require opt-in.
- Do private-by-default and circle rules hold in API, MCP, exports, logs, AI prompts and federation?
- Can members export and delete it, including backups, caches, offline copies and R2?
- Is retention stated and enforced by a job?

**(b) Red flags**: "share with partners"; raw GPS or check-ins in prompts or logs; small-group public aggregates; promises of "never" with no technical control; vendor swaps without policy edits; member data in the public repo.

**(c) Stop**: special-category design; representative appointment; any breach with real exposure; regulator or data-subject complaint; DPF ruling; any selling, licensing or monetising of data; transfer of member data to a foundation; a legal demand for member data.

---

## 2. ePrivacy, cookies, email marketing

**Facts.** Non-essential storage (including localStorage flags) needs EU consent [B]. GPC/DNT honouring is good practice, not a consent substitute [B]. Email marketing consent must be freely given, specific, informed, unambiguous, separate from terms and recorded (who, when, how); every email needs a simple, free unsubscribe with no login; identity must not be hidden [V: ico.org.uk PECR email guidance]. Double opt-in is a strong record. Gmail and Yahoo expect one-click unsubscribe headers (RFC 8058) from bulk senders [B].

**(a) Checklist**: list each cookie, storage key and third-party request a change adds and label it necessary, exempt or consent; nothing non-essential loads before consent in the EU; newsletter consent is unticked and separate; unsubscribe is one click and instant; suppression list outlives account deletion.

**(b) Red flags**: pre-ticked boxes; "by using the site you consent"; analytics added without policy edit; third-party fonts, tiles or embeds for everyone; marketing mixed into transactional mail.

**(c) Stop**: per-person analytics; ads or retargeting; regulator letter.

---

## 3. Terms of use and consumer law

**Facts.**
- Warranty disclaimers and liability caps work best between businesses and under US law. EU consumer law limits blanket exclusions, and some liability cannot be excluded: intent, gross negligence, death or injury, statutory conformity rights [B]. A free service can still be a consumer contract when members give personal data [B]. UK consumer law is similar in effect [B].
- A consumer's home mandatory law survives a California choice-of-law clause [B].
- With no company, the operator carries personal liability. An entity or foundation is the real fix.
- Pair "as is" with enforceable-in-spirit promises: export always works, notice before shutdown where possible, deletion on request.

**(a) Checklist**: summary first; liability clause says "to the extent the law allows" and names what is not excluded; change clause gives notice of material changes and an exit (export, delete); indemnity limited to misuse; no "$0" phrasing that reads as a trap; Terms and Privacy agree on age, retention, ownership and shutdown; version dates shown; shutdown path (export window) documented.

**(b) Red flags**: "delete everything with no notice"; waivers of statutory rights; terms that contradict the privacy page; claims of ownership over member content beyond a display licence; unqualified "compliant" or "certified".

**(c) Stop**: any paid tier, donation scheme, sponsorship or grant; entity formation; arbitration or class-waiver text; any dispute or threatened claim.

---

## 4. Licences: AGPL, CC0, third-party data, Foursquare

**Facts.**
- **AGPL s13** applies when you modify the program and it supports remote interaction: prominently offer all remote users the Corresponding Source, free, by a customary method. Running it unmodified does not trigger the offer. A footer link to the deployed version's source is the usual way [V: writing.kemitchell.com/2021/01/24/Reading-AGPL].
- **CC0** waives copyright and (in 4.0) database rights, but only for what you own [B].
- **ODbL**: share-alike for derivative databases; a produced work (map) needs attribution; a collective database or separate layer keeps its own licence [V: wiki.openstreetmap.org Community Guidelines, summaries]. CDLA-Permissive is "for the most part compatible" with ODbL [V: osmfoundation.org wiki, 2018].
- **Overture**: CDLA-Permissive by default, some themes ODbL; check docs.overturemaps.org/attribution/ per theme [V].
- **Who's On First**: per-source licences; link back to the licence is required [V]. **Wikidata**: CC0 [S: wikidata.org/wiki/Wikidata:Licensing]. **Foursquare Open Source Places**: Apache 2.0 [S: docs.foursquare.com/data-products/docs/fsq-places-open-source]. This is separate from the Foursquare Places API terms (see Licences above).

**(a) Checklist**: each new dataset gets a `sources.yaml` row with licence, URL, retrieval date and attribution; check `mode` before citing; ODbL-derived rows never enter CC0 files; CC-BY rows carry credit; no Foursquare API values in open data; source link works for the deployed commit; every dependency is AGPL-compatible.

**(b) Red flags**: "CC0" on a merged table; scraping a `link` host; Google Places content beyond place IDs [B]; restricted-source text paraphrased by AI into open data; generated SDKs under a different licence.

**(c) Stop**: publishing a mixed-licence place table; any Foursquare terms change or request; an AGPL source request or dispute; relicensing or dual licensing; a licence you cannot classify.

---

## 5. Takedown, platform duties, trademark, contributors

**Facts.**
- **DMCA s512**: register a designated agent in the Copyright Office directory; $6; expires after three years unless renewed; lapse risks the safe harbour [V: copyright.gov/dmca-directory/faq.html]. Also publish notice, counter-notice and repeat-infringer procedures [B].
- **EU DSA**: hosting services need a contact point and notice-and-action; micro and small firms are exempt only from some platform duties [B]. **UK Online Safety Act**: user-to-user services with UK links need illegal-content risk assessments [B].
- **Trademark**: rights follow use, and a project mark cannot be separated from control of the project; neutral foundation ownership with a community policy is the model [V: linuxfoundation.org/blog/2020/07/open-source-communities-and-trademarks-a-reprise/]. That article does not cover clearance. Before the foundation holds it: search USPTO, EUIPO and UKIPO, keep dated proof of first use, use TM not R, publish a short name-and-logo policy, plan an assignment with goodwill.
- **DCO vs CLA**: DCO is light and leaves copyright with contributors, so relicensing needs them; CLAs permit relicensing but deter contributors; OpenStack moved from CLA to DCO in May 2025 [S: governance.openstack.org, openinfra.org/dco]. For AGPL moving to a foundation, a DCO sign-off plus a stated inbound=outbound rule is usually enough. Decide now if relicensing may matter.

**(a) Checklist**: report, review, remove and appeal paths for user content; takedown log; agent renewal date recorded; CONTRIBUTING requires sign-off; pasted or AI-generated code has known origin and licence; project name used only for the project; no third-party marks in logos.

**(b) Red flags**: public user content with no report route; lookalike branding; copied logos; contributors pasting code of unknown licence.

**(c) Stop**: any rights-holder, government or police request; content about a minor, stalking or a person at risk; trademark objection; entity or foundation transfer.

---

## 6. Accessibility law

**Facts.** The European Accessibility Act applies from 28 June 2025 to consumer-facing services such as e-commerce and banking. Microenterprises (under 10 staff and up to EUR 2m turnover or balance sheet) are exempt but encouraged to comply [V: iubenda.com/en/help/179096-eaa-compliance-2/; it names no technical standard]. A free community is probably outside scope, untested [B]. The practical standard is EN 301 549, which tracks WCAG 2.1 AA; aim for WCAG 2.2 AA [B]. UK Equality Act and US ADA claims also occur [B].

**(a) Checklist**: keyboard use for maps and charts, with text or table alternatives; contrast from design tokens; visible focus; adequate target size; no colour-only meaning; reduced motion respected; labelled forms with fixing errors; accessibility statement with contact and date.

**(b) Red flags**: map-only information; unlabelled icon buttons; autoplay motion; PDF-only docs; untested "accessible" claims.

**(c) Stop**: a complaint or demand letter; any plan to charge (re-check the microenterprise exemption).

---

