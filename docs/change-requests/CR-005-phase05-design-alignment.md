# Change Request CR-005 — Align design and requirements with phase 05 as built

| Field | Value |
|---|---|
| Raised by | developer (deviations DEV-01..DEV-96 in `docs/05-development/progress.md` §4); written up by solution-architect; decisions by the owner |
| Raised in phase | 05 (end of phase; condition in `gates/05-development.approved`) |
| Date | 2026-11-27 |
| Affects approved phase(s) | 03, 04 |
| Priority | High (phase 06 code review starts only after this CR is merged) |
| Status | Proposed (every change below was approved by the owner during phase 05; takes effect when this PR is merged) |

> **Plain language:** while the app was built (phase 05), some details turned out differently from the design written in
> phase 04, and you made a few decisions along the way (for example: when you delete one of your own agents, its private
> knowledge goes to the Trash or to another agent; agents review each other once in a discussion; tasks have an owner such as
> "Sara"; after "Delete everything" you stay signed in to a fresh account). This change request updates the design and
> requirement documents so they describe the app exactly as it was built and approved. **It changes no behaviour.** The code
> reviewers in phase 06 compare the code with these documents, so they must be accurate first.

## 1. What is wrong or missing
The approved phase 03 and phase 04 documents describe the design before it was built. Phase 05 recorded 96 deviations
(DEV-01..DEV-96). The owner decided on 2026-11-22 to collect all of them in one change request at the end of phase 05,
instead of one per slice. Until now:
- `openapi.yaml` lacked members, request bodies and response codes the API really has (for example the delete-agent body
  `kbItems`, `KB_TRANSFER_TARGET_INVALID`, `Task.assignee`, per-minute speech prices, the `agent_deleted` event and the signed
  API-109 body); a test-only list (`PENDING_CR_005`) kept the contract tests honest in the meantime.
- `data-model.md` did not show the columns and tables added by the eleven phase 05 migrations after the initial schema.
- `architecture.md`, `api-sequence-diagrams.md`, `project-structure.md` and several ADRs described ffmpeg, grammY, a chain of
  jobs per chat step, agent `propose_*` tools and other details that were built differently.
- A few business rules and requirements did not yet state decisions the owner made during phase 05.

## 2. Why it matters (evidence)
- `docs/05-development/progress.md` §4 (DEV list), §3a–§3j (what each slice built), §5 (owner decisions) and §5a (OQ-1..OQ-14
  answers).
- The migrations `supabase/migrations/20261121000000` … `20261130000000`: the data model was compared column by column with a
  database built from them (every table and column now in the ERD; only the audit columns `created_at` / `updated_at` are left
  out of the diagrams, as stated there).
- `gates/05-development.approved`: "CR-005 … must be merged before phase 06 starts".

## 3. Proposed change

