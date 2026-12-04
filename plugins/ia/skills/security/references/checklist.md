# Security: the checklist

Researched December 2026 from primary sources (each item names its source). Re-check a source before quoting it as
current; when one is out of date, update this file (see the skill-upkeep skill).

### A. Supply chain
1. **Release-age delay in the package manager and the bot.** Why: most malicious versions are pulled within hours or days. pnpm defaults `minimumReleaseAge` to 1440 min (1 day). Renovate's age check is bypassed for security updates, so set both. https://pnpm.io/supply-chain-security [V], https://docs.renovatebot.com/key-concepts/minimum-release-age/ [V]
2. **Let security fixes through the delay.** Why: a delay without an override slows CVE fixes. Renovate: `vulnerabilityAlerts` (its own `minimumReleaseAge`, default null) plus `toolSettings.pnpmMinimumReleaseAgeExcludeSecurityUpdates: true`, otherwise the lock-file update fails on a young fixed version. Same Renovate page [V].
3. **Install scripts are denied by default.** pnpm `allowBuilds` list, `strictDepBuilds` on (default). Why: install scripts were the Shai-Hulud worm's vector. https://pnpm.io/supply-chain-security [V]
4. **`trustPolicy: no-downgrade`** blocks a version whose publish trust (provenance or trusted publisher) is weaker than earlier releases. Same pnpm page [V].
5. **`blockExoticSubdeps`** (default on) keeps transitive deps off git URLs and raw tarballs. Same pnpm page [V].
6. **Frozen lockfile in every install** (`--frozen-lockfile`) and one lockfile. Why: reproducible installs; the lockfile is the review surface. https://pnpm.io/supply-chain-security [V]
7. **No floating canary or alpha pins exempted from the age gate** without a written expiry. Why: the exemption list is exactly the place a poisoned release lands. Same pnpm and Renovate pages [V].
8. **Publish with trusted publishing (OIDC) and short-lived tokens; 2FA on registry and GitHub accounts.** Why: worm propagation used stolen long-lived tokens. https://github.blog/2025-12-23-strengthening-supply-chain-security-preparing-for-the-next-malware-campaign/ [S]; https://socket.dev/blog/npm-invalidates-tokens-mini-shai-hulud [S]
9. **Pin GitHub Actions by commit SHA**, minimal `permissions:`, no `pull_request_target` with checkout of PR code. Why: tags are mutable. https://scorecard.dev (Pinned-Dependencies, Token-Permissions checks) [K]
10. **Provenance and signing** for released artifacts: SLSA build provenance, Sigstore/`attest-build-provenance`. https://slsa.dev, https://docs.sigstore.dev [K]
11. **Dependabot alerts on, even with Renovate.** Why: alerts show advisories regardless of which bot opens PRs, and feed Scorecard. https://docs.github.com/en/code-security/dependabot/dependabot-alerts [K]
12. **Local gate matches CI while Actions is paused.** Why: a push that deploys with no server-side check relies on one laptop. See section C.

### B. Secrets and public-repo hygiene
13. **GitHub secret scanning and push protection on** (free for public repos). Why: stops a key reaching a public history, where it is permanent. https://docs.github.com/en/code-security/secret-scanning/introduction/about-push-protection [K]
14. **A local pre-commit or pre-push secret scan** (gitleaks or similar), a real git hook, not only an agent hook. OWASP Secrets Management Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html [K]
15. **Secrets only in the platform environment, with rotation and a leak runbook** (who rotates what, in what order). Same OWASP sheet [K].
16. **Public-repo hygiene:** no private notes, no member data, history reviewed before going public; `.gitignore` for env files; `CODEOWNERS`; branch or ruleset protection on `main`. https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets [K]

### C. Disclosure and process
17. **`SECURITY.md`** with a contact, supported versions, response times and safe harbour, plus GitHub **private vulnerability reporting** enabled. https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability [K]; `/.well-known/security.txt` (RFC 9116) [K]
18. **A short threat model** (assets, actors, trust boundaries, abuse cases) kept in docs and reviewed per feature. OWASP ASVS 5.0 (V1 architecture) https://owasp.org/ASVS/ [S]; OWASP Top 10:2025 https://owasp.org/Top10/2025/ [S]
19. **OpenSSF Best Practices badge and Scorecard** as the public yardstick. https://www.bestpractices.dev, https://scorecard.dev [K]

### D. Application security
20. **CSP: no `unsafe-inline` for scripts; avoid it for styles where possible; report endpoint; Trusted Types.** https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html [K]
21. **SSRF defence for every user-supplied URL** (webhooks, member S3 endpoints): https only, resolve DNS then connect to the resolved IP, deny private, loopback, link-local and metadata ranges (including IPv6 and IPv4-mapped), no redirects (or re-check each hop), timeouts and size caps, egress allow-list where the platform allows. https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html [K]. OWASP Top 10:2025 folds SSRF into A01 Broken Access Control [S, verify].
22. **Webhook delivery hygiene:** HMAC-signed bodies with timestamp, per-endpoint secret shown once, retry cap, no response body echoed back to the member. OWASP API Security Top 10 (API7 SSRF, API4 resource consumption) https://owasp.org/API-Security/ [K]
23. **OAuth 2.1 platform:** PKCE required, exact redirect-URI match, short code and token lifetimes, refresh rotation with reuse detection, scoped consent, revocation. https://cheatsheetseries.owasp.org/cheatsheets/OAuth2_Cheat_Sheet.html [K]
24. **Sessions:** HttpOnly, Secure, SameSite cookies; rotate on privilege change; re-auth for sensitive actions (passkey or TOTP). https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html [K]
25. **Rate limiting per route and per identity**, stricter on auth, magic link, webhook test and anything that fetches a URL. OWASP API4:2023. [K]
26. **Sealed-key backups to a member's bucket:** keys sealed to a key the server cannot read, no key material in logs, restore tested. Cheat sheet: Cryptographic Storage [K].
27. **Logging without PII:** no tokens, raw coordinates, emails or URLs with credentials in logs; request IDs; retention limit. https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html [K]

