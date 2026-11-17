<img src="docs/assets/banner-compliance.svg" alt="Foursquare compliance: How the site stays within Foursquare's terms." width="100%" />

Reviewed 2026-11-14 against Foursquare's Developer Master Terms, Platform & Acceptable Use Policy, Places API EULA,
Usage Guidelines and Visual Crediting Policy. Public pages:
[/terms-of-use](https://internetadventurer.com/terms-of-use) · [/privacy-policy](https://internetadventurer.com/privacy-policy).
Re-review whenever Foursquare updates its terms.

| Area | What we do |
|---|---|
| Privacy policy | `/privacy-policy` explains how user data is used, stored and disclosed; linked in the footer and on the connect screen |
| Public data notice | Users are told before connecting that profiles and summary stats are public by default; opt-out on the Account page |
| Attribution | "Powered by Foursquare" in the footer on every page |
| Access | Official APIs only, per-user OAuth with signed `state`, rate limiter honoring `X-RateLimit-*`; no scraping |
| Non-commercial | Free, no ads, no paid tiers, no data sales or licensing |
| Age | 18+ only |
| Performance metrics | Vercel Speed Insights only (no cookies, no cross-page sessions); disclosed in the privacy policy, opt-out in the footer, honors DNT/GPC |
| Credentials | OAuth tokens encrypted at rest and redacted from logs |
| Branding | Independent project; no implied affiliation or endorsement |
| Changes | We make any change Foursquare requires, up to shutting down |
