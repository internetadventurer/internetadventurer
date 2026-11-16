// @purpose Public DNS for internetadventurer.com as code (dnscontrol): the site on Vercel, transactional email through Resend, and email authentication.
// @why  Records changed in a console are invisible and unreviewable. Here every change is a pull request: `dnscontrol preview` in CI shows the diff, a person
//       merges, `dnscontrol push` applies it. The zone is on Google Cloud DNS (credentials: Application Default Credentials, so no token; GCP_PROJECT names
//       the project). NO_PURGE keeps this additive until the live zone has been reviewed (`dnscontrol get-zones gcloud GCLOUD internetadventurer.com`): records
//       not listed here are left alone, never deleted. Remove NO_PURGE once everything live is declared.
var REG_NONE = NewRegistrar("none");
var DNS = NewDnsProvider("gcloud");

// Resend (Resend dashboard › Domains › internetadventurer.com): the sending subdomain, its region and the DKIM key it shows.
var RESEND_REGION = "us-east-1";
var RESEND_DKIM = "p=REPLACE_WITH_THE_KEY_RESEND_SHOWS";

D("internetadventurer.com", REG_NONE, DnsProvider(DNS),
  DefaultTTL(300),
  NO_PURGE,

  // ---- the site (Vercel) ----
  A("@", "76.76.21.21"),                       // Vercel's apex address
  CNAME("www", "cname.vercel-dns.com."),       // www redirects to the apex (Vercel stack)

  // ---- transactional email (Resend on Amazon SES), from the "send" subdomain ----
  MX("send", 10, "feedback-smtp." + RESEND_REGION + ".amazonses.com."),
  TXT("send", "v=spf1 include:amazonses.com ~all"),
  TXT("resend._domainkey", "v=DKIM1; k=rsa; " + RESEND_DKIM),

  // ---- email authentication: start at p=none, read the reports, then quarantine, then reject (core org/README.md) ----
  TXT("_dmarc", "v=DMARC1; p=none; rua=mailto:dmarc@internetadventurer.com; adkim=r; aspf=r; fo=1"),

  // ---- the organisation's own services (core org/: Unbound, Loki, Vaultwarden), once they run ----
  // A("dns.cloud", "<resolver address>"), A("logs.cloud", "<collector address>"), A("vault.cloud", "<vaultwarden address>"),

  // ---- certificate issuance: add once the CAs in use are confirmed (Vercel issues with Let's Encrypt) ----
  // CAA("@", "issue", "letsencrypt.org"), CAA("@", "issuewild", ";"), CAA("@", "iodef", "mailto:security@internetadventurer.com"),

  END
);
