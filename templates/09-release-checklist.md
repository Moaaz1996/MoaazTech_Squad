# Release Checklist — <Product name> vX.Y.Z

## Pre-release
- [ ] Gates 01–08 approved on `main`
- [ ] No open Critical/High DEF or SEC items (or accepted in writing)
- [ ] Release notes written (`release-notes-vX.Y.Z.md`)
- [ ] Version bumped and changelog updated
- [ ] Deploy secrets/variables configured in GitHub → Settings → Secrets and variables (names verified, values never in repo)
- [ ] Domain, DNS and TLS certificate ready
- [ ] Security headers, CORS, rate limits, WAF/firewall configured
- [ ] Database backup taken and restore tested
- [ ] Migrations reviewed; down/rollback migration tested on staging
- [ ] Error tracking (e.g. Sentry), uptime monitor, alerts and log retention configured
- [ ] KPI analytics events verified on staging
- [ ] Rollback plan and runbook reviewed
- [ ] Support / communication plan ready (users informed if downtime)

## Release
- [ ] Tag `vX.Y.Z` created on `main`
- [ ] Owner ran Actions → Deploy → Run workflow → `production` (version typed twice)
- [ ] Migrations applied successfully
- [ ] Smoke tests on production passed (health, login, main journey)

## Post-release (first 24–72 h)
- [ ] Error rate and latency within NFR targets
- [ ] No new Critical errors in error tracking
- [ ] Backups running
- [ ] Post-release review held; lessons learned recorded

## Rollback triggers
Error rate > X %, p95 latency > Y ms for Z min, data-integrity issue, security incident →
follow `runbook.md` rollback steps.
