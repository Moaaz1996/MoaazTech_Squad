## Phase 08 — QA & UAT

**Gate file in this PR:** `gates/08-qa-uat.approved`
**Agent:** `qa-engineer`

> ⚠️ **Merging this PR = product-owner approval of phase 08.** Only the product owner merges.
> Request changes in review comments if anything is wrong; the agent will update this PR.

### Pre-condition
- [ ] `scripts/gate-check.sh 8` passed (all earlier gates approved on `main`)

### Summary
<!-- What was produced, in plain language -->

### Decisions needed from the owner
<!-- List each decision; leave empty if none -->

### Open questions / risks
<!-- Unresolved items. The owner must answer or explicitly accept them before merging. -->

### Deliverables
- [ ] `test-plan.md`
- [ ] `test-report.md`
- [ ] `accessibility-report.md` and `performance-report.md` (web UI products)
- [ ] E2E tests in `tests/e2e/`
- [ ] `uat-signoff.md` (filled by owner)

### Quality checklist
- [ ] All TCs executed on staging
- [ ] 0 open Critical/High defects
- [ ] 100 % FR / US coverage with passing TCs
- [ ] Accessibility, RTL/localisation, responsive checked
- [ ] Performance smoke vs NFRs
- [ ] UAT signed by owner
- [ ] `docs/traceability-matrix.md` updated (from phase 03 on)
- [ ] No secrets, credentials or personal data committed

### Owner approval
- [ ] I have reviewed all deliverables and approve phase 08. Conditions (if any):