### 3.1 Owner decisions made during phase 05 (documented by this CR)
| Date | Decision | DEV | Documents |
|---|---|---|---|
| 2026-11-21 | Technical debt TD-001..TD-008 accepted with targets | — | progress.md only |
| 2026-11-22 | Design deviations are collected into **one** end-of-phase change request (this CR) | all | — |
| 2026-11-22 | OQ-2: minimum owner password **8 characters** | — | BRD RULE-065, PRD FR-063, ADR-004 |
| 2026-11-22 | OQ-4: built-in agents' names, aliases and instructions accepted as they are | DEV-19, DEV-21 | data-model §8 |
| 2026-11-22 | OQ-5: deleting a custom agent asks: **Trash** (default) or **transfer to another agent**; restored items come back shared | DEV-20, DEV-23 | RULE-067, FR-003, US-009, UC-003, TC-192, API-030, API-107 |
| 2026-11-22 | OQ-6: Discuss mode uses **one review round** | DEV-27 | RULE-004, FR-012, US-017, UC-005, TC-051, sequence diagram |
| 2026-11-22 | OQ-7: live text through Realtime with the `msq_realtime` token and a polling fallback | DEV-25, DEV-26 | ADR-017, API-044 |
| 2026-11-23 | OQ-8: an accepted instruction correction is **added to the end** as a new version | DEV-40 | RULE-048, US-048, TC-154, API-058 |
| 2026-11-23 | DEV-59 option (b): tasks get an **owner (assignee)**, filled from meeting minutes | DEV-59, DEV-88 | RULE-035, RULE-037, FR-034, FR-037, US-034, US-037, TC-122, TC-198, Task schema |
| 2026-11-23 | DEV-60: reminders from chat always use the confirmation card; no AI tool creates them | DEV-60 | ADR-010, architecture §8.1, API-069 |
| 2026-11-23 | DEV-55: `mediabunny` replaces ffmpeg for splitting meeting audio | DEV-55 | ADR-008 (amendment) |
| 2026-11-26 | OQ-11: (a) only out-of-date KB items → no report; (b) on-demand with nothing → one-line report; (c) report e-mail = title and link; (d) "@Legal track …" without a time proposes 08:00; and DEV-77 permanent delete of tracking tasks | DEV-66, 67, 68, 75, 77 | RULE-023, FR-025, FR-028, US-026, US-028, TC-196, TC-197, TC-199, ADR-011, API-062, API-064, API-066 |
| 2026-11-27 | OQ-13: (a) more than 4 agents or `@team` on Telegram → web app; (b) clear reminder time saved at once on Telegram, ambiguous ones as buttons; (c) expert tracking from Telegram needs expert access; DEV-78 own Bot API client instead of grammY | DEV-78, 81, 82, 85 | RULE-003, RULE-032, RULE-043, US-043, TC-193, TC-194, ADR-012 (amendment), API-100 |
| 2026-11-27 | OQ-12: privacy policy draft reviewed in phase 08 | — | ADR-012 amendment |
| 2026-11-27 | OQ-14: (a) after "Delete everything" the owner stays signed in to a fresh account; (b) days used = days with an owner message, weeks from Sunday; (c) speech counts in a USD budget, not a token budget | DEV-89, 90, 92 | RULE-062, RULE-054, FR-052, FR-056, FR-065, US-006, US-049, US-056, TC-155, TC-172, TC-195, API-024, API-104 |

