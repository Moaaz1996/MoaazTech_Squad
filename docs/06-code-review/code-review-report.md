# Code Review Report — MoaazTech Squad

| Reviewed commit | Date | Reviewer | Scope |
|---|---|---|---|
| `73e2e8034fc3841205b53ce3a1ad31cd3a79fb30` (main after CR-005) | 2026-11-27 | code-reviewer | whole codebase (`src/`, `tests/`, `supabase/migrations/`, CI) plus the CR-005 §6.1 fixes made in this PR |
| `f0b27cf` plus the fixes of this review (Wave C: accounts, teams, admin portal, workspace); see §7 | 2026-12-26 | code-reviewer | Wave C code of CR-020 to CR-028 |

> **Plain language:** the code is in good shape. The review found **1 High** problem: a meeting could get stuck on
> "summarising" for ever if something other than the AI service failed (for example a short storage outage, or the
> server stopping the job at its time limit). That is **fixed** in this PR, with tests. Three Medium problems were fixed
> too: a wrong failure reason for meetings, the usage page's per-day figures, and (your decision of 2026-11-27) US-dollar
> budgets now count the cost OpenRouter reports when no price table is filled in. The fourth Medium item (a job still
> running during "Delete everything") follows the plan you accepted: phase 07 review, fixed by phase 08. The other
> findings are small and are logged as technical debt with a target phase. The five fixes you approved in CR-005 §6.1 are all done (one,
> the typescript-eslint upgrade TD-005, has to wait until the package is two weeks old, so it moves to phase 07).

## 1. Summary
| Severity | Found | Fixed | Accepted risk | Open (tech debt with target) |
|---|---|---|---|---|
| Critical | 0 | 0 | 0 | 0 |
| High | 1 | 1 | 0 | 0 |
| Medium | 4 | 3 | 0 | 1 (TD-050, plan accepted by the owner 2026-11-27) |
| Low | 11 | 4 | 1 (DEF-016, owner sign-off 2026-11-27) | 6 (TD-051..TD-056) |

Verdict: **Ready** (no Critical or High finding remains open).

How the review was done: the `code-review` skill at level `high` on the phase branch, plus a manual pass through the
checklist below. Scripts compared every `openapi.yaml` operation with its route file (existence, success status codes,
`x-rate-limit` against `RATE_LIMITS`), every 2xx response schema with the integration tests that validate responses
(`contractErrors`), and the numeric business rules with the constants and checks in code.

## 2. Conformance
| Check | Result | Notes |
|---|---|---|
| Every RULE enforced in code | Pass | Sampled every rule with a numeric limit, in code (not only tests): RULE-003 (4 agents, `MAX_AGENTS_WITHOUT_CONFIRMATION`, confirm token), RULE-004 (one review round), RULE-008 (80-char title), RULE-009 (20,000 chars), RULE-011 (25 MB checked on the real bytes, 10 files server-side `TOO_MANY_FILES`), RULE-015 (5 lookups, 20 s), RULE-018 (30–730 days), RULE-024 (7 days, job + read guard), RULE-026 (20 active tasks: count check plus a deferred trigger for races; days 29–31 refused), RULE-028 (1 + 3 attempts, 10 minutes apart; >24 h late = missed), RULE-030/031 (future time, notices 15 min/1 h/1 day, snooze 10 min/1 h/tomorrow 09:00, one re-send after 1 h), RULE-034/071 (3 h, 300 MB, re-checked on split), RULE-036 (30 days), RULE-042 (link code 10 min, single use, atomic), RULE-044 (retries at 1, 4, 9 min = within 15 min), RULE-052, RULE-054 (80 %/100 % once per month, integer comparison), RULE-062 (re-auth + phrase, one transaction), RULE-064 (30 days), RULE-065 (60 min idle), RULE-066 (5 in 15 min → 15 min lock), RULE-072 (365 / 90 days). RULE-054 in USD also counts the cost OpenRouter reports when the owner has no price (DEF-006, fixed) |
| Every EC handled | Pass | EC-040 (idle finish), EC-041, EC-045 (first decision wins, `status = 'pending'` guard in one UPDATE), EC-049 (hard stop), EC-061 (named limit) checked in code; DST handling in `lib/time/local.ts` (gap moves forward, overlap uses the first occurrence) |
| API matches openapi.yaml | Pass | 108 operations: every route exists in the contract and vice versa; success codes match; rate limits match `x-rate-limit`; problem codes are checked by the contract test. All 2xx response schemas are now validated by at least one integration test (Session and MeetingChunk added, DEF-014). openapi.yaml extended in this PR per CR-005 §6.1 (see §5) |
| Follows ADRs / structure | Pass | Module boundaries enforced by `eslint-plugin-boundaries`; only `modules/ai`, `src/channels` and `lib/crypto` import `@/lib/crypto/secrets` (lint rule, TD-012). Job runner per ADR-007 (SKIP LOCKED claim, lock tokens, dead letter); chat turns serialised by a thread row lock (`FOR UPDATE`) and claimed one at a time; logging carries ids and codes only (no content), with a redaction list |
| Every US has tests | Pass | Matrix §2: every v1 US has ≥ 1 TC; TC-192..TC-199 now each have an automated test carrying the ID (CR-005 §6.1 point 4) |
| Coverage ≥ target | Pass | 93.75 % statements, 82.00 % branches, 95.37 % functions, 96.38 % lines (thresholds 80 / 75 / 80 / 80; 85 for `src/modules/**`) |
| Lint / type-check clean | Pass | `npm run lint` (ESLint 0 warnings, Prettier, i18n key parity, Redocly), `npm run typecheck` |
| Tests skipped | None | No `.skip`, `.only`, `.todo`, `test.fixme` in `tests/` or `src/` |
| Accessibility & i18n | Pass | axe checks (`expectNoSeriousA11yViolations`) on every e2e screen, Arabic RTL screens (`06-agents-ar`, `03-settings`), `lint:i18n` key parity, Western digits (RULE-057) |

