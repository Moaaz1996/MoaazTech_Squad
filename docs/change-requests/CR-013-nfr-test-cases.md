# Change Request CR-013 — Test cases for the 13 non-functional requirements that have none

| Field | Value |
|---|---|
| Raised by | QA (phase 08 test plan, gap A); written up by the business-analyst |
| Raised in phase | 08 |
| Date | 2026-12-11 |
| Affects approved phase(s) | 03 |
| Priority | Medium (needed for the phase 08 exit criteria; no change to the product) |
| Status | Proposed (owner approved writing it on 2026-12-11) |

> **Plain language summary for the owner**
>
> Your product has 22 quality requirements (NFRs: speed, availability, security, privacy, cost and so on). 13 of them had no
> test case, so QA could not prove them. This CR adds **16 test cases (TC-274..TC-289)**, at least one for each of the 13.
>
> - **Nothing about the product changes.** No requirement, rule, story, design or code is changed. Only tests are added.
> - **Every target comes from your approved requirements** (for example "≥ 99.0 % availability", "≤ US$10 per month",
>   "backup ≤ 24 h old"). Where a requirement gives no number, the test records the result and asks you (§7).
> - **Who runs them:** 10 run in the automatic checks (CI) and/or by QA; 6 need you or phase 09 (a month of
>   uptime, a month of bills, the backup drill, your voice samples, the setup stopwatch, the no-training settings).
> - **Six questions** for you in §7. Each has a proposed answer; merging this PR accepts the proposed answers unless you say
>   otherwise.

## 1. What is wrong or missing

The phase 08 test plan (`docs/08-qa-uat/test-plan.md` on branch `phase/08-qa-uat`, gap A) found that 13 of the 22 v1 NFRs
have no test case: NFR-003, NFR-004, NFR-005, NFR-007, NFR-008, NFR-010, NFR-011, NFR-013, NFR-014, NFR-016, NFR-017,
NFR-019 and NFR-020. In the traceability matrix their TC column said only "(phase 07/08)".

Also, in `test-cases.md` §15 a blank line split the table, so TC-209, TC-210 and TC-181 did not show as table rows. This CR
removes the blank line (formatting only; the rows are unchanged).

## 2. Why it matters (evidence)

- Phase 08 exit criterion 3 (test plan): "Every v1 FR and US has at least one passing TC (and NFRs have a passing TC or a
  recorded owner acceptance)". Without a TC an NFR can only be accepted on trust.
- CLAUDE.md §3: QA proves coverage through TCs; test cases are a phase 03 deliverable, so adding them needs a CR (rule 2.7).
- QA proposed TC-274..TC-284 (11 TCs). This CR keeps those numbers free of collisions (the last TC was TC-273; no other
  branch uses TC-274 or higher) and splits four of them where one NFR is tested in two different ways or by different people:
  NFR-003 (monitor vs job log), NFR-008 (logs vs provider settings), NFR-010 (text vs voice) and NFR-004 / NFR-005 (QA had
  one TC for both; they need different evidence). NFR-017's one-click rating reuses TC-152 instead of a new TC.

## 3. Proposed change

| Document | Section | Current | Proposed |
|---|---|---|---|
| `03-analysis/test-cases.md` | Intro | — | CR-013 note: what was added and how the "Automation" column reads (CI, QA on staging, Owner, Phase 09) |
| `03-analysis/test-cases.md` | §15 | Blank line inside the table | Blank line removed (formatting only) |
| `03-analysis/test-cases.md` | New §15a | — | **TC-274..TC-289** (table below) |
| `traceability-matrix.md` | Intro; §1; §2; new §13; coverage summary | 13 NFR rows show "(phase 07/08)" | NFR rows list their TCs and CR-013; RULE-012, RULE-028, RULE-043, RULE-044, RULE-050, RULE-056, RULE-061, RULE-062, RULE-063, RULE-065, EC-047, FR-002 and FR-054 also list the new TCs that touch them; §13 CR-013 map; NFR row in the coverage summary |
| `gates/03-analysis.approved` | `revision` | 8 | **9** |

### 3.1 New test cases