All other deviations were approved by the owner by merging the slice PR that contained them (PRs #9, #11–#19), under the
2026-11-22 decision to collect them here.

### 3.2 Deviation map (DEV-xx → documents changed)
Abbreviations: **OA** `docs/04-design/openapi.yaml`, **AD** `api-documentation.md`, **DM** `data-model.md`, **AR**
`architecture.md`, **SQ** `api-sequence-diagrams.md`, **PS** `project-structure.md`; BRD / PRD / UC / US / TC are the phase 03
documents in `docs/03-analysis/`.

| DEV | Document(s) and section(s) | Summary |
|---|---|---|
| DEV-01 | — (no change needed) | npm instead of pnpm: already applied by CR-004 |
| DEV-02 | PS §5, §6, AR §4, §6.3 | PGlite for database tests (CR-004) plus the `supabase` CI job that covers pg_cron, pg_net, Vault, Realtime and Auth |
| DEV-03 | DM §2, §2.5, ADR-003, SQ document upload | pgvector not installed; semantic search stays off |
| DEV-04 | DM §2.5 | pg_cron, Realtime policy and KB write protection added by slice migrations (list of all 12 migrations) |
| DEV-05 | DM §2 | ERD detail: applied by CR-004; re-verified column by column |
| DEV-06 | DM §2.3, ADR-007 | Jobs live in `ops.job` |
| DEV-07 | PS §3 | TypeScript 6 and ESLint 9 |
| DEV-08 | PS §1 | `src/proxy.ts` (Next.js 16) instead of middleware.ts |
| DEV-09 | PS §6 | Coverage measured on server code; pages covered by Playwright |
| DEV-10 | OA cookieAuth, AD §1, AR §8.1, DM §2.4, ADR-004 | Session cookie holds an opaque token for a server-side session |
| DEV-11 | OA API-015, API-017, AD §2, API-015, API-017 | Key test: 429 AI_RATE_LIMITED and 503 SERVICE_UNAVAILABLE |
| DEV-12 | OA API-017, AD API-017 | OpenRouter callback errors as an HTML page for browsers |
| DEV-13 | OA API-018, AD API-018 | Role change swaps primary and backup |
| DEV-14 | DM §2.4, §2.5, AR §3.1, ADR-004 | New ops tables for sign-in (challenge, lockout, re-auth grant) and session columns |
| DEV-15 | PS §5, §6, AR §6.3 | Supabase CLI CI job (closed in slice 5) |
| DEV-16 | OA API-021, AD §2, API-021 | Model list: AI_OUT_OF_CREDIT, AI_RATE_LIMITED, SERVICE_UNAVAILABLE |
| DEV-17 | DM §2.4, OA API-021, AR §3.1, §8.7, ADR-010 | Model-list cache table `ops.model_list_cache` |
| DEV-18 | OA Problem.agents | AGENT_NAME_TAKEN names the agents using the name |
| DEV-19 | DM §8, AR §3.1 | Safety baseline computed in code, no stored keys |
| DEV-20 | OA API-030, API-107, AD API-030, API-107, DM §2.5, §3, BRD RULE-067, PRD FR-003, UC-003, US-009, TC-192 | Deleting a custom agent: private KB items to Trash or another agent; restored item comes back shared (OQ-5) |
| DEV-21 | DM §8, PS §1 | Built-ins created with the owner by `owner:create`, not seed.sql |
| DEV-22 | OA CreateAgentRequest, CreateInstructionVersionRequest, AD §2 | Over 8,000 characters → 422 INSTRUCTIONS_TOO_LONG (not a schema 400) |
| DEV-23 | OA API-030, DeleteAgentRequest, ActivityLogEntry, AD §2, API-030, DM §2.3, §2.5 | API-030 body `kbItems`, KB_TRANSFER_TARGET_INVALID, activity event agent_deleted |
| DEV-24 | OA API-041, AD API-041, AR §6, SQ chat, ADR-007 | Turn execution as a job started with after() (superseded in slice 5 by DEV-46) |
| DEV-25 | AD §1, AR §6.2, ADR-017 | Live text: Realtime with polling safety net |
| DEV-26 | OA API-044, AD §1, API-044, AR §6.2, DM §2.5, ADR-017 | Realtime token with role `msq_realtime` (no table grants) |
| DEV-27 | OA API-041, SQ discuss, ADR-010, BRD RULE-004, PRD FR-012, UC-005, US-017, TC-051 | Discuss: one review round (OQ-6) |
| DEV-28 | OA Message.systemCode, API-041, AR §8.2, SQ provider failure | Failed replies stored on the agent's own message with systemCode |
| DEV-29 | OA Problem (count, notices, maxLength, length), API-041 | Extra problem members; unknown picker agent → 404 |
| DEV-30 | OA API-021, ADR-010 | Default model = first model the connection lists |
| DEV-31 | DM §4, ADR-003 | Mention suggestions ranked in the app, not by a trigram index |
| DEV-32 | OA API-106, API-107 | Threads restored with API-039, listed by API-106 |
| DEV-33 | AD §2, ADR-010 | Image capability decided from provider and model id |
| DEV-34 | OA API-052, AD API-052 | `discard` answers 204 |
| DEV-35 | DM §3, §2.5, OA API-052, ADR-003 | RULE-016 enforced by an owner-action trigger |
| DEV-36 | AD API-047, API-056, SQ document upload | Extraction and KB-from-document as jobs |
| DEV-37 | AR §8.1, SQ chat, ADR-010, DM §3 | Only tool is web_search; no kb_search or propose_* tools |
| DEV-38 | DM §2.1, §2.4, §2.5 | Proposal and document columns, `ops.web_search_usage` |
| DEV-39 | AD API-038 | Retention runs in the nightly job (closed in slice 5) |
| DEV-40 | OA API-058, AD §2, API-058, SQ KB proposal, BRD RULE-048, US-048, TC-154 | Instruction correction appended as a new version; INSTRUCTIONS_TOO_LONG (OQ-8) |
| DEV-41 | — (no change needed) | "Sources used" lists every item given to the agent: consistent with FR-021, no document change |
| DEV-42 | OA API-051, AD API-051 | `agentId` filter = items assigned to that agent |
| DEV-43 | OA API-106, API-107 | Trash for notes, tasks and meetings (closed in slice 6) |
| DEV-44 | DM §2.1 | `document.purpose` stored, not returned |
| DEV-45 | OA API-109, JobRunRequest, AD API-109, SQ job runner, ADR-007 | API-109 signed body `{lockToken}`, 400 |
| DEV-46 | OA API-041, AD API-041, AR §6, SQ chat, ADR-007 | Turn hand-over between invocations after ~200 s |
| DEV-47 | OA API-108, AD side effects, AR §6.1, SQ job runner, ADR-007 | Request-created jobs start with after(); tick waits ≤ 10 s per dispatch |
| DEV-48 | OA API-108, AR §6.1, ADR-007 | Recurring nightly/hourly jobs created by the tick |
| DEV-49 | OA Delivery.lastErrorCode, AD §2, DM §2.3, §3, §4, ADR-011, ADR-015 | `notification.dedupe_key`; delivery codes EMAIL_NOT_VERIFIED, CHANNEL_NOT_LINKED |
| DEV-50 | OA API-012, AD API-012 | Preferences PUT replaces the whole choice; daily report channels kept in step |
| DEV-51 | ADR-011 | E-mail = title, link and footer |
| DEV-52 | OA API-101, AD API-101, ADR-011 | `email.complained` treated as a bounce |
| DEV-53 | AR §3.1 | RetentionService in the privacy module |
| DEV-54 | AR §3.1 | `usage` module holds budget alerts early |
| DEV-55 | ADR-008, AR §1, §3.1, §12, SQ meeting, PS §1, OA API-083 | mediabunny replaces ffmpeg (owner decision 2026-11-23) |
| DEV-56 | OA API-084, AD API-084, ADR-006 | Chunks signed as application/octet-stream |
| DEV-57 | OA API-093, API-083, AD §2, SQ voice, ADR-010 | NO_SPEECH_CONNECTION covers rejected key, no credit, no speech provider; 400 for unreadable audio |
| DEV-58 | DM §2.2, AD §2, OA API-083, SQ meeting | Meeting failure reason stored (not returned) and named in an in-app alert |
| DEV-59 | BRD RULE-035, RULE-037 | Superseded by DEV-88 (owner chose option b on 2026-11-23) |
| DEV-60 | OA API-069, AR §8.1, SQ reminders, ADR-010 | Reminders from chat via the confirmation card, no AI tool (owner decision 2026-11-23) |
| DEV-61 | OA API-071, API-072, AD API-071, API-072, SQ reminders | Snooze only when delivered; snooze resets the re-send |
| DEV-62 | OA API-069, AD API-069 | Ambiguity rules for times |
| DEV-63 | AD API-085, API-086, ADR-008, SQ meeting | Meeting retries and processing steps |
| DEV-64 | DM §2.2, §2.5 | Reminder, task, meeting and chunk columns |
| DEV-65 | OA API-108, AD API-064, API-010, AR §6.1, SQ daily report, scheduled task, ADR-007 | Daily report and tracking jobs created by the tick when due |
| DEV-66 | BRD RULE-023, US-026, TC-196 | Stale KB items alone make no report (OQ-11 a) |
| DEV-67 | OA API-062, AD API-062, SQ daily report, BRD RULE-023, US-026, TC-197 | On-demand report with nothing to report → one line (OQ-11 b) |
| DEV-68 | ADR-011, SQ daily report, PRD FR-025 | Daily report e-mail is title and link (OQ-11 c) |
| DEV-69 | — (no change needed) | Disclaimers in the daily report: within RULE-058, no document change |
| DEV-70 | SQ daily report | AI failure: retries, then lists only |
| DEV-71 | OA DailyReport, API-060, API-067, DM §2.1, §2.2, §2.5 | `task_run.finished_at/report`, `daily_report.notification_id`; status from deliveries |
| DEV-72 | OA monthDay, API-064, API-065, AD §2, API-064, API-065 | Day 29–31 → 422 SCHEDULE_INVALID; unknown agent → 400 |
| DEV-73 | SQ scheduled task, ADR-009 | ≤ 3 queries, ≤ 10 items, sources and disclaimer by code |
| DEV-74 | OA TaskRun.errorCode, API-067, AD §2, SQ scheduled task | Run failure and skip codes |
| DEV-75 | OA API-064, AD API-064, AR §8.1, ADR-010, PRD FR-028, US-028, TC-199 | Tracking from chat via a deterministic parser and card; 08:00 when no time (OQ-11 d) |
| DEV-76 | AD API-010 | Time-zone change moves schedules and reminders |
| DEV-77 | OA API-066, ScheduledTask.status, AD API-066, DM §2.2 | Tracking task delete is permanent (owner accepted 2026-11-26) |
| DEV-78 | ADR-012, AR §1, §7, PS §1 | Own Bot API client instead of grammY (owner decision 2026-11-27) |
| DEV-79 | DM §2.3, §2.4, §2.5, AD API-100, ADR-012 | `channel_link.thread_id`, one active link per account, `ops.channel_inbound`, `ops.channel_action` |
| DEV-80 | OA API-100, AD API-100, AR §6, SQ Telegram linking, inbound, ADR-012, ADR-015 | Linked chats via a job; /start and strangers handled in the webhook invocation |
| DEV-81 | OA API-100, SQ Telegram inbound, ADR-012, BRD RULE-003, US-043, TC-193 | More than 4 agents on Telegram → web app (OQ-13 a) |
| DEV-82 | OA API-100, SQ Telegram inbound, ADR-012, BRD RULE-032 | Clear time saved at once on Telegram, ambiguous offered as buttons (OQ-13 b) |
| DEV-83 | ADR-012 | Telegram notifications show the in-app body |
| DEV-84 | OA API-100, ADR-012 | Decisions by number refer to the latest report; conflicts decided on the web |
| DEV-85 | OA API-100, SQ Telegram inbound, ADR-012, BRD RULE-043, US-043, TC-194 | Expert tracking from Telegram needs expert access (OQ-13 c) |
| DEV-86 | OA API-100 | Bot texts in the language of the owner's message |
| DEV-87 | — (no change needed) | "Send today's report" from Telegram adds Telegram to that report: job payload detail, no document change |
| DEV-88 | OA Task, CreateTaskRequest, UpdateTaskRequest, Agenda, API-075, API-076, API-078, API-090, AD API-075, API-076, API-078, API-090, DM §2.2, §3, §6, BRD RULE-035, RULE-037, PRD FR-034, FR-037, US-034, US-037, TC-122, TC-198, tests/support/openapi.ts | Task `assignee` (owner decision DEV-59 b, 2026-11-23) |
| DEV-89 | OA API-104, DeleteEverythingRequest, AD §2, API-104, DM §3, §5, SQ delete everything, BRD RULE-062, PRD FR-065, UC-021, US-056, TC-172 | Delete everything: rows deleted at once, fresh account, owner stays signed in (OQ-14 a) |
| DEV-90 | OA API-024, UsageSummary, PRD FR-052, UC-022, US-049, TC-155 | Days used and dashboard definitions (OQ-14 b) |
| DEV-91 | OA ModelPriceTable, API-025, AD API-025, DM §2.4, §3, tests/support/openapi.ts | Price per connection or any; `microsUsdPerAudioMinute` |
| DEV-92 | OA API-024, API-093, DM §2.3, §3, SQ budget alert, ADR-010, BRD RULE-054, PRD FR-056, US-006, TC-195 | Speech metered; counts in a USD budget only (OQ-14 c) |
| DEV-93 | DM §2.3, ADR-010 | Usage month = owner's local month |
| DEV-94 | OA API-102, API-103, AD API-102, API-103, DM §2.3, §5, ADR-006 | Export contents, presigned link until expiry, logged once |
| DEV-95 | OA ActivityLogEntry, API-105, AD API-105, tests/support/openapi.ts | `agent_deleted` event; scalar metadata only |
| DEV-96 | ADR-006, PS §1 | Storage port lists by prefix and presigns GETs; token needs list permission |

### 3.3 Documents changed
| Document | Change |
|---|---|
| `docs/04-design/openapi.yaml` | Version 0.2.0. New schemas `DeleteAgentRequest`, `JobRunRequest`; new members `Task.assignee`, `CreateTaskRequest.assignee`, `UpdateTaskRequest.assignee`, `Agenda.items[].assignee`, `ModelPriceTable.items[].microsUsdPerAudioMinute`, Problem `count`, `notices`, `maxLength`, `length`; `agent_deleted` in `ActivityLogEntry.event`; new responses (API-015/017/021 429/503, API-030 400/422, API-052 204, API-058 422, API-065 422, API-109 400); `monthDay` and instruction lengths as validated (422, not 400); descriptions with `CR-005 (DEV-xx)`. Every operation keeps `x-id`, `x-stories`, `x-requirements` and `x-rules` (`x-rules: []` added where no rule applies) |
| `docs/04-design/api-documentation.md` | Error tables (`KB_TRANSFER_TARGET_INVALID`, delivery, run and meeting codes), conventions (session, live updates), 47 endpoint sections, job names in side effects |
| `docs/04-design/data-model.md` | ERD and tables checked against all migrations; new `ops` diagram (§2.4); migration list (§2.5); constraints, indexes, retention, PII and seed data |
| `docs/04-design/architecture.md` | Job runner (§6.1, kinds and retries), turn hand-over, live replies and `msq_realtime` (§6.2), test stacks incl. Supabase CI job and e2e fake stack (§6.3), module table, CSP, secrets lint rule, mediabunny, own Telegram client |
| `docs/04-design/api-sequence-diagrams.md` | 15 of 17 diagrams updated (job kinds, hand-over, one review round, failed reply, Telegram processing, recurring jobs, uploaded meeting split, delete everything); all re-validated with the Mermaid parser |
| `docs/04-design/project-structure.md` | Layout as built, lint rules, test strategy, CI jobs, environment variables |
| `docs/04-design/adr/` | Dated "Amendment (CR-005)" sections; status stays Accepted: ADR-003, 004, 006, 007, **008** (ffmpeg → mediabunny), 009, 010, **011** (report e-mail), **012** (grammY → own client), 015, 017 |
| `docs/04-design/tech-options.md` | §0.2 note pointing to the amendments (comparison not rewritten) |
| `docs/03-analysis/*` | BRD v0.3, PRD v0.3, use cases, user stories, test cases: see §5 |
| `docs/traceability-matrix.md` | New TCs and CR column, ADR status, §7 CR-005 map and coverage re-check |
| `tests/support/openapi.ts`, `tests/contract/openapi.test.ts` | `PENDING_CR_005` removed (the contract now holds those members); the contract test now checks that they stay |
| `gates/03-analysis.approved`, `gates/04-design.approved` | `revision:` 2 → 3 |

## 4. Impact
| Area | Impact |
|---|---|
| Requirements / stories / tests | Clarifications only, all owner-approved. 12 rules and 10 FRs gain the decision text; 8 new test cases (TC-192..TC-199); 5 updated (TC-051, 122, 154, 155, 172); no ID removed or renumbered |
| Design / API / data model | Documentation now matches the code. The API contract gains only members and responses the code already has (additive, v1 rules) |
| Code already written | None changed except the test-only pending list (`tests/support/openapi.ts`) and the matching contract test. `npm run lint`, `typecheck`, `test` pass |
| Schedule / cost | None. Phase 06 can start once this is merged |

## 5. Affected IDs
- **New:** TC-192, TC-193, TC-194, TC-195, TC-196, TC-197, TC-198, TC-199.
- **Changed (text):** RULE-003, RULE-004, RULE-023, RULE-032, RULE-035, RULE-037, RULE-043, RULE-048, RULE-054, RULE-062, RULE-065,
  RULE-067; FR-003, FR-012, FR-025, FR-028, FR-034, FR-037, FR-052, FR-056, FR-063, FR-065; UC-003, UC-005, UC-021, UC-022;
  US-006, US-009, US-017, US-026, US-028, US-034, US-037, US-043, US-048, US-049, US-056; TC-051, TC-122, TC-154, TC-155, TC-172.
- **API (documented, no new ID):** API-002, API-010, 012, 015, 017, 018, 021, 024, 025, 030, 038, 041, 044, 047, 051, 052, 056, 058, 060,
  062, 064, 065, 066, 067, 069, 070, 071, 072, 075, 076, 078, 083, 084, 085, 086, 090, 093, 100, 101, 102, 103, 104, 105, 106,
  107, 108, 109.
- **ADR (amended, still Accepted):** ADR-003, ADR-004, ADR-006, ADR-007, ADR-008, ADR-009, ADR-010, ADR-011, ADR-012, ADR-015, ADR-017.
- Phase 01 idea brief: no change needed.

## 6. Decision (owner)
Merging this CR PR records the approval. Gate files bumped: `gates/03-analysis.approved` revision 2 → 3 (CR-003, CR-005) and
`gates/04-design.approved` revision 2 → 3 (CR-004, CR-005). Phase 06 starts after the merge.

### 6.1 Owner answers to the open points (2026-11-27)
| # | Point | Owner decision | When |
|---|---|---|---|
| 1 | DEV-90: API-024 returns the per-model, per-day and audio-minute usage figures the Usage page shows | **Yes**: add them to API-024 | Fix in phase 06; update openapi.yaml in the same PR |
| 2 | DEV-58: return the meeting failure reason in the Meeting API | **Yes**: add a failure-reason field | Fix in phase 06; update openapi.yaml in the same PR |
| 3 | ADR-013: the Sentry SDK is not wired yet | **Wire Sentry in phase 09**, when the owner creates the Sentry account; ADR-013 stays as decided | Phase 09 |
| 4 | TC-194 has no automated test named for it | Add it | Phase 06 |
| 5 | The minute-sensitive `03-settings` e2e test | Make it robust | Phase 06 |
