# Test Report: MoaazTech Squad (phase 08, QA & UAT)

Status: **draft for the owner** · Written: 2026-12-12 · Branch: `phase/08-qa-uat` (with `main` at `2d4d7f0` merged in)
Author: QA agent. Plan: [test-plan.md](test-plan.md). UAT: [uat-signoff.md](uat-signoff.md). Matrix: [traceability-matrix.md](../traceability-matrix.md).

**Rule used for every result below:** a result is "Pass" only if a run or the owner's recorded UAT shows it. Anything else is
"Not run" or "Not verified" and says why. No sample content, screenshot, e-mail address or personal data is in this file
(the repository is public).

## 1. Summary for the owner

| Question | Answer |
|---|---|
| Do the automated tests pass? | Yes. Local on the current code: typecheck, lint, 1137 unit + integration + contract tests, 196 end-to-end tests, all passed. CI on `main` (full manual run) and CI on each fix pull request: all green (section 3) |
| Did the owner's UAT pass? | Scenarios UAT-01 to UAT-28 and UAT-30: Pass (UAT-17, UAT-22 and UAT-29 are n/a by agreement). UAT-31 to UAT-33 belong to phase 09. The owner's decision block is **not filled in** |
| Open defects | **0 open** (DEF-032 to DEF-037 closed; DEF-033 was not a defect). See the check in section 5 |
| Requirement coverage | Every v1 FR (80) and US (69) has at least one test case that was run and passed (automated). Section 6 shows the method and its limit |
| What is not proven | Real-world files and the long meeting recording (no owner results yet), performance numbers, cross-browser, English voice re-run, TC-302, the first-setup stopwatch, signed-in staging checks by QA, phase 09 items. Section 8 |
| Recommendation | **Go with conditions** (section 9) |

## 2. Scope, build and environment

