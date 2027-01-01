# Software Factory — Operating Rules

This repository is a **gated, 9-phase software delivery process** run by specialised agents.
Every product built with it follows the same phases, and **no phase may start until the
previous phase has been approved by the product owner**.

These rules apply to every Claude session and every agent working in this repository or in a
product repository bootstrapped from it.

---

## 1. The 9 phases

| # | Phase | Agent (`.claude/agents/`) | Output folder | Gate file |
|---|-------|---------------------------|---------------|-----------|
| 01 | Idea | `product-owner` | `docs/01-idea/` | `gates/01-idea.approved` |
| 02 | Brainstorming & market research | `market-analyst` | `docs/02-research/` | `gates/02-research.approved` |
| 03 | Business analysis & requirements | `business-analyst` | `docs/03-analysis/` | `gates/03-analysis.approved` |
| 04 | Technical design (stack, DB, API) | `solution-architect` | `docs/04-design/` | `gates/04-design.approved` |
| 05 | Development | `developer` | `src/`, `tests/`, `docs/05-development/` | `gates/05-development.approved` |
| 06 | Code review | `code-reviewer` | `docs/06-code-review/` | `gates/06-code-review.approved` |
| 07 | Security review | `security-reviewer` | `docs/07-security/` | `gates/07-security.approved` |
| 08 | QA & UAT | `qa-engineer` | `docs/08-qa-uat/`, `tests/e2e/` | `gates/08-qa-uat.approved` |
| 09 | Production deployment | `devops-engineer` | `docs/09-release/`, `.github/workflows/` | `gates/09-release.approved` |

Two supporting auditors, `accessibility-auditor` and `web-performance-auditor`, run in phase 08 before `qa-engineer` when the
product has a web UI. They only write reports and own no gate.
This product's approved target is WCAG 2.1 AA (NFR-009): findings that only WCAG 2.2 requires are suggestions, not defects.

Templates for every deliverable live in `templates/`. Copy a template, never edit the template itself
when working on a product.

---

## 2. Gate rules (MANDATORY)

1. **A phase is approved only when its gate file exists on the default branch (`main`).**
   A gate file on a feature branch or in an open PR is *not* an approval.
2. **Before starting phase N, run** `scripts/gate-check.sh N`. If it fails, STOP and tell the
   user which gate is missing. Do not start the work "partially" or "in advance".
3. **Each phase is delivered as exactly one pull request** from branch `phase/NN-<name>`
   (e.g. `phase/03-analysis`) into `main`, using the PR template for that phase.
   Phase 05 may be split into several PRs `phase/05-development-<slice>`; the gate file goes in
   the final one.
4. The phase PR must include its gate file (copy `templates/gate.approved.template`) with
   `status: approved-on-merge`. **Merging the PR is the approval.** Only the product owner merges.
5. Agents never merge PRs, never approve their own PRs, never push to `main`, and never
   create or edit a gate file outside their own phase PR.
6. If the owner requests changes, update the **same** PR. Do not open a new one.
7. **Change requests:** if a later phase discovers that an approved earlier deliverable is wrong
   or incomplete, STOP, write a change request using `templates/change-request.md`, and open a
   PR `cr/NNN-<slug>` that updates the earlier documents and bumps `revision:` in that phase's
   gate file. Work that depends on the change waits until the CR is merged.
8. Production is never deployed automatically. Only the repository owner can start a production
   deploy (Actions → Deploy → Run workflow, typing the version twice), and the workflow refuses to
   run unless gates 01–08 are present on `main`. Agents never start a production deploy.
9. Branch protection is not enforced on free private repos, so these rules are the protection:
   agents never push to `main`, and the owner never merges a PR whose **Gate check** is red.

---

## 3. Traceability (MANDATORY from phase 03 onwards)

Every requirement gets a stable ID and is tracked in `docs/traceability-matrix.md`
(from `templates/traceability-matrix.md`):

| Prefix | Meaning | Created in |
|--------|---------|-----------|
| `BR-###` | Business requirement | 03 (BRD) |
| `RULE-###` | Business rule | 03 (BRD) |
| `EC-###` | Edge case | 03 (BRD) |
| `FR-###` / `NFR-###` | Functional / non-functional requirement | 03 (PRD) |
| `UC-###` | Use case | 03 |
| `US-###` | User story | 03 |
| `TC-###` | Test case | 03, extended in 08 |
| `ADR-###` | Architecture decision record | 04 |
| `API-###` | API endpoint | 04 |
| `CR-###` | Change request | any |
| `SEC-###` | Security finding | 07 |
| `DEF-###` | Defect | 06, 08 |

Each phase updates the matrix. Code (05) references story IDs in commit messages and test
names (e.g. `test("US-012 rejects expired coupon")`). QA (08) proves every `FR` and `US` has
at least one passing `TC`.