Full steps and expected results are in [test-cases.md §15a](../03-analysis/test-cases.md#15a-non-functional-checks-added-by-cr-013).

| TC | NFR (and rules) | What it proves | Target (source) | How it is tested |
|---|---|---|---|---|
| TC-274 | NFR-003 | Web app availability over one calendar month | ≥ 99.0 % (P), announced maintenance excluded (NFR-003) | Phase 09 uptime monitor, read by the owner after the first full month (Q-1) |
| TC-275 | NFR-003, RULE-028, EC-047 | Scheduled runs complete or are retried | ≥ 99 % of due runs; 3 retries 10 minutes apart, then an owner alert (NFR-003, RULE-028) | CI (retry rules) + QA on staging (job log of the QA period) |
| TC-276 | NFR-004, RULE-065 | ASVS level 2, second factor, encryption in transit and at rest | Every phase 07 ASVS L2 row Pass, findings fixed or accepted (Q-2); no access without the second factor; HTTPS only | QA on staging + phase 07 tests in CI |
| TC-277 | NFR-005, RULE-050, FR-054 | Secrets stored apart, encrypted, never logged or exported, never shown in full | Only in `secure.secret` as ciphertext (ADR-014); last 4 characters only (RULE-050) | CI + QA on staging (log search) |
| TC-278 | NFR-007, RULE-012, RULE-062, RULE-063 | Processor list complete; data minimisation | Each processor receives only the data the list names for it (Q-3) | CI (list, data sent with fake providers) + QA on staging |
| TC-279 | NFR-008, NFR-020 | No message, document or KB content in logs | A marker word placed in content appears in no log or error report | CI + QA on staging |
| TC-280 | NFR-008, RULE-061 | No training on owner data where the provider offers a choice | Policy says no training, or the no-training option is on (OpenRouter: owner's setting, ADR-010) | Owner with QA |
| TC-281 | NFR-010, RULE-056 | 100 % of UI text in Arabic and English; RTL mirroring; mixed text | `npm run lint:i18n` passes; no text in the wrong language; Arabic `dir="rtl"` | CI (lint, e2e) + QA on staging (e-mail, Telegram) |
| TC-282 | NFR-010, NFR-018 | Arabic voice input works for Gulf/Saudi Arabic | Pass mark pending Q-4 | Owner gives the samples; QA measures |
| TC-283 | NFR-011 | Platform running cost | ≤ US$10 per month, excluding the owner's AI and speech-to-text (NFR-011; cap set in phase 04, tech-options.md §0.1 decision 4) | Owner, after one full month of bills (Q-1) |
| TC-284 | NFR-013, NFR-001 | Capacity: 20 agents, 20 tasks, 10,000 KB items, 5 GB | NFR-001 targets still met: page load p95 ≤ 3 s, platform overhead p95 ≤ 1 s | CI (seeded local database) + QA on staging (Q-5) |
| TC-285 | NFR-014, RULE-062 | Backups and restore | RPO ≤ 24 h (P), RTO ≤ 24 h (P), encrypted, purged within 30 days | Phase 09 restore drill with the owner's key (Q-1) |
| TC-286 | NFR-016, FR-002 | Agents by configuration; a new provider or channel changes no agent | No agent definition changes; existing agents keep working | CI + code check by QA |
| TC-287 | NFR-017 | First-time setup and rating | Setup (sign in, connect AI, language, link Telegram) ≤ 15 minutes; rating = 1 tap or click | Owner (UAT stopwatch) + CI (TC-152) |
| TC-288 | NFR-019, RULE-043 | Current platform terms followed | No conflict, or every conflict raised to the owner before release; Telegram points "partly verified" in phase 04 checked on the official pages | QA document review; owner confirms |
| TC-289 | NFR-020, RULE-028, RULE-044 | Failures logged and shown to the owner | Time, type, channel, no content; shown in the notification centre or activity log (Q-6) | CI + QA on staging |

Counts by method: 10 TCs run in CI and/or by QA (TC-275..TC-279, TC-281, TC-284, TC-286, TC-288,
TC-289); 6 need the owner or phase 09 (TC-274, TC-280, TC-282, TC-283, TC-285, TC-287; TC-287 also has a CI part).

## 4. Impact

| Area | Impact |
|---|---|
| Requirements / stories / tests | TC-274..TC-289 added; no requirement, rule, edge case, use case or story changed; 289 TCs (281 v1) |
| Design / API / data model | None |
| Code already written | None. CI tests named "TC-2xx …" are written by QA in phase 08 for the CI parts |
| Staging | TC-284 needs bulk test data on staging (owner approval, Q-5); everything else uses normal use |
| Schedule / cost | TC-274, TC-283 and TC-285 can only finish after release (phase 09 monitor, one month of bills, backup job): see Q-1. No new service or cost |

## 5. Affected IDs

TC-274..TC-289 (new). Linked, unchanged: NFR-001, NFR-003, NFR-004, NFR-005, NFR-007, NFR-008, NFR-010, NFR-011, NFR-013,
NFR-014, NFR-016, NFR-017, NFR-018, NFR-019, NFR-020; RULE-012, RULE-028, RULE-043, RULE-044, RULE-050, RULE-056, RULE-061,
RULE-062, RULE-063, RULE-065; EC-047; FR-002, FR-054; ADR-010, ADR-014, ADR-018; existing TC-001, TC-009, TC-017, TC-019,
TC-025, TC-152, TC-156, TC-157, TC-169, TC-170, TC-172, TC-175, TC-180 (referenced, not changed).

## 6. Out of scope

- Changing any NFR target. If a target turns out to be wrong or untestable, that is a separate CR.
- Writing the automated tests themselves (phase 08, QA) and the uptime monitor and backup job (phase 09).

## 7. Open questions for the owner

Merging this PR accepts the proposed answers unless you answer otherwise in the PR.

| # | Question | Proposed answer |
|---|---|---|
| Q-1 | TC-274 (a month of uptime), TC-283 (a month of bills) and TC-285 (backup drill) need things that exist only after release (phase 09 monitor and backup job). May phase 08 close with these three marked "Skipped (runs in phase 09)", and phase 09 run them? | **Yes.** Phase 08 records them as skipped with that reason; the phase 09 checklist runs TC-285 before release and TC-274 / TC-283 after the first full month. Your merge of phase 08 counts as the "recorded owner acceptance" for these three until then |
| Q-2 | NFR-004 says "meets OWASP ASVS level 2". Is the phase 07 review (checklist by area, ASVS 4.0.3 L2, every finding fixed or accepted by you) enough proof, or do you want a full item-by-item ASVS L2 audit (about 280 items, a large extra job)? | **The phase 07 review is enough.** TC-276 checks that every row is Pass and every SEC-### finding is fixed or accepted |
| Q-3 | NFR-007 says "only needed data sent to each processor" but does not say what is needed. May the list of processors in Settings (what each receives) be the reference, so the test passes when no processor receives anything the list does not name? | **Yes,** the Settings list is the reference |
| Q-4 | NFR-010 says Arabic voice input "supports Gulf/Saudi Arabic" but gives no measure. Should the 5 Arabic samples of the voice test (NFR-018) be spoken in Gulf/Saudi Arabic, with the same pass mark of ≥ 90 % word accuracy? | **Yes:** the 5 Arabic samples are Gulf/Saudi Arabic and the NFR-018 mark (≥ 90 %, P) applies. Until you answer, TC-282 records the accuracy without pass or fail |
| Q-5 | TC-284 puts 10,000 KB items and 5 GB of files on staging (R2 free tier 10 GB; the database free tier also has a size limit), then removes them. Do you approve this bulk test data on staging? | **Yes,** with QA removing the data after the test and noting it in `staging-status.md`. If you say no, the 10,000 items are tested only on a local database and the 5 GB is not tested |
| Q-6 | NFR-020 says "errors … are visible to the owner in the notification centre or activity log". Which errors? Every server error, or only errors that affect your own request or a background job? | **Only errors that affect your request or a background job** (AI provider errors, failed deliveries, failed scheduled runs). Internal server errors go to the logs (and to error monitoring in phase 09), not to your notification centre |

## 8. Decision (owner)

Merging this CR PR = approval of TC-274..TC-289 and of the proposed answers in §7 that you did not change. Gate file(s)
`revision:` bumped: `03-analysis` 8 → 9.
