## Phase 09 — Production deployment

**Gate file in this PR:** `gates/09-release.approved`
**Agent:** `devops-engineer`

> ⚠️ **Merging this PR = product-owner approval of phase 09.** Only the product owner merges.
> Request changes in review comments if anything is wrong; the agent will update this PR.

### Pre-condition
- [ ] `scripts/gate-check.sh 9` passed (all earlier gates approved on `main`)

### Summary
<!-- What was produced, in plain language -->

### Decisions needed from the owner
<!-- List each decision; leave empty if none -->

### Open questions / risks
<!-- Unresolved items. The owner must answer or explicitly accept them before merging. -->

### Deliverables
- [ ] `release-checklist.md`
- [ ] `runbook.md`
- [ ] `release-notes-vX.Y.Z.md`
- [ ] Deploy workflow changes

### Quality checklist
- [ ] Production deploy is manual and owner-only (deploy.yml checks)
- [ ] Secrets configured in GitHub Settings (not in repo)
- [ ] Backup + tested rollback
- [ ] Monitoring / alerts / error tracking ready
- [ ] Smoke test plan for production
- [ ] `docs/traceability-matrix.md` updated (from phase 03 on)
- [ ] No secrets, credentials or personal data committed

### Owner approval
- [ ] I have reviewed all deliverables and approve phase 09. Conditions (if any):
