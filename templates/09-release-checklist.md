# Release Checklist — <Product name> vX.Y.Z

## Pre-release
- [ ] Gates 01–08 approved on `main`
- [ ] No open Critical/High DEF or SEC items (or accepted in writing)
- [ ] Release notes written (`release-notes-vX.Y.Z.md`)
- [ ] Version bumped and changelog updated
- [ ] `production` environment: owner set as required reviewer; deploys limited to `main`/tags
- [ ] Production secrets configured in GitHub Environment (names verified, values never in repo)
- [ ] Domain, DNS and TLS certificate ready
- [ ] Security headers, CORS, rate limits, WAF/firewall configured
- [ ] Database backup taken and restore tested
- [ ] Migrations reviewed; down/rollback migration tested on staging
- [ ] Error tracking (e.g. Sentry), uptime monitor, alerts and log retention configured
- [ ] KPI analytics events verified on staging
- [ ] Rollback plan and runbook reviewed
- [ ] Support / communication plan ready (users informed if downtime)

## Release
- [ ] Tag `vX.Y.Z` created from `main`
- [ ] Deploy workflow approved by owner in GitHub → Actions → Review deployments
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
