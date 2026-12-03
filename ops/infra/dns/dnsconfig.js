// @purpose Public DNS for internetadventurer.com as code (dnscontrol): the site on Vercel, transactional email through Resend, inbound mail through
//          Cloudflare Email Routing, and email authentication.
// @why  Records changed in a console are invisible and unreviewable. Here every change is a pull request: `dnscontrol preview` in CI shows the diff, a person
//       merges, `dnscontrol push` applies it. The zone is on Cloudflare (DNS only: Vercel serves the site and issues its certificates, so nothing is
//       proxied) and the domain is registered at Porkbun, which dnscontrol uses to keep the nameservers pointed at Cloudflare. Tokens come from the
//       environment (creds.json). NO_PURGE keeps this additive until the live zone has been imported and reviewed (ops/docs/dns-migration.md, step 2):
//       records not listed here are left alone, never deleted. Remove NO_PURGE once everything live is declared.

// Registrar per domain. A domain stays on REG_NONE until its transfer to Porkbun completes (ops/docs/dns-migration.md, step 6); then switch it to
// REG_PORKBUN so `dnscontrol push` also keeps its nameservers on Cloudflare.
var REG_NONE = NewRegistrar("none");
var REG_PORKBUN = NewRegistrar("porkbun");
var REGISTRAR = REG_NONE;

// Cloudflare, DNS only. Records are never proxied unless a record says CF_PROXY_ON; Vercel needs to see visitors directly to issue certificates.
var DNS = NewDnsProvider("cloudflare");

// Resend (Resend dashboard › Domains › internetadventurer.com): the sending subdomain, its region and the DKIM key it shows.
var RESEND_REGION = "us-east-1";
var RESEND_DKIM = "p=REPLACE_WITH_THE_KEY_RESEND_SHOWS";

D("internetadventurer.com", REGISTRAR, DnsProvider(DNS),
  DefaultTTL(300),
  NO_PURGE,

  // ---- the site (Vercel) ----
  A("@", "76.76.21.21"),                       // Vercel's apex address
  CNAME("www", "cname.vercel-dns.com."),       // www redirects to the apex (Vercel stack)

  // ---- transactional email (Resend on Amazon SES), from the "send" subdomain ----
  MX("send", 10, "feedback-smtp." + RESEND_REGION + ".amazonses.com."),
  TXT("send", "v=spf1 include:amazonses.com ~all"),
  TXT("resend._domainkey", "v=DKIM1; k=rsa; " + RESEND_DKIM),

  // ---- inbound mail (help@, privacy@, dmarc@): Cloudflare Email Routing ----
  // Cloudflare adds and locks these when Email Routing is turned on (route1-3.mx.cloudflare.net with zone-specific priorities, the apex SPF
  // include and the cf2024-1 DKIM key), so dnscontrol leaves them to Cloudflare instead of fighting over them.
  IGNORE("@", "MX"),
  IGNORE("@", "TXT", "v=spf1 include:_spf.mx.cloudflare.net*"),
  IGNORE("cf2024-1._domainkey", "TXT"),

  // ---- email authentication: start at p=none, read the reports, then quarantine, then reject (core org/README.md) ----
  TXT("_dmarc", "v=DMARC1; p=none; rua=mailto:dmarc@internetadventurer.com; adkim=r; aspf=r; fo=1"),

  // ---- the organisation's own services (core org/: Unbound, Loki, Vaultwarden), once they run ----
  // A("dns.cloud", "<resolver address>"), A("logs.cloud", "<collector address>"), A("vault.cloud", "<vaultwarden address>"),

  // ---- certificate issuance: add once the CAs in use are confirmed (Vercel issues with Let's Encrypt) ----
  // CAA("@", "issue", "letsencrypt.org"), CAA("@", "issuewild", ";"), CAA("@", "iodef", "mailto:security@internetadventurer.com"),

  END
);