## 3. Findings
| ID | Severity | Category | Location | Description | Evidence | Fix | Status |
|---|---|---|---|---|---|---|---|
| DEF-001 | Medium | Correctness | `src/modules/meetings/service.ts` (`summarise`, no-words branch) | When no chunk was transcribed at all (e.g. the speech service stayed busy or the key was rejected), the meeting was failed as `SPEECH_NOT_RECOGNISED`, which the new `failureCode` would show as "no speech found" | Chunk `error_code = 'AI_BUSY'` → meeting `failure_code = 'SPEECH_NOT_RECOGNISED'` | Use the failed chunks' own code when none was transcribed; keep `SPEECH_NOT_RECOGNISED` for transcribed chunks without words | Fixed in 6a2920a (test "US-035 busy speech service …") |
| DEF-002 | High | Correctness / concurrency | `src/modules/meetings/service.ts` `finalize`, `src/modules/meetings/repo.ts` `transitionMeeting` | `finalize` moves the meeting to `summarising` first. Any error other than an AI `RetryLater` (object storage, database, a parse bug), or the function being stopped at its time limit, left it `summarising`; every retry then found it not `transcribing` and returned as "succeeded". The meeting never became ready or failed, no alert was sent | Code path: only the `RetryLater` branch reset the status; the transition accepts only `transcribing` | Any error while `summarising` puts the meeting back to `transcribing` for the retry; the last attempt fails it with `INTERNAL_ERROR` and the "summary could not be written" alert. A meeting untouched in `summarising` for longer than a job lock (6 min) is taken over by the re-claimed job | Fixed in 6a2920a and cc68630 (tests "DEF-002 …" ×2) |
| DEF-003 | Medium | Performance / correctness | `src/modules/usage/repo.ts` `usageTimes`, `src/modules/usage/dashboard.ts` | The per-day breakdown loaded every `ai_usage` row of the month into memory on each call (now also on API-024). A row metered before a time-zone change could be listed under a date outside the requested month | Unbounded `select … order by created_at`; local date computed with the current zone | Group by local date in SQL (≤ 31 rows); a date outside the month counts on the month's nearest day | Fixed in a5d9c63 (test "DEF-003 …") |
| DEF-004 | Low | Correctness | `src/modules/meetings/service.ts` | A provider/gateway code longer than 64 characters would break `meeting.failure_code`'s check constraint on the failure path | `char_length(failure_code) <= 64` | Cut codes to 64 characters (`failureCodeOf`) | Fixed in 6a2920a |
| DEF-005 | Low | Tests / traceability | `tests/integration/telegram.test.ts`, `usage.test.ts`, `reports.test.ts`, `agents.test.ts`, `knowledge.test.ts`, `src/lib/tracking-request.test.ts` | TC-192..TC-199 had no test carrying their IDs; TC-194 (expert tracking on Telegram with expert access off) and the token-budget half of TC-195 had no dedicated test; TC-193's five-named-agents case was not exercised | `grep TC-19[2-9]` found nothing | Added "US-043 TC-193 …", "US-043 TC-194 …", "TC-195 RULE-054 a token budget does not count speech …"; renamed the existing tests to carry their IDs (no assertion removed) | Fixed in f38a207 |
| DEF-006 | Medium | Requirements (RULE-054) | `src/modules/ai/gateway.ts` `meter` | The cost OpenRouter reports is not used (API-025 says defaults come "from the owner or a provider that reports cost"). Without a price table every call costs 0, so a USD budget never alerts | `cost = price ? … : 0` | The OpenRouter adapter passes `usage.cost` (USD, final stream chunk) as provider metadata; the gateway stores it when no owner price exists. Order: owner price (connection-specific, then any connection) → provider-reported cost → 0 (DEV-97; ADR-010 amendment in the next CR) | Fixed in d391912 (owner decision 2026-11-27; tests "DEF-006 …" in `usage.test.ts` and `provider-streams.test.ts`); TD-049 closed |
| DEF-007 | Medium | Concurrency | `src/modules/privacy/data-rights.ts` `deleteEverything` / `finishDeletion` | Jobs already running when "Delete everything" commits (a chat turn, a meeting summary, an export) are not stopped; they can write a row or a stored file after the purge and the storage sweep | New claims are blocked by `account.status = 'deleting'`, running ones are not | Long jobs re-check the account status before writing; the deletion job waits for running jobs | Tech debt TD-050: phase 07 review, fixed by phase 08 at the latest (**plan accepted by the owner 2026-11-27**) |
| DEF-008 | Low | Correctness | `src/modules/meetings/service.ts` `split` | If `meeting.split` dies after all attempts, the meeting stays `transcribing` (the generic dead-job alert is sent) | No failure transition on the dead path | Fail the meeting with a reason when the split job dies | Tech debt TD-051 (phase 08) |
| DEF-009 | Low | Robustness | `src/app/api/v1/channels/telegram/webhook/route.ts` | The whole body is read before the 256 KB check (bounded by the platform's request limit) | `await request.text()` then `length <= MAX_BYTES` | Read with a size cap | Tech debt TD-052 (phase 07) |
| DEF-010 | Low | Maintainability | `src/components/chat-types.ts:78-79`, `src/components/file-upload.ts:12-13` | Browser copies of server limits (20,000 chars, 4 agents, 10 files, 25 MB) can drift from `modules/chat/schemas.ts` / `modules/documents` | Duplicated constants | One shared constants file the browser may import | Tech debt TD-053 |
| DEF-011 | Low | Maintainability | `src/jobs/repo.ts` `sweepChatQueues`, `src/modules/chat/repo.ts` `closeStaleTurns` | Stale checks use the database clock while the rest of the runner uses the injected clock | `now()` in SQL vs `clock.now()` | Align when a test needs it (one clock in production) | Tech debt TD-054 |
| DEF-012 | Low | UX | `src/components/meeting-screens.tsx` | The meeting page shows "failed" without the new reason; the alert for "no chunk transcribed" still says "no speech" | `t('failed')` only | Show `failureCode` on the meeting page | Tech debt TD-055 (phase 08) |
| DEF-013 | Low | Tests (flaky) | `tests/e2e/03-settings.spec.ts` | "Asia/Dubai shows one hour later" compared two clock readings as text, so it failed when they fell in different minutes | `toHaveText(before)` after the restore | Compare wall-clock minutes: Dubai 60–63 min after the first Riyadh reading, restored Riyadh 0–3 min | Fixed in 0d45b2d (CR-005 §6.1 point 5) |
| DEF-014 | Low | Tests (contract) | `tests/integration/auth.test.ts`, `meetings.test.ts` | The `Session` (API-003) and `MeetingChunk` (API-085) responses were the only 2xx schemas no test validated against openapi.yaml | Script over all 2xx `$ref`s vs `contractErrors` calls | Validate both (they conform) | Fixed in 1227663 |
| DEF-015 | Low | Transactions | `src/modules/kb/service.ts` `decide` (instruction change) | Accepting an instruction change marks the proposal accepted, then appends the version; a failure reverts it, but a process stopped in between leaves it accepted without the version | Two statements, compensating update | One transaction across both modules | Tech debt TD-056 (phase 08) |
| DEF-016 | Low | Tests | `tests/e2e/11-coordinator.spec.ts:171,224`, `12-voice-mobile.spec.ts:18` | `waitForTimeout` is used, but only to let the fake microphone record some audio (not to wait for the app) | Fixed sleeps of 1–2 s before "stop" | None needed | **Accepted risk, owner sign-off 2026-11-27** (intentional recording time) |

Other things checked and found correct: the job runner claim (`FOR UPDATE SKIP LOCKED`, fresh lock token per claim,
expired locks re-claimed, out-of-attempts → dead and alerted); turn hand-over (`resumeTurnId`, replies already written are
reused, the thread lock serialises claims); first-decision-wins (`update … where status = 'pending' and expires_at > now`
with no read-then-write gap); "Delete everything" (purge, re-seed, receipt and job in one transaction, re-authentication
required, storage swept by a retried job); money and tokens (integer micro-USD, `Math.round` once per call, integer
threshold comparison); pagination and limits on every list endpoint; secrets only in `ai` / `channels`; webhooks and
internal calls verified in constant time with a timestamp window.

## 4. Tech debt logged
| TD | From | Target |
|---|---|---|
| TD-049 | DEF-006 OpenRouter reported cost | **Closed in phase 06** (fixed in d391912) |
| TD-050 | DEF-007 jobs running during "Delete everything" | Phase 07 review, fixed by phase 08 (owner accepted 2026-11-27) |
| TD-051 | DEF-008 dead split job | Phase 08 |
| TD-052 | DEF-009 webhook body size | Phase 07 |
| TD-053 | DEF-010 duplicated limits | When the screens next change |
| TD-054 | DEF-011 two clocks | When a test needs it |
| TD-055 | DEF-012 failure reason on the meeting page | Phase 08 |
| TD-056 | DEF-015 instruction-change acceptance atomicity | Phase 08 |
| TD-005 | Phase 06 item (typescript-eslint ≥ 8.73.0) | **Re-targeted to phase 07**: 8.73.0 was published 2026-11-16T17:07Z and is two weeks old only from 2026-11-30T17:07Z; checked on 2026-11-27 (`date -u`, `npm view typescript-eslint time`) |

TD-005 was the only item targeted to phase 06. All TD rows are in `docs/05-development/progress.md` §5.

## 5. Owner-approved fixes (CR-005 §6.1, 2026-11-27)
| # | Fix | Status | Where |
|---|---|---|---|
| 1 | API-024 returns the per-model, per-day and audio figures the Usage page shows | Done (dccff70, a5d9c63) | `UsageSummary` gains `audioSeconds`, `perModel[]`, `perDay[]`; `openapi.yaml`, `api-documentation.md` §3.6; TC-155 and TD-033 integration tests validate the contract |
| 2 | Meeting API returns the failure reason (DEV-58) | Done (e01bc6c, 6a2920a) | `Meeting.failureCode` (null unless `failed`); `openapi.yaml`, `api-documentation.md`, `data-model.md`; US-035/036/038 tests assert each reason |
| 3 | TC-194 test; every TC-192..TC-199 carries its ID | Done (f38a207) | DEF-005; traceability matrix §7 |
| 4 | Robust `03-settings` e2e time-zone test | Done (0d45b2d) | DEF-013 |
| 5 | TD items targeted to phase 06 | Done | TD-005 re-targeted to phase 07 with the date reason (no other phase 06 items) |

**Note for the owner (gate 04 revision):** points 1 and 2 extend the approved API contract (`docs/04-design/openapi.yaml`,
version kept at 0.2.0, additive members only) as you approved in CR-005 §6.1. The gate-check workflow lets a
`phase/06-*` branch change only its own gate file, so `gates/04-design.approved` is **not** edited here. The revision
bump from 3 to 4 is done in the separate change request **CR-006**. The workflow did not block the `openapi.yaml` change itself.

## 6. Validation (this branch, 2026-11-27)
| Command | Result |
|---|---|
| `npm run lint` | Pass (ESLint 0 warnings, Prettier, i18n parity, Redocly valid) |
| `npm run typecheck` | Pass |
| `npm test` (with coverage) | 74 files, **808 / 808 tests passed** (799 before this phase + 9 new); coverage statements 93.75 %, branches 82.00 %, functions 95.37 %, lines 96.38 % (thresholds 80 / 75 / 80 / 80, modules 85) |
| `npm run build` | Pass |
| `npm run test:e2e` run 1 | 102 passed (4.5 min) |
| `npm run test:e2e` run 2 | 102 passed (4.0 min) |
| `npm run test:e2e` after the DEF-006 fix | 102 passed (4.5 min) |

## 7. Wave C: accounts, teams, admin portal and workspace (2026-12-26)

> **Plain language:** the new parts are in good shape and I found no serious problem in the code. Two small features that you approved
> on 2026-12-18 are **not built yet**, and no document said so. They are listed below, and you decide when they are built.

### 7.1 Summary

| Severity | Found | Fixed | Open |
|---|---|---|---|
| Critical, High | 0 | 0 | 0 |
| Medium | 1 | 1 (DEF-043, built on the owner's yes of 2026-12-26) | 0 |
| Low | 2 | 1 (SEC-097, security review §15) | 1 (DEF-044, for later, owner 2026-12-26) |

Verdict: **Ready**, with the missing feature DEF-044 as an open point. This section does not change gate 06.

**How:** by reading the server code of the parts named in the security review §15.1, the migrations and the pages of the portal, and by
comparing every operation of `openapi.yaml` with the routes in the code.

### 7.2 Conformance

| Check | Result | Notes |
|---|---|---|
| API matches `openapi.yaml` | Pass with notes | Every route in the code is in the contract. Seven operations of the contract have no route: API-219, API-220 (DEF-043, built since), API-160 (DEF-044), API-228 and API-229 (online payment, decided to be last), API-159 (an individual account becomes an organization; replaced by CR-021 and CR-026) and API-186 (alert on error peaks, "later, Could"). The two `mfa/enroll` paths are the first set-up of the app, replaced by `mfa/enable` (CR-017) |
| Rules in one place | Pass | Limits, places, prices, plan rights and the list of agents are decided by database functions that all channels use |
| Isolation of accounts | Pass | `tenancy-c1.test.ts`, `tenancy-c1-routes.test.ts`; see the security review §15 |
| Tests skipped | None | |

### 7.3 Findings

| ID | Severity | Category | Location | Description | Proposed fix | Status |
|---|---|---|---|---|---|---|
| DEF-043 | Medium | Conformance | API-219, API-220; `modules/auth` | RULE-136, FR-150 and US-133 give backup codes to **every** user of the authenticator app. They are built for staff only. A customer who loses the phone can still sign in with the e-mailed code and switch the app off, but cannot reset a forgotten password without the app | Build the codes for customers as for staff (one table, two routes, one page part) | **Fixed** 2026-12-26 (progress.md §3bq, DEV-268) |
| DEF-044 | Low | Conformance | API-160 | US-110 (FR-126, RULE-112): a switch that lets the members of a team use their own AI key. Today a team uses the AI connection of the team only | Build it, or drop it by a change request if teams do not need it | Open, accepted for later by the owner (2026-12-26) |
| DEF-045 | Medium | Correctness | "Delete everything" (API-104) | In a team, deleting the AI connections failed as a whole when another member had linked Telegram: that member's key was still in use. Found 2026-12-30 while building CR-035. **Fixed** (`app.linked_secrets()`, migration 20270122000000; progress §3bv) |
| DEF-046 | Medium | Correctness | Data-transfer notice (RULE-012, US-005) | A new version of the notice could not be accepted for a provider that was connected already: sending a message was refused, and the link led only to the guide. Found by the owner on staging 2026-12-31. **Fixed**: asked when a message is sent, and shown at the connection in the settings (progress §3by) |
| DEF-047 | High | Correctness | Tools with a Groq connection (US-013, US-150) | After a tool call (calendar, web search, knowledge) the model's thinking went back to Groq under a name Groq does not know, so the next step was refused and the person saw "No answer" (AI_BUSY). Found by the owner on staging 2026-12-31. **Fixed** for Groq; the reason of a failed attempt is now logged by code (progress §3by) |
| DEF-048 | High | Correctness | Check of new knowledge against known knowledge (RULE-020, RULE-078) | The light model got room for 5 tokens. A model that thinks first (Groq `gpt-oss-20b`, the light model on staging) used them for thinking and answered nothing, and nothing was read as "different": all 147 calls on staging used exactly 5 tokens, so a contradiction in other words was never reported. Equal texts and changed numbers were still found, by code. Found in the review of 2026-12-31. **Fixed**: 1,024 tokens for short answers everywhere, and an answer without one of the three words is "not judged" (progress §3by) |
| DEF-049 | Medium | Correctness | Connected calendars (US-149) | At most 200 events are read at once, but nobody was told when a calendar had more: a busy time could be offered as free. Found in the review of 2026-12-31. **Fixed**: no free times then, and the agent asks for fewer days (progress §3by) |
| DEF-050 | Low | Usability | Unknown address (US-050, NFR-009) | An address without a page showed the bare "404" of the framework, without language, direction or a way back. Found in the full test of 2026-12-31 on staging. **Fixed**: our own page in English and Arabic (progress §3by) |
| DEF-051 | Low | Usability | Pages before sign-in on a 360 px phone (NFR-009) | Sign-in, sign-up and forgot password could be moved 10 px sideways, the legal pages 2 px: the language switch was too wide. Found in the full test of 2026-12-31 on staging. **Fixed** (progress §3by) |
| DEF-052 | High | Correctness | Connected calendars and mail (US-150, US-151) | With two calendars a new event went to the one connected first, and the agent could not tell Outlook from Google. Found by the owner on staging, 2026-12-31. **Fixed** (progress §3by) |
| DEF-053 | Low | Operability | Connected apps (US-150, RULE-125) | A change refused by the calendar left no reason in the Logs page. **Fixed** (progress §3by) |
| DEF-054 | Medium | Usability | Answers in the chat (US-050) | Bold words, lists and tables were shown as raw signs. Found by the owner on staging, 2026-12-31. **Fixed** (progress §3by) |
| DEF-055 | High | Correctness | Connected apps, Google (US-150, ADR-049) | Google asks the person itself before a cancellation or a guest from outside; our call could not show that, so Google refused. Found by the owner on staging, 2026-12-31. **Fixed** (progress §3by) |
| DEF-056 | High | Correctness | Meetings (US-036, US-173) | The transcript of a real meeting missed large parts: 195 characters for 2:19 minutes. The speech service leaves out quiet voices, overlapping speech and silence, and nobody noticed. Found by the owner on staging, 2026-12-31. **Fixed** as far as our side can: a second look at stretches without text, quiet voices louder (progress §3bz); to be proved with a real meeting |
| DEF-057 | Medium | Correctness | Minutes of a meeting (US-037, RULE-035) | The minutes named three participants who did not exist, and the summary guessed from a transcript with gaps. Found by the owner on staging, 2026-12-31. **Fixed**: the participants are filled in by the person, nothing is guessed (progress §3bz) |
| DEF-058 | High | Correctness | Recording a meeting (US-035, EC-040) | A part of 5 minutes was sent once. A short break of the connection at that moment lost it for good, and a break at the end left the page at "Finishing". Found in the review of 2027-01-01. **Fixed**: sent again up to 4 times within about 100 seconds (progress §3cb) |
| DEF-059 | Medium | Privacy | Deleting a meeting or its recording (RULE-036, RULE-064, RULE-181) | A file that was uploaded but never reported to the server (the page was closed in between) had no entry, so it stayed in the storage after "Delete for good", after 30 days in the Trash and after the 30 days of a recording. A file that the storage could not delete at night was forgotten too. Found in the review of 2027-01-01. **Fixed**: the whole folder of the meeting goes, files before the entry (progress §3cb) |
| DEF-060 | Medium | Privacy | Recording a meeting (US-035, US-173) | Opening another page of the app during a recording left it running without any control on the screen, and two fast clicks on "Record" started two recordings. Found in the review of 2027-01-01. **Fixed**: leaving the page ends and saves the recording; one click counts (progress §3cb) |
| DEF-063 | Medium | Language | Profile menu (US-050) | The language chosen in the profile menu was not saved, so the next sign-in opened in the older one. Found by the owner on staging, 2027-01-02. **Fixed**: the choice is saved (progress §3ci) |

Also corrected: a comment at the wrong function in `src/modules/staff/service.ts`.

### 7.4 Validation (2026-12-26)

| Command | Result |
|---|---|
| Unit and integration tests | 2,008 of 2,008 passed |
| Browser tests on `f0b27cf` (chat, knowledge, notifications, coordinator, undo, notification number, members, portal) | 78 of 78 passed |
| ESLint, Prettier, types, languages (3,020 keys), OpenAPI | Clean |
| `npm audit` | 0 vulnerabilities |
