# Moving the domain to Porkbun and Cloudflare

Where we're going: **Porkbun** is the registrar and **Cloudflare** answers DNS for internetadventurer.com. Cloudflare runs DNS only (grey cloud): Vercel keeps serving the site and issuing its certificates. Inbound mail for internetadventurer.com goes through **Cloudflare Email Routing**.

| Domain | Today: registrar · DNS | Target | Zone file |
|---|---|---|---|
| internetadventurer.com | Squarespace (was Google Domains) · Google Cloud DNS | Porkbun · Cloudflare | `ops/infra/dns/dnsconfig.js` |

Check the current registrar in the WHOIS/RDAP record before step 5; "Squarespace" is the likely answer, not a confirmed one.

DNS moves first and the registrar second. Each step can be undone until the old zone is deleted in step 9, so the site and mail never go down.

**Who does what.** Steps marked **you** need a sign-in, a payment or a secret. They're done by a person, never by an agent or by CI.

## Steps

1. **Accounts and tokens (you).**
   - In Cloudflare, add the zone on the Free plan, and choose "enter records manually" rather than letting Cloudflare scan for records.
   - Create an API token scoped to that zone, with Zone › DNS › Edit and Zone › Zone › Read.
   - In Porkbun, create an API key and secret, then turn on **API access** for the domain once it arrives there.
   - Store all four values in Vaultwarden: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `PORKBUN_API_KEY` and `PORKBUN_SECRET_KEY`. They're read from the environment and never committed.
2. **Import the live zones.**
   - Run `dnscontrol get-zones --format=js gcloud GCLOUD internetadventurer.com` with `GCP_PROJECT` set.
   - Merge every live record into the zone file, including the inbound MX and SPF.
   - With `NewDnsProvider("gcloud")` swapped in for the run, `dnscontrol preview` should now report **no changes**. Then swap Cloudflare back. Once it does, the file describes the live zone completely, and `NO_PURGE` can go.
3. **Fill Cloudflare.**
   - Run `dnscontrol preview`, then `dnscontrol push`. The file already names Cloudflare.
   - In Cloudflare's dashboard, check that every record shows a grey cloud (DNS only).
4. **Switch nameservers (you).**
   - **DNSSEC first:** if it's on at the current registrar, turn it off (remove the DS record) and wait 48 hours. Skipping this breaks resolution.
   - Then set the nameservers at the current registrar to the two that Cloudflare shows for that zone.
   - Wait for Cloudflare to mark the zone Active, then check that the site loads and that Vercel › Domains shows a valid configuration.
5. **Email Routing (you, internetadventurer.com).**
   - Turn on Email Routing in Cloudflare. It adds its own MX, SPF and DKIM records, which the zone file leaves to Cloudflare (`IGNORE`).
   - Recreate the rules for help@, privacy@ and dmarc@, and verify the destination inbox.
   - Send a test message to each address.
6. **Transfer to Porkbun (you).**
   - At the current registrar: unlock the domain, turn off WHOIS privacy if the transfer requires it, and get the authorization code.
   - Start the transfer at Porkbun and pay for it; that payment adds one year to the registration.
   - Approve the confirmation email. The nameservers stay on Cloudflare, so nothing changes for visitors.
7. **Point dnscontrol at Porkbun.** Once the transfer completes, change the domain's registrar from `REG_NONE` to `REG_PORKBUN` in its zone file. `dnscontrol push` then keeps its nameservers on Cloudflare.
8. **DNSSEC back on (you).**
   - Enable DNSSEC in Cloudflare for the zone.
   - Add the DS record it shows at Porkbun.
   - Check the chain of trust with `dig +dnssec` or DNSViz.
9. **Retire the old zones.**
   - A week after the last switch, delete the Google Cloud DNS zone for internetadventurer.com.
   - Then remove the `gcloud` entry from `creds.json`.

## Rolling back

- **Before step 6:** set the nameservers back to Google's at the current registrar. The old zone is untouched until step 9.
- **After a transfer:** set the nameservers at Porkbun.

## Things to know

- **Proxying stays off.** Proxying would put Cloudflare's edge in front of Vercel's, and Vercel would stop issuing certificates. If a record ever needs it, add `CF_PROXY_ON` to that record alone.
- **Email Routing ownership.** Cloudflare owns the Email Routing records. If they need changing, change them in Cloudflare's Email Routing settings, not in the zone file.
