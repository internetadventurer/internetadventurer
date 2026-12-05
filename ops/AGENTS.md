# Production operations

Infrastructure as code (`infra/`, OpenTofu and dnscontrol), the scheduled data jobs (`jobs/`, run monthly in
Vercel Sandbox by the app) and every operational how-to (`docs/`). Map: [README.md](README.md).

- **Every file starts with `@purpose` (what it is) and `@why` (why it exists),** as comments at the top.
- **Commit or push only when asked.**
- **Plan before you apply:** `mise run plan <stack>`, read the diff, then `tofu apply`. DNS: `dnscontrol preview`, then
  `push`. Never change production by hand in a dashboard when a stack owns it.
- **Secrets are never managed here** (they would land in state): they come from the vault through `.envrc`, in memory
  only, and are set in Vercel and GitHub by hand.
- **Everything to run Internet Adventurer lives in this repository.** No dependency on another project's repository;
  a laptop is set up by hand ([laptop from zero](docs/laptop-from-zero.md)) and then `mise run setup`.
- **Checks:** `mise run ops:check` from the repository root.