---

## 4. General working rules

- **Ask, don't assume.** If information is missing, list open questions in the deliverable's
  "Open questions" section and ask the user. Do not invent business facts, numbers or market data.
  Research claims must cite sources.
- **Diagrams as code.** Use Mermaid inside Markdown (process flows, sequence diagrams, ERDs) so
  they are reviewable in PRs. Figma/FigJam may be used in addition, not instead.
- **Current docs.** Before using a library, framework or cloud API, check current documentation
  (Context7 connector) rather than relying on memory.
- **Evidence before "done".** Say something works, passes or is fixed only after running the check and reading its output in
  this session. If it was not run, say so. Check a helper agent's work in the diff, not only its report.
- **Every number has a source.** In reports, say where each result came from (command, file or link). Write `N/A` with the
  reason for anything not measured; `0` means it was measured and was zero.
- **Root cause before fix.** Reproduce the problem and explain why it happens before changing code.
- **Smallest complete change.** Build only what the approved documents ask for, reuse what exists, and finish every part the
  change touches. Never save code by cutting validation, error handling, security, accessibility or tests.
- **UI work** follows `.claude/references/ui-quality.md`.
- **Third-party tools, skills and plugins** need the owner's approval. Follow `.claude/references/optional-tools.md`.
- **Secrets.** Never commit secrets, keys or `.env` files. Use GitHub Secrets / environment
  secrets. Never ask the user to paste secrets into chat. Run `git status` before committing.
  If a secret was ever pushed, tell the owner at once: it must be **revoked and replaced immediately**. Deleting the file or
  making the repo private is not enough, because it stays in the git history and may already be copied.
- **Commits.** Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`, `refactor:`),
  referencing IDs: `feat(auth): US-004 password reset flow`.
- **Definition of done for every phase:** deliverables complete from templates, open questions
  resolved or explicitly accepted by the owner, traceability matrix updated, PR checklist ticked.
- Keep the owner informed in plain language: what was produced, what needs their decision,
  what the risks are.

---

## 5. How to start or continue work

**Continuing an existing product?** Read the handover file of the current phase first, then `docs/05-development/progress.md`.
For phase 08 and later that is `docs/08-qa-uat/staging-status.md`: the live state of staging (services connected,
settings by name, pending decisions, next steps). Keep it current as you work; never put secret values in it.

Use the `/phase` skill (`.claude/skills/phase/SKILL.md`):

- `/phase status` shows which gates are approved and what's next.
- `/phase next` runs the gate check and launches the agent for the next phase.
- `/phase 04` starts a specific phase (refused if earlier gates are missing).

To start a new product, run `scripts/bootstrap-product.sh <path-to-new-product-repo>` and
continue from phase 01 there.

---

## 6. Token budget: models and effort (owner's standing rule, 2026-12-07)

The owner pays for every token, so pick the lightest option that does the job well.

**Helper agents.** The main session chooses each helper agent's model and effort without asking the owner each time, and
states the choice in one line (for example "Launching QA with a cheaper model, medium effort"). The owner may overrule it.

| Work | Model and effort |
|---|---|
| Requirements (03), design (04), code review (06), security (07), database migrations, concurrency or security bugs | Strongest model, high effort |
| Normal feature slices (05), accessibility and performance audits, QA runs and reports (08), release checklist (09), research gathering (02), docs | Cheaper model, medium effort |
| Checking a PR or CI, merge conflicts, typos, small doc edits | Cheapest model, low effort |

**Main session.** Only the owner can switch it (`/model`). Say in one line when a switch would help.

**Habits**
- Use one helper agent at a time unless the owner asks for parallel work.
- Do not watch PRs unless asked; the owner reports merges.
- Take or read screenshots only when the owner wants to see the look.
- Keep answers short.
- Suggest a fresh session at the start of each phase or big PR. The status files carry the context.

**CI minutes** (`.github/workflows/ci.yml`): docs-only PRs and pushes to `main` skip the build and test jobs. To keep
quality:
- Before the owner merges a code PR, merge `main` into it (no rebase, no force-push) and wait for green.
- Before any production release, run the full suite on `main` by hand (Actions → CI → Run workflow) and wait for green.

**Repository visibility.** This repo has been public since 2026-12-11: Actions minutes are free and the Dependency review
check runs (Dependency graph enabled). At the start of a session, check it with
`gh api repos/Moaaz1996/MoaazTech_Squad --jq .private`. If it returns `true`, the repo is private again: remind the owner
to review the CI rules above, because minutes count again and the Dependency review is skipped.

**Still needs the owner's approval:** merges, staging database changes, production deploys, and anything hard to undo.
