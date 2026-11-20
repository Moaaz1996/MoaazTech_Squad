## Phase 07 — Security review

**Gate file in this PR:** `gates/07-security.approved`
**Agent:** `security-reviewer`

> ⚠️ **Merging this PR = product-owner approval of phase 07.** Only the product owner merges.
> Request changes in review comments if anything is wrong; the agent will update this PR.

### Pre-condition
- [ ] `scripts/gate-check.sh 7` passed (all earlier gates approved on `main`)

### Summary
<!-- What was produced, in plain language -->

### Decisions needed from the owner
<!-- List each decision; leave empty if none -->

### Open questions / risks
<!-- Unresolved items. The owner must answer or explicitly accept them before merging. -->

### Deliverables
- [ ] `docs/07-security/security-review.md`
- [ ] Fix commits for findings

### Quality checklist
- [ ] Threat model (STRIDE) done
- [ ] OWASP Top 10 / ASVS checklist completed
- [ ] Secrets scan (incl. history) clean
- [ ] Dependency scan: no unaccepted High/Critical CVEs
- [ ] 0 open Critical/High (or accepted by owner below)
- [ ] `docs/traceability-matrix.md` updated (from phase 03 on)
- [ ] No secrets, credentials or personal data committed

### Owner approval
- [ ] I have reviewed all deliverables and approve phase 07. Conditions (if any):