| Item | Value |
|---|---|
| Build under test | `main` at `2d4d7f0` (includes fixes #72 to #77: DEF-034, DEF-035, DEF-032, DEF-036, DEF-037, CR-014, CR-015) |
| Staging | `https://moaaztech-squad-staging.vercel.app` (Vercel, Supabase Frankfurt). Staging is **not** reset. The owner's UAT ran against it from commit `777a85e`; the owner retested the fixes (UAT-10, UAT-11, UAT-28) afterwards |
| Local fake stack | Playwright against PGlite, fake Supabase Auth, fake AI providers, fake storage, fake Telegram and e-mail (no network) |
| Browsers run | Chromium desktop and Chromium 360 px only. WebKit and Firefox are not configured (section 8) |
| Test accounts | The owner's own staging account (RULE-065: only one account exists). Credentials never in the repository |
| Production | Never tested (CLAUDE.md) |

## 3. Evidence

| # | Evidence | Result | Notes |
|---|---|---|---|
| E-1 | CI run 48793581179 (manual run of the full suite on `main`, commit `777a85e`, 2026-12-11) | **All jobs green**: repo-hygiene, detect, node, e2e, supabase (dotnet, python skipped by design) | Includes the Supabase stack tests (pg_cron, Realtime, real Auth TOTP), which cannot run in the QA container (no Docker). This run is **older** than the fixes #72 to #77 |
| E-2 | CI on the fix pull requests: DEF-035 (`f0eaad9`), DEF-032 (`e455f1a`), DEF-036 / DEF-037 (`6f60b9d`) | **Green**: node, e2e, supabase each success | Full suite on every fix, so the fixes are covered by the Supabase job too |
| E-3 | CI, Security and Deploy runs on `main` after each merge (latest `2d4d7f0`, run 48972962116) | Success | Build and test jobs are **skipped on pushes to `main` by design** (CLAUDE.md section 6, CI minutes); only repo-hygiene, Security and Gate check run. They are not new test evidence |
| E-4 | Local run on the current branch (QA container) | **Pass**: `npm run typecheck`; `npm run lint` (eslint, prettier, i18n key check, OpenAPI); unit + integration + contract tests **1137 passed**; Playwright e2e **196 passed** | Reported by the caller from the QA run; coverage thresholds and the exact counts were not re-run by the author of this document |
| E-5 | Staging smoke (health-only): `/api/v1/health` on staging | **Pass** | The signed-in mode of the smoke workflow was **not** run (owner decision: signed-in pages are checked by the owner in UAT) |
| E-6 | Owner UAT on staging, 2026-12-11 and 2026-12-12 | See [uat-signoff.md](uat-signoff.md) and section 4.3 | The owner filled in the Result columns |
| E-7 | Earlier QA run on `46f7206` (test-plan.md section 8) | Pass: 1115 tests, 161 e2e | Superseded by E-4 |

The CLAUDE.md rule "before any production release, run the full suite on `main` by hand and wait for green" is **not yet met for
the final `main`**: E-1 predates the last six merges. See condition C-1 in section 9.

## 4. Results

### 4.1 Totals

The test cases are in [test-cases.md](../03-analysis/test-cases.md): **302 TCs** (after CR-005 to CR-015). Method: a TC counts as
**Pass (automated)** when its `TC-###` id is in the title or header of at least one automated test (Vitest, Playwright, Supabase
stack test) and that suite is green (E-1 to E-4). The match was made by searching all files under `tests/` and `src/`
(270 TCs matched). "Named in a test" does not prove the test checks every line of the TC's expected result; it is the mapping
the project's naming rule (commit and test names carry the id) provides.

| Result | Count | Which |
|---|---|---|
| Pass (automated, green suites) | **270** | Every TC named in a test |
| Deferred to v2 (excluded) | 8 | TC-134 to TC-139, TC-143, TC-144 |
| Not named in any automated test | 24 | Split in the next three rows |
| of which: recorded owner result | 3 | TC-280 (UAT-27 Pass), TC-282 (UAT-28, Arabic only), TC-288 (UAT-30, owner confirmed the document review) |
| of which: planned for phase 09 by owner decision (Q-1) | 3 | TC-274, TC-283, TC-285 |
| of which: partly run or not run | 18 | TC-165, 168, 175, 176, 177, 179, 180, 275, 276, 277, 278, 279, 281, 284, 286, 287, 289, 302 (table 4.2) |
| Failed | 0 | |
| Blocked | 0 | |

Check: 270 + 8 + 24 = 302.

TC counts by planned type are in test-plan.md section 5; the per-TC list below is complete for the exceptions. Every other TC id
in test-cases.md is Pass (automated) by the rule above; the mapping can be reproduced with
`grep -rlE "TC-[0-9]{3}" tests src`.

### 4.2 TCs that are not a plain automated Pass

| TC | NFR / story | Result | Basis and gap |
|---|---|---|---|
| TC-165 | US-053 | Not run | Manual by design (regulation statements are sourced). Owner exercised sourced answers in UAT-05 (Pass), which is related but is not this TC |
| TC-168 | US-054 | Not run | Manual by design (general finance education allowed) |
| TC-175 | NFR-001 | **Not run** | Page-load numbers on staging not measured; no Lighthouse in the repo |
| TC-176 | NFR-002 | **Not run** | Reminder timing: owner saw a UAT reminder arrive "within a minute" (UAT-19 Pass); the 50-reminder timing script was not built |
| TC-177 | NFR-009 | **Partly run** | axe (WCAG 2 A/AA, 2.1 A/AA) runs in the e2e suite in light and dark and has no serious or critical finding; the keyboard-only and screen-reader parts were not run |
| TC-179 | NFR-012, RULE-070 | **Partly run** | Token-budget rules are tested; the "average tokens per reply" measure needs real usage (TD-018) and was not taken |
| TC-180 | NFR-018 | **Partly run** | Arabic: see 4.4. English samples not re-run |
| TC-274 | NFR-003 | Planned for phase 09 | First full month after release |
| TC-275 | NFR-003 | **Partly run** | Retry rules are covered in CI; QA did not read the staging job log |
| TC-276 | NFR-004 | **Partly run** | Phase 07 security review (gate 07 approved) is the evidence the owner agreed (Q-2); QA staging checks not run |
| TC-277 | NFR-005 | **Partly run** | CI tests for the separate secret store pass; QA staging log search not run |
| TC-278 | NFR-007 | **Partly run** | CI list tests pass; the owner confirmed the list matches what is sent (UAT-21 Pass); QA deployment comparison not run |
| TC-279 | NFR-008, NFR-020 | **Partly run** | CI log-redaction tests pass; QA staging log search not run |
| TC-280 | NFR-008 | Pass (owner, UAT-27) | Only Groq is connected; the app has no no-training switch; the answer rests on Groq's terms in [platform-terms-check.md](platform-terms-check.md) (TC-288) |
| TC-281 | NFR-010 | **Partly run** | `lint:i18n` and the e2e Arabic/English runs pass; owner UAT-23 Pass (Arabic and English, RTL). E-mail and Telegram texts were not checked in both languages by QA |
| TC-282 | NFR-010, NFR-018 | Pass for Arabic (owner, UAT-28) | See 4.4. English re-run not done |
| TC-283 | NFR-011 | Planned for phase 09 | One full month of bills |
| TC-284 | NFR-013, NFR-001 | **Partly run** | CI seeded-database tests pass; QA did not load 10,000 items or 5 GB on staging, so TD-024 and TD-046 limits are unmeasured on the real service |
| TC-285 | NFR-014 | Planned for phase 09 | Backup and restore drill |
| TC-286 | NFR-016 | **Partly run** | CI tests pass (agents by configuration, TC-025); the QA code check of "new provider or channel changes no agent" was not recorded |
| TC-287 | NFR-017 | **Partly run** | One-tap rating passes in CI (TC-152). The 15-minute stopwatch is not measured (UAT-29, section 8) |
| TC-288 | NFR-019 | Pass (owner confirmed, UAT-30) | Document review in platform-terms-check.md; the owner ticked the confirm box on 2026-12-11 |
| TC-289 | NFR-020 | **Partly run** | CI tests pass; QA staging check of one failure of each kind not run |
| TC-302 | US-018, RULE-083, EC-090 | **Not run** | Manual check on staging: "wrong dictation language chosen". No result recorded |

### 4.3 Owner UAT results (from uat-signoff.md, as the owner filled them in)

| Section | Scenarios | Result |
|---|---|---|
| A. Sign-in and security | UAT-01 to UAT-03 | Pass |
| B. Chat | UAT-04 to UAT-08 | Pass (UAT-04 also raised DEF-034, fixed) |
| C. Knowledge | UAT-09 to UAT-12 | Pass. UAT-10 failed the first time (DEF-032) and passed on retest 2026-12-12; UAT-11 passed on retest (DEF-033 was not a defect) |
| D. Voice | UAT-13, UAT-14 | Pass. UAT-13 raised DEF-035, fixed. Owner re-test of DEF-035 after the fix is not written in uat-signoff.md; the fix is covered by e2e tests named "DEF-035" |
| E. Telegram (test bot) | UAT-15, UAT-16 | Pass. UAT-17 (unlinked account): n/a, covered by automated tests only (owner decision D-7) |
| F. Reminders and e-mail | UAT-18, UAT-19 | Pass |
| G. Export and data | UAT-20, UAT-21 | Pass. UAT-22 (delete everything, Trash purge): n/a, not run on the owner's real data |
| H. Arabic and mobile | UAT-23 to UAT-26 | Pass. The owner noted "will do some enhancements" on UAT-24 and UAT-25; logged as ENH-010 and ENH-011 for the v2 backlog, not defects |
| CR-013 items | UAT-27, UAT-28, UAT-30 | Pass. UAT-29: n/a (measured on the first real setup, staging not reset, owner decision 2026-12-11). UAT-31 to UAT-33: phase 09, no result yet |

### 4.4 Non-functional results

| NFR | Result | Evidence |
|---|---|---|
| **NFR-018 (voice, >= 90 % word accuracy, Arabic Gulf/Saudi)** | **Pass for Arabic; English not re-run** | Round 0 (baseline, before the fix): **65 %**, DEF-036 raised. Round 1 (after PR #77: dictation language choice sent with every clip, Arabic vocabulary hint): the owner reported **4 of 5 samples accepted**. The one miss had 1 wrong word of 6; the other four had no reported errors. Word accuracy is therefore **at least 96.7 %** even if every sample were as short as the miss (the bound is the owner's counts, not a QA recount of the audio). **DEF-036 closed.** Limits: the owner scored the samples; QA did not hear or hold any audio; the "no single sample below 70 %" extra rule from def-036-voice-options.md is not satisfied by the arithmetic bound alone (the missed sample's own accuracy is about 83 %, 5 of 6 words); the English 5 samples (NFR-018 covers both languages) and TC-282/TC-180 on English were **not** re-run |
| NFR-010 (Arabic and English, RTL, Gulf/Saudi voice) | Pass (partial staging checks) | `lint:i18n` and e2e pass; UAT-23 Pass; voice per NFR-018 |
| NFR-009 (WCAG 2.1 AA basics) | Partly verified | axe in e2e: no serious or critical findings; manual keyboard and screen-reader check not run (TC-177) |
| NFR-001, NFR-002 (performance) | **Not measured** | No page-load or reminder-timing numbers (TC-175, TC-176). Owner UAT experience only: no complaint recorded |
| NFR-004, NFR-005, NFR-008 (security, secrets, privacy) | Pass by phase 07 evidence and CI | Phase 07 gate approved; CI regression tests for SEC-001 to SEC-017; UAT-27 Pass |
| NFR-007 (processor list) | Pass | CI list tests; UAT-21 Pass |
| NFR-012 (token budget) | Partly verified | Rules tested; real average unmeasured (TC-179, TD-018) |
| NFR-013 (capacity) | Partly verified | CI only (TC-284) |
| NFR-015 (browsers) | **Partly verified** | Chromium only; owner used staging on a phone (UAT-24 Pass) but the browser and device were not recorded |
| NFR-016, NFR-017, NFR-019, NFR-020 | See 4.2 | |
| NFR-003, NFR-011, NFR-014 | Planned for phase 09 | By owner decision (Q-1) |

## 5. Defects

Source: GitHub issues labelled `defect` and the UAT file. The status below is what the caller reported (all closed). **Check by QA on
2026-12-12 through the GitHub API:** issues #66 (DEF-032) and #68 (DEF-034) still showed as `open` on GitHub, although the fixes are
merged (#74, #72) and the owner's UAT retest of DEF-032 passed. They need to be closed on GitHub before the owner merges the phase
PR, or the open-defect count in the PR checklist will not match this table.

| DEF | Title | Severity | TC / UAT | Fix | Re-test | Status |
|---|---|---|---|---|---|---|
| [DEF-032](https://github.com/Moaaz1996/MoaazTech_Squad/issues/66) | Same file name uploaded again: no Replace or Cancel question | Medium | UAT-10, TC-225, TC-290..TC-294 | CR-014, PR #74 | Owner retest passed 2026-12-12; CI green | Closed (GitHub shows open, see above) |
| [DEF-033](https://github.com/Moaaz1996/MoaazTech_Squad/issues/67) | Agent answer did not use the uploaded file | n/a | UAT-11 | None | Retest in a new chat without attachments passed (the attachment is used first by design, CR-009) | Closed: **not a defect** |
| [DEF-034](https://github.com/Moaaz1996/MoaazTech_Squad/issues/68) | @-mention list clipped, wrong order of alias, odd text after picking | Medium | UAT-04, TC-024, US-013, US-014 | PR #72, e2e `26-mention-list` | Automated regression only; owner re-test not written in uat-signoff.md | Closed (GitHub shows open, see above) |
| [DEF-035](https://github.com/Moaaz1996/MoaazTech_Squad/issues/69) | Next dictation shows the previous, already sent text | Medium | UAT-13, US-018, TC-054 | PR #73 | Automated regression (three e2e tests "DEF-035"); owner re-test not written | Closed |
| [DEF-036](https://github.com/Moaaz1996/MoaazTech_Squad/issues/70) | Arabic voice input accepted only 65 % (target 90 %) | High (QA rating: misses an NFR target) | UAT-28, TC-282, NFR-018 | CR-015, PR #77 | Owner round 1: 4 of 5 samples accepted; >= 96.7 % word accuracy | Closed |
| [DEF-037](https://github.com/Moaaz1996/MoaazTech_Squad/issues/75) | Same content under another name said "this file" instead of "this content" | Low | UAT-10 retest, TC-062, TC-291 | PR #77 | Owner retest passed | Closed |

Earlier staging defects DEF-001 to DEF-031 were closed in phases 06 to 08 (see the traceability matrix, phase 08 sections) and are
covered by regression tests named with their ids. No Critical or High defect is open.

## 6. Coverage (from the traceability matrix and test-cases.md)

Method: each requirement's TCs come from the matrix (sections 1 and 2, and the change request sections) and from the "Story / Rule /
EC" column of test-cases.md. A requirement is **covered** when at least one of its TCs is Pass (automated) by 4.1, or has a recorded
owner pass. The count was made with a script over those two files (`docs/traceability-matrix.md`, `docs/03-analysis/test-cases.md`)
and the `TC-###` ids found under `tests/` and `src/`.

| Metric | v1 total | With >= 1 passing TC | % | Not covered |
|---|---|---|---|---|
| Functional requirements (FR) | 80 | **80** | 100 | none (the 17 v2 FRs are excluded by design) |
| User stories (US) | 69 | **69** | 100 | none (the 5 v2 stories are excluded) |
| Business rules (RULE) | 81 | **81** | 100 | none (v2: RULE-039..041) |
| Edge cases (EC) | 91 | **90** | 98.9 | EC-090 (wrong dictation language): TC-302 not run |
| Non-functional requirements (NFR) | 22 | **12 fully, 7 partly, 3 planned for phase 09** | see below | |

NFR detail (22 v1 NFRs). **Backed by a green automated test, the phase 07 review or a recorded owner result (9):** NFR-004 (phase 07 review, owner agreement Q-2),
NFR-006, NFR-007, NFR-008 (UAT-27), NFR-010, NFR-018 (Arabic only), NFR-019, NFR-021, NFR-022. **Partly (10):** NFR-001 and NFR-002 (not measured), NFR-005, NFR-009
(axe only), NFR-012, NFR-013, NFR-015 (Chromium only), NFR-016, NFR-017, NFR-020 (CI only, staging checks not run). **Phase 09 (3):** NFR-003, NFR-011,
NFR-014. The exit criterion "every FR and US has a passing TC" is **met**. The NFR part is met only for the nine and, for the rest, with the owner's
recorded acceptance of the items in section 8.

Honest limit of this coverage: "passing TC" for FR / US means the TC id is named in a green automated test. It does not prove each
automated test asserts every step of its TC. The manual TCs (for example TC-165, TC-168) were not run; the stories they cover (US-053, US-054)
also have other passing TCs.

The Coverage summary block at the end of the traceability matrix was filled in with these counts.

## 7. Accepted risks and technical debt

| ID | Description | Decision | Where |
|---|---|---|---|
| TD-020 | Gemini provider has no recorded test sample (staging uses Groq only) | **Accepted by the owner, 2026-12-11** ("not used in v1 staging", D-5) | uat-signoff.md, Known issues |
| TD-065 | Supabase Storage adapter not seen on the real service (staging uses R2) | **Accepted by the owner, 2026-12-11** (D-5) | uat-signoff.md, Known issues |
| ENH-010, ENH-011 | Owner's phone layout and light/dark theme enhancements | Backlog (v2), details to come from the owner | uat-signoff.md |
| Multi-user and sign-up | The owner plans more users and sign-up before production. It changes RULE-065 / BR-020 | Needs its own CR, security review and QA regression after phase 08 (D-8); v1 is signed off as built | test-plan.md section 10 |

Other open technical debt named in the test plan section 6 (TD-018, TD-024, TD-027, TD-030, TD-034, TD-035, TD-038, TD-044 and
others) has **no owner acceptance recorded**; those that need real files or staging measurements appear in section 8.

## 8. What was NOT tested

| # | Item | Why | Status |
|---|---|---|---|
| N-1 | Owner UAT with the **scanned PDF** (TD-027, US-046) | No result yet | No result |
| N-2 | Owner UAT with the **big spreadsheet** (TD-027) | No result yet | No result |
| N-3 | Owner UAT with the **right-to-left PDF** (TD-027) | No result yet | No result |
| N-4 | Owner UAT with the **long meeting recording** (TD-034, US-035 to US-038, TC-114 to TC-120) | No result yet. The 300 MB / 3 hour file in Vercel memory is untested | No result |
| N-5 | TC-282 / TC-180 **English** samples re-run (NFR-018 covers both languages) | Not done after the voice fix | Not run |
| N-6 | **UAT-29** / TC-287 first-time setup in <= 15 minutes | Owner decision 2026-12-11: measured on the first real setup; staging is **not reset** | Not measured |
| N-7 | Staging **not reset**; "Delete everything" and Trash purge not run on staging (`99-delete-everything` runs on the fake stack only) | Owner's real data (D-3) | By decision |
| N-8 | TC-302 wrong dictation language | Manual check not recorded | Not run |
| N-9 | **Signed-in** staging smoke (13 pages) | Owner chose health-only (D-2); no secrets in the workflow | Not run |
| N-10 | Performance on staging (TC-175, TC-176, NFR-001, NFR-002): page load p95, first token, reminder timing | No tooling run; no Lighthouse | Not run |
| N-11 | Cross-browser: Safari / WebKit, Firefox, Edge, iOS Safari, Chrome Android (NFR-015, TC-181) | Only Chromium configured; the owner's phone check (UAT-24) names no browser | Not run |
| N-12 | Keyboard-only and screen-reader checks (TC-177) | Manual | Not run |
| N-13 | QA staging checks for TC-275 to TC-279, TC-284, TC-289 (job log, log search, processor list vs deployment, 10,000 items / 5 GB, one failure of each kind) | QA container has no network to staging | Not run |
| N-14 | TD-030 (`after()` continuation for a long multi-agent job), TD-035 (recorder closed mid-recording, TC-117), TD-038 (2:50 and 3:00 timers; no automated test found), TD-044 (Telegram on real clients with an Arabic report) | Staging or manual | Not run |
| N-15 | Unlinked Telegram user on staging (RULE-042, UAT-17) | No second Telegram account (D-7) | Automated tests only |
| N-16 | Phase 09 items: TC-274 / UAT-31 (uptime), TC-283 / UAT-32 (cost), TC-285 / UAT-33 (restore drill) | By owner decision | Planned |
| N-17 | Owner re-test of DEF-034 and DEF-035 on staging | Not written in uat-signoff.md; automated regression tests pass | Not recorded |
| N-18 | Final full-suite CI run on `main` after the last merge | E-1 predates fixes #72 to #77 | Open (condition C-1) |

## 9. Exit criteria and recommendation

| Exit criterion | State |
|---|---|
| All TCs executed (v2 excluded) | **Not fully met.** 270 passed; 3 owner passes; 3 planned for phase 09; the rest in 4.2 are partly run or not run, with reasons |
| 0 open Critical or High defects | **Met** (DEF-036, the only High, closed). Close #66 and #68 on GitHub |
| Every FR and US covered by a passing TC | **Met** (80 of 80 FR, 69 of 69 US) |
| Regression green after the last fix | Fix PRs green (E-2); final full run on `main` still to do (N-18) |
| UAT signed by the owner | **Not yet.** Decision block is the owner's |

### Recommendation: **Go with conditions**

The product matches its requirements in every automated check and in the owner's UAT; no defect is open and no test failed. The
gaps in section 8 are mostly checks that need the owner's files, real traffic or phase 09, not known faults. Conditions the owner
can put in the "Accepted with conditions" decision:

- **C-1.** Before the production deploy, run Actions -> CI -> Run workflow on `main` and wait for green (CLAUDE.md section 6).
- **C-2.** Close DEF-032 (#66) and DEF-034 (#68) on GitHub.
- **C-3.** Run N-1 to N-4 (scanned PDF, big spreadsheet, right-to-left PDF, long meeting recording) with the owner, and log any failure as a DEF. Until then these file types are untested on staging (TD-027, TD-034).
- **C-4.** Re-run the 5 English voice samples (N-5) and TC-302 (N-8), and record the first-setup time on the first real setup (N-6).
- **C-5.** Measure page load and reminder timing on staging in phase 09 (N-10), and complete TC-274, TC-283, TC-285 as planned.
- **C-6.** Treat multi-user and sign-up as a separate CR with its own security review before it is built (D-8).

If the owner wants every item in section 8 closed before accepting, the recommendation becomes **no-go until they are run**; QA
does not see a failure that requires that.

QA does not sign UAT. The Decision block in [uat-signoff.md](uat-signoff.md) is left empty for the owner.
