# Operations and infrastructure as code: the checklist

Researched December 2026 from primary sources (each item names its source). Re-check a source before quoting it as
current; when one is out of date, update this file (see the skill-upkeep skill).

### E. Operations
28. **SLOs, an error budget and alert rules that page a human**, based on user-visible signals (availability, latency). Google SRE book chapters 4 and 5: https://sre.google/sre-book/service-level-objectives/ [K]
29. **Alerting that does not depend on CI.** External uptime probe, Vercel runtime-error alerts or log drain, Neon and R2 alerts. Why: with Actions paused, nothing else watches. Vercel docs: https://vercel.com/docs/observability [K]
30. **Vercel controls:** deployment protection on previews, WAF/firewall rules and attack challenge mode, rolling releases, instant rollback. https://vercel.com/docs/security [K]
31. **Incident response:** severity levels, roles, comms template, blameless postmortem template with actions tracked. Google SRE book "Postmortem culture": https://sre.google/sre-book/postmortem-culture/ [K]
32. **Backups: 3-2-1 and a restore drill on a schedule with a dated log.** An untested backup is a hope. Why: also proves the standby path works. https://www.cisa.gov/stopransomware/data-backup-options [K]
33. **Dependency update policy written down:** cadence, who merges, what a security PR skips, how a bad release is held. Renovate docs [V].

---

