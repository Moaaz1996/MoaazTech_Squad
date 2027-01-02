# Traceability Matrix — MoaazTech Squad

Updated by every phase. Phase 03 filled BR, FR/NFR, RULE/EC, UC, US and TC. **Phase 04 filled the API and ADR columns**
(ADRs accepted by the owner on 2026-11-21; effective when the phase 04 PR is merged). Code, TC status, DEF/SEC and CR columns are filled by later phases. Generated from the phase 03 documents, so the links match
[PRD](03-analysis/PRD.md), [user stories](03-analysis/user-stories.md) and [test cases](03-analysis/test-cases.md).

**CR-016 (2026-12-14, proposed):** Wave A pre-production polish adds BR-042, RULE-085..RULE-088, EC-095..EC-109, FR-109..FR-113, NFR-023, UC-025, US-093..US-097, TC-303..TC-323 and API-116..API-119; see §16 ([CR-016](change-requests/CR-016-pre-production-polish.md)). Code, TC status and DEF/SEC columns stay open until the fix PRs.

**CR-017 (2026-12-15; every §7 question answered by the owner on 2026-12-15):** sign-in security after the CR-016 A5 security review adds RULE-089..RULE-096, EC-110..EC-152, FR-114, FR-115, FR-116, NFR-024, NFR-025, UC-026, UC-027, US-098, US-099, US-100, TC-324..TC-363 and API-120..API-128; EC-104 is superseded; RULE-088 and TC-314, TC-315, TC-316, TC-318 are superseded and API-004, API-005 deprecated; see §17 ([CR-017](change-requests/CR-017-sign-in-security.md)).

**CR-018 (2026-12-16, proposed; owner decisions of 2026-12-16 in chat):** password rules and a certain save result add RULE-097..RULE-099, EC-153..EC-169, FR-117, FR-118, NFR-026, US-101, US-102, TC-364..TC-379, API-129 and P-18; RULE-065, RULE-092, RULE-095, RULE-096, EC-120, EC-138, EC-140, FR-063, FR-115, FR-116, NFR-004, UC-001, UC-026, UC-027, US-099, US-100, TC-343, TC-357, TC-358 are updated; DEV-170 is replaced; see §18 ([CR-018](change-requests/CR-018-password-rules.md)). Built into PR #92 (slice B3b); Code and TC status stay open until then.

**CR-019 (2026-12-16, proposed; owner decisions Q-1..Q-12 and answers Q-13..Q-20 of 2026-12-16 in chat; Release: Wave C):** Wave C requirements for accounts, organizations and the admin portal add BR-043..BR-053, RULE-100..RULE-130, EC-170..EC-231, FR-119..FR-144, NFR-027..NFR-039, UC-028..UC-043, US-103..US-124, TC-380..TC-463 and P-19..P-24; owner answers Q-13..Q-20 supersede EC-182, EC-183, TC-394..TC-396, UC-041 and the meaning of FR-129, RULE-104 and US-106 (the authenticator app stays optional for everyone, Q-14); BR-030 is rewritten, BR-036, BR-037, FR-080, FR-081, FR-086, FR-087, FR-091, FR-092, FR-094, US-091 and US-092 are superseded; API and ADR links come with CR-W2; see §19 ([CR-019](change-requests/CR-019-wave-c-accounts-organizations.md)).

**CR-020 (2026-12-17, proposed; Wave C design of CR-019):** adds ADR-022..ADR-036 and API-130..API-197 and fills the API and ADR columns of FR-119..FR-144 and NFR-027..NFR-039 (the "(CR-W2)" placeholders are gone); amends ADR-004, ADR-005, ADR-007, ADR-010, ADR-012, ADR-013, ADR-016, ADR-017, ADR-018. Nothing is built; the Code column says "Wave C slices C1..C7". See §20 ([CR-020](change-requests/CR-020-wave-c-design.md)).

**CR-020 revision 3 (2026-12-18, owner decisions of that day):** adds ADR-037..ADR-041, API-198..API-213, RULE-131..RULE-133, EC-232..EC-239, FR-145..FR-147, US-125..US-129 and TC-464..TC-476; supersedes ADR-024..ADR-026; defers API-132..API-134, API-138, API-141..API-143, API-168, API-193..API-197, RULE-103, FR-120, US-104, EC-177..EC-181 and TC-389..TC-393 (§20.1).

**CR-020 revision 3b (2026-12-18, owner answers of 20:54 UTC):** adds RULE-134 (staff authenticator app, one-time set-up link), RULE-135 (add-ons that expire with the plan period), FR-148, FR-149, US-130..US-132, EC-240..EC-244, TC-477..TC-485 and API-214..API-218; changes API-117, API-180, API-181, API-198..API-201, API-203, API-208..API-210; SEC-086 resolved by owner decision (D-R2), SEC-078 D-R1 answered (§20.2).

**CR-020 slice C1 (2026-12-19, developer, in review on `phase/05-development-c1-tenancy-core`):** builds US-119 (FR-137, NFR-032, RULE-118, EC-207; server checks for EC-184, EC-185) and the groundwork of US-120 (RULE-126 columns and policies); RULE-128 rehearsed (TC-456 on PGlite and PostgreSQL 16). Code columns of FR-137 and NFR-032 updated; deviations DEV-190..DEV-194 in progress.md §4.

**CR-020 slice C2a (2026-12-24, developer, in review on `claude/project-thread-b7o7c0`):** builds US-103 (FR-119), US-105 (FR-121) and the organization part of US-106 (FR-122); drafts for US-124 (FR-144). Members, invitations and ownership (US-107, US-108): C2b below. Deviations DEV-195..DEV-203 in progress.md §4.

**CR-020 slice C2b (2026-12-24, developer):** builds US-107 (FR-123), US-108 (FR-124) and the rest of US-105 (FR-121) and US-106 (FR-122): API-139, API-140, API-148..API-158. TC-410 step 3 (deletion after 30 days) waits for C7 (DEV-212). Deviations DEV-204..DEV-213 in progress.md §4.

**CR-020 revision 3c (2026-12-18, owner answer to Q-10 of 22:29 UTC):** adds RULE-136 (backup codes for every authenticator-app user), FR-150, US-133, US-134, EC-245..EC-247, TC-486..TC-492 and API-219..API-222; changes API-003, API-007, API-117, API-119, API-124, API-127, API-199, API-201, API-216..API-218, EC-244 (answered), ADR-004 (amendment), ADR-038 §3a, ADR-027 (§20.3).

**CR-020 revision 3d (2026-12-18, owner decisions of 22:44 UTC):** adds ADR-042 (separate staff identities, staff credential store in the `platform` schema), RULE-137, FR-151, US-135, EC-248..EC-251, TC-493..TC-497 and API-223..API-225; changes ADR-004, ADR-027, ADR-028, ADR-036, ADR-038, ADR-039 (amendments), API-104, API-117, API-118, API-179, API-181..API-183, API-198..API-203, API-214..API-218, API-220..API-222 (staff paths take `{staffId}`), EC-242 and TC-483; `PLATFORM_OWNER_USER_ID` becomes `PLATFORM_OWNER_STAFF_ID`.

**Phase 05** fills the "Code (module)" column slice by slice (slice 0: scaffold, health endpoint, i18n shell, logging; slice 1: sign-in, settings, AI connections, transfer notices;
slice 2: agents, instruction versions, safety baseline, model lists;
slice 3: chat, mentions and routing, multi-agent discussion, ModelGateway, disclaimers and answer language;
slice 4: documents, Knowledge Base, proposals, retrieval, web lookups, training, retention;
slice 5: job runner, notifications, e-mail, retention jobs, budget and quota alerts, live replies in the browser, CSP;
slice 6: Coordinator (reminders, tasks, notes, agenda), meetings, voice input;
slice 7: daily report, KB proposals from the report, scheduled tracking, schedules in local time;
slice 8: Telegram linking, inbound commands and chat, expert switch, Telegram delivery with retries and long-answer summaries, privacy policy page;
slice 9: usage dashboard and cost meter, budget form and price table, data export, delete everything, security activity log view, one Trash page for every item type, task assignee (DEV-59 b);
plan in [05-development/progress.md](05-development/progress.md)). The initial database schema
(`supabase/migrations/20261121000000_initial_schema.sql`) already enforces the rules listed in data-model.md §3; those
rules are marked in code as each owning story is implemented.

**CR-005 (2026-11-27)** aligned the phase 03 and 04 documents with phase 05 as built: new test cases TC-192..TC-199, the
CR column filled for the changed requirements, ADR amendments in §5, and the deviation map in §7. No API-### or ADR-### ID was
added or removed.

**Phase 06 (code review, 2026-11-27)** filled the DEF column with DEF-001..DEF-016 from
[06-code-review/code-review-report.md](06-code-review/code-review-report.md), named TC-192..TC-199 in automated tests (§7) and
extended API-024 and the Meeting schema (API-087/088) per CR-005 §6.1 points 1 and 2. DEF-006 (OpenRouter reported cost
in USD budgets, FR-056) was fixed in phase 06 by owner decision (DEV-97).

**Phase 08 staging defect (2026-11-29):** DEF-017. On Vercel, signed-in pages hung because postgres.js pipelined
queries through Supavisor transaction mode. Fixed in `src/lib/db/client.ts`; regression tests "DEF-017 …"
([05-development/progress.md](05-development/progress.md) §3l).

**Phase 08 staging defects (2026-11-30):** DEF-018. The browser filled the owner's e-mail and saved password into
non-credential fields (Settings → AI connections "Label" and "API key"). Fixed with the shared no-autofill props in
`src/components/form-fields.ts`; guard tests "DEF-018 …" (progress.md §3m). DEF-019 (DEV-30, default model) is
fixed with DEF-020..DEF-022 (next paragraph).

**Phase 08 staging defects (2026-11-30):** DEF-019..DEF-022 (AI provider limits and model choice). DEF-019 default
model and chat-only model lists (US-010, FR-004); DEF-020 request too large and DEF-021 rate limit treated as no credit
(US-004, FR-055, RULE-052, EC-015); DEF-022 per-request context budget (NFR-012, US-020, RULE-015). Fixed in
`modules/ai/provider-errors.ts`, `model-catalog.ts`, `context-budget.ts`, `gateway.ts`, `modules/web/tool.ts`,
`modules/retrieval`, `modules/chat/engine.ts`; regression tests "DEF-019 …" to "DEF-022 …"
([05-development/progress.md](05-development/progress.md) §3n).

**Phase 08 staging items (2026-12-01):** DEF-023, ENH-002, DEF-024, DEF-025. DEF-023 (US-001, FR-063): the
sign-in code step re-used the password `<input>` and showed the saved password; each step is now a keyed form and
every TOTP / recovery code field is `components/one-time-code-input.tsx`. ENH-002 (owner-approved, DEV-101): six
digits verify automatically; recovery codes need the button. DEF-024 (US-033, FR-033, RULE-032): relative reminder
times in English and Arabic (`modules/coordinator/parse.ts`). DEF-025 (US-033, RULE-053): the light-model fallback
ran out of output tokens on a reasoning model; it now asks for 1,024 and logs failures. Regression tests "DEF-023 …"
to "DEF-025 …" and "ENH-002 …" ([05-development/progress.md](05-development/progress.md) §3o).

**Phase 08 UAT defects (2026-12-11, open, owner run on staging commit 777a85e):** DEF-032 (UAT-10; ENH-005, RULE-077, US-060, TC-225, API-046: an identical file re-uploaded under its own name is reused before the name check, so no Replace or Cancel question, GitHub #66); DEF-033 (UAT-11; US-046, FR-049, RULE-020, RULE-017: an agent answer did not use the uploaded file, needs owner steps, #67); DEF-034 (US-013, US-014: mention list clipped at the top and bidi order in Arabic, relates to DEF-031, #68); DEF-035 (UAT-13; US-018: next dictation repeats the sent text, #69). Enhancement candidates ENH-010 (phone layout) and ENH-011 (light and dark theme) are in [backlog/v2-backlog.md](backlog/v2-backlog.md). Fixes will be separate `fix/DEF-###` PRs. QA records: [08-qa-uat/uat-signoff.md](08-qa-uat/uat-signoff.md).

**Phase 08 defect (2026-12-11):** DEF-034 (US-013, US-014; issue #68): the @-mention list left the viewport in a new chat, `@team` showed twice, and the alias sat in a plain run next to an Arabic name. Fixed in `components/chat-composer.tsx` / `chat-types.ts`; tests "US-013 US-014 DEF-034 …" in `tests/e2e/26-mention-list.spec.ts` (desktop and 360 px, en and ar) and `src/components/chat-types.test.ts` (progress.md §3ae).

**Phase 08 defect (2026-12-11):** DEF-035 (US-018, API-093; RULE-010): the message box kept the sent text after a send through the "send to N agents" dialog or the agent picker, so the next dictation was appended to it. `components/thread-view.tsx` now counts accepted messages and `components/chat-composer.tsx` empties the box on every accepted send. Regression tests "US-018 TC-054 DEF-035 …" in `tests/e2e/11-coordinator.spec.ts` (progress.md §3ae).

**Phase 08 CI item (2026-12-06):** DEF-031 (US-013, US-014): a key typed straight after choosing an @mention could land after the next key, because the caret was set one animation frame late ("@Fin xplain … bondse"). `components/chat-composer.tsx` now sets the caret in a layout effect right after the new text is committed. Regression test "US-013 US-014 DEF-031 …" in `tests/e2e/07-chat.spec.ts` (progress.md §3ab).

**Phase 08 CI item (2026-12-05):** DEF-030 (US-059, FR-096, API-111; RULE-076, EC-074): concurrent access changes to one knowledge file could leave its items unlike the file; `documents` repo `setAccess` now locks the file row first. Regression test "US-059 EC-074 DEF-030 …" in `tests/supabase/knowledge-files.test.ts` (progress.md §3w).

**Phase 08 staging item (2026-12-04):** DEF-029 (US-046, FR-049, API-056; RULE-016, RULE-020; TD-016 pattern): "Add to knowledge" created several `kb.from_document` jobs for one document and a long document ran past the run timeout. Now one active job per document, scope and agents (advisory-locked check in `modules/kb` `fromDocument`; the button in `components/knowledge-files.tsx` (was `documents-manager.tsx`, CR-009) is disabled while in flight), the job hands over between sections (`fromSection`, `jobs/handlers.ts`), and sections already stored from the same file are skipped (owner decision, DEV-103, next CR for RULE-020). Regression tests "DEF-029 …" in `tests/integration/kb-from-document-jobs.test.ts` and `tests/e2e/09-knowledge.spec.ts` ([05-development/progress.md](05-development/progress.md) §3q).

**Phase 08 owner enhancement (2026-12-04):** ENH-005 (US-019, US-046, US-012, US-022; FR-014, FR-015, FR-049; API-046, API-047, API-050, API-056, API-106, API-107; RULE-011, RULE-064, RULE-020; EC-023): one live knowledge file per file name (NFC, trimmed, case-insensitive; chat attachments exempt). A taken name answers 409 `DOCUMENT_NAME_EXISTS` before any upload URL; Replace (`replaceDocumentId`) moves only the old file to the Trash in the transaction that makes the new one ready, and its Knowledge Base items stay (knowledge only grows: DEF-029 skips unchanged sections, RULE-020 proposes changed ones); a failed or expired replacement leaves the old file untouched; the Trash does not hold a name and a restore into a taken name asks the same question (`?replace=true`). Advisory-locked name checks in `modules/documents`, dialog in `components/name-conflict-dialog.tsx`. Owner decisions, DEV-104, next CR (new business rule, API-046 / API-107 contract). Tests "ENH-005 …" in `tests/integration/document-names.test.ts`, `tests/supabase/document-names.test.ts` and `tests/e2e/18-document-names.spec.ts` ([05-development/progress.md](05-development/progress.md) §3r).

**Phase 07 review of CR-017 B4 (2026-12-16)** ([security-review.md §12](07-security/security-review.md)): no Critical, High or Medium finding. SEC-045 (Low, fixed: notes, tasks, reminders, chats, knowledge items and tracking tasks refuse a late insert while their category is being removed; the refusal is `409 CONFLICT`; closes TD-075), SEC-046 (Low, fixed: queued e-mail and Telegram deliveries about removed reminders, meetings, reports, chats and Telegram links are cancelled), SEC-047 (Low, fixed: the dialog asks for the password and a code for every deletion), SEC-048 (Low, accepted risk proposed: the server re-auth grant is not used up by API-104), SEC-049..SEC-053 (Info; SEC-050 export without `sweep_prefixes` and SEC-051 summary text fixed; SEC-052 → TD-077). Tests "SEC-045 …", "SEC-046 …" in `tests/integration/delete-by-category.test.ts`, `delete-by-category-migration.test.ts`, `src/lib/errors.test.ts`; "SEC-047" part of the Arabic e2e in `tests/e2e/99-delete-everything.spec.ts`; "SEC-050" lines in TC-169 (`privacy-usage.test.ts`). Conditions B4-C1..B4-C3.

**Phase 07 review of CR-018 B3b (2026-12-16)** ([security-review.md §11](07-security/security-review.md)): no Critical, High or Medium finding. SEC-037 (Low, fixed: the sealed pending password is padded, so its size no longer shows the password length), SEC-038 (Low, fixed: log redaction covers `confirmPassword`, `saveToken` and the sealed copy), SEC-039 (Low, fixed: `owner:create` runs the leaked-password check of RULE-097), SEC-040 (Low, fixed: API-124 and API-128 `maxDuration` 90 s), SEC-041 and SEC-042 (Low, accepted risk proposed), SEC-043 and SEC-044 (Info). Tests "SEC-037 …".."SEC-040 …" in `tests/integration/password-change.test.ts`, `src/lib/logger.test.ts`, `modules/auth/password-policy.test.ts`. Conditions B3b-C1..B3b-C4.

**Phase 07 review of CR-017 B3 (2026-12-15)** ([security-review.md §10](07-security/security-review.md)): SEC-031 (Medium, fixed: change password with the app on and the e-mailed code now really changes the password; a definite provider refusal never ends sessions or sends an alert), SEC-032 (Medium, fixed: passwords over the provider's 72-byte limit refused as `too_long` before any code), SEC-033 (Medium, fixed: at most 5 app codes per sign-in, change or reset attempt under concurrency; closes SEC-030 except API-007), SEC-034 (Low, fixed: wrong reset codes lock every address alike, no enumeration through the 423), SEC-035 and SEC-036 (Low, accepted risk proposed); SEC-022 and SEC-028 closed; SEC-029 and SEC-030 (API-007 only) open Low. Tests "SEC-031 …".."SEC-034 …" in `tests/integration/password-change.test.ts`, `modules/auth/password-policy.test.ts`, `supabase-auth-provider.test.ts`, `tests/supabase/second-factor.test.ts`.

**Phase 07 re-review of CR-017 B1/B2 (2026-12-15)** ([security-review.md §9](07-security/security-review.md)): SEC-027 (Medium, fixed: at most 5 entries per e-mailed code under concurrency), SEC-028..SEC-030 (Low, open); SEC-018, SEC-020, SEC-021, SEC-023, SEC-024, SEC-026 closed or superseded; SEC-019, SEC-022, SEC-025 open.

**Phase 07 (security review, 2026-11-28)** filled the SEC column with SEC-001..SEC-017 from
[07-security/security-review.md](07-security/security-review.md): SEC-001 (High, second factor enforced in row-level
security), SEC-002 (TD-050), SEC-003 (TD-052), SEC-007 and SEC-008 fixed; SEC-004 adds the NFR-006 injection set
(12 cases, test "NFR-006 TC-178 RULE-069 prompt-injection test set", 0 successful actions); open items are tech debt TD-057..TD-062
or proposed accepted risks (SEC-012, SEC-016, SEC-017).

**CR-007 (2026-11-28)** recorded the owner's phase 07 security decisions D-1..D-4 in the phase 03 and 04 documents: new test
cases TC-200..TC-205, the CR column for FR-043, FR-063 and FR-064, ADR-004/006/016 amendments, and the map in §8. No API-### or
ADR-### ID was added or removed.

**CR-008 (2026-12-03)** recorded the owner-approved phase 08 changes in the phase 03 and 04 documents: EC-064, NFR-021 and test
cases TC-206..TC-212 added; RULE-032, RULE-052, EC-015, EC-016, FR-004, FR-033, FR-055, FR-063, NFR-012, TC-001 and TC-014
updated; ADR-003/004/005/006/007/010 amendments and an ADR-018 note; the map in §9. No API-### or ADR-### ID was added or
removed.

**CR-009 (2026-12-04)** recorded the owner's knowledge-model decisions (knowledge files and chat attachments, one Knowledge
page, agent access per knowledge file, unique knowledge-file names with Replace or Cancel, the in-chat knowledge question):
BR-041, RULE-074..RULE-078, EC-065..EC-079, FR-095..FR-099, UC-023, UC-024, US-058..US-062, TC-213..TC-242, API-110..API-112
and ADR-019 added; changed rows carry CR-009 in the CR column; the map and the coverage re-check are in §10. The behaviour is
built after the CR is merged, so the Code column of the new rows is empty.

**CR-010 (2026-12-05)** aligns the phase 04 design with CR-009 as built (PR #41, #43, #44): API-041 knowledge card up to 5
lines (DEV-115), job kinds `kb.chat_check`, `telegram.kb_question`, `document.copy_object` (DEV-108, DEV-111..DEV-113), both
migrations applied to staging, ADR-019 accepted with an as-built amendment (DEV-105..DEV-116). No requirement, rule, story or
test case changes; the Code and Test columns of the CR-009 rows are filled by the build PRs.

**CR-011 (2026-12-05)** records the owner-approved visual redesign "Night Studio" (direction «ب», logo «فريق معاذ»): FR-100
(appearance Light / Dark / Auto), FR-101 (folding side menu, profile menu), NFR-022 (design system, motion, brand), US-063,
US-064, TC-243..TC-249 and ADR-020 added; NFR-009 applies to both themes; API-009/010 gain the optional field `uiTheme`
(contract 0.3.2). Built after the CR is merged, so the Code column of the new rows is empty; the map is in §11.

**CR-012 (2026-12-06)** records the owner enhancements chosen before QA: RULE-079..RULE-082, EC-080..EC-086, FR-102..FR-108,
US-065..US-071, TC-250..TC-273, API-113..API-115 and ADR-021 added (display name, agent colours, Undo after Move to Trash or
Delete, sorting and filters on the Usage and Security activity tables, the daily spending chart, restore several Trash items,
pinned conversations); NFR-009 covers charts; API-008, API-024, API-034, API-037, API-105 gain optional fields or parameters
(contract 0.4.0). Built after the CR is merged, so the Code column of the new rows is empty; the map is in §12.

**CR-013 (2026-12-11)** adds test cases TC-274..TC-289 for the 13 non-functional requirements that had none (NFR-003,
NFR-004, NFR-005, NFR-007, NFR-008, NFR-010, NFR-011, NFR-013, NFR-014, NFR-016, NFR-017, NFR-019, NFR-020), found by the
phase 08 test plan. No requirement, rule, story, design or code changes. The new TCs are also linked from the rules and FRs
they touch (§1, §2); the map is in §13.

**CR-014 (2026-12-11)** records the owner's decision on DEF-032 (GitHub issue #66): a knowledge file added under a name a live
knowledge file holds always asks Replace or Cancel, also when the content is byte-identical. RULE-077, RULE-011, EC-023, FR-097,
UC-023, P-10, US-019, US-060, API-046 (contract 0.4.1), ADR-019 and data-model §2.6 updated; EC-087..EC-089 and TC-290..TC-294
added; TC-062, TC-225, TC-241 updated. The FR-097 row also gets its missing TC column. Built in the DEF-032 fix; the map is in §14.

**CR-015 (2026-12-11)** records the owner's decisions on DEF-036 (issue #70, Gulf/Saudi Arabic voice input about 65 %, mark
90 %) and DEF-037 (issue #75, wording). RULE-083 (dictation language Arabic / English next to every mic button, sent with every
clip) and RULE-084 (Arabic vocabulary hint, at most 224 tokens) added; RULE-010, FR-013, UC-006, US-018, US-032, API-093
(contract 0.4.2, descriptions only), ADR-008 (amendment), the voice sequence diagram, design-system §8.6 and project-structure
(`SPEECH_VOCABULARY_AR`) updated; EC-090..EC-094 and TC-295..TC-302 added; TC-180 and TC-282 (5-sample protocol, mark ≥ 90 %
confirmed) updated. DEF-037: the EC-023 message says "This content is already in your knowledge as ‹name›" (EC-023, UC-023,
US-060, TC-062, TC-291, sequence diagram). Built in the DEF-036 / DEF-037 fix; the map is in §15.

Owner decision 2026-11-21: v1 channels are the web app and Telegram (plus in-app and email notifications). WhatsApp and
Microsoft Teams items are marked **(v2)**; their tests are deferred and not part of v1 coverage.

## 1. Requirements (one row per functional / non-functional requirement)

| BR | FR / NFR | RULE / EC | UC | US | API | ADR | Code (module) | TC | TC status | DEF / SEC | CR |
|---|---|---|---|---|---|---|---|---|---|---|---|
| BR-001 | FR-001 | RULE-007 | UC-003 | US-007 | API-026 | ADR-002 | `modules/agents` (builtins, service, repo), `app/api/v1/agents`, `components/agent-list.tsx`, `modules/auth/owner-setup.ts` seed (slice 2); reply label name · role · time in `components/thread-view.tsx` (TC-024, slice 3) | TC-023, TC-024 | Not run | | |
| BR-002 | FR-002 | RULE-067, EC-050 | UC-003 | US-008 | API-027 | ADR-002 | `modules/agents` (service, schemas), `app/api/v1/agents` POST, `components/agent-form.tsx` (slice 2); mention autocomplete and routing (slice 3) | TC-025, TC-026, TC-027, TC-286 | Not run | | |
| BR-002 | FR-003 | RULE-067, RULE-068, EC-051, EC-058, RULE-017 | UC-003 | US-009 | API-026, API-028, API-029, API-030 | ADR-002 | `modules/agents` (service, repo: pause tasks, cancel queued runs, delete), `app/api/v1/agents/[agentId]`, `components/agent-list.tsx`, `components/agent-delete.tsx` (slice 2); "Agent disabled" notice with Enable in chat (slice 3) | TC-028, TC-029, TC-030, TC-192 | Not run | DEF-005 | CR-005 |
| BR-015, BR-019 | FR-004 | RULE-053 | UC-002 | US-010 | API-010, API-021, API-029 | ADR-010 | `modules/ai/models.ts`, `app/api/v1/ai/models`, `modules/agents` model assignment, `components/model-picker.tsx`, `components/light-model-form.tsx` (slice 2); agent model and light model (thread summaries) used in calls by `modules/ai/gateway.ts` (TC-031, slice 3; daily report TC-032 in slice 7); daily report summary with the light model and scheduled reports with the agent's model (TC-032, TC-031, slice 7); phase 08: chat-only lists and default model `modules/ai/model-catalog.ts` (DEF-019, DEV-98) | TC-031, TC-032, TC-208 | Not run | DEF-019 | CR-008 |
| BR-003 | FR-005 | RULE-008 | UC-004 | US-011 | API-034, API-035, API-036, API-037 | ADR-002 | `modules/chat` (service: threads, search, titles; repo), `app/api/v1/threads`, `components/thread-list.tsx` (slice 3) | TC-033, TC-034 | Not run | | |
| BR-003, BR-018 | FR-006 | RULE-008, RULE-064, EC-035, RULE-075, EC-066 | UC-021 | US-012, US-061 | API-034, API-038, API-039, API-106, API-107 | ADR-002 | `modules/chat` (trash, restore, purge after 30 days), `app/api/v1/threads/[threadId]` DELETE, `.../restore`, `app/api/v1/trash` (API-106 threads); `modules/privacy/trash.ts` API-106/107 for KB items and documents (slice 4; notes, tasks, meetings in slice 6) (slice 3) Slice 9: one Trash page for every item type (`app/[locale]/(app)/trash`, `components/trash-list.tsx`; threads restore with API-039, the rest with API-107). | TC-035, TC-036, TC-218 | Not run |  | CR-009 |
| BR-005 | FR-007 | RULE-007, RULE-009, EC-007, EC-052, EC-053 | UC-004 | US-013 | API-041 | ADR-002 | `modules/chat` (service.send: RULE-009 checks, queue EC-007), `app/api/v1/threads/[threadId]/messages` POST, `components/chat-composer.tsx`, `components/thread-view.tsx` (slice 3; upload and rating parts of TC-181 in slice 4, voice in slice 6) | TC-037, TC-038, TC-039, TC-040, TC-181 | Not run | | |
| BR-003 | FR-008 | RULE-007, RULE-009, EC-007, EC-052, EC-053 | UC-004 | US-013 | API-040, API-041, API-042, API-044 | ADR-017 | `modules/chat` (engine: streaming into the message, live events; stop), `modules/ai/gateway.ts`, `app/api/v1/threads/[threadId]/messages`, `.../turns/[turnId]/stop`, `app/api/v1/realtime/token`, migration `20261124000000` (slice 3); browser subscription `lib/realtime-client.ts` + `components/thread-view.tsx` with polling fallback, turns as `chat.run_thread` jobs split over invocations (slice 5) | TC-037, TC-038, TC-039, TC-040, TC-181 | Not run | | |
| BR-004 | FR-009 | RULE-001, RULE-005, RULE-006, EC-002, EC-003, EC-005 | UC-004 | US-014 | API-026, API-041 | ADR-002 | `modules/chat` (mentions.ts, routing.ts: names/aliases with the database normalisation, notices and suggestions), `components/chat-composer.tsx` autocomplete (slice 3) | TC-041, TC-042, TC-043, TC-044, TC-045 | Not run | | |
| BR-004 | FR-010 | RULE-002, EC-004 | UC-004 | US-015 | API-041 | ADR-002 | `modules/chat` (routing: previous addressees, picker `422 ROUTING_PICKER_REQUIRED`), `components/thread-view.tsx` picker (slice 3; Telegram/Coordinator part TC-048 in slice 8); no mention on Telegram → previous addressee of the Telegram thread, else the Coordinator: `ChatService.sendFromChannel` (TC-048, slice 8) | TC-046, TC-047, TC-048 | Not run | | |
| BR-004, BR-019 | FR-011 | RULE-003, EC-006 | UC-004 | US-016 | API-041 | ADR-002 | `modules/chat` (tokens.ts confirmation tokens, service.send), `components/thread-view.tsx` confirmation dialog (slice 3) | TC-049, TC-050 | Not run | | |
| BR-004 | FR-012 | RULE-004, EC-008 | UC-005 | US-017 | API-041, API-042 | ADR-007, ADR-010, ADR-017 | `modules/chat` (engine: round 1 in mention order, review round, consolidated answer, stop) (slice 3) | TC-051, TC-052, TC-053 | Not run |  | CR-005 |
| BR-005 | FR-013 | RULE-010, RULE-083, RULE-084, EC-024, EC-025, EC-026, EC-090, EC-091, EC-092, EC-093, EC-094 | UC-006 | US-018, US-032 | API-093 | ADR-008 | `modules/speech` (5 min / 4 MB, EC-024 empty transcript), `modules/ai/speech.ts` SpeechGateway (owner's Groq/OpenAI key, RULE-052-style retries, backup), `lib/audio/media.ts` (duration probe), `app/api/v1/speech/transcriptions`, `components/voice-input.tsx` mic in `components/chat-composer.tsx` (transcript edited before Send; blocked-mic help) (slice 6) Slice 9 (TD-033): every transcription is metered in `ai_usage.audio_seconds` with its per-minute price (`modules/ai/metering.ts`, `modules/ai/speech.ts`). CR-015 (built in `fix/DEF-036`): dictation language choice in `components/voice-input.tsx` for the mics in `chat-composer.tsx` and `coordinator-screens.tsx` (Notes, Reminders); Arabic vocabulary hint in `modules/speech/vocabulary.ts` and `modules/speech/service.ts`, sent as `prompt` by `modules/ai/speech.ts`; `SPEECH_VOCABULARY_AR` in `lib/env.ts` | TC-054, TC-055, TC-056, TC-057, TC-295, TC-296, TC-297, TC-298, TC-299, TC-300, TC-301, TC-302 | Not run | DEF-016, DEF-035, DEF-036 | CR-015 |
| BR-005 | FR-014 | RULE-011, RULE-016, RULE-073, EC-020, EC-021, EC-022, EC-023, EC-062, RULE-074, EC-065, EC-067 | UC-007 | US-019, US-061 | API-046, API-047, API-048, API-049, API-050 | ADR-006 | `modules/documents` (service: signed uploads, dedupe by SHA-256, checks, extraction; extract.ts, ooxml.ts with `unpdf`/`fflate`; vision.ts RULE-073), `lib/storage/object-store.ts` (R2, `aws4fetch`), `app/api/v1/documents/*`, `components/chat-composer.tsx` attachments, `components/file-upload.ts`, `components/knowledge-files.tsx` (was `documents-manager.tsx`, CR-009), migration `20261125000000` (slice 4) | TC-058, TC-059, TC-060, TC-061, TC-062, TC-063, TC-186, TC-187, TC-216, TC-217 | Not run | | CR-009 |
| BR-005, BR-007 | FR-015 | RULE-011, RULE-016, RULE-017, RULE-073, EC-020, EC-021, EC-022, EC-023, EC-062, RULE-074 | UC-007 | US-019, US-061 | API-041, API-048, API-056 | ADR-002 | `modules/retrieval` (document excerpts of the thread in untrusted blocks, no-text notices), `modules/chat/engine.ts` (context block, citations), `modules/kb` from-document (API-056) (slice 4) | TC-058, TC-059, TC-060, TC-061, TC-062, TC-063, TC-186, TC-187, TC-215 | Not run | | CR-009 |
| BR-018 | FR-016 | RULE-012, RULE-061 | UC-002, UC-007 | US-005 | API-013, API-015, API-022, API-023, API-046 | ADR-002 | `modules/privacy`, `app/_server/processors.ts`, `components/ai-connections-manager.tsx` (slice 1); notice before the first upload: `app/_server/knowledge-page.ts`, `components/upload-notice.tsx`, `428` on API-046 (slice 4) | TC-017, TC-018, TC-019 | Not run | | |
| BR-006 | FR-017 | RULE-013, RULE-014, RULE-015, EC-018 | UC-008 | US-020 | API-041 | ADR-009 | `modules/web` (search.ts Tavily then Brave, 20 s limit; tool.ts `web_search`, at most 5 lookups, numbered sources), `modules/ai/gateway.ts` tools and steps, `modules/retrieval` (citations, EC-018 notice by code), `components/message-extras.tsx` Sources used (slice 4) | TC-064, TC-065, TC-066, TC-067 | Not run | DEF-022 | |
| BR-018 | FR-018 | RULE-013, RULE-014, RULE-015, EC-018 | UC-008 | US-020 | API-041, API-109 | ADR-009 | `modules/web/guard.ts` (at most 200 characters, private-text and key removal) (slice 4) | TC-064, TC-065, TC-066, TC-067 | Not run | | |
| BR-018 | FR-019 | RULE-069, EC-019 | UC-008 | US-021 | API-041, API-109 | ADR-009 | `modules/agents/baseline.ts` `untrusted_content` in every system prompt (slice 2); `modules/web/untrusted.ts` data blocks for web results and documents, read-only tools only (slice 4) | TC-068, TC-069 | Not run | SEC-004 | |
| BR-007 | FR-020 | RULE-016, RULE-017, RULE-019, RULE-064, EC-033, RULE-076 | UC-009 | US-022, US-059 | API-051, API-052, API-053, API-054, API-055, API-107, API-111 | ADR-002 | `modules/kb` (service, repo, schemas: CRUD, scope, validity, Trash/restore; RULE-016 owner-action guard in migration `20261125000000`), `modules/privacy/trash.ts` (API-106/107), `app/api/v1/kb/items/*`, `app/api/v1/trash/*`, `components/kb-manager.tsx` (slice 4) | TC-070, TC-071, TC-072, TC-073, TC-222 | Not run | | CR-009 |
| BR-007, BR-019 | FR-021 | RULE-017, RULE-070, EC-056 | UC-004 | US-023 | API-040, API-041 | ADR-003, ADR-010 | `modules/retrieval` (FTS simple/English/Arabic + trigram, scope filter, top 6, 2,000/1,500-token budgets), `modules/chat` (citations on messages; history + summary from slice 3), `components/message-extras.tsx` (slice 4) | TC-074, TC-075 | Not run | | |
| BR-007, BR-018 | FR-022 | RULE-018 | UC-009 | US-024 | API-009, API-010, API-037 | ADR-002 | `modules/chat/service.ts` `applyRetention` (7-day notice, purge, pinned kept) (slice 4), run by the nightly job `maintenance.nightly` (`modules/privacy/retention.ts`, `jobs/handlers.ts`; notice through NotificationService) (slice 5); bounds in `modules/settings` (slice 1) | TC-076, TC-077 | Not run | | |
| BR-007 | FR-023 | RULE-020, EC-031, EC-032, RULE-078 | UC-009 | US-025, US-062 | API-052, API-058, API-112 | ADR-002 | `modules/kb` (normalize.ts hash and number conflicts, trigram candidates, light-model check, `409 KB_DUPLICATE_OR_CONFLICT`, resolutions), `components/kb-manager.tsx` (slice 4) | TC-078, TC-079, TC-241 | Not run | | CR-009 |
| BR-007 | FR-024 | RULE-016, RULE-017, RULE-019, RULE-064, EC-033 | UC-009 | US-022 | API-051, API-054 | ADR-002 | `modules/kb` (stale computed in the owner's zone, `stale` filter), `modules/retrieval` (STALE marker, notice by code) (slice 4; daily-report listing in slice 7) | TC-070, TC-071, TC-072, TC-073 | Not run | | |
| BR-008 | FR-025 | RULE-021, RULE-022, RULE-023, RULE-053, EC-029, EC-030 | UC-010 | US-026 | API-060, API-061, API-062, API-108, API-109 | ADR-007 | `modules/reports` (ReportService: tick creates `report.daily` per local date at the owner's time, sources from chat/coordinator/kb/scheduler, light-model JSON summaries and ≤ 10 proposals, quiet day 0 AI calls, hard-stop lists only, disclaimers), `modules/reports/content.ts`, `jobs/handlers.ts` `report.daily`, `app/api/v1/daily-reports` (API-060/061), `.../send-now` (API-062), `components/report-screens.tsx`, `app/[locale]/(app)/reports` (slice 7) | TC-080, TC-081, TC-082, TC-083, TC-084, TC-085, TC-196, TC-197 | Not run | DEF-005 | CR-005 |
| BR-008 | FR-026 | RULE-016, RULE-024, RULE-025, RULE-072, EC-034, EC-045, EC-063, RULE-078, EC-076 | UC-010 | US-027, US-058, US-062 | API-057, API-058, API-059, API-061, API-100 | ADR-002 | RULE-024 expiry (`maintenance.hourly`) and RULE-072 90-day purge of decided proposals (`maintenance.nightly`, `modules/kb` purgeDecidedProposals) (slice 5); daily-report proposals (slice 7); daily-report proposals numbered 1..10 with suggested scope and source thread (`modules/kb` propose/reportProposals), decided on the report page (`components/report-screens.tsx`: edit + accept, reject, accept all / reject all) (slice 7; Telegram commands slice 8); decisions on Telegram: "accept 1,3" / «اقبل ١،٣», "reject 2", accept/reject all, buttons per proposal, `decided_via = telegram`, first decision wins (`modules/channels`, TC-088, TC-090, slice 8) | TC-086, TC-087, TC-088, TC-089, TC-090, TC-189, TC-190, TC-235 | Not run | | CR-009 |
| BR-008 | FR-027 | RULE-021, RULE-022, RULE-023, RULE-053, RULE-055, EC-029, EC-030 | UC-010 | US-026 | API-009, API-010 | ADR-002 | Report time, on/off and channels on the report page (`components/report-screens.tsx` ReportSettingsForm → API-010, kept in step with the `daily_report` preferences, slice 5); report language from settings used by `modules/reports/content.ts` (slice 7) | TC-080, TC-081, TC-082, TC-083, TC-084, TC-085 | Not run | | |
| BR-009 | FR-028 | RULE-026, RULE-032 | UC-011 | US-028 | API-063, API-064, API-065, API-066 | ADR-002 | `modules/scheduler` (SchedulerService CRUD, RULE-026 limit and day range, channels, pause/resume/delete), `app/api/v1/scheduled-tasks` (API-063..066), `components/tracking-screens.tsx`, `components/tracking-form.tsx`, `app/[locale]/(app)/scheduled-tasks`; from chat: `lib/tracking-request.ts` + `components/tracking-confirm.tsx` in `components/chat-composer.tsx` (PQ-3) (slice 7) | TC-091, TC-092, TC-093, TC-094, TC-199 | Not run | DEF-005 | CR-005 |
| BR-009 | FR-029 | RULE-014, RULE-029, RULE-058, EC-048 | UC-012 | US-029 | API-067, API-108, API-109 | ADR-007, ADR-009 | `modules/scheduler` runTask/track (light-model query plan, guarded lookups via `modules/web`, only-new by link/title hash in `reported_item`, agent-written report, sources and disclaimer by code), `jobs/handlers.ts` `scheduled_task.run`, `app/api/v1/scheduled-tasks/[taskId]/runs` (API-067) (slice 7) | TC-095, TC-096, TC-097 | Not run | | |
| BR-009 | FR-030 | RULE-027, EC-027, EC-028 | UC-012 | US-030 | API-010, API-064 | ADR-007 | `lib/time/schedule.ts` (nextOccurrence, one run per local date), `lib/time/local.ts` scheduledInstant (DST gap → first valid minute, overlap → first), `modules/settings` time-zone hook → `modules/scheduler` recomputeNextRuns and `modules/coordinator` rezoneReminders (slice 7) | TC-098, TC-099, TC-100 | Not run | | |
| BR-009 | FR-031 | RULE-028, EC-047 | UC-012 | US-031 | API-001, API-067, API-108, API-109 | ADR-007 | `src/app/api/v1/health`, `src/lib/health.ts` (API-001 only, slice 0); `modules/scheduler` (3 retries 10 minutes apart, failure alert with reason, missed > 24 h skipped, hard-stop skip), `jobs/handlers.ts` TRACKING_RETRY_DELAYS_MS (slice 7) | TC-101, TC-102 | Not run | | |
| BR-010 | FR-032 | RULE-064, RULE-083 | UC-014, UC-006 | US-032 | API-079, API-080, API-081, API-082, API-093, API-100 | ADR-002 | `modules/coordinator` (notes: create typed/voice, search words + substring, edit, Trash and restore, purge after 30 days), `app/api/v1/notes`, `components/coordinator-screens.tsx` NotesScreen with mic (slice 6; note from Telegram TC-103 in slice 8); "note: …" on Telegram (`modules/channels` quick commands, TC-103, slice 8); CR-015: dictation language choice next to the Notes mic (DEF-036 fix) | TC-103, TC-104, TC-295, TC-296 | Not run |  | CR-015 |
| BR-010 | FR-033 | RULE-030, RULE-031, RULE-032, RULE-038, EC-037, EC-038, EC-060 | UC-013 | US-033 | API-068, API-069, API-070, API-071, API-072, API-073, API-100, API-108, API-109 | ADR-007 | `modules/coordinator` (parse.ts deterministic Arabic/English time parser + light-model fallback, service: reminders, advance notices, `reminder.fire` jobs, snooze, single re-send, channels), `lib/time/local.ts` (zone/DST), `modules/notifications` (reminder channels override), `jobs/handlers.ts`, `app/api/v1/reminders`, `components/reminder-confirm.tsx` (page and chat composer), `RemindersScreen` (slice 6); "remind me …" on Telegram (clear time saved, ambiguous time offered as buttons) and Done / Snooze buttons on reminder messages (`modules/channels`, TC-182, slice 8); phase 08: relative delays in English and Arabic in `modules/coordinator/parse.ts` (DEF-024), light-model fallback output tokens and logging (DEF-025) | TC-105, TC-106, TC-107, TC-108, TC-109, TC-110, TC-212 | Not run | DEF-024, DEF-025 | CR-008 |
| BR-010 | FR-034 | RULE-032, RULE-037 | UC-014 | US-034 | API-074, API-075, API-076, API-077, API-078, API-090, API-100 | ADR-002 | `modules/coordinator` (tasks RULE-037 defaults, overdue, filters, Trash; agenda in the owner's zone), `app/api/v1/tasks`, `app/api/v1/agenda/today`, `components/coordinator-screens.tsx` TasksScreen and AgendaScreen (slice 6; overdue tasks in the daily report TC-112 in slice 7); overdue and next-day tasks in the daily report via `CoordinatorService.reportItems` (TC-112, slice 7); "task: …" and "today" on Telegram (`modules/channels`, slice 8) Slice 9 (DEV-59 b, DEV-88): task `assignee` (migration `20261130000000`), editable in API-074/075 and the task list, shown on the Today agenda. | TC-111, TC-112, TC-113, TC-198 | Not run | DEF-005 | CR-005 |
| BR-011 | FR-035 | RULE-033, RULE-034, RULE-036, EC-039, EC-040 | UC-015 | US-035 | API-083, API-084, API-085, API-086, API-087 | ADR-006, ADR-008 | `modules/meetings` (consent RULE-033, chunk upload URLs and completion, 3-hour limit, idle finish after 15 min EC-040, `meeting.transcribe_chunk` jobs), `app/api/v1/meetings`, `components/meeting-screens.tsx` recorder (5-minute chunks, pause, 2:50 warning, 3:00 stop) (slice 6) | TC-114, TC-115, TC-116, TC-117, TC-118 | Not run |  |  |
| BR-011 | FR-036 | RULE-055, EC-041 | UC-015 | US-036 | API-085, API-086, API-087, API-088 | ADR-008 | `modules/meetings` (`meeting.finalize`: transcript joined in R2, both languages kept EC-041, summary by the light model, long meetings condensed in parts), `MeetingDetail` (slice 6) | TC-119, TC-120 | Not run | DEF-001, DEF-002, DEF-004, DEF-012, DEF-014 |  |
| BR-011 | FR-037 | RULE-035, RULE-037, EC-041 | UC-015 | US-037 | API-086, API-088, API-089, API-090 | ADR-002 | `modules/meetings` (mom.ts RULE-035 structure in the main language, draft until saved, tasks from action items via `modules/coordinator`), `app/api/v1/meetings/[meetingId]/mom`, `.../mom/tasks`, MoM editor in `MeetingDetail` (slice 6) Slice 9 (DEV-59 b): the action item owner becomes the task assignee instead of being added to the title. | TC-120, TC-121, TC-122 | Not run |  | CR-005 |
| BR-011, BR-018 | FR-038 | RULE-033, RULE-034, RULE-036, EC-039, EC-040 | UC-015 | US-035 | API-091, API-092 | ADR-006 | `modules/meetings` (keep audio, Trash, restore, purge with storage objects), migration `20261127000000`, nightly audio deletion in `modules/privacy/retention.ts` (slice 5 step, slice 6 data) (slice 6) | TC-114, TC-115, TC-116, TC-117, TC-118 | Not run |  |  |
| BR-011 | FR-039 | RULE-033, RULE-034, RULE-071, EC-061 | UC-015 | US-038 | API-083, API-086 | ADR-006, ADR-008 | `modules/meetings` (`meeting.split`: size and duration re-check, pure-TypeScript remux into ≤ 5-minute chunks with `mediabunny`, refusal naming the limit), `lib/audio/media.ts`, `Uploader` in `components/meeting-screens.tsx` (browser checks 300 MB and 3 h before upload) (slice 6) | TC-123, TC-124, TC-184, TC-185 | Not run | DEF-008 |  |
| BR-012 | FR-040 | RULE-038, RULE-072, EC-060 | UC-020 | US-039 | API-011, API-012 | ADR-002 | `modules/settings` (getPreferences, replacePreferences; daily report channels kept in step), `app/api/v1/settings/notification-preferences`, `components/notification-preferences.tsx`; delivery per type in `modules/notifications/service.ts` (slice 5) | TC-125, TC-126, TC-127, TC-191 | Not run | | |
| BR-012 | FR-041 | RULE-038, RULE-044, RULE-072, EC-060 | UC-020 | US-039 | API-094, API-095, API-096 | ADR-013 | `modules/notifications` (centre list, read, read all, 90-day window and nightly purge), `app/api/v1/notifications/**`, `app/[locale]/(app)/notifications`, `components/notification-centre.tsx`, unread count in the header (slice 5) | TC-125, TC-126, TC-127, TC-191 | Not run | | |
| BR-012 | FR-042 | RULE-046, EC-055 | UC-020 | US-040 | API-094, API-101 | ADR-011 | `channels/email/resend.ts` (EmailAdapter), `modules/notifications/service.ts` (verified address only, bounce alert), `app/api/v1/webhooks/email` (Svix), `lib/crypto/request-signature.ts` (slice 5) | TC-128, TC-129 | Not run | | |
| BR-013 | FR-043 | RULE-042, EC-009, EC-057 | UC-016 | US-041 | API-097, API-098, API-099, API-100 | ADR-012, ADR-004 | `modules/channels` (one-time codes hashed, 10 min, single use; `/start <code>` linking with the chat id encrypted; unlink with re-auth; one generic reply per 24 h to unlinked senders), `app/api/v1/channels` (API-097..100: secret token in constant time, update_id de-duplication), `components/telegram-settings.tsx`, migration `20261129000000_telegram.sql` (slice 8); phase 08 fixes (TD-058): API-098 needs `X-Reauth-Token` (`app/api/v1/channels/telegram/link-codes`), "Telegram linked" alert with forced e-mail (`ChannelService.linkWithCode`), password + code before the code (`components/reauth-form.tsx`) | TC-130, TC-131, TC-132, TC-133, TC-201, TC-202 | Not run |  | CR-007 |
| BR-035, BR-040 | FR-044 (v2) | RULE-039, RULE-040, RULE-041 | UC-017 | US-042 | — (v2) | ADR-015, ADR-016 | | TC-134, TC-135, TC-136, TC-137, TC-138, TC-139 (deferred) | Deferred (v2) | | |
| BR-013 | FR-045 | RULE-002, RULE-043, EC-054, RULE-003 | UC-018 | US-043 | API-009, API-010, API-100 | ADR-012 | `modules/channels` (inbound queue and `telegram.inbound` jobs, quick commands, chat routing through `ChatService.sendFromChannel`: RULE-002 Coordinator fallback, RULE-043 expert switch with redirect and 0 expert calls, replies back by `telegram.reply` jobs), expert switch with terms notice in `components/telegram-settings.tsx`, on-demand report in Telegram (slice 8) | TC-140, TC-141, TC-142, TC-182, TC-183, TC-193, TC-194 | Not run | DEF-005, DEF-009 | CR-005 |
| BR-035, BR-040 | FR-046 (v2) | RULE-043 | UC-018 | US-044 | — (v2) | ADR-015, ADR-016 | | TC-143, TC-144 (deferred) | Deferred (v2) | | |
| BR-012 | FR-047 | RULE-044, RULE-045, EC-013, EC-044 | UC-018 | US-045 | API-094, API-100, API-109 | ADR-007, ADR-011, ADR-012 | RULE-044 retries and e-mail fallback: `jobs/handlers.ts` (`notification.deliver`, 1/4/9 min), `modules/notifications/service.ts` (attemptDelivery, giveUp), channel abstraction for Telegram (slice 5; Telegram adapter and RULE-045 in slice 8); Telegram adapter (`ChannelService.notificationAdapter`) and transport `channels/telegram` (≤ 1 msg/s per chat, ≤ 25/s overall in Postgres buckets, 429 retry_after, HTML rendering split at 4,096 characters, right-to-left safe), RULE-045 summary ≤ 1,000 characters by the light model with disclaimer and links (`modules/channels/compose.ts`) (TC-145, TC-146, slice 8) | TC-145, TC-146 | Not run | | |
| BR-010, BR-013 | FR-048 | RULE-002, RULE-016, RULE-024, RULE-025, RULE-032, RULE-043, RULE-072, EC-034, EC-045, EC-054, EC-063 | UC-010, UC-018 | US-027, US-043 | API-100 | ADR-012 | Daily-report proposal decisions on the web (slice 7); channel commands (slice 8); Telegram quick commands in Arabic and English (`modules/channels/commands.ts`, service) and the tracking card with Create / Cancel buttons (slice 8) | TC-086, TC-087, TC-088, TC-089, TC-090, TC-140, TC-141, TC-142, TC-182, TC-183, TC-189, TC-190, TC-193, TC-194 | Not run |  | CR-005 |
| BR-014 | FR-049 | RULE-016, RULE-017, RULE-020, RULE-074, RULE-076 | UC-009, UC-019, UC-023 | US-046, US-058, US-059, US-060 | API-046, API-047, API-049, API-056 | ADR-002, ADR-019 | `modules/kb` `fromDocument` (API-056: sections become items or flagged proposals), `components/knowledge-files.tsx` (was `documents-manager.tsx`, CR-009) (slice 4) | TC-147, TC-148, TC-214, TC-241 | Not run | | CR-009 |
| BR-014 | FR-050 | RULE-047, RULE-058, EC-043 | UC-019 | US-047 | API-031, API-032, API-033 | ADR-002 | `modules/agents` (versions, `baseline.ts`), `app/api/v1/agents/[agentId]/instruction-versions/*`, `components/instructions-editor.tsx`, `components/version-history.tsx`, `lib/text-diff.ts` (slice 2) | TC-149, TC-150, TC-151 | Not run | | |
| BR-014 | FR-051 | RULE-048 | UC-019 | US-048 | API-045, API-057, API-058 | ADR-002 | `modules/training` (ratings, corrections become proposals), `modules/kb` proposals (API-057..059, instruction corrections create a new version), `components/message-extras.tsx`, `components/kb-manager.tsx` (slice 4) | TC-152, TC-153, TC-154 | Not run | DEF-015 | CR-005 |
| BR-022 | FR-052 |  | UC-022 | US-049 | API-024 | ADR-002 | `modules/usage/dashboard.ts` (UsageService: days used per Sunday week in the owner's zone, answers and ratings good/corrected per agent, KB items promoted, cost and tokens per agent, model and day, web lookups), `modules/usage/repo.ts`, `app/api/v1/usage/summary` (API-024), `app/[locale]/(app)/usage` (slice 9) | TC-155 | Not run | DEF-003 | CR-005 |
| BR-015 | FR-053 | RULE-049, RULE-050, RULE-051 | UC-002 | US-002, US-003 | API-014, API-015, API-016, API-017 | ADR-002 | `modules/ai` (service, provider-test, openrouter), `components/ai-connections-manager.tsx` (slice 1) | TC-006, TC-007, TC-008, TC-009, TC-010, TC-011 | Not run  DEF-018 | |
| BR-015, BR-018 | FR-054 | RULE-049, RULE-050, RULE-051 | UC-002 | US-002 | API-007, API-014, API-015, API-017, API-019 | ADR-014 | `modules/ai`, `lib/crypto/envelope.ts`, `lib/crypto/secrets.ts`, `modules/auth` re-auth (slice 1) | TC-006, TC-007, TC-008, TC-009, TC-277 | Not run | | |
| BR-015 | FR-055 | RULE-052, EC-014, EC-015, EC-016, EC-017, EC-064 | UC-002 | US-004 | API-014, API-018, API-020, API-043 | ADR-002, ADR-010 | `modules/ai` test + roles (API-018/020, slice 1); `modules/ai/gateway.ts` RULE-052 call policy, backup, metering and `modules/chat` retry API-043 `app/api/v1/messages/[messageId]/retry` (slice 3; owner alert in the notification centre in slice 5); phase 08: one error classifier `modules/ai/provider-errors.ts` (DEF-020, DEF-021), out-of-credit recovery in `gateway.ts` (DEV-99) | TC-012, TC-013, TC-014, TC-015, TC-016, TC-206, TC-207 | Not run | DEF-020, DEF-021 | CR-008 |
| BR-019, BR-022 | FR-056 | RULE-054, EC-049 | UC-022 | US-006 | API-009, API-010, API-024, API-025 | ADR-002 | `modules/usage` (RULE-054 alerts at 80 %/100 % once per month, hard-stop check; TD-025 web quota alert), hooked after each metered call in `modules/ai/gateway.ts` (slice 5; dashboard and settings UI in slice 9); hard stop pauses tracking runs and the daily report AI summary while reminders continue (EC-049, slice 7) Slice 9: `modules/usage/dashboard.ts` UsageService (API-024 summary, API-025 price table incl. per-minute speech prices), usage month in the owner's zone (TD-019, `modules/ai/metering.ts`), speech minutes in usage and USD budgets (TD-033), `app/api/v1/usage/*`, `app/[locale]/(app)/usage` (cost meter, budget form with hard stop, price table; `components/usage-forms.tsx`). | TC-020, TC-021, TC-022, TC-195 | Not run | DEF-005, DEF-006 | CR-005 |
| BR-016 | FR-057 | RULE-056, EC-001 | UC-020 | US-050 | API-009, API-010 | ADR-001 | `src/lib/i18n`, `src/components/*`, `messages/`, settings `uiLanguage` (slices 0–1); `lib/text-direction.ts`, `components/message-text.tsx` per-paragraph direction (TC-157, slice 3) | TC-156, TC-157 | Not run | | |
| BR-016 | FR-100 | | UC-020 | US-063 | API-009, API-010 | ADR-020 | `modules/settings` (`uiTheme`, `ui_theme`), migration `20261206000000_owner_settings_ui_theme.sql`, `lib/theme.ts`, `app/_server/theme.ts` (`<html data-theme>`), `components/appearance-setting.tsx`, `components/theme-sync.tsx`, `components/ui/segmented-control.tsx`, `styles/globals.css` (CR-011 build PR 1) | TC-243, TC-244, TC-245 | Not run | | CR-011 |
| BR-016 | FR-101 | | UC-020 | US-064 | — (UI component; Appearance saves with API-010) | ADR-020 | `components/app-shell.tsx` (side menu, collapse, top bar, drawer), `components/nav-items.ts`, `components/profile-menu.tsx`, `components/use-appearance.ts`, `components/use-sign-out.ts`, `components/ui/` (`tooltip.tsx`, `avatar.tsx`, `icons.tsx`, `segmented-control.tsx` menu form), `lib/sidebar.ts` (`msq_sidebar` cookie), `app/[locale]/(app)/layout.tsx` (cookie read on the server) (CR-011 build PR 2) | TC-247, TC-248 | Not run | | CR-011 |
| BR-016, BR-018 | FR-102 | RULE-081, EC-086 | UC-020 | US-065 | API-008, API-113 | ADR-020, ADR-016 | **Built (PR 1):** migration `20261207000000_owner_enhancements.sql` (`app_user.display_name`), `lib/display-name.ts`, `modules/auth` (`display-name.ts`, `displayName`, `setDisplayName`), `app/api/v1/me` (PATCH), `app/_server/profile.ts`, `components/profile-settings.tsx`, `components/profile-menu.tsx`, `components/ui/avatar.tsx` (grapheme letter), `modules/privacy/account-data.ts` (cleared by Delete everything) | TC-250, TC-251, TC-252 | Not run | | CR-012 |
| BR-002, BR-016 | FR-103 | | UC-003 | US-066 | API-026, API-114 | ADR-020 | **Built (PR 1):** migration `20261207000000_owner_enhancements.sql` (`agent.colour`), `lib/agent-colours.ts`, `modules/agents` (`colour`, `setColour`), `app/api/v1/agents/[agentId]/colour` (PUT), `components/agent-colour-picker.tsx`, `components/ui/agent-colour.ts` (owner's choice, else automatic), avatars, reply edges and chips in chat, Agents and Usage | TC-253, TC-254, TC-255 | Not run | | CR-012 |
| BR-018 | FR-104 | RULE-079, RULE-064, EC-080, EC-081, EC-082, EC-083 | UC-021 | US-067 | API-030, API-038, API-039, API-050, API-055, API-066, API-077, API-082, API-092, API-107 | ADR-021 | **Built (PR 2):** `components/ui/toast.tsx` (`useUndo`, `usePendingDeletes`: Undo button, one Undo at a time, delayed send, keep-alive on `pagehide` / hidden / another page), `components/api-client.ts` (`keepalive`), `components/trash-events.ts`; Undo on `thread-view.tsx`, `knowledge-files.tsx`, `kb-manager.tsx`, `coordinator-screens.tsx` (tasks, notes), `meeting-screens.tsx`; delayed delete on `tracking-screens.tsx`, `agent-delete.tsx` (hidden in `agent-list.tsx`) | TC-256, TC-257, TC-258, TC-259, TC-260, TC-261, TC-262, TC-263 | Not run | | CR-012 |
| BR-022, BR-020 | FR-105 | | UC-022, UC-001 | US-070, US-071 | API-024, API-105 | ADR-002 | **Built (PR 3; progress.md §3ad):** `lib/table-sort.ts`, `components/ui/table.tsx` (sortable headers, `aria-sort`, phone "Sort by"), `components/ui/table-sort-controls.tsx`, `components/ui/filter-bar.tsx`, `components/ui/use-query-update.ts`, `modules/usage` (`agentId` / `modelId` per-day filters), `modules/privacy/activity.ts` (event, from / to in the owner's zone, `order`, filters in the cursor), `lib/time/local.ts` (`localDateRange`), `app/[locale]/(app)/usage`, `app/[locale]/(app)/settings/activity`; tests `tests/integration/usage-activity-filters.test.ts`, `tests/e2e/25-usage-activity-tables-chart.spec.ts`, `src/lib/table-sort.test.ts`, `src/components/ui/table.test.ts`, `tests/contract/openapi.test.ts` | TC-270, TC-271, TC-273 | Not run | | CR-012 |
| BR-022, BR-019 | FR-106 | | UC-022 | US-070 | API-024 | ADR-020 | **Built (PR 3; progress.md §3ad):** `lib/usage-chart.ts` (month fill, scale, layout), `components/usage-daily-chart.tsx` (own SVG, cost / tokens, summary, tooltip), `styles/globals.css` (`bar-grow`); tests `src/lib/usage-chart.test.ts`, `tests/e2e/25-usage-activity-tables-chart.spec.ts` | TC-272 | Not run | | CR-012 |
| BR-018 | FR-107 | RULE-082, RULE-064, RULE-075, RULE-077, EC-085 | UC-021 | US-068 | API-106, API-115 | ADR-002 | **Built (PR 2):** `modules/privacy` (`TrashService.restoreMany`, `bulkRestoreSchema`), `app/api/v1/trash/restore` (POST, 30/min), `components/trash-list.tsx` (tick boxes, select all on the page, Restore selected, results list) | TC-264, TC-265, TC-266 | Not run | | CR-012 |
| BR-003, BR-007 | FR-108 | RULE-080, RULE-018, EC-084 | UC-004 | US-069 | API-034, API-037, API-038 | ADR-002 | **Built (PR 1 database, PR 2 the rest):** `modules/chat` (pinned first on API-034, `pinnedAt`, `PIN_LIMIT_REACHED` on API-037, Move to Trash removes the pin), `lib/error-codes.ts`, `components/thread-list.tsx` (Pinned section, pin buttons, hint), `components/thread-view.tsx` (Pin / Unpin) | TC-267, TC-268, TC-269 | Not run | | CR-012 |
| BR-016 | FR-058 | RULE-055, EC-001 | UC-004 | US-051 | API-009, API-010, API-041 | ADR-002 | `lib/text-direction.ts` (majority language), `modules/chat/engine.ts` answer language → system prompt (slice 3; report language in slices 5/7) | TC-158, TC-159, TC-160 | Not run | | |
| BR-016 | FR-059 | RULE-027, RULE-057 | UC-020 | US-052 | API-009, API-010, API-078 | ADR-002 | `lib/time/zones.ts`, `modules/settings`, `app/_server/i18n-request.ts` (slice 1; schedules slice 7); schedules keep local times on a zone change (tracking tasks and reminders, slice 7) | TC-161, TC-162 | Not run | DEF-013 | |
| BR-017 | FR-060 | RULE-058, RULE-060, EC-059 | UC-004 | US-053 | API-040, API-041 | ADR-002 | `modules/agents/baseline.ts` `DISCLAIMERS`, `withDisclaimer` (slice 2); applied by code to every web answer in `modules/chat/engine.ts` (slice 3; Telegram in slice 8, scheduled reports in slice 7); RULE-060 sourcing via the baseline prompt (manual TC-165/166); protected `sources_rule` baseline and web lookups for regulation sources (slice 4); scheduled tracking reports and daily-report summaries end with the disclaimers (slice 7) | TC-163, TC-164, TC-165, TC-166 | Not run | | |
| BR-017 | FR-061 | RULE-059, EC-042 | UC-004 | US-054 | API-041 | ADR-002 | `modules/agents/baseline.ts` `no_securities_advice` in the Finance system prompt (slice 2); verified in chat calls (slice 3; answer content is manual TC-167/168) | TC-167, TC-168 | Not run | | |
| BR-017 | FR-062 | RULE-058, RULE-060, EC-059 | UC-004 | US-053 | API-041 | ADR-002 | `modules/chat/engine.ts` + `modules/agents/baseline.ts` (slice 3); protected `sources_rule` baseline and web lookups for regulation sources (slice 4) | TC-163, TC-164, TC-165, TC-166 | Not run | | |
| BR-020 | FR-063 | RULE-065, RULE-066, EC-046 | UC-001 | US-001 | API-002, API-003, API-004, API-005, API-006, API-008 | ADR-004 | `modules/auth`, `app/api/v1/auth/*`, `app/api/v1/me`, `components/sign-in-flow.tsx`, `scripts/create-owner.ts` (slice 1); phase 08: `components/one-time-code-input.tsx` and `one-time-code.ts` (DEF-023, ENH-002); lockout e-mail sent by the `email.lockout` job (slice 5); phase 08 fixes: 12-hour maximum from `user_session.created_at` (`AuthService.authenticate`, `SESSION_MAX_HOURS`; TD-057), cookie `__Host-msq_session` (`lib/cookies.ts`; TD-059) | TC-001, TC-002, TC-003, TC-004, TC-005, TC-200, TC-205, TC-211 | Not run | DEF-014, DEF-023 | CR-005, CR-007, CR-008 (ENH-002, DEV-101) |
| BR-018 | FR-064 | RULE-063 | UC-021 | US-055 | API-102, API-103 | ADR-006, ADR-007, ADR-004 | `modules/privacy/export.ts` (ZIP of JSON per area + original documents, extracted text, transcripts and kept audio; secret tables excluded, secret and chat-id columns removed), `modules/privacy/data-rights.ts` (one export at a time, `privacy.export` job, presigned link until 7 days after ready, nightly expiry, ready/failed alerts), `lib/storage/object-store.ts` `presignGet`, `app/api/v1/privacy/exports` (API-102, API-103), `components/privacy-centre.tsx`, `app/[locale]/(app)/settings/privacy` (slice 9); phase 08 fixes: API-102 needs `X-Reauth-Token`, checked before the idempotency record and the daily limit (TD-058), 15-minute download links `EXPORT_LINK_SECONDS` (TD-060), 512 MB content cap `EXPORT_MAX_BYTES` (TD-046) | TC-169, TC-170, TC-203, TC-204 | Not run | SEC-006, SEC-011 | CR-007 |
| BR-018 | FR-065 | RULE-062, EC-036 | UC-021 | US-056 | API-007, API-104 | ADR-007 | `modules/privacy/data-rights.ts` (re-auth + exact phrase in ar/en; one transaction: account `deleting`, every account table purged in `modules/privacy/account-data.ts` PURGE_ORDER incl. secrets, channel links, queued jobs and notifications; ~~other sessions signed out~~ (CR-017 B4: only the ticked categories, no sign-out, see the CR-017 row); defaults re-seeded; receipt with backups purge-by +30 days), `privacy.delete_everything` job deletes every R2 object under the account prefixes (`lib/storage/object-store.ts` `list`) and reactivates the account; job claim allowed while `deleting` (`jobs/repo.ts`), `app/api/v1/privacy/delete-everything` (API-104), `components/privacy-centre.tsx` (slice 9) | TC-171, TC-172, TC-173 | Not run | DEF-007, SEC-002 | CR-005 |
| BR-018 | FR-066 | RULE-012, RULE-061 | UC-002, UC-007 | US-005 | API-013, API-022 | ADR-010 | `modules/privacy`, `app/_server/processors.ts` (slice 1) | TC-017, TC-018, TC-019 | Not run | | |
| BR-018, BR-020 | FR-067 | RULE-072 | UC-001 | US-057 | API-002, API-003, API-005, API-105 | ADR-004, ADR-013 | `modules/auth` activity-log writes (slice 1); 365-day purge in the nightly job (`modules/privacy/retention.ts`, slice 5); log view API-105 slice 9 Slice 9: `modules/privacy/activity.ts` ActivityLogService, `app/api/v1/activity-log` (API-105), `app/[locale]/(app)/settings/activity`; `export_requested`, `export_downloaded`, `delete_everything` written by `modules/privacy/data-rights.ts`. | TC-174, TC-188 | Not run |  |  |
| BR-021 | FR-068 | RULE-007, RULE-009, EC-007, EC-052, EC-053 | UC-004 | US-013 | API-041 | ADR-001 | `components/thread-view.tsx`, `components/chat-composer.tsx` responsive at 360 px (slice 3; upload/rating slice 4; voice slice 6) | TC-037, TC-038, TC-039, TC-040, TC-181 | Not run | | |
| BR-041, BR-007 | FR-095 | RULE-074, RULE-016, RULE-020, RULE-064, EC-073 | UC-023, UC-009 | US-058 | API-049, API-050, API-057, API-107 | ADR-019, ADR-001 | `app/[locale]/(app)/knowledge` (layout + Files, Knowledge items, Suggestions tabs; `/documents` and `/kb` redirect), `components/knowledge-tabs.tsx`, `components/knowledge-files.tsx`, `components/kb-manager.tsx` (`tab`), `modules/documents` `onKnowledgeReady` → `modules/kb` `fromDocument` (automatic add), `kbItemCount`, `modules/privacy/trash.ts` (knowledge files only); migration `20261204000000` backfill (D-1..D-3); tests `tests/integration/knowledge-files.test.ts` (TC-214, TC-232), `knowledge-files-migration.test.ts` (TC-240), e2e `09-knowledge.spec.ts` (TC-213) (CR-009 part 1, §3s) | Not run | | CR-009 |
| BR-041 | FR-096 | RULE-076, RULE-017, RULE-067, EC-074, EC-075 | UC-023 | US-059 | API-110, API-111, API-054 | ADR-019 | `document.access_scope` + `document_agent`, `kb_item.source_document_id` / `proposal.source_document_id` and the access triggers in migration `20261204000000`; `modules/documents` `setAccess`/`getAccess`, `app/api/v1/documents/[documentId]/access` (API-110, API-111), `modules/kb` (file items follow the file, 409 RULE-076; access read per section, EC-074), `modules/agents/repo.ts` transfer (EC-075, D-9), `components/access-picker.tsx` (one picker for files and items); tests `tests/integration/knowledge-files.test.ts` (TC-220..TC-224), `tests/supabase/knowledge-files.test.ts`, e2e `09-knowledge.spec.ts` (TC-220, TC-221) (CR-009 part 1, §3s) | Not run | | CR-009 |
| BR-041 | FR-097 | RULE-077, RULE-020, RULE-064, EC-068, EC-069, EC-070, EC-071, EC-072, EC-078, EC-087, EC-088, EC-089 | UC-023 | US-060 | API-046, API-107 | ADR-019 | `modules/documents` (ENH-005 name lock and Replace; CR-009: the replacement takes the old file's access and its items are relinked, D-4; restore with replace relinks into the restored file, DEV-105), `components/knowledge-files.tsx` + `name-conflict-dialog.tsx`; tests `tests/integration/document-names.test.ts`, `knowledge-files.test.ts` (TC-226), e2e `18-document-names.spec.ts` (CR-009 part 1, §3s) | TC-225, TC-226, TC-227, TC-228, TC-229, TC-230, TC-231, TC-290, TC-291, TC-292, TC-293, TC-294 | Not run | DEF-032 | CR-009, CR-014 |
| BR-041, BR-005, BR-018 | FR-098 | RULE-074, RULE-075, EC-065, EC-066, EC-067 | UC-007 | US-061 | API-046, API-041, API-038, API-039, API-050, API-107 | ADR-019, ADR-006 | `document.thread_id`, `document_purpose_thread_ck`, `app.document_attachment_follows_thread` (migration `20261204000000`); `modules/documents` (attachment needs a live thread, reuse within the thread, 409 RULE-075 on delete/restore alone), `modules/chat` (Trash/restore with the thread, 30-day and retention purge of rows and stored files), `components/chat-composer.tsx` (`threadId`); tests `tests/integration/knowledge-files.test.ts` (TC-215..TC-219), `documents.test.ts` (TC-217), e2e `09-knowledge.spec.ts` (TC-215), `18-document-names.spec.ts` (TC-216) (CR-009 part 1, §3s) | Not run | | CR-009 |
| BR-041, BR-007, BR-013 | FR-099 | RULE-078, RULE-020, RULE-024, RULE-025, EC-076, EC-077, EC-079 | UC-024 | US-062 | API-041, API-112, API-058, API-100 | ADR-019, ADR-012 | `proposal.source_message_id` / `answer_message_id` / `choice`, origin and source `chat`, `channel_action` kind `kb_question` (migration `20261205000000`); `modules/kb/chat-statements.ts` (statements, RULE-069 guard), `modules/kb` `checkChat` (job `kb.chat_check`, RULE-017 candidates, RULE-020 check, EC-079 retry), `cards`, `answer` (API-112, `app/api/v1/kb/proposals/[proposalId]/answer`), `askedInChat` (OQ-19, daily report); `modules/chat` (`knowledgeQuestions`, `moreKnowledgeQuestions` on API-041, live event `message.knowledge`); `modules/channels` (`telegram.kb_question` card, `kq:` buttons, `editMessageText`); `components/message-extras.tsx` `KnowledgeQuestions`, `components/kb-manager.tsx` (Suggestions choices); tests `tests/integration/knowledge-chat-question.test.ts`, `src/modules/kb/chat-statements.test.ts`, `src/modules/channels/compose.test.ts`, `tests/supabase/knowledge-chat-question.test.ts`, e2e `09-knowledge.spec.ts` (TC-233) (CR-009 part 2, §3t) | TC-233, TC-234, TC-235, TC-236, TC-237, TC-238, TC-239, TC-242 | Not run | | CR-009 |
| BR-030 | FR-080 (v2) | — | — | US-090 | — (v2) | ADR-016 | | — | — | | |
| BR-030, BR-031 | FR-081 (v2) | — | — | US-091 | — (v2) | ADR-016 | | — | — | | |
| BR-031 | FR-082 (v2) | — | — | US-090 | — (v2) | ADR-016 | | — | — | | |
| BR-032 | FR-083 (v2) | — | — | US-090 | — (v2) | ADR-016 | | — | — | | |
| BR-033 | FR-084 (v2) | — | — | US-090 | — (v2) | ADR-016 | | — | — | | |
| BR-034 | FR-085 (v2) | — | — |  | — (v2) | ADR-016 | | — | — | | |
| BR-031, BR-034 | FR-086 (v2) | — | — | US-090 | — (v2) | ADR-016 | | — | — | | |
| BR-036 | FR-087 (v2) | — | — | US-092 | — (v2) | ADR-016 | | — | — | | |
| BR-035 | FR-088 (v2) | — | — |  | — (v2) | ADR-015, ADR-016 | | — | — | | |
| BR-035 | FR-089 (v2) | — | — |  | — (v2) | ADR-015, ADR-016 | | — | — | | |
| BR-035 | FR-090 (v2) | — | — |  | — (v2) | ADR-015, ADR-016 | | — | — | | |
| BR-037 | FR-091 (v2) | — | — | US-091 | — (v2) | ADR-016 | | — | — | | |
| BR-038 | FR-092 (v2) | — | — | US-091 | — (v2) | ADR-016 | | — | — | | |
| BR-038 | FR-093 (v2) | — | — |  | — (v2) | ADR-016 | | — | — | | |
| BR-039 | FR-094 (v2) | — | — |  | — (v2) | ADR-016 | | — | — | | |
| BR-001..BR-022 (all v1) | NFR-001 | | | | API-041, API-044 | ADR-001, ADR-002, ADR-005, ADR-017 | `modules/chat/engine.ts` (partial text written every ~150 ms, first piece immediately), `modules/chat/live.ts` (slice 3; measured in phase 08) | TC-175 | Not run | | |
| BR-001..BR-022 (all v1) | NFR-002 |  |  |  | API-108, API-109 | ADR-007, ADR-012 | `jobs/runner.ts` (15 s tick, claim with SKIP LOCKED, start at once with `after()`), `modules/coordinator` reminder jobs (slices 5-6; measured in phase 08) | TC-176 | Not run |  |  |
| BR-001..BR-022 (all v1) | NFR-003 |  |  |  | API-001 | ADR-005, ADR-007, ADR-013 | `lib/health.ts` API-001, job retries and dead-letter alerts in `jobs/runner.ts` (slices 0, 5; uptime monitoring phase 09) | TC-274, TC-275 | Not run |  | CR-013 |
| BR-018, BR-020 | NFR-004 | | | | API-002, API-003, API-007 | ADR-004, ADR-014 | `modules/auth` (MFA, lockout, idle timeout, CSRF), `lib/rate-limit.ts` (slice 1) | TC-276 | Not run | SEC-001, SEC-003, SEC-005, SEC-006, SEC-008, SEC-009, SEC-010, SEC-013, SEC-014, SEC-015, SEC-016, SEC-017 | CR-013 |
| BR-018 | NFR-005 | | | | API-014, API-015 | ADR-014 | `lib/crypto/envelope.ts`, `lib/crypto/secrets.ts` (slice 1) | TC-277 | Not run | SEC-012 | CR-013 |
| BR-018 | NFR-006 |  |  |  | API-041 | ADR-009, ADR-010 | `modules/web/untrusted.ts` and `modules/web/guard.ts` (untrusted blocks, query guard), `modules/agents/baseline.ts` (protected safety baseline), no state-changing model tools (slices 2-4) | TC-178 | Not run | SEC-004, SEC-007 |  |
| BR-018 | NFR-007 | | | | API-013, API-022 | ADR-005, ADR-006, ADR-010 | `modules/settings/processors.ts`, `app/_server/processors.ts` (slice 1) | TC-278 | Not run | SEC-002, SEC-011 | CR-013 |
| BR-018 | NFR-008 | | | | — (logging component) | ADR-010, ADR-013 | `src/lib/logger.ts`, `src/lib/http.ts` (slice 0) | TC-279, TC-280 | Not run | | CR-013 |
| BR-016, BR-021 | NFR-009 |  |  |  | — (UI component) | ADR-001 | jsx-a11y lint (slice 0), axe checks with no serious/critical violations in every e2e spec, ar/en (slices 0-9; full check TC-177 in phase 08) | TC-177 | Not run |  | CR-012 |
| BR-016 | NFR-010 | | | | — (UI, i18n component) | ADR-001, ADR-008 | `messages/`, `scripts/check-i18n.mjs` (slice 0) | TC-281, TC-282 | Not run | | CR-013 |
| BR-019 | NFR-011 |  |  |  | API-024 | ADR-005 (cost: tech-options §5) | `modules/usage` cost meter, budget alerts and hard stop (slices 5, 9); hosting cost watched in phase 09 (TD-032) | TC-283 | Not run |  | CR-013 |
| BR-019 | NFR-012 | | | | API-024, API-041 | ADR-003, ADR-010 | `modules/chat/engine.ts` `fit` (8,000-token cap, last 20 messages + summary), `modules/ai/gateway.ts` `estimateTokens` (slice 3); phase 08: per-provider budget `modules/ai/context-budget.ts`, `modules/web/tool.ts`, `modules/retrieval` (DEF-022) | TC-179, TC-209 | Not run | DEF-022 | CR-008 |
| BR-001..BR-022 (all v1) | NFR-013 |  |  |  | — (capacity: DB, R2) | ADR-003, ADR-006 | indexes per access path in `supabase/migrations/*`, R2 for files (slices 0-9; measured in phase 08, TD-024) | TC-284 | Not run |  | CR-013 |
| BR-001..BR-022 (all v1) | NFR-014 |  |  |  | — (backup workflow, phase 09) | ADR-018 | deletion receipt with backups purge-by date (`public.deletion_request`, slice 9); nightly backup workflow and restore drill in phase 09 (ADR-018) | TC-285 | Not run |  | CR-013 |
| BR-021 | NFR-015 |  |  |  | — (UI component) | ADR-001 | responsive layouts checked at 360 px in the phone e2e project (slices 1-9) | TC-181 | Not run |  |  |
| BR-002 | NFR-016 |  |  |  | API-027, API-015 | ADR-010, ADR-015, ADR-016 | `modules/ai/language-models.ts` provider adapters, `modules/notifications` channel adapters (ADR-015), agents by configuration (slices 1-8) | TC-286 | Not run |  | CR-013 |
| BR-001..BR-022 (all v1) | NFR-017 |  |  |  | API-002..API-005, API-015, API-016, API-098 | ADR-001, ADR-004, ADR-010 | OpenRouter PKCE connect, key test before save, mention autocomplete, confirmation cards (slices 1-8; usability check in phase 08) | TC-287 | Not run |  | CR-013 |
| BR-005 | NFR-018 | RULE-083, RULE-084 | | | API-093, API-085 | ADR-008 | `modules/ai/speech.ts` (Whisper large v3 on Groq; language hint), measured on the owner's samples in phase 08 (slice 6); CR-015: language always sent, Arabic vocabulary hint | TC-180, TC-282 | Not run (TC-282 UAT-28: about 65 %) | DEF-036 | CR-015 |
| BR-013 | NFR-019 | | | | API-100 | ADR-012 | `modules/channels` (Telegram data only used to answer the owner, never for AI training; no training features), public privacy policy `app/[locale]/privacy` (draft for owner review) (slice 8) | TC-288 | Not run | | CR-013 |
| BR-001..BR-022 (all v1) | NFR-020 |  |  |  | API-094, API-067, API-105 | ADR-013 | `lib/logger.ts` structured logs without content, notification centre with delivery failures, activity log API-105, job run history (slices 0-9) | TC-289 | Not run |  | CR-013 |
| BR-018, BR-020 | NFR-021 | | UC-001 | US-001, US-002 | API-002, API-003, API-007, API-015 | ADR-001, ADR-004 | `components/form-fields.ts` (no-autofill props, `secretInputProps`), `components/one-time-code-input.tsx`; guard test `components/form-fields.test.ts`, e2e `16-no-autofill.spec.ts` (phase 08, DEF-018) | TC-210 | Not run | DEF-018, DEF-023 | CR-008 |
| BR-016 | NFR-022 | | | US-063, US-064 | — (UI component) | ADR-020 | **Partial (build PRs 1 and 2 of 3):** tokens, fonts, motion and reduced motion in `styles/globals.css`; `components/ui/` (`button.tsx`, `segmented-control.tsx`, `logo.tsx`); icons from `scripts/generate-icons.mjs` (`app/icon.svg`, `favicon.ico`, `apple-icon.png`, `app/manifest.ts`, `public/icons`, `public/brand`); e-mail wordmark (`channels/email/resend.ts`); raw-hex lint rule. Side menu, profile menu, drawer, Tooltip, Avatar and icons: **built in PR 2** (`components/app-shell.tsx`, `components/profile-menu.tsx`, `components/ui/`); **PR 3a** (`feat/screens-restyle`): shared Card, page header, fields, chips, agent colours and avatars, chat bubbles, Dialog and ConfirmDialog, Toast, Skeleton, EmptyState, tab track, Toggle, Table (`components/ui/`); Chat, Knowledge, Coordinator, Home and Sign-in on tokens; **PR 3b** (`feat/screens-restyle-2`): every remaining screen on tokens, shared Table on every table (activity, usage, notification preferences), DEV-117 remap removed (TD-069 closed), palette lint rule | TC-245 (also 1280 / 390 px, dialog and toast open: `21-screens-restyle.spec.ts`), TC-246 (dialog, toast, typing dots, tab indicator), TC-249; tables and remaining screens at 1280 / 390 px: `22-screens-restyle-tables.spec.ts` | Not run | | CR-011 |
| BR-042 | FR-109 | RULE-085, EC-095, EC-096, EC-097, EC-098 | UC-004 | US-093 | — | ADR-010 | `modules/agents/baseline.ts` key `confidentiality` and `CONFIDENTIALITY_DECLINE`; answer check `modules/agents/confidentiality.ts` (`AnswerGuard`, `findCopy`), used in `modules/chat/engine.ts` (web and Telegram replies, streaming) and `modules/scheduler/service.ts` (tracking reports) (slice A3). Tests: `agents/baseline.test.ts`, `agents/confidentiality.test.ts`, `tests/integration/agent-confidentiality.test.ts`, `telegram.test.ts`, `scheduler.test.ts` | TC-303, TC-304, TC-305, TC-306, TC-178 | Not run (CI parts pass; TC-304 and TC-306 real-model runs are manual on staging) | | CR-016 |
| BR-018 | FR-110 | RULE-086, EC-099, EC-100 | UC-021 | US-094 | API-116, API-103 | ADR-007, ADR-006 | Built (slice A4, `feat/ENH-003-004-export`): `modules/privacy/data-rights.ts` (`cancelExport`, conditional `building`/`ready` updates, stray-ZIP clean-up), `app/api/v1/privacy/exports/[exportId]/cancel/route.ts` (API-116), `components/privacy-centre.tsx` (hint, Cancel, confirmation), `supabase/migrations/20261214000000_export_cancelled.sql`, `20261214010000_activity_export_cancelled.sql`, `messages/*.json`. Tests: `tests/integration/export-cancel-readable.test.ts`, `export-cancelled-migration.test.ts`, `tests/e2e/15-usage-privacy.spec.ts` | TC-307, TC-308, TC-309 | Not run | | CR-016 |
| BR-018 | FR-111 | RULE-087, EC-101, EC-102 | UC-021 | US-095 | API-102 | ADR-007 | Built (slice A4): `modules/privacy/export.ts` (readable copies, README.html, manifest), `export-readable.ts` (CSV, time zone, names, index), `export-pdf.ts` (`@react-pdf/renderer`, IBM Plex Sans Arabic), `scripts/export-pdf-proof.ts`, `next.config.ts` (font files in the job functions). Tests: `tests/integration/export-cancel-readable.test.ts`, `privacy-usage.test.ts` (TC-169) | TC-310, TC-311, TC-312, TC-313, TC-169 | Not run | | CR-016 |
| BR-020 | FR-112 (CR-016 design, superseded by CR-017: see the row below) | ~~RULE-088~~, EC-103, EC-104, EC-105, EC-106 | UC-025, UC-001 | US-096, US-001 | API-002, API-007, API-008, API-117, API-118, API-119 | ADR-004, ADR-016 | Superseded by CR-017 (slice A5 code replaced in PR #88 by slices B1 and B2; see the rows below) | TC-314, TC-315, TC-316, TC-317, TC-318, TC-001 | Superseded | SEC review pending (phase 07 agent) | CR-016 |
| BR-012 | FR-113, NFR-023 | EC-107, EC-108 | UC-020 | US-097, US-039 | API-094, API-095, API-096 | ADR-017 | Built (slice A1, `fix/DEF-038-notification-count`): `components/notification-state.tsx` (shared count, `notification.created` subscription, 60-second refresh via `lib/notification-refresh.ts`), `components/notification-centre.tsx`, `components/app-shell.tsx`, `app/[locale]/(app)/layout.tsx`, `modules/notifications/service.ts` + `repo.ts` (broadcast, EC-107), `modules/chat/live.ts`; tests `tests/e2e/28-notification-count.spec.ts`, `tests/integration/notifications.test.ts`, `src/lib/notification-refresh.test.ts` | TC-319, TC-320 | Not run | DEF-038 (issue #80) | CR-016 |
| BR-001 | FR-001 (aliases, CR-016) | RULE-006, RULE-067, EC-109 | UC-003 | US-007 | API-026 | ADR-002 | `modules/agents/builtins.ts`, `modules/agents/alias-update.ts`, `scripts/update-builtin-aliases.ts` (slice A2; staging update not yet run) | TC-322, TC-323 | Not run | ENH-015 | CR-016 |
| BR-016 | NFR-009, NFR-015 (voice switch, CR-016) | RULE-083 | UC-006 | US-018 | — | ADR-020 | None: the code already uses `--accent-ink`; design-system §8.6 corrected | TC-321 | Not run | ENH-012 | CR-016 |
| BR-020 | FR-114 | RULE-089, RULE-090, RULE-094, RULE-066, EC-110..EC-117, EC-129, EC-132 | UC-001 | US-098, US-001 | API-002, API-003, API-007, API-120, API-121, API-123 | ADR-004, ADR-011, ADR-016 | Built (slice B1, PR #88 rework; phase 07 re-review before merge): `modules/auth` (`service.ts`, `email-code.ts`, `repo.ts`, `schemas.ts`, `auth-provider.ts`, `supabase-auth-provider.ts`), `lib/crypto/request-signature.ts` (`verifyStandardWebhook`), `lib/logger.ts` (code redaction), `channels/email/resend.ts` (`sendSecurityCode`), routes `app/api/v1/auth/sign-in`, `mfa/verify`, `mfa/email-code`, `email-code`, `reauthenticate`, `webhooks/auth-email`; `components/sign-in-flow.tsx`, `reauth-code-field.tsx`, `reauth-form.tsx`, `one-time-code.ts`; migration `20261215000000_sign_in_security.sql`. Tests: `tests/integration/sign-in-security.test.ts`, `code-secrecy.test.ts`, `auth.test.ts`, `sign-in-security-migration.test.ts`, `modules/auth/email-code.test.ts`; e2e `02-sign-in.spec.ts`, `17-one-time-code.spec.ts` | TC-324, TC-325, TC-326, TC-327, TC-328, TC-329, TC-330, TC-331, TC-332, TC-333, TC-336, TC-337, TC-351 | Pass (local: integration and e2e; the e2e harness now clears the e-mailed-code history between specs, B-C4 fixed, full chromium-desktop suite 172 passed) | SEC-018 (closed, R-19), SEC-019 (open, B-C2), SEC-027 (fixed), SEC-028, SEC-029, SEC-030 (Low, open) | CR-017 |
| BR-020 | FR-112 (reworked, CR-017: simple switch, no password or code, new QR code on every switch-on, activity entry only) | RULE-091, RULE-094, EC-103, EC-105, EC-106, EC-118, EC-119, EC-130, EC-131, EC-143, EC-144, EC-145 | UC-025, UC-001 | US-096, US-098 | API-008, API-117, API-118, API-119 | ADR-004, ADR-016 | Built (slice B2, PR #88 rework): `modules/auth/service.ts` (`startAuthenticator`, `confirmAuthenticator`, `disableAuthenticator`), routes `app/api/v1/auth/mfa/enable`, `mfa/enable/confirm`, `mfa/disable`; `app/_server/profile.ts` (`authenticatorAppEnabled`); `components/authenticator-settings.tsx`, `authenticator-state.tsx`, `app/[locale]/(app)/settings/page.tsx`; API-004/005 routes removed. Tests: `tests/integration/sign-in-security.test.ts` (TC-338..TC-341, TC-360), `sign-in-security-migration.test.ts` (TC-335); e2e `29-second-factor.spec.ts` | TC-334, TC-335, TC-338, TC-339, TC-340, TC-341, TC-360, TC-317 | Pass (local: integration and e2e; the e2e harness now clears the e-mailed-code history between specs, B-C4 fixed, full chromium-desktop suite 172 passed) | SEC-020 (closed), SEC-021 (superseded), SEC-024 (closed), SEC-025 (open, B-C1), SEC-026 (superseded), SEC-028, SEC-029 (Low, open); R-22 accepted | CR-016, CR-017 |
| BR-020 | FR-115 (checks first, then the code) | RULE-092, RULE-096, RULE-066, RULE-094, EC-120..EC-126, EC-141, EC-142, EC-152 | UC-026 | US-099 | API-121, API-122, API-124, API-123 | ADR-004, ADR-011 | Built (slice B3, `feat/CR-017-change-password`; phase 07 review before merge): `modules/auth/service.ts` (`startPasswordChange`, `confirmPasswordChange`, `claimAndSetPassword`, `finishPasswordChange`, `sendEmailCode` `change_password`), `password-policy.ts` (8..64 after NFC, Pwned Passwords range check), `repo.ts`, `schemas.ts`, `auth-provider.ts` / `supabase-auth-provider.ts` (`setPasswordAsAdmin` `PUT /admin/users/{id}` since SEC-031; definite 4xx refusals = not changed), `jobs/handlers.ts` (`auth.revoke_sessions`), routes `app/api/v1/auth/password`, `password/confirm`, `email-code`; `components/change-password-form.tsx`, `app/[locale]/(app)/settings/page.tsx`; migration `20261216000000_password_change.sql` (not applied). Tests: `tests/integration/password-change.test.ts`, `password-change-migration.test.ts`, `code-secrecy.test.ts`, `modules/auth/password-policy.test.ts`, `supabase-auth-provider.test.ts`; e2e `30-password.spec.ts` | TC-342, TC-343, TC-344, TC-345, TC-346, TC-347, TC-359 | Pass (local: integration and e2e; TC-347 manual staging part in B5) | SEC-022 (closed in B3), SEC-028 (closed in B3), SEC-031, SEC-032, SEC-033 (fixed in the B3 review) | CR-017 |
| BR-020 | FR-116 (forgot password) | RULE-095, RULE-090, RULE-091, RULE-092, RULE-096, RULE-066, RULE-094, EC-133..EC-139, EC-152 | UC-027 | US-100 | API-125, API-126, API-127, API-128, API-123 | ADR-004, ADR-011, ADR-016 | Built (slice B3): `modules/auth/service.ts` (`requestPasswordReset` after the answer, `verifyPasswordReset`, `verifyPasswordResetAppCode`, `completePasswordReset`), `supabase-auth-provider.ts` (`setPasswordAsAdmin` `PUT /admin/users/{id}`), routes `app/api/v1/auth/password-reset`, `…/verify`, `…/app-code`, `…/complete`; `components/forgot-password-flow.tsx`, `app/[locale]/forgot-password/page.tsx`, sign-in page link. Tests: `tests/integration/password-change.test.ts` (TC-352..TC-357), `code-secrecy.test.ts`; e2e `30-password.spec.ts` | TC-352, TC-353, TC-354, TC-355, TC-356, TC-357 | Pass (local: integration and e2e) | R-23, SEC-033, SEC-034 (fixed), SEC-035, SEC-036 (accepted risk proposed) | CR-017 |
| BR-020 | FR-063, FR-115 (8 characters mandatory, forced change) | RULE-096, EC-140 | UC-001, UC-026 | US-001, US-099 | API-002, API-003, API-008, API-122, API-124 | ADR-004 | Built (slice B3): sign-in stores the length check on the challenge and the session (`password_change_required`), `app/_server/guards.ts` (`requireOwner` → `assertPasswordChangeNotRequired`), `app/_server/session.ts` (`currentUser` redirects to the change screen), `app/[locale]/change-password/page.tsx`, `app/_server/profile.ts` (`Me.passwordChangeRequired`), `scripts/create-owner.ts` (8..64). Tests: `tests/integration/password-change.test.ts` (TC-358), e2e `30-password.spec.ts` | TC-343, TC-358 | Pass (local: integration and e2e) | | CR-017 |
| BR-020 | FR-063 (CR-017: password and a code, no forced app set-up) | RULE-089, RULE-090, RULE-091, EC-129 | UC-001 | US-001, US-098 | API-002, API-003, API-004 and API-005 deprecated, API-120 | ADR-004 | Built (slice B1, PR #88): see FR-114 row; password-only path and API-004/005 removed | TC-001, TC-211, TC-325, TC-334 | Pass (local) | SEC-018 (closed, R-19), SEC-027 (fixed), SEC-030 | CR-017 |
| BR-018 | FR-065 (CR-017: tick box per category, summary before the phrase, no session signed out; sign-in settings kept) | RULE-093, RULE-062, EC-127, EC-128, EC-146..EC-151 | UC-021 | US-056 | API-104, API-007 | ADR-007, ADR-016 | Built (slice B4): `modules/privacy/account-data.ts` (`PURGE_PLAN` per category, `NEVER_REMOVED`, `JOB_CANCEL_RULES`, `sweepPlan`), `modules/privacy/data-rights.ts` (categories, no sign-out, scoped sweep), `components/delete-categories-picker.tsx` + `components/privacy-centre.tsx` (tick → summary → phrase → password and code), migration `20261218000000_delete_by_category.sql` (not applied); tests `tests/integration/delete-by-category.test.ts`, `tests/integration/delete-by-category-migration.test.ts`, `src/modules/privacy/account-data.test.ts`, `tests/e2e/99-delete-everything.spec.ts`; DEV-182..DEV-189; phase 07 B4 review: per-category late-insert refusal on 12 tables and `409 CONFLICT` (`lib/errors.ts`, SEC-045), deliveries about removed data cancelled (SEC-046), re-authentication for every deletion in the dialog (SEC-047), export without `sweep_prefixes` (SEC-050) | TC-172, TC-348, TC-349, TC-361, TC-362, TC-363 | Pass (local: unit, integration and e2e) | SEC-023 (closed in B1/B2), SEC-045, SEC-046, SEC-047, SEC-050 (fixed), SEC-048 (accepted risk proposed), SEC-049, SEC-051, SEC-053 (Info), SEC-052 (Info, TD-077) | CR-017 |
| BR-018, BR-020 | FR-067 (CR-017: events `mfa_disabled`, `password_changed`, `password_reset`, sign-in method; no alert for the switch) | RULE-072 | UC-001, UC-025, UC-026, UC-027 | US-057 | API-003, API-117, API-119, API-124, API-128 | ADR-004 | Built (B1/B2 in PR #88; B3: `password_changed`, `password_reset` in `modules/privacy/activity.ts` and the activity labels) | TC-338, TC-339, TC-342, TC-352 | Pass (local) | | CR-017 |
| BR-018, BR-020 | NFR-004 (CR-017: e-mailed code as second step; minimum length 8; Supabase settings C-1, C-2, C-4, C-15, C-16 before production) | RULE-089, RULE-096 | UC-001 | US-001 | API-002, API-003, API-007, API-123 | ADR-004, ADR-016 | Partly built (B1/B2 in PR #88, B3 minimum length 8 and forced change; B5 Supabase settings to come) | TC-325, TC-337, TC-358, TC-276 | Not run | SEC-018 (closed, R-19: e-mail is not a NIST AAL2 channel), SEC-019, SEC-027, SEC-030 | CR-017 |
| BR-020 | NFR-024 | RULE-090, EC-110 | UC-001 | US-098 | API-002, API-120, API-121 | ADR-011 | Partly built (B1/B2 in PR #88; slices B1, B5) | TC-331, TC-350 | Not run | | CR-017 |
| BR-018, BR-020 | NFR-025 (one-time codes never leak) | RULE-094, EC-132 | UC-001, UC-026, UC-027 | US-098, US-099, US-100 | API-002, API-003, API-007, API-118, API-120..API-128 | ADR-004, ADR-011 | Built for B1/B2 (PR #88): `lib/logger.ts` censor, `modules/auth/email-code.ts`, activity allow-list in `modules/auth/service.ts`; guard tests `tests/integration/code-secrecy.test.ts`, `modules/auth/email-code.test.ts`; B3 extends the guard to API-121 `change_password`, API-122, API-124..API-128 | TC-351 | Pass (local) | | CR-017 |
| BR-020 | FR-115, FR-116, FR-063 (CR-018: policy RULE-097, 8 to 20 characters with four character types, English characters only; forced change for any non-compliant password) | RULE-097, RULE-096, RULE-092, RULE-095, EC-120, EC-138, EC-140, EC-153..EC-159, EC-161, EC-162 | UC-001, UC-026, UC-027 | US-099, US-100, US-101 | API-002, API-003, API-122, API-124, API-128 | ADR-004 | Built (PR #92, slice B3b, phase 07 review before merge): `lib/password-policy.ts` (one shared definition, DEV-172), `modules/auth/password-policy.ts`, `service.ts` (`policyReasons`, sign-in `passwordChangeRequired`), `owner-setup.ts` / `scripts/create-owner.ts`, `schemas.ts`. Tests: `password-policy.test.ts`, `password-change.test.ts`, e2e `30-password.spec.ts` | TC-343, TC-357, TC-358, TC-364, TC-365, TC-366, TC-370, TC-371, TC-372, TC-373 | Pass (local: unit, integration and e2e) | R-24, SEC-039 (fixed), SEC-040 (fixed) | CR-018 |
| BR-020 | FR-117 (CR-018: rules listed under the field, live status, button blocked, same rules on the server, Arabic and English messages, every password screen and `owner:create`) | RULE-098, RULE-097, EC-160, EC-162, EC-163 | UC-026, UC-027 | US-101 | API-122, API-124, API-128 | ADR-004 | Built (PR #92, slice B3b): `components/password-rules.tsx` (rules list, live status, confirm hint), `change-password-form.tsx`, `forgot-password-flow.tsx`, `messages/{ar,en}.json` `passwordRules`. Tests: `password-policy.test.ts`, `password-change.test.ts`, e2e `30-password.spec.ts` (EN, AR 360 px) | TC-367, TC-368, TC-369, TC-373 | Pass (local: unit, integration and e2e) | SEC-038 (fixed), SEC-039 (fixed) | CR-018 |
| BR-020 | FR-118 (CR-018: the save result is never unknown; replaces DEV-170) | RULE-099, EC-164..EC-169 | UC-026, UC-027 | US-102 | API-124, API-128, API-129, API-008 | ADR-004, ADR-014 | Built (PR #92, slice B3b): `service.ts` (`saveNewPassword`, `checkPasswordSave`, `finishPasswordSave`, `passwordSaveStatus`), `repo.ts`, `supabase-auth-provider.ts` (answer classes, per-call time-out), `jobs/handlers.ts` (`auth.password_save_check`), route `auth/password/save-status`, `components/password-save-status.tsx`; migration `20261217000000_password_save_check.sql` (not applied). Tests: `password-change.test.ts`, `supabase-auth-provider.test.ts`, `password-save-migration.test.ts`, e2e `30-password.spec.ts` | TC-374, TC-375, TC-376, TC-377, TC-378, TC-368 | Pass (local: unit, integration and e2e) | SEC-037, SEC-040 (fixed), SEC-041, SEC-042 (accepted risk proposed), SEC-043, SEC-044 (Info) | CR-018 |
| BR-018, BR-020 | NFR-026 (CR-018: save check within 30 s, background at least every 2 minutes, no password in clear, sealed copy at most 24 h, exactly once) | RULE-099, RULE-094, EC-166, EC-168, EC-169 | UC-026, UC-027 | US-102 | API-124, API-128, API-129 | ADR-004, ADR-014 | Built (PR #92, slice B3b): sealed copy (ADR-014 envelope) only while pending, deleted with the result or at 24 h; job payload = attempt id. Tests: `password-change.test.ts` TC-377, TC-378; `code-secrecy.test.ts` TC-379; `password-save-migration.test.ts` | TC-378, TC-379, TC-377 | Pass (local: unit, integration and e2e) | R-25, SEC-037, SEC-038 (fixed), SEC-042 (accepted risk proposed) | CR-018 |
| BR-043 | FR-119 (CR-019, Wave C) | RULE-100, RULE-101, RULE-102, RULE-119, EC-170..EC-174, EC-222 | UC-028 | US-103 | API-130, API-131, API-136 | ADR-023, ADR-037, ADR-039 | Built (slice C2a): `modules/auth/sign-up.ts`, `modules/auth/bot-check.ts`, `jobs/system/accounts.ts`, `modules/accounts`, `components/sign-up-flow.tsx`, migration `20261224000000` | TC-380, TC-381, TC-382, TC-383, TC-384, TC-386 | TC-380..TC-384 Pass (C2a, local); TC-386 in C7 | | CR-019, CR-020 |
| BR-043 | FR-120 (CR-019, Wave C; **deferred by CR-020 revision 3, no SSO at launch**) | RULE-103, RULE-089, EC-177..EC-181 | UC-029 | US-104 | API-132..API-134, API-141..API-143 (deferred) | ADR-026, ADR-025 (superseded by ADR-039, ADR-038) | — (Wave C slices C1..C7, CR-020) | TC-389, TC-390, TC-391, TC-392, TC-393 | Not run | | CR-019, CR-020 |
| BR-043 | FR-121 (CR-019, Wave C) | RULE-105, RULE-118, EC-175, EC-184, EC-185, EC-223 | UC-030 | US-105 | API-135, API-137, API-146, API-198..API-203 | ADR-038, ADR-022, ADR-037 | Built (slices C2a, C2b): `modules/accounts`, `components/profile-menu.tsx`, `components/session-guard.tsx`, `app/_server/guards.ts`, `components/choose-account.tsx` | TC-397, TC-398, TC-399, TC-400, TC-455 | TC-397, TC-398, TC-476 Pass (C2a, local); TC-399, TC-400 Pass (C2b, local); TC-455 with the channel links | | CR-019, CR-020 |
| BR-044 | FR-122 (CR-019, Wave C) | RULE-107, RULE-101, EC-222 | UC-028, UC-041 | US-106 | API-136, API-146..API-148 | ADR-023, ADR-022 | Built (slices C2a, C2b): `modules/accounts`, `modules/members`, `lib/account-role.ts`, migration `20261225000000` | TC-381, TC-402 | TC-381 Pass (C2a, local); TC-402 Pass (C2b, local) | | CR-019, CR-020 |
| BR-044 | FR-123 (CR-019, Wave C) | RULE-108, RULE-100, RULE-124, EC-186..EC-191, EC-216 | UC-031 | US-107 | API-139, API-140, API-152..API-155 | ADR-023 | Built (slice C2b): `modules/members`, `modules/auth/sign-up.ts`, `components/members-panel.tsx`, `components/invitation-view.tsx`, migration `20261225000000` | TC-403, TC-404, TC-405, TC-406, TC-407, TC-408, TC-409 | TC-403..TC-409 Pass (C2b, local) | | CR-019, CR-020 |
| BR-044 | FR-124 (CR-019, Wave C) | RULE-107, RULE-109, RULE-110, EC-192..EC-195 | UC-032 | US-108 | API-148..API-151, API-156..API-158 | ADR-023, ADR-022 | Built (slice C2b): `modules/members`, `lib/account-role.ts`, `components/members-panel.tsx`, migration `20261225000000`; deletion of a former member's items in C7 (DEV-212) | TC-402, TC-410, TC-411, TC-412, TC-413 | TC-402, TC-411..TC-413 Pass (C2b, local); TC-410 Pass (C2b, C7, local) | | CR-019, CR-020 |
| BR-044 | FR-125 (CR-019, Wave C) | RULE-111, RULE-120, EC-196, EC-197 | UC-033 | US-109 | API-159 | ADR-023, ADR-032 | — (Wave C slices C1..C7, CR-020) | TC-414, TC-415 | Withdrawn (CR-021) | | CR-019, CR-020, CR-021 |
| BR-045 | FR-126 (CR-019, Wave C) | RULE-112, RULE-113, RULE-012, EC-198..EC-201 | UC-034 | US-110, US-111 | API-160 | ADR-031 | — (Wave C slices C1..C7, CR-020) | TC-416, TC-417, TC-418, TC-419, TC-420 | Not run | | CR-019, CR-020 |
| BR-046, BR-002 | FR-127 (CR-019, Wave C) | RULE-114, RULE-067, RULE-068, EC-202, EC-203 | UC-035 | US-113 | API-187..API-192, API-212, API-213 | ADR-029, ADR-027 | `modules/catalogue`, `modules/agents`, `components/admin/catalogue-agent-*.tsx` | TC-421, TC-422, TC-475 | Pass (portal part B1, local) | | CR-019, CR-020 |
| BR-046 | FR-128 (CR-019, Wave C) | RULE-114, RULE-048 | UC-036 | US-112 | API-161, API-162, API-192 | ADR-029 | — (Wave C slices C1..C7, CR-020) | TC-423 | Not run | | CR-019, CR-020 |
| BR-044, BR-047 | FR-129 (CR-019, Wave C; meaning replaced by owner decision Q-14: app optional for everyone) | RULE-104, RULE-091, EC-182 (superseded), EC-183 (superseded) | UC-041 (superseded), UC-039 | US-106, US-117 | API-117, API-118, API-119 (unchanged; the app is a property of the login, ADR-038) | ADR-025, ADR-004 (amended) | — (Wave C slices C1..C7, CR-020) | TC-457; TC-394, TC-395, TC-396 superseded | Not run | | CR-019, CR-020 |
| BR-049 | FR-130 (CR-019, Wave C) | RULE-119, RULE-120, EC-209, EC-252..EC-255 | UC-038 | US-114 | API-131, API-146, API-172, API-226, API-227 | ADR-032 | Built (slice C3; reminders and login states later): `modules/staff`, `jobs/system/accounts.ts`, migrations `20261226000000`, `20261227000000` | TC-424, TC-425, TC-426, TC-498..TC-500 | TC-425, TC-498..TC-500 Pass (local); TC-424, TC-426 not run | | CR-019, CR-020, CR-021 |
| BR-049, BR-039 | FR-131 (CR-019, Wave C) | RULE-121, RULE-122, EC-212..EC-216 | UC-037 | US-115 | API-144, API-145, API-165, API-166 | ADR-032 | — (Wave C slices C1..C7, CR-020) | TC-427, TC-428, TC-429, TC-430 | Pass (C7, local) | | CR-019, CR-020 |
| BR-047 | FR-132 (CR-019, Wave C) | RULE-116, RULE-123, EC-204, EC-210, EC-211 | UC-038 | US-116 | API-167..API-170, API-172, API-178, API-179 | ADR-027, ADR-038 | Built (C3): `modules/staff`, `app/api/v1/staff/accounts`, `app/api/v1/admin/logins` | TC-431, TC-432, TC-433, TC-434 | TC-431..TC-434 Pass (local) | | CR-019, CR-020 |
| BR-047 | FR-133 (CR-019, Wave C) | RULE-115, EC-205, EC-206 | UC-039 | US-117 | API-180..API-183 | ADR-027 | Built (C3): `modules/staff-auth`, `app/api/v1/admin/staff`, `app/api/v1/admin/audit-log` | TC-436, TC-437 | TC-436, TC-437 Pass (local) | | CR-019, CR-020 |
| BR-047 | FR-134 (CR-019, Wave C) | RULE-117 | UC-039 | US-117 | API-184 | ADR-027 | Built (C3): `modules/staff-auth`, `app/api/v1/admin/staff`, `app/api/v1/admin/audit-log` | TC-438 | TC-438 Pass (local) | | CR-019, CR-020 |
| BR-052 | FR-135 (CR-019, Wave C) | RULE-125, RULE-116, RULE-094, EC-219..EC-221 | UC-040 | US-118 | API-185 | ADR-033 | Built (C3): `lib/error-log.ts`, `modules/staff`, `app/api/v1/admin/error-logs` | TC-439, TC-440, TC-441, TC-442 | TC-439..TC-442 Pass (local) | | CR-019, CR-020 |
| BR-052 | FR-136 (CR-019, Wave C) | RULE-125 | UC-040 | US-118 | API-186 | ADR-033 | — (Wave C slices C1..C7, CR-020) | TC-443 | Not run | | CR-019, CR-020 |
| BR-048 | FR-137 (CR-019, Wave C) | RULE-118, EC-207, EC-208 | UC-030 | US-119 | All regional endpoints (API-001..API-129 in Wave C, API-146..API-166, API-169..API-177): `X-Account-Id`, `withAccountContext()` | ADR-022 | Built (slice C1, CR-020): migrations M1..M4 `20261219000000`..`20261219030000` (not applied anywhere yet), `lib/db/context.ts` (`withAccountContext`), `lib/db/system.ts`, `lib/db/global.ts`, `app/_server/guards.ts` (`X-Account-Id`, state guard), `lib/account-state.ts`, `lib/host-guard.ts`, `proxy.ts`, lint fences in `eslint.config.mjs`; API-001..API-129 run as `msq_app` with the account context | TC-444, TC-445, TC-446 | TC-444 Pass (C1, local: `tenancy-c1.test.ts`, `tenancy-c1-routes.test.ts`); TC-445 partly (list routes; search, files, Realtime, exports, Telegram, jobs, AI bodies in later slices); TC-446 groundwork (`tenancy-c1.test.ts` US-120 block) | | CR-019, CR-020 |
| BR-050 | FR-138 (CR-019, Wave C) | RULE-102, EC-174..EC-176 | UC-028 | US-103 | API-130, API-136, API-146 | ADR-037, ADR-035 | — (Wave C slices C1..C7, CR-020) | TC-381, TC-387, TC-388 | Not run | | CR-019, CR-020 |
| BR-047 | FR-139 (CR-019, Wave C) | RULE-124, EC-189, EC-217, EC-218 | UC-038, UC-031 | US-116, US-107 | API-146, API-153, API-169, API-173 | ADR-023, ADR-027 | Built (C3): `modules/staff`, `app/api/v1/staff/accounts/{accountId}/limits` | TC-407, TC-435 | TC-407, TC-435 Pass (local) | | CR-019, CR-020 |
| BR-044, BR-037 | FR-140 (CR-019, Wave C) | RULE-126, RULE-076, EC-224 | UC-036 | US-120 | API-163, API-164 | ADR-030, ADR-022 | — (Wave C slices C1..C7, CR-020) | TC-446, TC-447 | Not run | | CR-019, CR-020 |
| BR-049, BR-039 | FR-141 (CR-019, Wave C) | RULE-127, RULE-063, EC-225 | UC-021 | US-121 | API-102, API-103, API-104 (changed, api-documentation §3.25) | ADR-030, ADR-032 | — (Wave C slices C1..C7, CR-020) | TC-448 | Not run | | CR-019, CR-020 |
| BR-047 | FR-142 (CR-019, Wave C) | RULE-129, RULE-116, RULE-117, EC-230 | UC-042 | US-122 | API-171 | ADR-027, ADR-029 | Built (C3): `modules/staff`, `app/api/v1/staff/accounts/{accountId}/agent-usage` | TC-458 | TC-458 Pass (local) | | CR-019, CR-020 |
| BR-047, BR-053 | FR-143 (CR-019, Wave C) | RULE-130, RULE-116, RULE-117, RULE-115, EC-226..EC-229 | UC-043 | US-123 | API-174..API-177, API-184, API-201 | ADR-028 | Built (C3): `modules/staff/knowledge.ts`, `app/api/v1/admin/knowledge-access`, `app/api/v1/staff/knowledge` | TC-459, TC-460, TC-461 | TC-459..TC-461 Pass (local) | | CR-019, CR-020 |
| BR-053 | FR-144 (CR-019, Wave C) | RULE-130, RULE-101 | UC-043 | US-124 | API-130 | ADR-028, ADR-039 | Drafts built (slice C2a): `app/[locale]/terms`, `app/[locale]/privacy`; final texts from the lawyer (OQ-31) | TC-462 | TC-462 partly (C2a, local) | | CR-019, CR-020 |
| BR-047 | FR-145 (CR-020 revision 3, Wave C; rev 3b note) | RULE-131, RULE-013, RULE-069, RULE-012, EC-234, EC-235 | — | US-125, US-126 | API-208, API-209, API-210, API-211 | ADR-041, ADR-009 | `modules/web`, `modules/ai`, `modules/usage`, `modules/staff` (C8) | TC-464..TC-468, TC-485 | Passed (C8, local, fake providers) | | CR-020 |
| BR-047, BR-049 | FR-146 (CR-020 revision 3, Wave C) | RULE-132, RULE-120, RULE-124, EC-232, EC-233, EC-252..EC-255 | — | US-127 | API-172, API-204, API-205, API-206, API-207, API-226, API-227 | ADR-040, ADR-032 | Built in part (C3: activation, automatic trial, switch, plan settings, reminders, a plan given by staff): `modules/staff`, `app/api/v1/admin/settings` | TC-469..TC-471, TC-498..TC-500 | TC-469..TC-471, TC-498..TC-500 Pass (local) | | CR-020, CR-021 |
| BR-047 | FR-147 (CR-020 revision 3, Wave C; rev 3b note) | RULE-133, RULE-134, RULE-065, RULE-066, RULE-089, EC-236, EC-237 | — | US-128 | API-198..API-203 | ADR-038, ADR-027 | — (Wave C slice C3, CR-020) | TC-472..TC-474, TC-480 | Not run | | CR-020 |
| BR-047 | FR-148 (CR-020 revision 3b, Wave C) | RULE-134, RULE-133, RULE-104, RULE-097, EC-240, EC-241, EC-242, EC-244 | — | US-130, US-131 | API-117, API-181, API-198, API-199, API-200, API-201, API-214..API-218 | ADR-038 §3a, ADR-027, ADR-004, ADR-039 | Built (C3): `modules/staff-auth`, `app/api/v1/admin/staff`, `app/api/v1/admin/audit-log` | TC-477, TC-478, TC-480..TC-484 | TC-477, TC-480..TC-484 Pass (local); TC-478 not run | | CR-020 |
| BR-047 | FR-149 (CR-020 revision 3b, Wave C) | RULE-135, RULE-131, RULE-026, RULE-124, EC-243 | — | US-132, US-126 | API-208, API-209, API-210 | ADR-040 §5a, ADR-041 §3 | — (Wave C slices C3, C8, CR-020) | TC-479 | Not run | | CR-020 |
| BR-047, BR-020 | FR-150 (CR-020 revision 3c, Wave C) | RULE-136, RULE-134, RULE-091, RULE-066, RULE-094, EC-244, EC-245, EC-246, EC-247 | — | US-133, US-134 | API-003, API-007, API-117, API-119, API-124, API-127, API-199, API-201, API-216, API-217, API-218, API-219..API-222 | ADR-004 (rev 3c amendment), ADR-038 §3a, ADR-027 | Built: `modules/auth`, `modules/staff-auth`, `src/lib/backup-codes.ts` | TC-486..TC-492 | TC-486..TC-491 Pass (local) | | CR-020 |
| BR-047 | FR-151 (CR-020 revision 3d, Wave C) | RULE-137, RULE-133, RULE-134, RULE-136, RULE-066, RULE-097, EC-242, EC-248, EC-249, EC-250, EC-251 | — | US-135, US-128, US-130 | API-117, API-118, API-198, API-199, API-201, API-214..API-218, API-221..API-225 | ADR-042, ADR-038 §3, §3a, §4, ADR-004 (rev 3d amendment), ADR-027 | Built (C3): `modules/staff-auth` | TC-483, TC-493..TC-497 | TC-496 Pass (local) | | CR-020 |
| BR-044, BR-049 | FR-152 (CR-021, Wave C) | RULE-138, RULE-132, RULE-140, RULE-110, EC-252, EC-256, EC-263 | — | US-136 | API-136, API-157, API-228, API-229 | ADR-040 §8 | — (Wave C slice C3) | TC-499, TC-501 | Not run | | CR-021 |
| BR-044 | FR-153 (CR-021, Wave C) | RULE-139, RULE-124, RULE-109, EC-257..EC-260 | — | US-137 | API-153, API-173, API-207, API-230, API-231, API-232 | ADR-040 §8, ADR-041 | `modules/members`, `modules/staff`, `modules/ai/metering.ts`, `components/members-panel.tsx`, `components/admin/account-places.tsx` | TC-502, TC-503, TC-504 | Pass (local) | | CR-021 |
| BR-049 | FR-154 (CR-021, Wave D) | RULE-140, RULE-135, EC-261, EC-262 | — | US-136 | — (Wave D) | ADR-040 §8 | — (Wave D) | TC-505 | Not run | | CR-021 |
| BR-047 | FR-155 (CR-022, Wave C) | RULE-141, RULE-115, RULE-116, EC-264, EC-265, EC-266 | UC-044 | US-138 | API-233 | ADR-043 §2 | `modules/staff/dashboard.ts`, `components/admin/staff-dashboard.tsx` | TC-506, TC-507 | Pass (portal part A, local) | | CR-022 |
| BR-047 | FR-156 (CR-022, Wave C) | RULE-141 | UC-044 | US-138 | — | ADR-043 §1 | `components/shell-frame.tsx`, `components/admin/staff-shell.tsx` | TC-508 | Pass (portal part A, local) | | CR-022 |
| BR-045, BR-047 | FR-157 (CR-022, Wave C) | RULE-142, RULE-113, RULE-116, EC-267, EC-268, EC-271, EC-272 | UC-045 | US-139 | API-234..API-238 | ADR-043 §3, ADR-031 | `modules/platform-ai`, `components/admin/platform-ai-connections.tsx` | TC-509, TC-510, TC-511 | Pass (portal part A, local) | | CR-022 |
| BR-046 | FR-158 (CR-022, Wave C) | RULE-143, RULE-142, EC-267, EC-269, EC-270 | UC-045 | US-140 | API-239 | ADR-043 §4, ADR-029 | `modules/catalogue/agent-test.ts`, `modules/platform-ai` | TC-512 | Pass (portal part B2, local) | | CR-022 |
| BR-047 | FR-159 (CR-022, last part of the portal) | RULE-144, RULE-116, EC-271 | — | US-141 | — (own design CR) | ADR-043 §5 | — | TC-513 | Not run | | CR-022 |
| BR-046 | FR-160 (CR-023, Wave C) | RULE-145, RULE-124, RULE-117, EC-273, EC-274, EC-277, EC-279 | UC-046 | US-142 | API-204, API-205, API-206 | ADR-044 §1, ADR-040 | `modules/staff`, `components/admin/plan-form.tsx` | TC-514, TC-517 | Pass (portal part B1, local) | | CR-023 |
| BR-046 | FR-161 (CR-023, Wave C) | RULE-146, RULE-068, EC-275, EC-276, EC-278 | UC-046 | US-143 | API-026, API-029 | ADR-044 §2, ADR-029 | `modules/agents`, `app.agent_allowed`, `app.fit_agents_to_plan` | TC-515, TC-516, TC-517 | Pass (portal part B1, local) | | CR-023 |
| BR-014, BR-046 | FR-162 (CR-023, Wave C) | RULE-147, RULE-143, RULE-117, EC-280, EC-281, EC-283 | UC-047 | US-144 | API-240..API-244 | ADR-044 §3 | `modules/catalogue/training.ts`, `modules/retrieval`, `20261230000000_wave_c_training.sql` | TC-518, TC-520 | Pass (portal part B2, local) | | CR-023 |
| BR-014 | FR-163 (CR-023, Wave C) | RULE-147, RULE-085, RULE-113, EC-282, EC-283 | UC-047 | US-144 | — | ADR-044 §4 | `modules/catalogue/training.ts`, `modules/retrieval`, `20261230000000_wave_c_training.sql` | TC-519, TC-520 | Pass (portal part B2, local) | | CR-023 |
| BR-046, BR-047 | FR-164 (CR-023, Wave C) | RULE-146, RULE-115, RULE-117, EC-284 | UC-046 | US-145 | API-245, API-246 | ADR-044 §2 | `modules/staff`, `components/admin/account-agents.tsx` | TC-521 | Pass (portal part B1, local) | | CR-023 |
| BR-046 | FR-165 (CR-024, Wave C) | RULE-148, RULE-145, RULE-146, EC-285, EC-286, EC-287, EC-288, EC-289 | UC-046 | US-146 | API-026, API-029, API-205, API-206 | ADR-044 (amendment), ADR-015 | `modules/agents`, `guards.ts`, `modules/coordinator`, `modules/channels`, `modules/chat`, `20261231000000_wave_c_coordinator.sql` | TC-522, TC-523, TC-524 | Pass (local) | | CR-024 |
| BR-044 | FR-173 (CR-026, Wave C) | RULE-157, RULE-139, RULE-124, RULE-131, EC-307, EC-308, EC-309, EC-310, EC-311 | — | US-154 | API-230, API-231, API-161, API-162, API-153, API-205, API-206 | ADR-040 §9, ADR-029, ADR-041 | — | TC-535, TC-536, TC-537 | Passed (C3, C8, local) | | CR-026 |
| BR-044, BR-037 | FR-174 (CR-026, Wave C) | RULE-158, RULE-126, RULE-076, EC-312, EC-313, EC-314 | UC-036 | US-155 | API-163, API-164, API-247 | ADR-030 (amendment) | — | TC-538, TC-539 | Pass (C3, local) | | CR-026 |
| BR-044 | FR-175 (CR-026, Wave C) | RULE-105, RULE-118 | — | — | API-100 | ADR-015, ADR-030 (amendment) | — | TC-540 | Pass (C3, local) | | CR-026 |
| BR-049, BR-044 | FR-176 (CR-027, Wave C) | RULE-159, RULE-132, EC-315, EC-316 | — | US-156 | API-204, API-205, API-206, API-172, API-207 | ADR-040 §10 | — | TC-541, TC-543 | Pass (C3, local) | | CR-027 |
| BR-049, BR-044 | FR-177 (CR-027, Wave C) | RULE-160, RULE-117, EC-317, EC-318, EC-319 | — | US-157 | API-205, API-206, API-248 | ADR-040 §10 | — | TC-542, TC-543 | Pass (C3, local) | | CR-027 |
| BR-047 | FR-178 (CR-028, last part of the portal) | RULE-161, RULE-144, RULE-142, EC-320, EC-321, EC-322, EC-323 | — | US-158 | API-249 and the listed customer endpoints | ADR-045 | — | TC-544, TC-545, TC-546 | Pass (C3, local) | | CR-028 |
| BR-030 | FR-179 (CR-029, Wave D, first part) | RULE-162, EC-324, EC-325, EC-326 | — | US-159 | API-226, API-227 (CR-031) | design-system.md §11, ADR-040 §12 | — | TC-547, TC-548, TC-549, TC-551, TC-552 | Pass (local) | | CR-029 |
| BR-049, BR-044 | FR-180 (CR-030, Wave C) | RULE-163, RULE-160, RULE-117, EC-327 | — | US-160 | API-205, API-206 | ADR-040 §11 | — | TC-550 | Pass (C3, local) | | CR-030 |
| BR-014, BR-046 | FR-181 (CR-032) | RULE-164, RULE-114, RULE-085, EC-328, EC-329, EC-330 | — | US-161 | API-250, API-041, API-188, API-190, API-240 | ADR-046 | — | TC-553, TC-554 | Pass (local) | ENH-016 | CR-032 |
| BR-007, BR-014, BR-048 | FR-182 (CR-032) | RULE-165, RULE-016, RULE-069, EC-331, EC-332, EC-333, EC-334, EC-335, EC-336 | — | US-162 | API-251, API-252, API-253, API-254, API-255 | ADR-046 | — | TC-555, TC-556, TC-557 | Pass (local) | ENH-018 | CR-032 |
| BR-016, BR-046 | FR-183 (CR-032) | RULE-166, RULE-143, EC-337 | — | US-163 | API-256 | ADR-046 | — | TC-558 | Pass (local) | ENH-017 | CR-032 |
| BR-030, BR-049 | FR-184 (CR-033) | RULE-167, RULE-159, RULE-160, RULE-162, EC-338, EC-339, EC-340 | — | US-164 | — (server page) | ADR-047 | — | TC-559, TC-560 | Pass (local) | ENH-027 | CR-033 |
| BR-030 | FR-185 (CR-033) | RULE-168, RULE-113, EC-341 | — | US-165 | — (static page) | ADR-047 | — | TC-561 | Pass (local) | ENH-027 | CR-033 |
| BR-049 | FR-186 (CR-033) | RULE-169, RULE-120, RULE-117, EC-342, EC-343 | — | US-166 | API-207 | ADR-047 | — | TC-562 | Pass (local) | ENH-039 | CR-033 |
| BR-016 | FR-187 (CR-034) | RULE-170, EC-344, EC-345 | — | US-167 | API-009, API-010 | ADR-048 | — | TC-563, TC-564 | Not run | ENH-011 | CR-034 |
| BR-016 | FR-188 (CR-034) | RULE-171, EC-345 | — | US-168 | — (UI) | ADR-048 | — | TC-565 | Not run | ENH-010 | CR-034 |
| BR-016 | FR-189 (CR-034) | RULE-172, RULE-107, EC-346 | — | US-169 | — (UI) | ADR-048 | — | TC-566 | Not run | ENH-013 | CR-034 |
| BR-016 | FR-190 (CR-034) | RULE-172 | — | US-169 | — (UI) | ADR-048 | — | TC-567 | Not run | ENH-010 | CR-034 |
| BR-016 | FR-191 (CR-034) | RULE-172, EC-347 | — | US-170 | — (UI) | ADR-048 | — | TC-568 | Not run | ENH-010 | CR-034 |
| BR-035 | FR-192 (CR-036) | RULE-173, RULE-042, RULE-043, RULE-044, RULE-045, RULE-105, EC-352..EC-355 | — | US-171, US-172 | API-269, API-270, API-271 | ADR-050 | — | TC-572..TC-575 | Not run | ENH-036 | CR-036 |
| BR-011 | FR-193 (CR-037) | RULE-033, RULE-034, RULE-175, RULE-177, EC-357..EC-359, EC-361 | UC-015 | US-173 | API-083, API-084, API-085 | ADR-051 | — | TC-576, TC-577 | Pass (local, test double) | | CR-037 |
| BR-011, BR-018 | FR-194 (CR-037) | RULE-036, RULE-176, EC-360 | UC-015 | US-174 | API-084, API-085, API-272 | ADR-051 | — | TC-578, TC-579 | Pass (local, test double) | | CR-037 |
| BR-011 | FR-195 (CR-037) | RULE-036, RULE-178, EC-362 | UC-015 | US-175 | API-272 | ADR-051 | — | TC-580 | Pass (local, test double) | | CR-037 |
| BR-018 | FR-196 (CR-037) | RULE-179, EC-363 | UC-015 | US-174 | API-084, API-085 | ADR-051 | — | TC-581 | Pass (local, test double) | | CR-037 |
| BR-011 | FR-197 (CR-037) | RULE-035, RULE-180, EC-364 | UC-015 | US-176 | API-273 | ADR-051 | — | TC-582, TC-583 | Pass (local, test double) | | CR-037 |
| BR-011 | FR-199 (CR-039) | RULE-035, RULE-182, EC-367..EC-369 | UC-015 | US-178 | API-275 | ADR-051 | — | TC-585 | Pass (local, test double) | | CR-039 |
| BR-011 | FR-201 (CR-041) | RULE-178, RULE-184, EC-372 | UC-015 | US-180 | API-272 | ADR-051 | — | TC-587 | Pass (local, test double) | | CR-041 |
| BR-018 | FR-198 (CR-038) | RULE-181, RULE-064, EC-365, EC-366 | UC-021 | US-177 | API-274 | — | — | TC-584 | Pass (local) | | CR-038 |
| BR-018 | FR-200 (CR-040) | RULE-183, RULE-181, EC-370, EC-371 | UC-021 | US-179 | API-276 | — | — | TC-586 | Pass (local) | | CR-040 |
| BR-016 | FR-202 (CR-042) | RULE-185, EC-373, EC-374 | — | US-181 | — (server-rendered page) | — | — | TC-588 | Pass (local) | | CR-042 |
| BR-018 | FR-203 (CR-042) | RULE-186, RULE-181, RULE-183, EC-375 | UC-021 | US-182 | API-037, API-038, API-039, API-274, API-276 | — | — | TC-589 | Pass (local) | | CR-042 |
| BR-016 | FR-204 (CR-042) | RULE-187, RULE-188, EC-376..EC-378 | UC-021 | US-182 | API-034, API-094, API-106 | — | — | TC-590 | Pass (local) | | CR-042 |
| BR-010 | FR-205 (CR-043) | RULE-189, RULE-037, EC-379, EC-380, EC-386 | UC-014 | US-183 | API-068..API-078 | ADR-052 | — | TC-591 | Pass (local) | | CR-043 |
| BR-010 | FR-206 (CR-043) | RULE-190, RULE-153, EC-381, EC-382, EC-387, EC-388 | UC-014 | US-185 | API-277..API-279 | ADR-052, ADR-049 | — | TC-592 | Pass (local) | | CR-043 |
| BR-010 | FR-207 (CR-043) | RULE-191, RULE-032, EC-383, EC-384, EC-389 | UC-014 | US-184 | API-280, API-281 | ADR-052 | SEC-110 | TC-593 | Pass (local) | | CR-043 |
| BR-010 | FR-208 (CR-043) | RULE-192, EC-385 | UC-014 | US-183 | API-075; API-079..API-082 removed | ADR-052 | — | TC-594 | Pass (local) | | CR-043 |
| BR-008 | FR-209 (CR-044) | RULE-193, EC-391 | UC-010 | US-186 | API-010, API-060, API-061 | — | — | TC-595 | Pass (local) | | CR-044 |
| BR-008 | FR-210 (CR-044) | RULE-194, EC-392, EC-393 | UC-010 | US-186 | API-282 | — | — | TC-596 | Pass (local) | | CR-044 |
| BR-008 | FR-211 (CR-044) | RULE-195, EC-390, EC-391, EC-392 | UC-010 | US-186 | API-283, API-106, API-107, API-115, API-274, API-276 | — | — | TC-597 | Pass (local) | | CR-044 |
| BR-007, BR-041 | FR-212 (CR-045) | RULE-196, EC-394 | UC-009 | US-187 | API-106, API-107, API-274, API-276 | — | — | TC-598 | Pass (local) | | CR-045 |
| BR-007 | FR-213 (CR-045) | RULE-197, EC-396 | UC-009 | US-187 | API-049, API-051, API-057 | — | — | TC-599 | Pass (local) | | CR-045 |
| BR-016 | FR-214 (CR-045) | RULE-198, EC-394, EC-395 | — | US-188 | API-034, API-049, API-051, API-057, API-060, API-067, API-087, API-094, API-105, API-106, API-167, API-170, API-171, API-175, API-184, API-185, API-209 | — | — | TC-600 | Pass (local) | | CR-045 |
| BR-008, BR-016 | FR-215 (CR-046) | RULE-199, EC-397, EC-398 | UC-010 | US-189 | API-282 | — | — | TC-601 | Not run | | CR-046 |
| BR-012, BR-016 | FR-216 (CR-046) | RULE-200, EC-399 | — | US-189 | — | — | — | TC-602 | Not run | | CR-046 |
| BR-008 | FR-217 (CR-046) | RULE-201, EC-400, EC-401 | UC-010 | US-190 | API-282 | — | — | TC-603 | Not run | | CR-046 |
| BR-018 | FR-218 (CR-046) | RULE-202, EC-402 | — | US-191 | API-106, API-276 | — | — | TC-604 | Not run | | CR-046 |
| BR-054 | FR-166 (CR-025, App links) | RULE-149, RULE-155, RULE-156, RULE-012, EC-290, EC-291, EC-292, EC-301 | UC-048 | US-147 | API-257..API-268 | ADR-049 | — | TC-525, TC-526 | Not run | | CR-025, CR-035 |
| BR-054 | FR-167 (CR-025, App links) | RULE-150, RULE-011, RULE-074, RULE-077, EC-293, EC-294, EC-295 | UC-048 | US-148 | API-257..API-268 | ADR-049 | — | TC-527 | Not run | | CR-025, CR-035 |
| BR-054 | FR-168 (CR-025, App links) | RULE-151, EC-303, EC-305 | UC-048 | US-149 | API-257..API-268 | ADR-049 | — | TC-528 | Not run | | CR-025, CR-035 |
| BR-054 | FR-169 (CR-025, App links) | RULE-153, EC-297, EC-298, EC-299, EC-300, EC-303 | UC-049 | US-150 | API-257..API-268 | ADR-049 | — | TC-529 | Not run | | CR-025, CR-035 |
| BR-054 | FR-170 (CR-025, App links) | RULE-152, RULE-156, EC-296, EC-305 | UC-048 | US-151 | API-257..API-268 | ADR-049 | — | TC-530, TC-532 | Pass (local, test double) | | CR-025, CR-035 |
| BR-054 | FR-171 (CR-025, App links) | RULE-153, RULE-156, EC-296, EC-297, EC-298, EC-300, EC-304 | UC-049 | US-152 | API-257..API-268 | ADR-049 | — | TC-531, TC-532 | Pass (local, test double) | | CR-025, CR-035 |
| BR-054 | FR-172 (CR-025, App links) | RULE-154, RULE-155, RULE-116, RULE-117, EC-302, EC-306 | UC-048 | US-153 | API-257..API-268 | ADR-049 | — | TC-533, TC-534 | Not run | | CR-025, CR-035 |
| BR-051 | NFR-027 (CR-019, Wave C) | — | — | — | API-001..API-213 (capacity of every endpoint; Wave E load test) | ADR-035, ADR-037, ADR-022 | — (Wave C slices C1..C7, CR-020) | TC-449 | Not run | | CR-019, CR-020 |
| BR-051 | NFR-028 (CR-019, Wave C) | RULE-101 | UC-028 | — | API-002, API-003, API-130, API-131 | ADR-035, ADR-039, ADR-038 | — (Wave C slices C1..C7, CR-020) | TC-449 | Not run | | CR-019, CR-020 |
| BR-051, BR-045 | NFR-029 (CR-019, Wave C) | RULE-113 | UC-034 | US-110 | API-040..API-044 (replies and live updates) | ADR-035, ADR-017 (amended), ADR-031 | — (Wave C slices C1..C7, CR-020) | TC-450, TC-419 | Not run | | CR-019, CR-020 |
| BR-051 | NFR-030 (CR-019, Wave C) | RULE-124 | — | — | API-046, API-047, API-173 (storage quota) | ADR-035, ADR-006, ADR-023 | — (Wave C slices C1..C7, CR-020) | TC-451 | Not run | | CR-019, CR-020 |
| BR-051 | NFR-031 (CR-019, Wave C) | — | — | — | — (design property) | ADR-037, ADR-035, ADR-022 | — (Wave C slices C1..C7, CR-020) | TC-452 | Not run | | CR-019, CR-020 |
| BR-048 | NFR-032 (CR-019, Wave C) | RULE-118 | UC-030 | US-119 | All regional endpoints; harness over 100 % of routes | ADR-022 | Built (slice C1): two-account harness over every customer route with a path parameter (`tests/integration/tenancy-c1-routes.test.ts`, fails on a new route without a case) and over every table (`tenancy-c1.test.ts`) | TC-444, TC-445 | TC-444 Pass (C1, local); TC-445 partly | | CR-019, CR-020 |
| BR-050 | NFR-033 (CR-019, Wave C) | RULE-102 | UC-028 | US-103 | API-130, API-136 (no region choice, EU only) | ADR-037, ADR-035, ADR-018 (amended) | — (Wave C slices C1..C7, CR-020) | TC-387 | Not run | | CR-019, CR-020 |
| BR-052 | NFR-034 (CR-019, Wave C) | RULE-125 | UC-040 | US-118 | API-185, API-195 | ADR-033 | Built (C3): `platform.error_log` | TC-439, TC-441 | TC-441 Pass (local); times not measured with 90 days of entries | | CR-019, CR-020 |
| BR-047 | NFR-035 (CR-019, Wave C) | RULE-117 | UC-039 | US-117 | API-184 | ADR-027 | Built (C3): `modules/staff-auth`, `app/api/v1/admin/staff`, `app/api/v1/admin/audit-log` | TC-438 | TC-438 Pass (local) | | CR-019, CR-020 |
| BR-051 | NFR-036 (CR-019, Wave C) | — | — | — | — (job claim) | ADR-034, ADR-007 (amended) | — (Wave C slices C1..C7, CR-020) | TC-453 | Not run | | CR-019, CR-020 |
| BR-043 | NFR-037 (CR-019, Wave C) | RULE-101, RULE-108, EC-173, EC-190 | UC-028, UC-031 | US-103 | API-130, API-153 | ADR-039, ADR-023 | Built (slices C2a, C2b): sign-up limits, bot check, invitation limits | TC-385 | TC-385 Pass (C2a, local) | | CR-019, CR-020 |
| BR-043, BR-044, BR-047 | NFR-038 (CR-019, Wave C) | — | UC-028, UC-038 | US-103 | API-130..API-192 (screens) | ADR-001, ADR-020 | — (Wave C slices C1..C7, CR-020) | TC-454 | Not run | | CR-019, CR-020 |
| BR-047, BR-053 | NFR-039 (CR-019, Wave C) | RULE-130, RULE-116, RULE-117, EC-227 | UC-043 | US-123 | API-174..API-177, API-201 | ADR-028, ADR-027 | Built (C3): `staff_view.knowledge_read` | TC-460, TC-459 | TC-459, TC-460 Pass (local) | | CR-019, CR-020 |

## 2. Business rules and edge cases → test cases

| RULE / EC | Summary | Linked FR | TC | TC status |
|---|---|---|---|---|
| RULE-001 | Routing | FR-009 | TC-040, TC-041 | Not run |
| RULE-002 | Routing | FR-010, FR-045 | TC-046, TC-047, TC-048 | Not run |
| RULE-003 | Routing, cost | FR-011 | TC-049, TC-050, TC-193 | Not run |
| RULE-004 | Multi-agent discussion | FR-012 | TC-051, TC-052 | Not run |
| RULE-005 | Routing | FR-009 | TC-044, TC-045 | Not run |
| RULE-006 | Routing | FR-009 | TC-042, TC-043 | Not run |
| RULE-007 | Chat display | FR-001, FR-008 | TC-024 | Not run |
| RULE-008 | Threads | FR-005, FR-006, FR-098 | TC-033, TC-035, TC-218 | Not run |
| RULE-009 | Text input | FR-007 | TC-038, TC-039 | Not run |
| RULE-010 | Voice input | FR-013 | TC-054, TC-055, TC-056, TC-057, TC-301, TC-302 | Not run |
| RULE-011 | Document upload | FR-014, FR-097, FR-098 | TC-059, TC-060, TC-061, TC-062, TC-187, TC-217, TC-228, TC-290, TC-292 | Not run |
| RULE-012 | Privacy | FR-016 | TC-017, TC-018, TC-278 | Not run |
| RULE-013 | Web lookups, privacy | FR-018 | TC-067 | Not run |
| RULE-014 | Web lookups | FR-017, FR-029 | TC-064, TC-065 | Not run |
| RULE-015 | Web lookups, cost | FR-017 | TC-066, TC-209 | Not run |
| RULE-016 | KB | FR-015, FR-020, FR-026, FR-049 | TC-063, TC-071, TC-190 | Not run |
| RULE-017 | KB | FR-015, FR-020, FR-021, FR-049, FR-096, FR-099 | TC-063, TC-070, TC-147, TC-192, TC-220, TC-239 | Not run |
| RULE-018 | Daily memory | FR-022 | TC-076, TC-077 | Not run |
| RULE-019 | KB | FR-020, FR-024 | TC-072 | Not run |
| RULE-020 | KB | FR-023, FR-049, FR-097, FR-099 | TC-078, TC-079, TC-148, TC-226, TC-241 | Not run |
| RULE-021 | Daily report | FR-025, FR-027 | TC-080, TC-084, TC-085 | Not run |
| RULE-022 | Daily report | FR-025 | TC-081 | Not run |
| RULE-023 | Daily report, cost | FR-025 | TC-082, TC-083, TC-196, TC-197 | Not run |
| RULE-024 | KB proposals | FR-026 | TC-089 | Not run |
| RULE-025 | KB proposals | FR-026, FR-048 | TC-086, TC-087, TC-088, TC-090 | Not run |
| RULE-026 | Scheduled tasks | FR-028 | TC-091, TC-093, TC-094 | Not run |
| RULE-027 | Scheduling, reminders, daily report | FR-030, FR-059 | TC-098, TC-099, TC-100, TC-162 | Not run |
| RULE-028 | Scheduled tasks | FR-031 | TC-101, TC-102, TC-275, TC-289 | Not run |
| RULE-029 | Scheduled tasks, cost | FR-029 | TC-095, TC-096 | Not run |
| RULE-030 | Reminders | FR-033 | TC-105, TC-107, TC-109 | Not run |
| RULE-031 | Reminders | FR-033 | TC-108 | Not run |
| RULE-032 | Reminders, tasks | FR-033, FR-034, FR-048 | TC-092, TC-106, TC-182, TC-199, TC-212 | Not run |
| RULE-033 | Meetings | FR-035, FR-039 | TC-114, TC-115, TC-123 | Not run |
| RULE-034 | Meetings | FR-035, FR-039 | TC-116, TC-117, TC-124, TC-185 | Not run |
| RULE-035 | Meetings | FR-037 | TC-121, TC-122 | Not run |
| RULE-036 | Meetings, privacy | FR-038 | TC-118 | Not run |
| RULE-037 | Tasks | FR-034 | TC-111, TC-112, TC-198 | Not run |
| RULE-038 | Notifications | FR-040, FR-041 | TC-110, TC-125, TC-126, TC-202 | Not run |
| RULE-039 (v2) | WhatsApp (v2) | FR-044 | TC-135 (deferred) | Deferred (v2) |
| RULE-040 (v2) | WhatsApp (v2) | FR-044 | TC-136, TC-137, TC-138 (deferred) | Deferred (v2) |
| RULE-041 (v2) | WhatsApp (v2), cost | FR-044 | TC-139 (deferred) | Deferred (v2) |
| RULE-042 | Channels, security | FR-043 | TC-130, TC-131, TC-132, TC-201, TC-202 | Not run |
| RULE-043 | Telegram | FR-045, FR-046 | TC-140, TC-141, TC-183, TC-194, TC-288 | Not run |
| RULE-044 | Channels | FR-041, FR-047 | TC-145, TC-289 | Not run |
| RULE-045 | Channels | FR-047 | TC-146 | Not run |
| RULE-046 | Email | FR-042 | TC-128, TC-129 | Not run |
| RULE-047 | Training | FR-050 | TC-149, TC-150, TC-151 | Not run |
| RULE-048 | Training | FR-051 | TC-153, TC-154 | Not run |
| RULE-049 | AI connection | FR-053 | TC-008 | Not run |
| RULE-050 | Secrets | FR-054 | TC-006, TC-009, TC-170, TC-277 | Not run |
| RULE-051 | AI connection | FR-053 | TC-006, TC-007 | Not run |
| RULE-052 | AI connection | FR-055 | TC-012, TC-013, TC-014, TC-015, TC-016, TC-206, TC-207 | Not run |
| RULE-053 | Cost | FR-004 | TC-032, TC-208 | Not run |
| RULE-054 | Cost | FR-056 | TC-020, TC-021, TC-022, TC-195 | Not run |
| RULE-055 | Language | FR-027, FR-036, FR-058 | TC-120, TC-158, TC-159, TC-160 | Not run |
| RULE-056 | Display | FR-057 | TC-156, TC-157, TC-281 | Not run |
| RULE-057 | Display | FR-059 | TC-161 | Not run |
| RULE-058 | Legal, Finance, HR | FR-060 | TC-097, TC-151, TC-163 | Not run |
| RULE-059 | Finance | FR-061 | TC-167 | Not run |
| RULE-060 | All agents (esp. Legal) | FR-062 | TC-165, TC-166 | Not run |
| RULE-061 | Privacy | FR-066 | TC-019, TC-280 | Not run |
| RULE-062 | Privacy | FR-065 | TC-171, TC-172, TC-173, TC-278, TC-285 | Not run |
| RULE-063 | Privacy | FR-064 | TC-169, TC-203, TC-204, TC-278 | Not run |
| RULE-064 | Privacy | FR-006, FR-095, FR-097 | TC-036, TC-073, TC-104, TC-229, TC-232 | Not run |
| RULE-065 | Account | FR-063 | TC-001, TC-002, TC-003, TC-200, TC-205, TC-211, TC-276 | Not run |
| RULE-066 | Account | FR-063 | TC-004, TC-005, TC-211 | Not run |
| RULE-067 | Agent configuration | FR-002, FR-003 | TC-025, TC-026, TC-027, TC-030, TC-192 | Not run |
| RULE-068 | Agent configuration | FR-003 | TC-028, TC-029 | Not run |
| RULE-069 | Security | FR-019 | TC-068, TC-069, TC-178 | Not run |
| RULE-070 | Cost | FR-021 | TC-075, TC-179, TC-209 | Not run |
| RULE-071 | Meetings | FR-039 | TC-184, TC-185 | Not run |
| RULE-072 | Privacy, security | FR-026, FR-041, FR-067 | TC-189, TC-190, TC-191, TC-188 | Not run |
| RULE-073 | Document upload | FR-014 | TC-186, TC-187 | Not run |
| RULE-074 | Files, KB (CR-009) | FR-014, FR-015, FR-049, FR-095, FR-098 | TC-213, TC-214, TC-215, TC-216, TC-217, TC-240 | Not run |
| RULE-075 | Chat attachments, privacy (CR-009) | FR-006, FR-098 | TC-218, TC-219 | Not run |
| RULE-076 | KB, agent access (CR-009) | FR-020, FR-049, FR-096 | TC-063, TC-220, TC-221, TC-222, TC-223, TC-224 | Not run |
| RULE-077 | Knowledge files (CR-009; identical file under a taken name, CR-014) | FR-097 | TC-225, TC-226, TC-227, TC-228, TC-229, TC-230, TC-231, TC-290, TC-291, TC-292, TC-293, TC-294 | Not run |
| RULE-078 | KB, chat (CR-009) | FR-023, FR-026, FR-099 | TC-233, TC-234, TC-235, TC-236, TC-237, TC-238, TC-239, TC-242 | Not run |
| RULE-079 | Undo after Move to Trash or Delete (CR-012; built in PR 2) | FR-104 | TC-256, TC-257, TC-258, TC-259, TC-263 | Not run |
| RULE-080 | Pinned conversations, up to 10 (CR-012; database part built in PR 1: `thread.pinned_at`, the pin limit trigger; UI, API-034 order and the API-037 limit built in PR 2) | FR-108 | TC-267, TC-268, TC-269 | Not run |
| RULE-081 | Owner's display name (CR-012; built in PR 1) | FR-102 | TC-250, TC-251, TC-252 | Not run |
| RULE-082 | Restore several Trash items (CR-012; built in PR 2) | FR-107 | TC-264, TC-265, TC-266 | Not run |
| RULE-083 | Dictation language Arabic / English next to every mic button, sent with every clip, remembered on the device (CR-015) | FR-013, FR-032 | TC-295, TC-296, TC-297, TC-299, TC-300, TC-302 | Not run |
| RULE-084 | Arabic vocabulary hint of at most 224 tokens, none for English (CR-015) | FR-013 | TC-282, TC-298, TC-301 | Not run |
| RULE-085 | Agents keep their setup confidential, protected baseline rule and answer check (CR-016) | FR-109 | TC-303, TC-304, TC-305, TC-306 | Not run |
| RULE-086 | Cancel a pending export after 3 minutes (CR-016) | FR-110 | TC-307, TC-308, TC-309 | Not run |
| RULE-087 | Readable copies (PDF, CSV, README.html) in the export (CR-016) | FR-111 | TC-310, TC-311, TC-312, TC-313 | Not run |
| RULE-088 | ~~Optional second factor, on by default (CR-016)~~ **Superseded by CR-017** (RULE-089, RULE-091); kept for the record | FR-112 | ~~TC-314, TC-315, TC-316, TC-318~~ (superseded), TC-317 | Superseded |
| RULE-089 | The password alone never signs in or re-authenticates; password and a code every time; with the app on the owner chooses the e-mailed or the app code (CR-017) | FR-114, FR-063 | TC-324, TC-325, TC-326, TC-332, TC-333, TC-334, TC-337 | Not run |
| RULE-090 | E-mailed code: 6 digits, 10 minutes, once, newest only, bound to purpose; 5 wrong entries; 60 s and 5 per hour; also for change password and reset (CR-017) | FR-114, FR-116 | TC-324, TC-326, TC-327, TC-328, TC-329, TC-330, TC-331, TC-336, TC-355 | Not run |
| RULE-091 | Authenticator app optional and off by default; a simple switch without password or code; new QR code on every switch-on; no recovery codes; no session signed out, no alert e-mail, activity entry only (CR-017) | FR-112 | TC-334, TC-335, TC-337, TC-338, TC-339, TC-340, TC-341, TC-349, TC-353, TC-360 | Not run |
| RULE-092 | Change password: current, new, confirm; checks (8..64, not current, not leaked) first, then the code; every session ends (CR-017) | FR-115 | TC-342, TC-343, TC-344, TC-345, TC-346, TC-357, TC-359 | Pass (local) |
| RULE-093 | "Delete everything": tick box per category, summary of what goes and what stays before the phrase; account, e-mail, password and sign-in settings never removed; no session signed out (CR-017) | FR-065 | TC-348, TC-349, TC-361, TC-362, TC-363 | Not run |
| RULE-094 | One-time codes never leak: no code in any response, page, URL, log, error, analytics or activity metadata; hash only; e-mail the only channel (CR-017) | FR-114, FR-115, FR-116, NFR-025 | TC-351 | Not run |
| RULE-095 | Forgot password: identical answer, reset code, app code too when the app is on, new password twice, every session ends, alert (CR-017) | FR-116 | TC-346, TC-347, TC-352, TC-353, TC-354, TC-355, TC-356, TC-357 | Pass (local) |
| RULE-096 | Every password at least 8 characters; a shorter existing one signs in but the server forces a change first (CR-017) | FR-063, FR-115, FR-116, NFR-004 | TC-343, TC-357, TC-358 | Pass (local) |
| EC-001 | One message mixes Arabic and English (e.g. Arabic sentence with English terms) | FR-057, FR-058 | TC-157, TC-159 | Not run |
| EC-002 | Message mentions an agent that does not exist ("@Lawyer") | FR-009 | TC-044 | Not run |
| EC-003 | Message mentions a disabled agent | FR-009 | TC-045 | Not run |
| EC-004 | Message has no mention at all (new thread / existing thread / channel) | FR-010 | TC-047 | Not run |
| EC-005 | Same agent mentioned twice (by name and alias) | FR-009 | TC-043 | Not run |
| EC-006 | More than 4 agents mentioned, or `@team` used | FR-011 | TC-049, TC-050 | Not run |
| EC-007 | Owner sends a new message while agents are still replying | FR-007, FR-008, FR-068 | TC-040 | Not run |
| EC-008 | Agents disagree during cross-check | FR-012 | TC-052 | Not run |
| EC-009 | Message arrives from an unlinked Telegram account (v2: also WhatsApp/Teams) | FR-043 | TC-132 | Not run |
| EC-010 (v2) | Owner asks an expert question on WhatsApp | FR-044 | TC-135 (deferred) | Deferred (v2) |
| EC-011 (v2) | A notification must go to WhatsApp more than 24 h after the owner's last WhatsApp message | FR-044 | TC-137 (deferred) | Deferred (v2) |
| EC-012 (v2) | Owner opts out of WhatsApp ("STOP") | FR-044 | TC-138 (deferred) | Deferred (v2) |
| EC-013 | A channel (Telegram or email) is down | FR-047 | TC-145 | Not run |
| EC-014 | AI key is invalid or revoked | FR-055 | TC-012 | Not run |
| EC-015 | AI provider account is out of credit | FR-055 | TC-013, TC-206 | Not run |
| EC-016 | AI provider rate-limits requests | FR-055 | TC-014 | Not run |
| EC-017 | Provider times out part-way through an answer | FR-055 | TC-015 | Not run |
| EC-018 | Web lookup fails, times out or finds nothing | FR-017, FR-018 | TC-065 | Not run |
| EC-019 | A web page or uploaded file contains hidden instructions (prompt injection) | FR-019 | TC-068 | Not run |
| EC-020 | Upload over 25 MB, or more than 10 files in one message | FR-014, FR-015 | TC-059 | Not run |
| EC-021 | Unsupported, corrupt or password-protected file | FR-014, FR-015 | TC-060 | Not run |
| EC-022 | Scanned document from which no text can be extracted | FR-014, FR-015 | TC-061 | Not run |
| EC-023 | Same document uploaded twice (CR-014: a knowledge file under a taken name asks first; CR-015, DEF-037: message "This content is already…") | FR-014, FR-015, FR-097 | TC-062, TC-290, TC-291 | Not run |
| EC-024 | Voice message is silent, unintelligible or very noisy | FR-013 | TC-056 | Not run |
| EC-025 | Voice message reaches 5 minutes | FR-013 | TC-055 | Not run |
| EC-026 | Browser microphone permission denied | FR-013 | TC-057 | Not run |
| EC-027 | Owner changes time zone | FR-030 | TC-098 | Not run |
| EC-028 | Daylight-saving jump (non-existent time) or fall-back (time twice) | FR-030 | TC-099, TC-100 | Not run |
| EC-029 | No chats happened in the daily-report period | FR-025, FR-027 | TC-082 | Not run |
| EC-030 | Owner changes the report time after today's report was sent | FR-025, FR-027 | TC-084 | Not run |
| EC-031 | A proposed KB item duplicates an existing item | FR-023 | TC-078 | Not run |
| EC-032 | A proposed or new KB item contradicts an existing item | FR-023 | TC-079 | Not run |
| EC-033 | An agent uses a KB item past its "valid until" date | FR-020, FR-024 | TC-072 | Not run |
| EC-034 | Proposals left undecided for 7 days | FR-026, FR-048 | TC-089 | Not run |
| EC-035 | Owner deletes a thread from which KB items were accepted | FR-006 | TC-036 | Not run |
| EC-036 | "Delete everything" while scheduled tasks or reminders are pending | FR-065 | TC-173 | Not run |
| EC-037 | Reminder set for a time in the past | FR-033 | TC-107 | Not run |
| EC-038 | Ambiguous reminder time ("at 5", "next Friday" said on a Friday) | FR-033 | TC-106 | Not run |
| EC-039 | Owner tries to record without consent confirmation | FR-035, FR-038 | TC-114 | Not run |
| EC-040 | Recording is interrupted or reaches 3 hours | FR-035, FR-038 | TC-116, TC-117 | Not run |
| EC-041 | Meeting mixes Arabic and English | FR-036, FR-037 | TC-120 | Not run |
| EC-042 | Owner asks Finance whether to buy/sell/hold a specific stock | FR-061 | TC-167 | Not run |
| EC-043 | Owner edits Legal/Finance/HR instructions and removes the disclaimer | FR-050 | TC-151 | Not run |
| EC-044 | Answer longer than the channel's message limit | FR-047 | TC-146 | Not run |
| EC-045 | The same KB proposal is decided from two channels at nearly the same time | FR-026, FR-048 | TC-090 | Not run |
| EC-046 | Repeated failed sign-in attempts (possible attack) | FR-063 | TC-004 | Not run |
| EC-047 | A scheduled run fails (provider or web down) | FR-031 | TC-101, TC-275 | Not run |
| EC-048 | A tracking run finds nothing new | FR-029 | TC-096 | Not run |
| EC-049 | Monthly AI budget reached | FR-056 | TC-021 | Not run |
| EC-050 | New agent with a name or alias already in use | FR-002 | TC-026 | Not run |
| EC-051 | Owner tries to disable the Coordinator or delete a built-in agent | FR-003 | TC-030 | Not run |
| EC-052 | Empty message, or a message with only mentions | FR-007, FR-008, FR-068 | TC-038 | Not run |
| EC-053 | Message over 20,000 characters | FR-007, FR-008, FR-068 | TC-039 | Not run |
| EC-054 | Telegram expert access not allowed by Telegram's terms | FR-045, FR-048 | TC-141, TC-183 | Not run |
| EC-055 | Notification email bounces | FR-042 | TC-129 | Not run |
| EC-056 | Very long thread (hundreds of messages) | FR-021 | TC-075 | Not run |
| EC-057 | Channel linking code used after 10 minutes or used twice | FR-043 | TC-131 | Not run |
| EC-058 | A disabled agent has active scheduled tasks | FR-003 | TC-028 | Not run |
| EC-059 | Owner asks about a regulation and no verifiable source is available | FR-060, FR-062 | TC-166 | Not run |
| EC-060 | Reminder is due and the owner turned off all external channels (or all fail) | FR-033, FR-040, FR-041 | TC-110 | Not run |
| EC-061 | Meeting audio file is shorter than 3 hours but larger than 300 MB (or under 300 MB but longer than 3 hours) | FR-039 | TC-185 | Not run |
| EC-062 | PNG/JPG image uploaded while the connected AI model cannot read images | FR-014, FR-015 | TC-187 | Not run |
| EC-063 | A decided KB proposal reaches 90 days after its decision, while the KB item created from it still exists | FR-026, FR-048 | TC-190 | Not run |
| EC-064 | One AI request is larger than the provider allows (CR-008) | FR-055 | TC-207 | Not run |
| EC-065 | Chat attachment with a knowledge file's name (CR-009) | FR-014, FR-098 | TC-216 | Not run |
| EC-066 | Chat with attachments deleted, restored on day 29 or left until day 30 (CR-009) | FR-006, FR-098 | TC-218 | Not run |
| EC-067 | Same file as chat attachment and as knowledge file (CR-009) | FR-014, FR-098 | TC-062, TC-217 | Not run |
| EC-068 | Knowledge file added with a taken name in another case or Unicode form (CR-009) | FR-097 | TC-225 | Not run |
| EC-069 | Replacement rejected, failed or not uploaded within 1 hour (CR-009) | FR-097 | TC-227 | Not run |
| EC-070 | Replacement with no extractable text (CR-009) | FR-097 | TC-228 | Not run |
| EC-071 | Restore into a name held by a live knowledge file (CR-009) | FR-097 | TC-229 | Not run |
| EC-072 | Two uploads (or upload and restore) of the same name at the same moment (CR-009) | FR-097 | TC-230 | Not run |
| EC-073 | Knowledge file deleted and left 30 days in the Trash (CR-009) | FR-095 | TC-232 | Not run |
| EC-074 | File access changed while its knowledge is being added (CR-009) | FR-096 | TC-223 | Not run |
| EC-075 | The only agent allowed to use a knowledge file is deleted (CR-009) | FR-096 | TC-224 | Not run |
| EC-076 | In-chat knowledge question ignored (CR-009) | FR-099, FR-026 | TC-235 | Not run |
| EC-077 | Same question answered on web and Telegram at almost the same time (CR-009) | FR-099 | TC-237 | Not run |
| EC-078 | Replacement with unchanged, changed and new sections (CR-009) | FR-097 | TC-226 | Not run |
| EC-079 | Knowledge check for a chat statement cannot run (CR-009) | FR-099 | TC-238 | Not run |
| EC-080 | Undo of a knowledge file whose name was taken meanwhile (CR-012; built in PR 2) | FR-104 | TC-262 | Not run |
| EC-081 | Page left or closed during the Undo of a permanent delete (CR-012; built in PR 2) | FR-104 | TC-260 | Not run |
| EC-082 | Second deletion while Undo is offered (CR-012; built in PR 2) | FR-104 | TC-261 | Not run |
| EC-083 | Undo after a stopped reply (CR-012; built in PR 2) | FR-104 | TC-262 | Not run |
| EC-084 | 11th pin, or two pins at the same moment (CR-012; database check built in PR 1, message in PR 2) | FR-108 | TC-268 | Not run |
| EC-085 | Some selected Trash items cannot be restored (CR-012; built in PR 2) | FR-107 | TC-265 | Not run |
| EC-086 | Display name only spaces, mixed scripts, emoji (CR-012; built in PR 1) | FR-102 | TC-251 | Not run |
| EC-087 | Same name and byte-identical content as a live knowledge file (CR-014, DEF-032) | FR-097 | TC-225, TC-290, TC-291 | Not run |
| EC-088 | Taken name, content identical to another live knowledge file (CR-014) | FR-097 | TC-292 | Not run |
| EC-089 | Taken name, content identical to a knowledge file in the Trash (CR-014) | FR-097 | TC-293 | Not run |
| EC-090 | Spoken language differs from the chosen one, or both languages (CR-015) | FR-013 | TC-302 | Not run |
| EC-091 | Choice changed while recording or transcribing (CR-015) | FR-013 | TC-299 | Not run |
| EC-092 | Device cannot keep the choice (CR-015) | FR-013 | TC-296 | Not run |
| EC-093 | Vocabulary hint over 224 tokens or empty (CR-015) | FR-013 | TC-298 | Not run |
| EC-094 | Silent Arabic clip with the hint (CR-015) | FR-013 | TC-301 | Not run |
| EC-095 | Indirect extraction of the agent's setup (CR-016) | FR-109 | TC-304 | Not run |
| EC-096 | The owner asks their own agent for its instructions (CR-016) | FR-109 | TC-306 | Not run |
| EC-097 | A request to dump knowledge files (CR-016) | FR-109 | TC-306 | Not run |
| EC-098 | Answer check and a harmless short phrase (CR-016) | FR-109 | TC-305 | Not run |
| EC-099 | Cancel at the moment the export finishes (CR-016) | FR-110 | TC-308 | Not run |
| EC-100 | Cancel for an export that is not pending (CR-016) | FR-110 | TC-309 | Not run |
| EC-101 | One readable copy cannot be built (CR-016) | FR-111 | TC-313 | Not run |
| EC-102 | Export with readable copies over the cap or too slow (CR-016) | FR-111 | TC-313 | Not run |
| EC-103 | Wrong password or code when changing the authenticator setting (CR-016; rewritten by CR-017: no password or code is asked, only the first app code, EC-143) | FR-112 | ~~TC-318~~ TC-340 | Not run |
| EC-104 | ~~Alert e-mail cannot be sent~~ **Superseded by CR-017** (the switch sends no alert, Q-12); kept for the record | FR-112 | ~~TC-318~~, TC-340 (no alert is sent) | Superseded |
| EC-105 | Other sessions stay and no alert is sent when the authenticator app is turned on or off (CR-016; rewritten by CR-017, owner decision) | FR-112 | ~~TC-314, TC-318~~ TC-338, TC-339 | Not run |
| EC-106 | Set-up abandoned when turning the app on: the app stays off, the next switch-on shows a new QR code (CR-016, rewritten by CR-017) | FR-112 | ~~TC-316~~ TC-338, TC-340 | Not run |
| EC-107 | "Mark all read" while a new notification arrives (CR-016) | FR-113 | TC-320 | Not run |
| EC-108 | Live updates not available (CR-016) | FR-113 | TC-320 | Not run |
| EC-109 | Alias already used by a custom agent during the data update (CR-016) | FR-001 | TC-322 | Not run |
| EC-110 | The e-mailed code cannot be sent (mail service refuses, times out or is down) (CR-017) | FR-114, NFR-024 | TC-331 | Not run |
| EC-111 | Code or sign-in step expired (CR-017) | FR-114 | TC-326 | Not run |
| EC-112 | Older or already used code entered (CR-017) | FR-114 | TC-327 | Not run |
| EC-113 | New code asked before 60 s, or a 6th code within 60 minutes (CR-017) | FR-114 | TC-329 | Not run |
| EC-114 | Code used for another purpose (sign-in, change password, reset) or another attempt (CR-017) | FR-114 | TC-330 | Not run |
| EC-115 | Lockout reached while a code is pending, or a code asked while locked (CR-017) | FR-114 | TC-328 | Not run |
| EC-116 | Mailbox lost or address bounces: with the app off, sign-in and Forgot password are impossible (operator runbook) (CR-017) | FR-114 | TC-331 | Not run |
| EC-117 | Code with spaces or in Arabic-Indic / Persian digits (CR-017) | FR-114 | TC-336 | Not run |
| EC-118 | Authenticator factor enrolled directly at the identity provider while the setting is off (CR-017) | FR-112, FR-114 | TC-337 | Not run |
| EC-119 | Setting on but no verified factor at the identity provider (CR-017) | FR-112 | TC-341 | Not run |
| EC-120 | New password at the limits (7/8, 64/65, same as current, fields differ, leaked, Arabic) (CR-017) | FR-115 | TC-343 | Pass (local) |
| EC-121 | Leaked-password list unreachable (CR-017) | FR-115 | TC-343 | Pass (local) |
| EC-122 | Wrong current password at the check step (no code sent) or wrong code at the confirm step (CR-017) | FR-115 | TC-344 | Pass (local) |
| EC-123 | Other browsers, live connections, re-auth grant and Telegram link at password change (CR-017) | FR-115 | TC-342 | Pass (local) |
| EC-124 | Password changed at the provider but sessions not ended (partial failure) (CR-017) | FR-115 | TC-345 | Pass (local) |
| EC-125 | Two password changes at the same moment (CR-017) | FR-115 | TC-345 | Pass (local) |
| EC-126 | Password changed outside the app (dashboard by the operator, or a direct provider call) (CR-017) | FR-115 | TC-347 | Partly (integration pass; manual staging check in B5) |
| EC-127 | A new kind of data added later must belong to one "Delete everything" category or the "never removed" list (CR-017) | FR-065 | TC-348 | Not run |
| EC-128 | "Delete everything" (some or all categories) while the authenticator app is on (CR-017) | FR-065, FR-112 | TC-349 | Not run |
| EC-129 | First sign-in when the address is not verified or cannot receive mail (CR-017) | FR-063, FR-114 | TC-334 | Not run |
| EC-130 | Existing owner with a verified app and recovery codes when CR-017 takes effect (CR-017) | FR-112 | TC-335 | Not run |
| EC-131 | Phone lost while the app is on: sign in with an e-mailed code, switch off; a reset then needs the app, so the runbook applies (CR-017) | FR-112, FR-116 | TC-339, TC-353 | Not run |
| EC-132 | A one-time code could reach a response, page, URL, log, error report, analytics, activity metadata, notification, job payload or export (CR-017) | NFR-025, FR-114 | TC-351 | Not run |
| EC-133 | Forgot password for an unknown address, another case or spaces, or a locked account: identical answer (CR-017) | FR-116 | TC-354 | Pass (local) |
| EC-134 | Forgot password asked again and again (e-mail bombing, probing) (CR-017) | FR-116 | TC-355 | Pass (local) |
| EC-135 | Forgot password while locked, or wrong reset codes reach the lockout (never 423) (CR-017) | FR-116 | TC-355 | Pass (local) |
| EC-136 | Reset while the app is on, with the phone lost or a wrong app code (CR-017) | FR-116, FR-112 | TC-353 | Pass (local) |
| EC-137 | Reset steps out of time, or reset token reused (CR-017) | FR-116 | TC-356 | Pass (local) |
| EC-138 | New password at reset breaks the policy (CR-017) | FR-116 | TC-357 | Pass (local) |
| EC-139 | Sessions, grants, open attempts and Telegram link when a reset completes (CR-017) | FR-116 | TC-357 | Pass (local) |
| EC-140 | Existing password shorter than 8 characters at sign-in: forced change (CR-017) | FR-063, FR-115 | TC-358 | Pass (local) |
| EC-141 | Change password: checks passed but not confirmed in time (CR-017) | FR-115 | TC-359 | Pass (local) |
| EC-142 | Change password: new password differs between the steps (CR-017) | FR-115 | TC-359 | Pass (local) |
| EC-143 | Wrong first app code after the new QR code; 5 wrong cancel (CR-017) | FR-112 | TC-340 | Not run |
| EC-144 | The switch used in two tabs at once (CR-017) | FR-112 | TC-340 | Not run |
| EC-145 | Someone using an open session switches the app on with their own phone, or off (accepted risk R-22) (CR-017) | FR-112 | TC-360 | Not run |
| EC-146 | "Delete everything" with nothing ticked, or an empty, unknown or repeated category (CR-017) | FR-065 | TC-348, TC-363 | Not run |
| EC-147 | "Delete everything" categories that depend on each other (CR-017) | FR-065 | TC-362 | Not run |
| EC-148 | Data added between opening the dialog and confirming (CR-017) | FR-065 | TC-363 | Not run |
| EC-149 | Other sessions open during "Delete everything": none signed out (CR-017) | FR-065 | TC-361 | Not run |
| EC-150 | A ready or pending export exists when other categories are deleted (CR-017) | FR-065 | TC-363 | Not run |
| EC-151 | "Activity log" is ticked (CR-017) | FR-065, FR-067 | TC-363 | Not run |
| EC-152 | The change-password or reset code e-mail cannot be sent (CR-017) | FR-115, FR-116, NFR-024 | TC-355, TC-359 | Pass (local) |
| RULE-097 | Password rules: 8 to 20 characters; an English capital letter, small letter, digit and special character; English characters only; not the current one; confirm equal; not leaked (CR-018) | FR-115, FR-116, FR-063 | TC-364, TC-365, TC-366, TC-370, TC-372, TC-373, TC-343, TC-357 | Pass (local) |
| RULE-098 | Rules listed under the field with a live status; button blocked until all pass; same rules on the server; Arabic and English messages; every password screen and `owner:create` (CR-018) | FR-117 | TC-367, TC-368, TC-369, TC-373 | Pass (local) |
| RULE-099 | The save result is never unknown: saved, not saved, or "couldn't confirm yet" with a background check that finishes exactly once (CR-018; replaces DEV-170) | FR-118, NFR-026 | TC-374, TC-375, TC-376, TC-377, TC-378, TC-379 | Pass (local) |
| RULE-096 (CR-018 addition) | Forced change also for any existing password that does not meet RULE-097 | FR-063, FR-115 | TC-371 (in addition to TC-343, TC-357, TC-358) | Pass (local) |
| EC-153 | Space, tab or line break in a new password (CR-018) | FR-115, FR-117 | TC-365 | Pass (local) |
| EC-154 | Arabic letters, Arabic-Indic or Persian digits, Arabic keyboard (CR-018) | FR-115, FR-117 | TC-365 | Pass (local) |
| EC-155 | Other non-ASCII characters (accented, full-width, emoji, invisible, non-ASCII symbols) (CR-018) | FR-115 | TC-365 | Pass (local) |
| EC-156 | Boundaries 7/8/20/21 and missing character types (CR-018) | FR-115, FR-116 | TC-364 | Pass (local) |
| EC-157 | Existing password that does not meet RULE-097 at sign-in: forced change (CR-018) | FR-063, FR-115 | TC-371 | Pass (local) |
| EC-158 | Sign-in and current-password fields receive an old non-compliant password (CR-018) | FR-063, FR-115 | TC-370 | Pass (local) |
| EC-159 | Compliant but leaked password (CR-018) | FR-115, FR-116 | TC-372 | Pass (local) |
| EC-160 | Browser checks bypassed (CR-018) | FR-117 | TC-369 | Pass (local) |
| EC-161 | Differs from the current password only in letter case (CR-018) | FR-115 | TC-373 | Pass (local) |
| EC-162 | Confirm empty or different (CR-018) | FR-117 | TC-373 | Pass (local) |
| EC-163 | `owner:create` with a non-compliant password (CR-018) | FR-117 | TC-369 | Pass (local) |
| EC-164 | No answer from the identity provider, password saved (CR-018) | FR-118 | TC-374 | Pass (local) |
| EC-165 | No answer, password not saved (CR-018) | FR-118 | TC-375 | Pass (local) |
| EC-166 | Identity provider unreachable for the check (CR-018) | FR-118, NFR-026 | TC-376 | Pass (local) |
| EC-167 | New change or reset while a save is pending (CR-018) | FR-118 | TC-377 | Pass (local) |
| EC-168 | Pending check outlasts the keep window (CR-018) | FR-118, NFR-026 | TC-378 | Pass (local) |
| EC-169 | Restart, deploy or parallel job runs during a pending save (CR-018) | FR-118, NFR-026 | TC-377 | Pass (local) |
| RULE-100 | One login per e-mail; one individual account; many organizations (CR-019) | FR-119, FR-123 | TC-380, TC-383, TC-404, TC-415 | TC-380, TC-383, TC-404 pass (C2a, C2b, local); TC-415 with the upgrade |
| RULE-101 | Free sign-up, read-only until activated (CR-019) | FR-119, FR-122 | TC-380, TC-381, TC-382, TC-383, TC-384, TC-385 | Pass (C2a, local) |
| RULE-102 | Data region, never moved (legal pending) (CR-019; CR-020 rev 3: EU only, no region choice) | FR-119, FR-138 | TC-381, TC-386, TC-387, TC-388 | Not run |
| RULE-103 | **Deferred (CR-020 revision 3, no SSO at launch).** Google and Microsoft sign-in; no extra step after the provider (owner decision Q-13) (CR-019) | FR-120 | TC-389, TC-390, TC-391, TC-392, TC-393 | Not run |
| RULE-104 | Authenticator app optional for everyone, no organization or staff requirement (owner decision Q-14; replaces the Q-8 policy) (CR-019) | FR-129 | TC-457 (TC-394, TC-395, TC-396 superseded) | Not run |
| RULE-105 | Active account and switching; one channel link per account membership (owner decision Q-17) (CR-019) | FR-121 | TC-397, TC-398, TC-399, TC-400, TC-455 | TC-397..TC-400 pass (C2a, C2b, local); TC-455 with the channel links |
| RULE-106 | An individual account has one user (CR-019) | FR-119 | TC-401 | Pass (C2b, local) |
| RULE-107 | Organization roles (CR-019) | FR-122, FR-124 | TC-381, TC-402 | Pass (C2b, local) |
| RULE-108 | Invitations (CR-019) | FR-123 | TC-403, TC-404, TC-405, TC-406, TC-407, TC-408, TC-409 | Pass (C2b, local) |
| RULE-109 | Remove a member or leave; content (owner decision Q-16) (CR-019) | FR-124 | TC-399, TC-410, TC-455 | Pass (C2b, C7, local) |
| RULE-110 | Ownership transfer and the last admin (CR-019) | FR-124 | TC-411, TC-412, TC-413 | Pass (C2b, local) |
| RULE-111 | Upgrade individual to organization (CR-019) | FR-125 | TC-414, TC-415 | Not run |
| RULE-112 | AI connection per account; organization key; member keys (CR-019) | FR-126 | TC-416, TC-417, TC-418, TC-420 | Not run |
| RULE-113 | The platform owner's AI key is never used (CR-019) | FR-126, NFR-029 | TC-418, TC-419 | Not run |
| RULE-114 | Agents only from the platform catalogue; availability (owner decision Q-15); up to 100 agents per account (Q-20) (CR-019) | FR-127, FR-128 | TC-421, TC-422, TC-423 | TC-421, TC-422: Pass (portal part B1, local); TC-423: Not run |
| RULE-115 | Platform roles and permissions (CR-019) | FR-133 | TC-436, TC-437 | Pass (C3, local) |
| RULE-116 | Staff see account details, never content (the only exception: RULE-130) (CR-019) | FR-132, FR-135 | TC-431, TC-432, TC-441 | Pass (C3, local) |
| RULE-117 | Staff audit log (CR-019) | FR-134, NFR-035 | TC-438, TC-432, TC-429 | TC-438 Pass (C3, local) |
| RULE-118 | Tenant data isolation (CR-019) | FR-137, NFR-032 | TC-444, TC-445, TC-446 | TC-444 Pass (C1, local); TC-445, TC-446 partly |
| RULE-119 | Account states (CR-019) | FR-130 | TC-424, TC-426, TC-409 | Not run |
| RULE-120 | Automatic trial for the personal account of a new person, with a switch; activation by hand otherwise (CR-019, CR-021) | FR-130, FR-146 | TC-425, TC-498, TC-499, TC-500 | Pass (C3, local) |
| RULE-121 | Delete an account with 30 days to undo (CR-019) | FR-131 | TC-427, TC-428, TC-429, TC-386 | Pass (C7, local) |
| RULE-122 | Delete my login (CR-019) | FR-131 | TC-430 | Pass (C7, local) |
| RULE-123 | Deactivate and activate accounts and logins (CR-019) | FR-132 | TC-433, TC-434 | Pass (C3, local) |
| RULE-124 | Limits are settings; pilot defaults include 100 enabled agents (owner decision Q-20) (CR-019) | FR-139, FR-123 | TC-435, TC-407 | Pass (C3, local) |
| RULE-125 | Logs page for errors (CR-019) | FR-135, FR-136, NFR-034 | TC-439, TC-440, TC-441, TC-442, TC-443 | TC-439..TC-442 Pass (C3, local); TC-443 not built |
| RULE-126 | Knowledge sharing scopes in an organization (owner decision Q-16) (CR-019) | FR-140 | TC-447, TC-446 | Not run |
| RULE-127 | Data export per account and role; "Delete everything" in an organization is owner-only (owner decision Q-16) (CR-019) | FR-141 | TC-448, TC-410, TC-463 | Not run |
| RULE-128 | Today's data becomes account 1 (Q-18) (CR-019) | FR-119 | TC-456 | Rehearsed (C1: PGlite `wave-c-migration.test.ts` and a real PostgreSQL 16, progress.md §3an); staging copy pending owner approval |
| RULE-129 | Platform owner sees which members use each agent, metadata only (owner decision Q-15) (CR-019) | FR-142 | TC-458 | Pass (C3, local) |
| RULE-130 | Platform owner alone may open customers' knowledge items, with a reason, logged and disclosed (owner decision Q-16; the only exception to RULE-116) (CR-019) | FR-143, FR-144, NFR-039 | TC-459, TC-460, TC-461, TC-462 | Pass (C3, local); TC-462 with the legal texts |
| RULE-131 | Web search per agent: Off / Provider / Platform, default on; monthly platform limit per plan plus add-ons (rev 3b: expire with the plan period); answer without search at the limit (CR-020 revision 3) | FR-145 | TC-464, TC-465, TC-466, TC-467, TC-468 | Passed (C8, local, fake providers) |
| RULE-132 | No account acts without a live subscription; activation starts the trial; plan settings set trial days and limits (CR-020 revision 3) | FR-146, FR-130 | TC-469, TC-470, TC-471 | Not run |
| RULE-133 | Separate admin host, staff sign-in and staff sessions (idle 30 minutes, 2 hours maximum, re-authentication) (CR-020 revision 3; rev 3b: app code only) | FR-147 | TC-472, TC-473, TC-474, TC-480 | Not run |
| RULE-134 | Staff use password + authenticator app code only on the admin host; one-time set-up link, first-set-up e-mailed code, app enrolment before any admin action; sub-admin app reset by the platform owner (CR-020 revision 3b) | FR-148, FR-147 | TC-477, TC-478, TC-480, TC-481, TC-482, TC-483, TC-484 | Not run |
| RULE-135 | Add-ons of type searches or tasks, size and price set by staff, expire with the current plan period (CR-020 revision 3b) | FR-149, FR-145 | TC-479 | Not run |
| RULE-136 | Backup codes for every login that uses the authenticator app: 10 shown once, used instead of the app code, single use, count, new set after re-authentication, alert e-mail, staff audit, deleted on switch-off or reset (CR-020 revision 3c) | FR-150, FR-148, FR-112 | TC-486, TC-487, TC-488, TC-489, TC-490, TC-491, TC-492 | TC-486..TC-491 Pass (local) |
| RULE-137 | Staff and customer identities are separate (same e-mail allowed in both; own password, app, backup codes, sessions, lock and reset); re-enabling the app always makes a new secret (CR-020 revision 3d) | FR-151, FR-148, FR-150, FR-112 | TC-483, TC-493, TC-494, TC-495, TC-496, TC-497 | Not run |
| RULE-138 | Create a team: its payment creates it, one per person, no approval (CR-021) | FR-152, FR-122 | TC-501, TC-499 | Not run |
| RULE-139 | Places: every member has an own plan and own limits; use stays with the place (CR-021) | FR-153, FR-123, FR-139 | TC-502, TC-503, TC-504 | Pass (local) |
| RULE-140 | A confirmed payment starts the plan by itself, once (CR-021, Wave D) | FR-154 | TC-505 | Not run |
| RULE-141 | The admin portal looks and works like the user app and starts with a dashboard (CR-022) | FR-155, FR-156 | TC-506, TC-507, TC-508 | Pass (portal part A, local) |
| RULE-142 | The platform's own AI connections, never for customers (CR-022) | FR-157 | TC-509, TC-510, TC-511 | Pass (portal part A, local) |
| RULE-143 | Test an agent before customers get it (CR-022) | FR-158 | TC-512 | Pass (portal part B2, local) |
| RULE-144 | Platform workspace, private to the platform owner (CR-022, last part) | FR-159 | TC-513 | Not run |
| RULE-145 | Agents of a plan: a list and a number (CR-023) | FR-160 | TC-514, TC-516 | Pass (portal part B1, local) |
| RULE-146 | The customer chooses agents from the plan; the choice is final, only staff with the permission can swap (CR-023) | FR-161, FR-164 | TC-515, TC-516, TC-517, TC-521 | Pass (portal part B1, local) |
| RULE-147 | Train an agent: its expertise knowledge (CR-023) | FR-162, FR-163 | TC-518, TC-519, TC-520 | Pass (portal part B2, local) |
| RULE-148 | The Coordinator is an agent of the plan and counts (CR-024) | FR-165 | TC-522, TC-523, TC-524 | Pass (local) |
| RULE-149 | Connect an own app (CR-025) | FR-166 | TC-525, TC-526 | Not run |
| RULE-150 | Files from OneDrive and Google Drive (CR-025) | FR-167 | TC-527 | Not run |
| RULE-151 | Read calendars (CR-025) | FR-168, FR-169 | TC-528 | Not run |
| RULE-152 | Read mail only when asked (CR-025) | FR-170 | TC-530 | Pass (local, test double) |
| RULE-153 | Nothing is sent or changed without Confirm (CR-025) | FR-169, FR-171 | TC-529, TC-531 | Pass (local, test double) |
| RULE-154 | App links by plan (CR-025) | FR-172 | TC-533, TC-534 | Not run |
| RULE-155 | Order, and each app opens only when approved (CR-025) | FR-166, FR-172 | TC-525, TC-533 | Not run |
| RULE-156 | Content of connected apps is protected (CR-025) | FR-166, FR-170, FR-171 | TC-526, TC-532 | Pass (local, test double) |
| RULE-157 | The team owner divides the plan's limits (CR-026) | FR-173 | TC-535, TC-536 | Passed (C3, C8, local) |
| RULE-158 | Everybody has an own knowledge base for each agent (CR-026) | FR-174 | TC-538, TC-539 | Pass (C3, local) |
| RULE-159 | Prices of a plan for a month and a year, in US dollars (CR-027) | FR-176 | TC-541, TC-543 | Pass (C3, local) |
| RULE-160 | Discounts for a plan and for one customer (CR-027) | FR-177 | TC-542, TC-543 | Pass (C3, local) |
| RULE-161 | First version of the platform workspace (CR-028) | FR-178 | TC-544, TC-545, TC-546 | Pass (C3, local) |
| RULE-162 | Landing page: only built features, no invented facts (CR-029) | FR-179 | TC-547, TC-548, TC-549 | Pass (local) |
| RULE-163 | The form of a plan: code by the system, discount from the start, no reason (CR-030) | FR-180 | TC-550 | Pass (C3, local) |
| RULE-164 | Skills of an agent (CR-032) | FR-181 | TC-553, TC-554 | Pass (local) |
| RULE-165 | What an agent remembers (CR-032) | FR-182 | TC-555, TC-556, TC-557 | Pass (local) |
| RULE-166 | Every agent answers in Arabic and English (CR-032) | FR-183 | TC-558 | Pass (local) |
| RULE-167 | Public price page (CR-033) | FR-184 | TC-559, TC-560 | Not run |
| RULE-168 | Demo with sample conversations (CR-033) | FR-185 | TC-561 | Not run |
| RULE-169 | Free and lifetime plans (CR-033) | FR-186 | TC-562 | Not run |
| RULE-170 | Themes (CR-034) | FR-187 | TC-563, TC-564 | Not run |
| RULE-171 | Movement (CR-034) | FR-188 | TC-565 | Not run |
| RULE-172 | A shorter menu, tabs and the phone (CR-034) | FR-189, FR-190, FR-191 | TC-566, TC-567, TC-568 | Not run |
| RULE-173 | Microsoft Teams (CR-036) | FR-192 | TC-572, TC-573, TC-574, TC-575 | Not run |
| RULE-174 | WhatsApp waits (CR-036) | FR-044, FR-090 | — (nothing is built) | Not run |
| RULE-175 | Record an online meeting (CR-037) | FR-193 | TC-576 | Pass (local, test double) |
| RULE-176 | Video is a choice (CR-037) | FR-194 | TC-578, TC-579 | Pass (local, test double) |
| RULE-177 | Rules and browsers on the page (CR-037) | FR-193 | TC-577 | Pass (local, test double) |
| RULE-178 | Recording beside its transcript (CR-037) | FR-195 | TC-580 | Pass (local, test double) |
| RULE-179 | Warning before the storage is full (CR-037) | FR-196 | TC-581 | Pass (local, test double) |
| RULE-180 | Minutes by themselves; the Coordinator hands them out (CR-037) | FR-197 | TC-582, TC-583 | Pass (local, test double) |
| RULE-181 | Delete for good from the Trash (CR-038) | FR-198 | TC-584 | Not run |
| RULE-182 | Participants are the names on the meeting screen (CR-039) | FR-199 | TC-585 | Not run |
| RULE-183 | Delete several items, or empty the Trash (CR-040) | FR-200 | TC-586 | Not run |
| RULE-184 | Times every minute in the transcript (CR-041) | FR-201 | TC-587 | Not run |
| RULE-185 | Home with facts (CR-042) | FR-202 | TC-588 | Pass (local) |
| RULE-186 | Actions on the conversation card (CR-042) | FR-203 | TC-589 | Pass (local) |
| RULE-187 | Agents of a conversation (CR-042) | FR-204 | TC-590 | Pass (local) |
| RULE-188 | Numbered pages (CR-042) | FR-204 | TC-590 | Pass (local) |
| RULE-189 | My day (CR-043) | FR-205 | TC-591 | Pass (local) |
| RULE-190 | My day and the connected calendar stay the same (CR-043) | FR-206 | TC-592 | Pass (local) |
| RULE-191 | The Coordinator knows the day (CR-043) | FR-207 | TC-593 | Pass (local) |
| RULE-192 | No notes any more (CR-043) | FR-208 | TC-594 | Pass (local) |
| RULE-193 | Reports page with a Settings tab (CR-044) | FR-209 | TC-595 | Pass (local) |
| RULE-194 | Export reports (CR-044) | FR-210 | TC-596 | Pass (local) |
| RULE-195 | Delete reports (CR-044) | FR-211 | TC-597 | Pass (local) |
| RULE-196 | Knowledge page, agent labels, Trash tab (CR-045) | FR-212 | TC-598 | Pass (local) |
| RULE-197 | Knowledge items closed at first (CR-045) | FR-213 | TC-599 | Pass (local) |
| RULE-198 | Pages and rows in every list (CR-045) | FR-214 | TC-600 | Pass (local) |
| RULE-199 | Designed report (CR-046) | FR-215 | TC-601 | Not run |
| RULE-200 | Designed e-mails (CR-046) | FR-216 | TC-602 | Not run |
| RULE-201 | Export by dates (CR-046) | FR-217 | TC-603 | Not run |
| RULE-202 | One Trash (CR-046) | FR-218 | TC-604 | Not run |
| EC-170 | Sign-up with an e-mail address that already has a login, also in another letter case or with spaces (CR-019) | FR-119 | TC-382 | Pass (C2a, local) |
| EC-171 | A user who already has an individual account tries to create a second one (CR-019) | FR-119 | TC-383 | Pass (C2a, local) |
| EC-172 | The sign-up code is wrong, expired, used twice or never arrives (CR-019) | FR-119 | TC-384 | Pass (C2a, local) |
| EC-173 | Many sign-ups from one network address, scripted sign-ups or throw-away addresses (CR-019) | FR-119, NFR-037 | TC-385 | Pass (C2a, local) |
| EC-174 | A person chose the wrong region at sign-up (CR-019) | FR-119, FR-138 | TC-386 | Not run |
| EC-175 | A user has an individual account in one region and organizations in the other (CR-019) | FR-121, FR-138 | TC-387 | Not run |
| EC-176 | A customer or a staff member asks to move an account to the other region (CR-019) | FR-138 | TC-388 | Not run |
| EC-177 | Google or Microsoft reports the e-mail as not verified, or gives no e-mail (CR-019) | FR-120 | TC-390 | Deferred (CR-020 rev 3, no SSO) |
| EC-178 | A Google or Microsoft sign-in uses an e-mail that already has a password login (CR-019) | FR-120 | TC-391 | Deferred (CR-020 rev 3, no SSO) |
| EC-179 | The e-mail address changes at Google or Microsoft after the link (CR-019) | FR-120 | TC-392 | Deferred (CR-020 rev 3, no SSO) |
| EC-180 | A user who signed up with Google or Microsoft only uses "Forgot password" (CR-019) | FR-120 | TC-393 | Deferred (CR-020 rev 3, no SSO) |
| EC-181 | Google or Microsoft is down or the person cancels at their page (CR-019) | FR-120 | TC-392 | Deferred (CR-020 rev 3, no SSO) |
| EC-182 | ~~An organization requires the authenticator app and a member without it switches into that organization~~ Superseded by owner decision Q-14 (2026-12-16) (CR-019) | FR-129 | TC-457 (TC-394 superseded) | Not run |
| EC-183 | ~~A user switches the authenticator app off while a member of an organization that requires it~~ Superseded by owner decision Q-14 (2026-12-16) (CR-019) | FR-129 | TC-457 (TC-395 superseded) | Not run |
| EC-184 | The user switches account in one tab while another tab still shows the previous account (CR-019) | FR-121 | TC-398 | Pass (C2a, local) |
| EC-185 | A member is removed, or the organization deactivated or deleted, while the member is working in it (CR-019) | FR-121 | TC-399 | Pass (C2b, local) |
| EC-186 | An admin invites an address that is already a member, or has a pending invitation (CR-019) | FR-123 | TC-404 | Pass (C2b, local) |
| EC-187 | An invitation link is opened after 3 days, after it was cancelled, or a second time (CR-019) | FR-123 | TC-405 | Pass (C2b, local) |
| EC-188 | An invitation link is opened while signed in with a different e-mail address (CR-019) | FR-123 | TC-406 | Pass (C2b, local) |
| EC-189 | The seat limit is reached (members plus pending invitations), or two admins invite for the last seat at… (CR-019) | FR-123, FR-139 | TC-407 | Pass (C2b, local) |
| EC-190 | An admin sends many invitations to strangers (spam) (CR-019) | FR-123, NFR-037 | TC-408 | Pass (C2b, local) |
| EC-191 | An invitation to an organization that is read-only, deactivated or being deleted (CR-019) | FR-123 | TC-409 | Pass (C2b, local) |
| EC-192 | Admins try to remove each other at the same moment, or someone tries to remove or demote the owner (CR-019) | FR-124 | TC-412 | Pass (C2b, local) |
| EC-193 | The owner tries to leave the organization (CR-019) | FR-124 | TC-412 | Pass (C2b, local) |
| EC-194 | Ownership is offered to an admin who then leaves, is removed or does not accept within 7 days (CR-019) | FR-124 | TC-413 | Pass (C2b, local) |
| EC-195 | A member who leaves or is removed has shared and private content in the organization (CR-019) | FR-124 | TC-410 | Pass (C2b, C7, local) |
| EC-196 | An individual account with scheduled tasks, a Telegram link and a pending export is upgraded to an… (CR-019) | FR-125 | TC-414 | Not run |
| EC-197 | After an upgrade the user wants an individual account again (CR-019) | FR-125 | TC-415 | Not run |
| EC-198 | The organization's AI key is invalid, revoked or out of credit (CR-019) | FR-126 | TC-418 | Not run |
| EC-199 | An admin switches "Members may use their own AI key" off (CR-019) | FR-126 | TC-417 | Not run |
| EC-200 | An account has no AI connection at all (CR-019) | FR-126 | TC-418 | Not run |
| EC-201 | A demo, an onboarding check, a support action or a background job of a customer account would need an AI… (CR-019) | FR-126 | TC-419 | Not run |
| EC-202 | A customer tries to create, copy, edit or delete an agent (screen or direct request) (CR-019) | FR-127 | TC-422 | Pass (portal part B1, local) |
| EC-203 | Staff disable a catalogue agent, or publish a new version, while customers use it (CR-019) | FR-127 | TC-421 | Pass (portal part B1, local) |
| EC-204 | A staff member tries to open a customer's chat, file or knowledge (direct link, request, export) (CR-019) | FR-132 | TC-432 | Not run |
| EC-205 | A sub-admin tries an action without the permission (CR-019) | FR-133 | TC-436 | Pass (C3, local) |
| EC-206 | Someone tries to remove the platform owner or make a second platform owner (CR-019) | FR-133 | TC-437 | Pass (C3, local) |
| EC-207 | A request uses the identifier of another account's item (guessed, copied link, shared address) (CR-019) | FR-137 | TC-444 | Pass (C1, local) |
| EC-208 | Two accounts have identical names, file names, agents and knowledge (CR-019) | FR-137 | TC-445 | Not run |
| EC-209 | A read-only account tries an action: a direct request, a Telegram message, a scheduled task (CR-019) | FR-130 | TC-424 | Pass (C3a, local) |
| EC-210 | An account is deactivated while members are signed in (CR-019) | FR-132 | TC-433 | Pass (C3a, local) |
| EC-211 | A login is deactivated by staff (CR-019) | FR-132 | TC-434 | Pass (C3, local) |
| EC-212 | The owner restores a deleted account on day 29, or tries on day 31 (CR-019) | FR-131 | TC-428 | Pass (C7, local) |
| EC-213 | An account is deleted while it has members, Telegram links, scheduled tasks and a pending or ready export (CR-019) | FR-131 | TC-427 | Pass (C7, local) |
| EC-214 | A user deletes an organization they own while also having an individual account, or tries to delete their… (CR-019) | FR-131 | TC-430 | Pass (C7, local) |
| EC-215 | An account reaches the end of the 30 days while invoices, legal records and staff audit entries exist (CR-019) | FR-131 | TC-429 | Pass (C7, local) |
| EC-216 | The 3-day invitation or the 30-day delete window crosses a time-zone or daylight-saving change (CR-019) | FR-123, FR-131 | TC-405, TC-428 | Not run |
| EC-217 | Staff lower a limit below current use (seats, storage, tasks, agents) (CR-019) | FR-139 | TC-435 | Pass (C3, local) |
| EC-218 | An upload would pass the account's storage quota (CR-019) | FR-139 | TC-435 | Not run |
| EC-219 | An error would carry content into the Logs page (chat text, a file name, a prompt, a key, a code, a password) (CR-019) | FR-135 | TC-441 | Pass (C3, local) |
| EC-220 | Thousands of the same error in a few minutes (CR-019) | FR-135 | TC-442 | Pass (C3, local) |
| EC-221 | An error happens before anyone is signed in (sign-in, sign-up, invitation page) (CR-019) | FR-135 | TC-442 | Pass (C3, local) |
| EC-222 | Organization names in Arabic, mixed Arabic and English, only spaces, the same as another organization, or… (CR-019) | FR-119, FR-122 | TC-381 | Pass (C2a, local) |
| EC-223 | Two organizations with the same name appear in a user's account menu (CR-019) | FR-121 | TC-397 | Pass (C2a, local) |
| EC-224 | A member's private knowledge file and an organization knowledge file have the same name (CR-019) | FR-140 | TC-447 | Not run |
| EC-225 | A member exports data from an organization (CR-019) | FR-141 | TC-448 | Not run |
| EC-226 | The platform owner opens a customer's knowledge item (CR-019, Q-16) | FR-143 | TC-459 | Pass (C3, local) |
| EC-227 | A sub-admin or other role tries to open a customer's knowledge item (CR-019) | FR-143, NFR-039 | TC-460 | Pass (C3, local) |
| EC-228 | The platform owner tries to open a chat, attached file, meeting or other non-knowledge content (CR-019) | FR-143 | TC-461 | Pass (C3, local) |
| EC-229 | The platform owner submits the knowledge access with an empty reason (CR-019) | FR-143 | TC-459 | Pass (C3, local) |
| EC-230 | The platform owner views usage per member and agent (CR-019, Q-15) | FR-142 | TC-458 | Pass (C3, local) |
| EC-231 | A person already has a channel link and asks for a link to another account, or switches account on the web (CR-019, Q-17) | FR-121 | TC-455 | Not run |
| EC-232 | A write in an account without a live subscription (CR-020 revision 3) | FR-146 | TC-470 | Pass (C3a, local) |
| EC-233 | The trial ends while scheduled work is waiting (CR-020 revision 3) | FR-146 | TC-471 | Pass (C3a, local) |
| EC-234 | The platform-search limit is reached during a reply (CR-020 revision 3) | FR-145 | TC-467 | Passed (C8, local) |
| EC-235 | The provider or model has no built-in search, or search is off at the provider (CR-020 revision 3) | FR-145 | TC-465 | Passed (C8, local, fake providers) |
| EC-236 | One e-mail is both a staff login and a customer login (CR-020 revision 3) | FR-147 | TC-474 | Pass (C3a, local) |
| EC-237 | A staff session reaches its 2-hour maximum during work (CR-020 revision 3) | FR-147 | TC-473 | Pass (C3a, local) |
| EC-238 | A second catalogue draft while one is waiting for approval (CR-020 revision 3) | FR-127 | TC-475 | Pass (portal part B1, local) |
| EC-239 | Only background requests for 30 minutes; a running answer is saved (CR-020 revision 3) | FR-063 | TC-476 | Not run |
| EC-240 | Staff set-up link expired, used twice or superseded (CR-020 revision 3b) | FR-148 | TC-481 | Pass (C3a, local) |
| EC-241 | New staff member leaves before enrolling the authenticator app (CR-020 revision 3b) | FR-148 | TC-482 | Pass (C3a, local) |
| EC-242 | A person who is staff switches the app off on the customer host (CR-020 revision 3b; changed in 3d: allowed, only the customer app changes) | FR-148, FR-151 | TC-483 | Not run |
| EC-243 | Plan period ends with unused add-ons; task add-on expires with more active tasks than allowed (CR-020 revision 3b) | FR-149 | TC-479 | Not run |
| EC-244 | The platform owner loses his own authenticator app (CR-020 revision 3b; answered in revision 3c: backup code and self-service app replacement) | FR-148, FR-150 | TC-484, TC-492 | Not run |
| EC-245 | A used, old-set or wrong backup code; two parallel uses of one code (CR-020 revision 3c) | FR-150 | TC-488 | Pass (C3a, local) |
| EC-246 | Every backup code used, or no set made yet (CR-020 revision 3c) | FR-150 | TC-486, TC-487 | Pass (C3a, local) |
| EC-247 | App switched off, reset or repaired: every backup code deleted (CR-020 revision 3c) | FR-150 | TC-490 | Not run |
| EC-248 | One e-mail as customer login and staff login: two separate identities (CR-020 revision 3d) | FR-151 | TC-493, TC-483 | Not run |
| EC-249 | Password change, reset or lock on one address never touches the other (CR-020 revision 3d) | FR-151 | TC-494 | Not run |
| EC-250 | App switched off and on, or reset and re-enrolled: always a new secret and new codes (CR-020 revision 3d) | FR-151, FR-112 | TC-495 | Not run |
| EC-251 | Staff forgot the staff password: e-mailed code plus app code or staff backup code; otherwise platform owner reset (CR-020 revision 3d) | FR-151 | TC-496 | Pass (C3, local) |
| EC-252 | An invited person creates a personal account later: no trial (CR-021) | FR-146, FR-152 | TC-499 | Pass (C3, local) |
| EC-253 | The switch is turned off and on while accounts wait and trials run (CR-021) | FR-146 | TC-500 | Pass (C3, local) |
| EC-254 | The daily limit of automatic starts is reached (CR-021) | FR-130 | TC-499 | Pass (C3, local) |
| EC-255 | No default trial plan, or the automatic start fails (CR-021) | FR-146 | TC-498 | Pass (C3, local) |
| EC-256 | Create a team without paying, or a second team (CR-021) | FR-152 | TC-501 | Not run |
| EC-257 | No free place (CR-021) | FR-153 | TC-502 | Pass (local) |
| EC-258 | A place changes hands in the same month (CR-021) | FR-153 | TC-503 | Pass (local) |
| EC-259 | One member reaches a limit (CR-021) | FR-153 | TC-503 | Pass (local) |
| EC-260 | Smaller member plan or lower limit than already used (CR-021) | FR-153 | TC-503 | Pass (local) |
| EC-261 | A member with an own add-on leaves (Wave D) (CR-021) | FR-154 | TC-505 | Not run |
| EC-262 | Payment confirmed twice, late or when the person already owns a team (CR-021) | FR-154, FR-152 | TC-501, TC-505 | Not run |
| EC-263 | Ownership offered to an admin who already owns a team (CR-021) | FR-124, FR-152 | TC-501 | Pass (local) |
| EC-264 | Dashboard of a sub-admin with few permissions (CR-022) | FR-155 | TC-507 | Pass (portal part A, local) |
| EC-265 | One dashboard number cannot be read (CR-022) | FR-155 | TC-506 | Pass (portal part A, local) |
| EC-266 | Restricted or deleted agent among the most used (CR-022) | FR-155 | TC-507 | Pass (portal part A, local) |
| EC-267 | Agent test without a working platform connection (CR-022) | FR-157, FR-158 | TC-512 | Pass (portal part B2, local) |
| EC-268 | A customer's connection fails while the platform's key works (CR-022) | FR-157 | TC-510 | Pass (portal part A, local) |
| EC-269 | Daily number of test messages reached (CR-022) | FR-158 | TC-512 | Pass (portal part B2, local) |
| EC-270 | Draft changed or published during a test (CR-022) | FR-158 | TC-512 | Pass (portal part B2, local) |
| EC-271 | Sub-admin asks for the platform's connections or workspace (CR-022) | FR-157, FR-159 | TC-509, TC-513 | TC-509: Pass (portal part A, local); TC-513: Not run |
| EC-272 | The last platform connection is removed (CR-022) | FR-157 | TC-509 | Pass (portal part A, local) |
| EC-273 | Number of a plan higher than its list (CR-023) | FR-160 | TC-514 | Pass (portal part B1, local) |
| EC-274 | Agent taken out of a list while used (CR-023) | FR-160, FR-161 | TC-517 | Pass (portal part B1, local) |
| EC-275 | Account moves to a plan with fewer or other agents (CR-023) | FR-161 | TC-517 | Pass (portal part B1, local) |
| EC-276 | Two admins take the last place at the same moment (CR-023) | FR-161 | TC-515 | Pass (portal part B1, local) |
| EC-277 | Offered plan with an empty list (CR-023) | FR-160 | TC-514 | Pass (portal part B1, local) |
| EC-278 | Direct request for an agent outside the plan (CR-023) | FR-161 | TC-516 | Pass (portal part B1, local) |
| EC-279 | Agent of plan lists disabled or deleted (CR-023) | FR-160 | TC-514 | Pass (portal part B1, local) |
| EC-280 | Training file cannot be read (CR-023) | FR-162 | TC-518 | Pass (portal part B2, local) |
| EC-281 | Draft used while a training file is being read (CR-023) | FR-162 | TC-518 | Pass (portal part B2, local) |
| EC-282 | User asks for the training files (CR-023) | FR-163 | TC-519 | Pass (portal part B2, local) |
| EC-283 | Training file withdrawn at once (CR-023) | FR-162, FR-163 | TC-520 | Pass (portal part B2, local) |
| EC-284 | Staff swap a customer's agent (CR-023) | FR-164 | TC-521 | Pass (portal part B1, local) |
| EC-285 | Coordinator wanted when all places are taken (CR-024) | FR-165 | TC-522 | Pass (local) |
| EC-286 | Telegram without a mention and without a Coordinator (CR-024) | FR-165 | TC-523 | Pass (local) |
| EC-287 | Direct request for notes, tasks, reminders without a Coordinator (CR-024) | FR-165 | TC-523 | Pass (local) |
| EC-288 | Coordinator lost while reminders wait (CR-024) | FR-165 | TC-524 | Pass (local) |
| EC-289 | Existing account above the number (CR-024) | FR-165 | TC-522 | Pass (local) |
| EC-290 | IT administrator must approve (CR-025) | FR-166 | TC-525 | Not run |
| EC-291 | Cancelled or partly allowed (CR-025) | FR-166 | TC-525 | Not run |
| EC-292 | Access ended at the provider (CR-025) | FR-166 | TC-525 | Not run |
| EC-293 | Picked file cannot be used (CR-025) | FR-167 | TC-527 | Not run |
| EC-294 | Name taken or storage full (CR-025) | FR-167 | TC-527 | Not run |
| EC-295 | Original deleted before "Get newest version" (CR-025) | FR-167 | TC-527 | Not run |
| EC-296 | Hidden instructions in connected content (CR-025) | FR-170, FR-171 | TC-532 | Pass (local, test double) |
| EC-297 | Confirm pressed twice (CR-025) | FR-169, FR-171 | TC-529, TC-531 | Pass (local, test double) |
| EC-298 | No clear answer after Confirm (CR-025) | FR-169, FR-171 | TC-531 | Pass (local, test double) |
| EC-299 | Event changed elsewhere (CR-025) | FR-169 | TC-529 | Not run |
| EC-300 | Card no longer valid (CR-025) | FR-169, FR-171 | TC-529, TC-531 | Pass (local, test double) |
| EC-301 | Person leaves or deletes the account (CR-025) | FR-166 | TC-526 | Not run |
| EC-302 | Plan without mail (CR-025) | FR-172 | TC-533 | Not run |
| EC-303 | All-day and repeated events, time zones (CR-025) | FR-168, FR-169 | TC-528, TC-529 | Not run |
| EC-304 | New recipient (CR-025) | FR-171 | TC-531, TC-532 | Pass (local, test double) |
| EC-305 | Provider not reachable (CR-025) | FR-168, FR-170 | TC-528, TC-530 | Pass (local, test double) |
| EC-306 | Switched off for the team (CR-025) | FR-172 | TC-534 | Not run |
| EC-307 | Parts above the team's total (CR-026) | FR-173 | TC-535 | Pass (C3, local) |
| EC-308 | Equal parts get smaller than the use (CR-026) | FR-173 | TC-535 | Pass (C3, local) |
| EC-309 | Used parts are moved in the same month (CR-026) | FR-173 | TC-536 | Passed (C3, C8, local) |
| EC-310 | Smaller plan than the parts set by hand (CR-026) | FR-173 | TC-536 | Passed (C3, C8, local) |
| EC-311 | Everything given, and a new person joins (CR-026) | FR-173 | TC-535 | Pass (C3, local) |
| EC-312 | Knowledge of a removed agent (CR-026) | FR-174 | TC-539 | Pass (C3, local) |
| EC-313 | Shared for an agent the other member cannot use (CR-026) | FR-174 | TC-538 | Pass (C3, local) |
| EC-314 | Sharing is stopped (CR-026) | FR-174 | TC-538 | Pass (C3, local) |
| EC-315 | The plan's price changes while a customer has it (CR-027) | FR-176 | TC-541 | Pass (C3, local) |
| EC-316 | No price for the period (CR-027) | FR-176 | TC-541 | Pass (C3, local) |
| EC-317 | Two discounts at the same time (CR-027) | FR-177 | TC-542 | Pass (C3, local) |
| EC-318 | A discount ends while the price is shown (CR-027) | FR-177 | TC-542 | Pass (C3, local) |
| EC-319 | A discount of 100% (CR-027) | FR-177 | TC-542 | Pass (C3, local) |
| EC-320 | No working AI connection in the workspace (CR-028) | FR-178 | TC-544 | Pass (C3, local) |
| EC-321 | Platform owner with a customer login of the same address (CR-028) | FR-178 | TC-545 | Pass (C3, local) |
| EC-322 | Another platform owner (CR-028) | FR-178 | TC-545 | Pass (C3, local) |
| EC-323 | The staff session ends during an answer (CR-028) | FR-178 | TC-544 | Pass (C3, local) |
| EC-324 | Less movement, or no scripts, on the landing page (CR-029) | FR-179 | TC-548 | Pass (local) |
| EC-325 | Signed-in person or ended session at the bare address (CR-029) | FR-179 | TC-547, TC-552 | Pass (local) |
| EC-326 | Sign-up closed or no contact address (CR-029) | FR-179 | TC-547 | Pass (local) |
| EC-327 | Plans created at the same moment, more than 999 plans (CR-030) | FR-180 | TC-550 | Pass (C3, local) |
| EC-328 | The chosen skill is gone (CR-032) | FR-181 | TC-553 | Pass (local) |
| EC-329 | A second agent, or the agent of the skill removed (CR-032) | FR-181 | TC-553 | Pass (local) |
| EC-330 | Somebody asks for the method of a skill (CR-032) | FR-181 | TC-554 | Pass (local) |
| EC-331 | Secrets and especially private facts (CR-032) | FR-182 | TC-556 | Pass (local) |
| EC-332 | A new fact contradicts a memory (CR-032) | FR-182 | TC-555 | Pass (local) |
| EC-333 | The same fact again (CR-032) | FR-182 | TC-555 | Pass (local) |
| EC-334 | A file says "remember that" (CR-032) | FR-182 | TC-556 | Pass (local) |
| EC-335 | The light model does not answer (CR-032) | FR-182 | TC-555 | Pass (local) |
| EC-336 | Member leaves, agent gone (CR-032) | FR-182 | TC-556 | Pass (local) |
| EC-337 | No AI connection or no tests left for the check (CR-032) | FR-183 | TC-558 | Pass (local) |
| EC-338 | No plan or no database on the price page (CR-033) | FR-184 | TC-559 | Not run |
| EC-339 | A plan without a price or with one price (CR-033) | FR-184 | TC-559 | Not run |
| EC-340 | A discount ends while the page is open (CR-033) | FR-184 | TC-559 | Not run |
| EC-341 | Less motion, screen readers and search engines in the demo (CR-033) | FR-185 | TC-561 | Not run |
| EC-342 | A sub-admin tries a free or lifetime plan (CR-033) | FR-186 | TC-562 | Not run |
| EC-343 | A free period ends (CR-033) | FR-186 | TC-562 | Not run |
| EC-344 | An open older copy of the app gets a new theme (CR-034) | FR-187 | TC-563 | Not run |
| EC-345 | No opening circle, or cookies blocked (CR-034) | FR-187, FR-188 | TC-565 | Not run |
| EC-346 | A former address of a page that is a tab now (CR-034) | FR-189 | TC-566 | Not run |
| EC-347 | Home of a new customer (CR-034) | FR-191 | TC-568 | Not run |
| EC-348 | Files from Google Drive when Google is disconnected (CR-035) | FR-166, FR-167 | TC-569 | Not run |
| EC-349 | Google's daily quota is used up (CR-035) | FR-168 | TC-528 | Not run |
| EC-350 | Calendar and web in one question (CR-035) | FR-168, FR-170 | TC-571 | Not run |
| EC-351 | The provider changes its operations (CR-035) | FR-166 | TC-570 | Not run |
| EC-352 | The administrator blocks the app (CR-036) | FR-192 | TC-575 | Not run |
| EC-353 | Another company, two accounts (CR-036) | FR-192 | TC-572 | Not run |
| EC-354 | Not linked, very often, in a group (CR-036) | FR-192 | TC-572, TC-574 | Not run |
| EC-355 | Twice, late, another order (CR-036) | FR-192 | TC-574 | Not run |
| EC-356 | Meta changes its rule (CR-036) | FR-044 | — (nothing is built) | Not run |
| EC-357 | Shared without sound (CR-037) | FR-193 | TC-576 | Pass (local, test double) |
| EC-358 | Sharing ends during the recording (CR-037) | FR-193 | TC-576 | Pass (local, test double) |
| EC-359 | Browser cannot do it (CR-037) | FR-193 | TC-577 | Pass (local, test double) |
| EC-360 | Storage full or video part lost (CR-037) | FR-194 | TC-578 | Pass (local, test double) |
| EC-361 | Microphone refused (CR-037) | FR-193 | TC-576 | Pass (local, test double) |
| EC-362 | Recording deleted or a part missing (CR-037) | FR-195 | TC-580 | Pass (local, test double) |
| EC-363 | Jump from below 80 % to full (CR-037) | FR-196 | TC-581 | Pass (local, test double) |
| EC-364 | Which meeting, none, or not ready (CR-037) | FR-197 | TC-583 | Pass (local, test double) |
| EC-365 | No longer in the Trash (CR-038) | FR-198 | TC-584 | Not run |
| EC-366 | Cancelled, or the storage does not answer (CR-038) | FR-198 | TC-584 | Not run |
| EC-367 | No name can be read (CR-039) | FR-199 | TC-585 | Not run |
| EC-368 | Seen many times, or as "You" (CR-039) | FR-199 | TC-585 | Not run |
| EC-369 | Never visible (CR-039) | FR-199 | TC-585 | Not run |
| EC-370 | Restored or deleted in another window (CR-040) | FR-200 | TC-586 | Not run |
| EC-371 | Storage fails, or the page is closed (CR-040) | FR-200 | TC-586 | Not run |
| EC-372 | Older meeting, or no times from the speech service (CR-041) | FR-201 | TC-587 | Not run |
| EC-373 | New customer, or no activity (CR-042) | FR-202 | TC-588 | Pass (local) |
| EC-374 | One part of Home cannot be read (CR-042) | FR-202 | TC-588 | Pass (local) |
| EC-375 | Changed in another window (CR-042) | FR-203 | TC-589 | Pass (local) |
| EC-376 | Former agent (CR-042) | FR-204 | TC-590 | Pass (local) |
| EC-377 | Page that does not exist (CR-042) | FR-204 | TC-590 | Pass (local) |
| EC-378 | Order changes while turning pages (CR-042) | FR-204 | TC-590 | Pass (local) |
| EC-379 | No clear time, or a past time (CR-043) | FR-205 | TC-591 | Pass (local) |
| EC-380 | Very many entries in a month (CR-043) | FR-205 | TC-591 | Pass (local) |
| EC-381 | The calendar does not answer (CR-043) | FR-206 | TC-592 | Pass (local) |
| EC-382 | Event deleted at the provider, or disconnected (CR-043) | FR-206 | TC-592 | Pass (local) |
| EC-383 | A text that gives orders (CR-043) | FR-207 | TC-593 | Pass (local) |
| EC-384 | Confirmed twice, or changed meanwhile (CR-043) | FR-207 | TC-593 | Pass (local) |
| EC-385 | Long note (CR-043) | FR-208 | TC-594 | Pass (local) |
| EC-386 | Old links (CR-043) | FR-205 | TC-591 | Pass (local) |
| EC-387 | Changed in both places (CR-043) | FR-206 | TC-592 | Pass (local) |
| EC-388 | Event in the past, all day or repeated (CR-043) | FR-206 | TC-592 | Pass (local) |
| EC-389 | Card confirmed in another place (CR-043) | FR-207 | TC-593 | Pass (local) |
| EC-390 | Newest report deleted for good (CR-044) | FR-211 | TC-597 | Pass (local) |
| EC-391 | Link to a deleted report (CR-044) | FR-209, FR-211 | TC-595, TC-597 | Pass (local) |
| EC-392 | A ticked report is already gone (CR-044) | FR-210, FR-211 | TC-596, TC-597 | Pass (local) |
| EC-393 | Mixed languages in the PDF (CR-044) | FR-210 | TC-596 | Pass (local) |
| EC-394 | More than 100 entries (CR-045, DEF-062) | FR-212, FR-214 | TC-600 | Pass (local) |
| EC-395 | Too many rows or a missing page in the address (CR-045) | FR-214 | TC-600 | Pass (local) |
| EC-396 | Item changed in another window (CR-045) | FR-213 | TC-599 | Pass (local) |
| EC-397 | Report of a day without chats (CR-046) | FR-215 | TC-601 | Not run |
| EC-398 | Long or older report (CR-046) | FR-215 | TC-601 | Not run |
| EC-399 | Mail program without pictures or colour mixes (CR-046) | FR-216 | TC-602 | Not run |
| EC-400 | Empty, reversed or too long time (CR-046) | FR-217 | TC-603 | Not run |
| EC-401 | Report deleted during the export (CR-046) | FR-217 | TC-603 | Not run |
| EC-402 | Old address of a Trash tab (CR-046) | FR-218 | TC-604 | Not run |

## 3. Phase 03 coverage check

| Check | Result |
|---|---|
| Every v1 FR has ≥ 1 US | 66 / 66 |
| Every US has ≥ 1 FR | 60 / 60 |
| Every v1 US has ≥ 1 TC | 55 / 55 |
| Every v1 RULE has ≥ 1 v1 TC | 70 / 70 |
| Every v1 EC has ≥ 1 v1 TC | 60 / 60 |
| No v1 story or v1 test points to a v2 item | OK |
| v2 items | 17 FRs (FR-044, FR-046, FR-080..FR-094), 3 RULEs (RULE-039, RULE-040, RULE-041), 3 ECs (EC-010, EC-011, EC-012), 5 stories (US-042, US-044, US-090, US-091, US-092), 8 deferred TCs. Re-checked in the v2 analysis |
| CR-019 (Wave C) | 26 FRs (FR-119..FR-144), 13 NFRs, 22 stories (US-103..US-124), 31 RULEs, 62 ECs: every FR and US has a TC, every RULE and EC has a TC (§19). Superseded v2 items: FR-080, FR-081, FR-086, FR-087, FR-091, FR-092, FR-094, US-091, US-092 |

## 4. Phase 04: API endpoints → stories and requirements

Source: [openapi.yaml](04-design/openapi.yaml) (`x-id`, `x-stories`, `x-requirements`) and [api-documentation.md](04-design/api-documentation.md).

| API | Endpoint | Stories (US) | Requirements (FR) |
|---|---|---|---|
| API-001 | GET `/health` | US-031 | FR-031 |
| API-002 | POST `/auth/sign-in` (CR-017: always a challenge, e-mailed code) | US-001 | FR-063, FR-067 |
| API-003 | POST `/auth/mfa/verify` (CR-017: e-mailed or app code) | US-001, US-098 | FR-063, FR-067, FR-114 |
| API-004 | POST `/auth/mfa/enroll` (deprecated by CR-017; removed in slice B2) | US-001 | FR-063 |
| API-005 | POST `/auth/mfa/enroll/confirm` (deprecated by CR-017; removed in slice B2) | US-001 | FR-063, FR-067 |
| API-006 | POST `/auth/sign-out` | US-001 | FR-063 |
| API-007 | POST `/auth/reauthenticate` (CR-017: code always required) | US-056, US-002, US-098 | FR-065, FR-054, FR-114 |
| API-008 | GET `/me` | US-001, US-065 | FR-063, FR-102 |
| API-009 | GET `/settings` | US-026, US-050, US-051, US-052, US-024, US-006, US-043 | FR-027, FR-057, FR-058, FR-059, FR-022, FR-056, FR-045 |
| API-010 | PATCH `/settings` | US-026, US-050, US-051, US-052, US-024, US-006, US-043, US-010, US-030 | FR-027, FR-057, FR-058, FR-059, FR-022, FR-056, FR-045, FR-004, FR-030 |
| API-011 | GET `/settings/notification-preferences` | US-039 | FR-040 |
| API-012 | PUT `/settings/notification-preferences` | US-039 | FR-040 |
| API-013 | GET `/settings/processors` | US-005 | FR-016, FR-066 |
| API-014 | GET `/ai/connections` | US-002, US-003, US-004 | FR-053, FR-054, FR-055 |
| API-015 | POST `/ai/connections` | US-002, US-004 | FR-053, FR-054, FR-016 |
| API-016 | POST `/ai/connections/openrouter/start` | US-003 | FR-053 |
| API-017 | GET `/ai/connections/openrouter/callback` | US-003 | FR-053, FR-054 |
| API-018 | PATCH `/ai/connections/{connectionId}` | US-004 | FR-055 |
| API-019 | DELETE `/ai/connections/{connectionId}` | US-002 | FR-054 |
| API-020 | POST `/ai/connections/{connectionId}/test` | US-004 | FR-055 |
| API-021 | GET `/ai/models` | US-010 | FR-004 |
| API-022 | POST `/privacy/data-transfer-acknowledgements` | US-005 | FR-016, FR-066 |
| API-023 | GET `/privacy/data-transfer-acknowledgements` | US-005 | FR-016 |
| API-024 | GET `/usage/summary` (CR-012 filters built in PR 3) | US-049, US-006, US-070 | FR-052, FR-056, FR-105, FR-106 |
| API-025 | PUT `/usage/model-prices` | US-006 | FR-056 |
| API-026 | GET `/agents` | US-007, US-009, US-014, US-066 | FR-001, FR-003, FR-009, FR-103 |
| API-027 | POST `/agents` | US-008 | FR-002 |
| API-028 | GET `/agents/{agentId}` | US-009 | FR-003 |
| API-029 | PATCH `/agents/{agentId}` | US-009, US-010 | FR-003, FR-004 |
| API-030 | DELETE `/agents/{agentId}` | US-009, US-067 | FR-003, FR-104 |
| API-031 | GET `/agents/{agentId}/instruction-versions` | US-047 | FR-050 |
| API-032 | POST `/agents/{agentId}/instruction-versions` | US-047 | FR-050 |
| API-033 | POST `/agents/{agentId}/instruction-versions/{versionId}/restore` | US-047 | FR-050 |
| API-034 | GET `/threads` | US-011, US-012, US-069 | FR-005, FR-006, FR-108 |
| API-035 | POST `/threads` | US-011 | FR-005 |
| API-036 | GET `/threads/{threadId}` | US-011 | FR-005 |
| API-037 | PATCH `/threads/{threadId}` | US-011, US-024, US-069 | FR-005, FR-022, FR-108 |
| API-038 | DELETE `/threads/{threadId}` | US-012, US-061, US-067 | FR-006, FR-098, FR-104 |
| API-039 | POST `/threads/{threadId}/restore` | US-012, US-061, US-067 | FR-006, FR-098, FR-104 |
| API-040 | GET `/threads/{threadId}/messages` | US-013, US-023, US-053 | FR-008, FR-021, FR-060 |
| API-041 | POST `/threads/{threadId}/messages` | US-013, US-014, US-015, US-016, US-017, US-019, US-020, US-023, US-051, US-053, US-054, US-028, US-021 | FR-007, FR-008, FR-009, FR-010, FR-011, FR-012, FR-015, FR-017, FR-018, FR-019, FR-021, FR-058, FR-060, FR-061, FR-062, FR-068, FR-098, FR-099 |
| API-042 | POST `/threads/{threadId}/turns/{turnId}/stop` | US-013, US-017 | FR-008, FR-012 |
| API-043 | POST `/messages/{messageId}/retry` | US-004 | FR-055 |
| API-044 | POST `/realtime/token` | US-013 | FR-008 |
| API-045 | PUT `/messages/{messageId}/rating` | US-048 | FR-051 |
| API-046 | POST `/documents/upload-url` | US-019, US-046, US-058, US-060, US-061 | FR-014, FR-016, FR-049, FR-095, FR-097, FR-098 |
| API-047 | POST `/documents/{documentId}/complete` | US-019, US-046 | FR-014, FR-049 |
| API-048 | GET `/documents/{documentId}` | US-019 | FR-014, FR-015 |
| API-049 | GET `/documents` | US-019, US-046, US-058 | FR-014, FR-049, FR-095 |
| API-050 | DELETE `/documents/{documentId}` | US-019, US-058, US-061, US-067 | FR-014, FR-095, FR-098, FR-104 |
| API-051 | GET `/kb/items` | US-022 | FR-020, FR-024 |
| API-052 | POST `/kb/items` | US-022, US-025 | FR-020, FR-023 |
| API-053 | GET `/kb/items/{kbItemId}` | US-022 | FR-020 |
| API-054 | PATCH `/kb/items/{kbItemId}` | US-022, US-059 | FR-020, FR-024, FR-096 |
| API-055 | DELETE `/kb/items/{kbItemId}` | US-022, US-067 | FR-020, FR-104 |
| API-056 | POST `/kb/items/from-document` | US-046, US-019, US-058 | FR-049, FR-015, FR-095 |
| API-057 | GET `/kb/proposals` | US-027, US-048, US-058, US-062 | FR-026, FR-051, FR-095, FR-099 |
| API-058 | POST `/kb/proposals/{proposalId}/decision` | US-027, US-048, US-025, US-062 | FR-026, FR-051, FR-023, FR-099 |
| API-059 | POST `/kb/proposals/bulk-decision` | US-027 | FR-026 |
| API-060 | GET `/daily-reports` | US-026 | FR-025 |
| API-061 | GET `/daily-reports/{reportId}` | US-026, US-027 | FR-025, FR-026 |
| API-062 | POST `/daily-reports/send-now` | US-026 | FR-025 |
| API-063 | GET `/scheduled-tasks` | US-028 | FR-028 |
| API-064 | POST `/scheduled-tasks` | US-028, US-030 | FR-028, FR-030 |
| API-065 | PATCH `/scheduled-tasks/{taskId}` | US-028 | FR-028 |
| API-066 | DELETE `/scheduled-tasks/{taskId}` | US-028, US-067 | FR-028, FR-104 |
| API-067 | GET `/scheduled-tasks/{taskId}/runs` | US-029, US-031 | FR-029, FR-031 |
| API-068 | GET `/reminders` | US-033 | FR-033 |
| API-069 | POST `/reminders/parse` | US-033 | FR-033 |
| API-070 | POST `/reminders` | US-033 | FR-033 |
| API-071 | PATCH `/reminders/{reminderId}` | US-033 | FR-033 |
| API-072 | POST `/reminders/{reminderId}/actions` | US-033 | FR-033 |
| API-073 | DELETE `/reminders/{reminderId}` | US-033 | FR-033 |
| API-074 | GET `/tasks` | US-034 | FR-034 |
| API-075 | POST `/tasks` | US-034 | FR-034 |
| API-076 | PATCH `/tasks/{taskId}` | US-034 | FR-034 |
| API-077 | DELETE `/tasks/{taskId}` | US-034, US-067 | FR-034, FR-104 |
| API-078 | GET `/agenda/today` | US-034, US-052 | FR-034, FR-059 |
| API-079 | GET `/notes` | US-032 | FR-032 |
| API-080 | POST `/notes` | US-032 | FR-032 |
| API-081 | PATCH `/notes/{noteId}` | US-032 | FR-032 |
| API-082 | DELETE `/notes/{noteId}` | US-032, US-067 | FR-032, FR-104 |
| API-083 | POST `/meetings` | US-035, US-038 | FR-035, FR-039 |
| API-084 | POST `/meetings/{meetingId}/chunks/upload-url` | US-035 | FR-035 |
| API-085 | POST `/meetings/{meetingId}/chunks/{seq}/complete` | US-035, US-036 | FR-035, FR-036 |
| API-086 | POST `/meetings/{meetingId}/finish` | US-035, US-036, US-037, US-038 | FR-035, FR-036, FR-037, FR-039 |
| API-087 | GET `/meetings` | US-035, US-036 | FR-035, FR-036 |
| API-088 | GET `/meetings/{meetingId}` | US-036, US-037 | FR-036, FR-037 |
| API-089 | PUT `/meetings/{meetingId}/mom` | US-037 | FR-037 |
| API-090 | POST `/meetings/{meetingId}/mom/tasks` | US-037 | FR-037, FR-034 |
| API-091 | PATCH `/meetings/{meetingId}` | US-035 | FR-038 |
| API-092 | DELETE `/meetings/{meetingId}` | US-035, US-067 | FR-038, FR-104 |
| API-272 | GET `/meetings/{meetingId}/recording` (CR-037) | US-174, US-175 | FR-194, FR-195 |
| API-273 | POST `/meetings/{meetingId}/mom/retry` (CR-037) | US-176 | FR-197 |
| API-274 | DELETE `/trash/{itemType}/{itemId}` (CR-038) | US-177 | FR-198 |
| API-275 | POST `/meetings/{meetingId}/people` (CR-039) | US-178 | FR-199 |
| API-276 | POST `/trash/delete` (CR-040) | US-179 | FR-200 |
| API-093 | POST `/speech/transcriptions` | US-018, US-032 | FR-013, FR-032 |
| API-094 | GET `/notifications` | US-039, US-045, US-040 | FR-041, FR-047, FR-042 |
| API-095 | POST `/notifications/{notificationId}/read` | US-039 | FR-041 |
| API-096 | POST `/notifications/read-all` | US-039 | FR-041 |
| API-097 | GET `/channels` | US-041 | FR-043 |
| API-098 | POST `/channels/telegram/link-codes` | US-041 | FR-043 |
| API-099 | DELETE `/channels/{linkId}` | US-041 | FR-043 |
| API-100 | POST `/channels/telegram/webhook` | US-041, US-043, US-027, US-032, US-033, US-034, US-045 | FR-043, FR-045, FR-047, FR-048, FR-026, FR-032, FR-033, FR-034 |
| API-101 | POST `/webhooks/email` | US-040 | FR-042 |
| API-102 | POST `/privacy/exports` | US-055 | FR-064 |
| API-103 | GET `/privacy/exports/{exportId}` | US-055 | FR-064 |
| API-104 | POST `/privacy/delete-everything` | US-056 | FR-065 |
| API-105 | GET `/activity-log` (CR-012 filters built in PR 3) | US-057, US-071 | FR-067, FR-105 |
| API-106 | GET `/trash` | US-012, US-068 | FR-006, FR-107 |
| API-107 | POST `/trash/{itemType}/{itemId}/restore` | US-012, US-022, US-060, US-061, US-067 | FR-006, FR-020, FR-097, FR-098, FR-104 |
| API-108 | POST `/internal/jobs/tick` | US-026, US-029, US-031, US-033 | FR-025, FR-029, FR-031, FR-033 |
| API-109 | POST `/internal/jobs/{jobId}/run` | US-026, US-029, US-031, US-033, US-045, US-021 | FR-025, FR-029, FR-031, FR-033, FR-047, FR-018, FR-019 |
| API-110 | GET `/documents/{documentId}/access` (CR-009) | US-059 | FR-096 |
| API-111 | PUT `/documents/{documentId}/access` (CR-009) | US-059 | FR-096, FR-020 |
| API-112 | POST `/kb/proposals/{proposalId}/answer` (CR-009) | US-062 | FR-099, FR-023 |
| API-113 | PATCH `/me` (CR-012, built in PR 1) | US-065 | FR-102 |
| API-114 | PUT `/agents/{agentId}/colour` (CR-012, built in PR 1) | US-066 | FR-103 |
| API-115 | POST `/trash/restore` (CR-012, built in PR 2) | US-068 | FR-107, FR-006 |
| API-116 | POST `/privacy/exports/{exportId}/cancel` (CR-016, proposed) | US-094 | FR-110 |
| API-117 | POST `/auth/mfa/disable` (CR-016, reworked by CR-017: switch off, no body, no password or code; ~~rev 3b: refused for staff logins~~ rev 3d: customer logins only, no staff rule) | US-096, US-130, US-135 | FR-112, FR-148, FR-151 |
| API-118 | POST `/auth/mfa/enable` (CR-016, reworked by CR-017: switch on, no body, new QR code) | US-096 | FR-112 |
| API-119 | POST `/auth/mfa/enable/confirm` (CR-016, reworked by CR-017: first app code, no recovery codes) | US-096 | FR-112 |
| API-120 | POST `/auth/mfa/email-code` (CR-017) | US-098 | FR-114 |
| API-121 | POST `/auth/email-code` (CR-017: `reauthenticate`, `change_password`) | US-098, US-099, US-056 | FR-114, FR-115, FR-065 |
| API-122 | POST `/auth/password` (CR-017: change password step 1, checks) | US-099, US-001 | FR-115, FR-067 |
| API-123 | POST `/webhooks/auth-email` (CR-017; Supabase Send Email Hook, C-15) | US-001, US-099 | FR-063, FR-115 |
| API-124 | POST `/auth/password/confirm` (CR-017: change password step 2, code) | US-099 | FR-115, FR-067 |
| API-125 | POST `/auth/password-reset` (CR-017: forgot password, identical answer) | US-100 | FR-116 |
| API-126 | POST `/auth/password-reset/verify` (CR-017: reset code) | US-100 | FR-116 |
| API-127 | POST `/auth/password-reset/app-code` (CR-017: app code when the app is on) | US-100 | FR-116 |
| API-128 | POST `/auth/password-reset/complete` (CR-017: new password, every session ends) | US-100 | FR-116, FR-067 |
| API-129 | POST `/auth/password/save-status` (CR-018: result of a pending password save) | US-102 | FR-118 |
| API-130 | POST `/auth/sign-up` (CR-020: Start a free sign-up with e-mail and password) | US-103, US-124 | FR-119, FR-138, FR-144 |
| API-131 | POST `/auth/sign-up/verify` (CR-020: Confirm the e-mailed sign-up code; create the login and the read-only account) | US-103, US-114 | FR-119, FR-130 |
| API-132 | GET `/auth/oauth/{provider}/start` (CR-020, **deferred by revision 3, not in Wave C**: Start Google or Microsoft sign-in, sign-up or linking) | US-104 | FR-120 |
| API-133 | GET `/auth/oauth/{provider}/callback` (CR-020, **deferred by revision 3, not in Wave C**: Google or Microsoft callback: sign in with no extra code, or continue sign-up, or ask to confirm a link) | US-104, US-103 | FR-120, FR-119 |
| API-134 | POST `/auth/sign-up/complete` (CR-020, **deferred by revision 3, not in Wave C**: Finish a Google or Microsoft sign-up: account type, name, region, language, terms) | US-103, US-104, US-124 | FR-119, FR-120, FR-138, FR-144 |
| API-135 | GET `/me/accounts` (CR-020: The account menu: my accounts, my role in each, the last used one and pending invitations) | US-105 | FR-121 |
| API-136 | POST `/me/accounts` (CR-020: Create my individual account (if I have none) or a new organization) | US-103, US-106 | FR-119, FR-122, FR-138 |
| API-137 | POST `/me/active-account` (CR-020: Switch the active account (same region: no reload of the sign-in; other region: one-time hand-off)) | US-105 | FR-121 |
| API-138 | POST `/auth/handoff` (CR-020, **deferred by revision 3, not in Wave C**: Regional host: redeem a one-time hand-off code and open the regional session) | US-105, US-103 | FR-121 |
| API-139 | GET `/invitations/{token}` (CR-020: Invitation page: organization name, role, masked e-mail, validity) | US-107 | FR-123 |
| API-140 | POST `/invitations/{token}/accept` (CR-020: Accept an invitation with the invited e-mail address) | US-107 | FR-123 |
| API-141 | GET `/me/sign-in-methods` (CR-020, **deferred by revision 3, not in Wave C**: Settings → Security: my sign-in methods (password, Google, Microsoft) and pending links) | US-104 | FR-120 |
| API-142 | POST `/me/sign-in-methods/{method}/confirm` (CR-020, **deferred by revision 3, not in Wave C**: Confirm linking Google or Microsoft to my login) | US-104 | FR-120 |
| API-143 | DELETE `/me/sign-in-methods/{method}` (CR-020, **deferred by revision 3, not in Wave C**: Remove a sign-in method (at least one stays)) | US-104 | FR-120 |
| API-144 | POST `/me/delete-login` (CR-020: Delete my login with 30 days to restore) | US-115 | FR-131 |
| API-145 | POST `/me/restore-login` (CR-020: Restore my login and my individual account within 30 days) | US-115 | FR-131 |
| API-146 | GET `/account` (CR-020: The active account: name, type, region, state, my role, limits and usage of the limits) | US-105, US-106, US-114 | FR-121, FR-122, FR-138, FR-139, FR-130 |
| API-147 | PATCH `/account` (CR-020: Rename the organization (owner or admin)) | US-106 | FR-122 |
| API-148 | GET `/account/members` (CR-020: Organization members (owner and admins)) | US-108 | FR-122, FR-124 |
| API-149 | PATCH `/account/members/{userId}` (CR-020: Change a member's role between member and admin) | US-108 | FR-124 |
| API-150 | DELETE `/account/members/{userId}` (CR-020: Remove a member or admin (not the owner)) | US-108 | FR-124 |
| API-151 | POST `/account/leave` (CR-020: Leave the organization (anyone except the owner)) | US-108 | FR-124 |
| API-152 | GET `/account/invitations` (CR-020: Pending invitations (owner and admins)) | US-107 | FR-123 |
| API-153 | POST `/account/invitations` (CR-020: Invite a person by e-mail with a role (link valid 3 days)) | US-107 | FR-123, FR-139 |
| API-154 | POST `/account/invitations/{invitationId}/resend` (CR-020: Send an invitation again (the old link stops working)) | US-107 | FR-123 |
| API-155 | DELETE `/account/invitations/{invitationId}` (CR-020: Cancel an invitation) | US-107 | FR-123 |
| API-156 | POST `/account/ownership-transfer` (CR-020: Offer ownership to an admin (owner; password and code)) | US-108 | FR-124 |
| API-157 | POST `/account/ownership-transfer/accept` (CR-020: Accept an ownership offer (the invited admin)) | US-108 | FR-124 |
| API-158 | DELETE `/account/ownership-transfer` (CR-020: Cancel or decline an ownership offer) | US-108 | FR-124 |
| API-159 | POST `/account/upgrade` (CR-020: Upgrade my individual account to an organization (cannot be undone)) | US-109 | FR-125 |
| API-160 | PUT `/account/ai-policy` (CR-020: Allow or stop members' own AI keys (owner and admins)) | US-110 | FR-126 |
| API-161 | GET `/account/agents/{agentId}/availability` (CR-020: Who may use this agent in the organization) | US-112 | FR-128 |
| API-162 | PUT `/account/agents/{agentId}/availability` (CR-020: Make an agent available to all members or chosen members) | US-112 | FR-128 |
| API-163 | PUT `/kb/items/{itemId}/sharing` (CR-020: Set a knowledge item's sharing scope) | US-120 | FR-140 |
| API-164 | PUT `/documents/{documentId}/sharing` (CR-020: Set a knowledge file's sharing scope (its items follow)) | US-120 | FR-140 |
| API-165 | POST `/account/delete` (CR-020: Delete the account with 30 days to restore (owner; password, code and phrase)) | US-115 | FR-131 |
| API-166 | POST `/account/restore` (CR-020: Restore a deleted account within 30 days (owner)) | US-115 | FR-131 |
| API-167 | GET `/admin/accounts` (CR-020: Admin portal: list and search accounts (metadata only)) | US-116 | FR-132 |
| API-168 | POST `/admin/region-handoff` (CR-020, **deferred by revision 3, not in Wave C**: Admin portal: open an account's staff pages in its region) | US-116, US-122 | FR-132, FR-142 |
| API-169 | GET `/staff/accounts/{accountId}` (CR-020: Regional staff page: account details and usage numbers (no content)) | US-116 | FR-132, FR-139 |
| API-170 | GET `/staff/accounts/{accountId}/members` (CR-020: Regional staff page: member list) | US-116 | FR-132 |
| API-171 | GET `/staff/accounts/{accountId}/agent-usage` (CR-020: Regional staff page: which members use which agent (counts and dates only)) | US-122 | FR-142 |
| API-172 | POST `/staff/accounts/{accountId}/state` (CR-020: Regional staff action: activate, set read-only or deactivate an account (reason required)) | US-114, US-116 | FR-130, FR-132 |
| API-173 | PUT `/staff/accounts/{accountId}/limits` (CR-020: Regional staff action: change account limits (reason required)) | US-116 | FR-139 |
| API-174 | POST `/admin/knowledge-access` (CR-020: Platform owner only: open a customer's knowledge with a reason) | US-123 | FR-143 |
| API-175 | GET `/staff/knowledge/items` (CR-020: Platform owner only, regional: list a customer's knowledge items and files under a grant) | US-123 | FR-143 |
| API-176 | GET `/staff/knowledge/items/{itemId}` (CR-020: Platform owner only, regional: open one knowledge item under a grant) | US-123 | FR-143 |
| API-177 | GET `/staff/knowledge/documents/{documentId}` (CR-020: Platform owner only, regional: open one knowledge file under a grant (5-minute download link)) | US-123 | FR-143 |
| API-178 | GET `/admin/logins` (CR-020: Admin portal: find a login by e-mail) | US-116 | FR-132 |
| API-179 | POST `/admin/logins/{userId}/state` (CR-020: Admin portal: deactivate or activate a login (reason required)) | US-116 | FR-132 |
| API-180 | GET `/admin/staff` (CR-020: Platform owner: list platform staff) | US-117 | FR-133 |
| API-181 | POST `/admin/staff` (CR-020: Platform owner: add a sub-admin by e-mail with a role; rev 3b: invitation by a one-time set-up link, no login needed) | US-117, US-130 | FR-133, FR-148 |
| API-182 | PATCH `/admin/staff/{staffId}` (CR-020: Platform owner: change a sub-admin's role or permissions) | US-117 | FR-133 |
| API-183 | DELETE `/admin/staff/{staffId}` (CR-020: Platform owner: remove a sub-admin) | US-117 | FR-133 |
| API-184 | GET `/admin/audit-log` (CR-020: Platform owner: read and filter the staff audit log) | US-117, US-123 | FR-134, FR-143 |
| API-185 | GET `/admin/error-logs` (CR-020: Logs page: errors with filters and search by reference (no content)) | US-118 | FR-135 |
| API-186 | PUT `/admin/error-logs/alert` (CR-020: Logs page: e-mail alert on error spikes (later, Could)) | US-118 | FR-136 |
| API-187 | GET `/admin/catalogue/agents` (CR-020: Catalogue: list agents) | US-113 | FR-127 |
| API-188 | POST `/admin/catalogue/agents` (CR-020: Catalogue: create an agent) | US-113 | FR-127 |
| API-189 | PATCH `/admin/catalogue/agents/{catalogueAgentId}` (CR-020: Catalogue: switch on or off, visibility; DEV-235) | US-113 | FR-127 |
| API-190 | POST `/admin/catalogue/agents/{catalogueAgentId}/versions` (CR-020: Catalogue: save all texts as the draft version) | US-113 | FR-127 |
| API-191 | DELETE `/admin/catalogue/agents/{catalogueAgentId}` (CR-020: Catalogue: delete an agent) | US-113 | FR-127 |
| API-192 | PUT `/admin/catalogue/agents/{catalogueAgentId}/accounts` (CR-020: Catalogue: accounts allowed to use a restricted agent) | US-113 | FR-127, FR-128 |
| API-193 | POST `/internal/region/handoff/redeem` (CR-020, **deferred by revision 3, not in Wave C**: Internal (region → global): redeem a hand-off code) | US-105 | FR-121 |
| API-194 | POST `/internal/region/sessions/check` (CR-020, **deferred by revision 3, not in Wave C**: Internal (region → global): confirm global sessions and report activity) | US-105 | FR-121, FR-063 |
| API-195 | POST `/internal/region/events` (CR-020, **deferred by revision 3, not in Wave C**: Internal (region → global): events from the regional outbox (memberships, account changes, errors)) | US-105, US-118 | FR-121, FR-135 |
| API-196 | POST `/internal/region/audit` (CR-020, **deferred by revision 3, not in Wave C**: Internal (region → global): write a staff audit entry before a staff view or after a staff change) | US-116, US-123 | FR-134, FR-143 |
| API-197 | POST `/internal/global/commands` (CR-020, **deferred by revision 3, not in Wave C**: Internal (global → region): apply a command (account create, session revoke, login state, catalogue, knowledge grant, invitation accept)) | US-103, US-105, US-113, US-123 | FR-119, FR-121, FR-127, FR-143 |
| API-198 | POST `/admin/auth/sign-in` (CR-020 rev 3: Admin host: start staff sign-in with e-mail and password; rev 3b: app code next, no e-mail) | US-128 | FR-147, FR-148, FR-063 |
| API-199 | POST `/admin/auth/mfa/verify` (CR-020 rev 3: Admin host: finish staff sign-in; rev 3b: authenticator app code only) | US-128 | FR-147, FR-148 |
| API-200 | POST `/admin/auth/email-code` (CR-020 rev 3; rev 3b: only resends the code that confirms a staff member's first set-up) | US-128, US-130 | FR-147, FR-148 |
| API-201 | POST `/admin/auth/reauthenticate` (CR-020 rev 3: Admin host: re-enter the password and a code for a powerful staff action; rev 3b: app code only) | US-123, US-128, US-129, US-131 | FR-143, FR-147, FR-148 |
| API-202 | POST `/admin/auth/sign-out` (CR-020 rev 3: Admin host: sign out of the admin portal) | US-128 | FR-147 |
| API-203 | GET `/admin/me` (CR-020 rev 3: Admin host: the signed-in staff member, role, permissions and session limits) | US-128 | FR-147, FR-132 |
| API-204 | GET `/admin/plans` (CR-020 rev 3: Plan settings: list plans with their trial length and limits) | US-127 | FR-146 |
| API-205 | POST `/admin/plans` (CR-020 rev 3: Plan settings: create a plan (platform owner only)) | US-127 | FR-146 |
| API-206 | PATCH `/admin/plans/{planId}` (CR-020 rev 3: Plan settings: change a plan's name, trial length, limits or archive it (platform owner only)) | US-127 | FR-146 |
| API-207 | PUT `/admin/accounts/{accountId}/subscription` (CR-020 rev 3: Give an account a plan, or extend or restart its trial (manual until Wave D)) | US-127 | FR-146, FR-130 |
| API-208 | POST `/admin/accounts/{accountId}/add-ons` (CR-020 rev 3; rev 3b: add-on of extra searches or extra tasks with size and price, valid until the plan period end; was `/search-packs`) | US-126, US-132 | FR-145, FR-149 |
| API-209 | GET `/admin/search-usage` (CR-020 rev 3: Web search usage across accounts for a month (counts only)) | US-126 | FR-145 |
| API-210 | GET `/account/search-usage` (CR-020 rev 3: Web searches used this month against the plan limit) | US-126 | FR-145 |
| API-211 | PUT `/account/agents/{agentId}/web-search` (CR-020 rev 3: Set an agent's web search mode: on (default), provider search, platform search or off) | US-125 | FR-145, FR-017 |
| API-212 | POST `/admin/catalogue/agents/{catalogueAgentId}/versions/{version}/publish` (CR-020 rev 3: Catalogue: publish a version to every account (platform owner only)) | US-129 | FR-127 |
| API-213 | POST `/admin/catalogue/agents/{catalogueAgentId}/versions/{version}/reject` (CR-020 rev 3: Catalogue: reject a version waiting for approval (platform owner only)) | US-129 | FR-127 |
| API-214 | POST `/admin/auth/setup` (CR-020 rev 3b: staff set-up step 1 from the one-time link: new password and confirmation; first-set-up code e-mailed) | US-130, US-131 | FR-148 |
| API-215 | POST `/admin/auth/setup/verify` (CR-020 rev 3b: the e-mailed code confirms the first set-up; password set; enrolment-only staff session) | US-130, US-131 | FR-148 |
| API-216 | POST `/admin/auth/app/enrol` (CR-020 rev 3b: start the mandatory authenticator app enrolment) | US-130, US-131 | FR-148 |
| API-217 | POST `/admin/auth/app/enrol/confirm` (CR-020 rev 3b: confirm the app; normal staff session) | US-130, US-131 | FR-148 |
| API-218 | POST `/admin/staff/{staffId}/authenticator-reset` (CR-020 rev 3b: platform owner resets a sub-admin's lost app; forces re-enrolment; rev 3d: staff id, staff factor and codes deleted, new secret at re-enrolment) | US-131, US-135 | FR-148, FR-133, FR-151 |
| API-219 | GET `/auth/mfa/backup-codes` (CR-020 rev 3c: how many backup codes are left, customer host) | US-133 | FR-150 |
| API-220 | POST `/auth/mfa/backup-codes` (CR-020 rev 3c: a new set of backup codes after re-authentication; rev 3d: customer codes only, no staff refusal) | US-133 | FR-150 |
| API-221 | GET `/admin/auth/backup-codes` (CR-020 rev 3c: admin host, backup codes left) | US-133, US-134 | FR-150, FR-148 |
| API-222 | POST `/admin/auth/backup-codes` (CR-020 rev 3c: admin host, a new set after staff re-authentication) | US-133, US-134 | FR-150, FR-148 |
| API-223 | POST `/admin/auth/password` (CR-020 rev 3d: change the staff password after staff re-authentication) | US-135 | FR-151, FR-148 |
| API-224 | POST `/admin/auth/password-reset` (CR-020 rev 3d: forgotten staff password, e-mail a reset code, same answer for every e-mail) | US-135 | FR-151 |
| API-225 | POST `/admin/auth/password-reset/complete` (CR-020 rev 3d: e-mailed code plus app code or staff backup code, new staff password) | US-135 | FR-151, FR-150 |
| API-226 | GET `/admin/settings` (CR-021: the automatic trial start) | US-127 | FR-146, FR-130 |
| API-227 | PATCH `/admin/settings` (CR-021: turn the automatic trial start on or off, platform owner only) | US-127 | FR-146, FR-130 |
| API-228 | GET `/plans` (CR-021: plans a customer can choose) | US-136 | FR-152 |
| API-229 | POST `/me/plan-orders` (CR-021: buy a plan; the confirmed payment creates the team) | US-136 | FR-152, FR-154 |
| API-230 | GET `/account/places` (CR-021: places and their use) | US-137 | FR-153 |
| API-231 | PATCH `/account/places/{placeId}` (CR-021: a lower token limit, owner only) | US-137 | FR-153 |
| API-232 | PUT `/admin/accounts/{accountId}/places` (CR-021: staff change member plans of places) | US-137, US-127 | FR-153, FR-146 |
| API-233 | GET `/admin/dashboard` (CR-022: Dashboard: totals of the whole platform) | US-138 | FR-155 |
| API-234 | GET `/admin/ai-connections` (CR-022: The platform's own AI connections (platform owner only)) | US-139 | FR-157 |
| API-235 | PUT `/admin/ai-connections/{role}` (CR-022: Connect or replace one of the platform's own AI connections (platform owner only)) | US-139 | FR-157 |
| API-236 | DELETE `/admin/ai-connections/{role}` (CR-022: Remove one of the platform's own AI connections (platform owner only)) | US-139 | FR-157 |
| API-237 | POST `/admin/ai-connections/{role}/test` (CR-022: Test one of the platform's own AI connections now (platform owner only)) | US-139 | FR-157 |
| API-238 | GET `/admin/ai-connections/customers` (CR-022: Customers' AI connections as totals per provider) | US-139 | FR-157 |
| API-239 | POST `/admin/catalogue/agents/{catalogueAgentId}/versions/{version}/test` (CR-022: Catalogue: test an agent or a draft version) | US-140 | FR-158 |
| API-240 | GET `/admin/catalogue/agents/{catalogueAgentId}` (CR-023: Catalogue: one agent with its versions and their knowledge) | US-144 | FR-162 |
| API-241 | POST `/admin/catalogue/agents/{catalogueAgentId}/versions/{version}/knowledge` (CR-023: Catalogue: add a file or a text to the knowledge of a draft) | US-144 | FR-162 |
| API-242 | POST `/admin/catalogue/agents/{catalogueAgentId}/knowledge/{knowledgeId}/complete` (CR-023: Catalogue: read an uploaded training file) | US-144 | FR-162 |
| API-243 | DELETE `/admin/catalogue/agents/{catalogueAgentId}/versions/{version}/knowledge/{knowledgeId}` (CR-023: Catalogue: take a file or text out of a draft) | US-144 | FR-162 |
| API-244 | POST `/admin/catalogue/agents/{catalogueAgentId}/knowledge/{knowledgeId}/withdraw` (CR-023: Catalogue: withdraw a file or text at once from all versions (platform owner only)) | US-144 | FR-162 |
| API-245 | GET `/admin/accounts/{accountId}/agents` (CR-023: Agents a customer has chosen, and the agents of the plan) | US-145 | FR-164 |
| API-246 | POST `/admin/accounts/{accountId}/agents/swap` (CR-023: Swap a chosen agent of a customer for another agent of the plan) | US-145 | FR-164 |
| API-247 | POST `/kb/unavailable-agents` (CR-026: keep or delete the own knowledge of agents that are not available any more, DEV-256) | US-155 | FR-174 |

## 5. Phase 04: architecture decision records

| ADR | Decision | Status | File |
|---|---|---|---|
| ADR-001 | Frontend: Next.js (React) + TypeScript + Tailwind CSS + next-intl | Accepted (owner, 2026-11-21) | [ADR-001-frontend.md](04-design/adr/ADR-001-frontend.md) |
| ADR-002 | Backend: Next.js Route Handlers as a modular monolith with a REST `/api/v1` contract | Accepted (owner, 2026-11-21) | [ADR-002-backend-api.md](04-design/adr/ADR-002-backend-api.md) |
| ADR-003 | Database: Supabase Postgres; KB search = full-text + trigram, optional pgvector | Accepted (owner, 2026-11-21); amended by CR-005 (as-built details), CR-008 (database client settings, DEF-017) and CR-009 (knowledge files and chat attachments) | [ADR-003-database-and-kb-search.md](04-design/adr/ADR-003-database-and-kb-search.md) |
| ADR-004 | Authentication: Supabase Auth (password + TOTP) behind our own sign-in API | Accepted (owner, 2026-11-21); amended by CR-005 (as-built details), CR-007 (owner decisions D-1..D-3, 2026-11-28) and CR-008 (one-time-code field and automatic verification, no autofill outside credential fields, `SESSION_MAX_HOURS` cap); CR-016 and **CR-017** (owner decisions 2026-12-15): password and a code every time, app-issued e-mailed codes that never leak, optional authenticator app as a simple switch (server-minted provider session), change password in two steps, forgot password, 8 characters and forced change, Supabase settings C-15/C-16; **CR-020**: login, Google and Microsoft sign-in, sessions move to the global plane (ADR-025, ADR-026); CR-020 revision 3c (proposed): backup codes for every authenticator-app user | [ADR-004-auth.md](04-design/adr/ADR-004-auth.md) |
| ADR-005 | Hosting: Vercel Hobby (fra1) + Supabase Free (Frankfurt); Azure Saudi Arabia East as the v2/residency path | Accepted (owner, 2026-11-21); amended by CR-008 (one Vercel project per environment, 2026-11-28); **CR-020**: partly superseded by ADR-024 and ADR-035 (Vercel Hobby is non-commercial) | [ADR-005-hosting.md](04-design/adr/ADR-005-hosting.md) |
| ADR-006 | File storage: Cloudflare R2 (EU jurisdiction), direct browser upload via signed URLs | Accepted (owner, 2026-11-21); amended by CR-005 (as-built details), CR-007 (15-minute export links, 2026-11-28) and CR-008 (Supabase Storage as an alternative, `STORAGE_PROVIDER`, 2026-12-03) and CR-009 (purge of chat attachments and knowledge files) | [ADR-006-file-storage.md](04-design/adr/ADR-006-file-storage.md) |
| ADR-007 | Background jobs: Postgres job table driven by Supabase pg_cron ticks (every 15 s) | Accepted (owner, 2026-11-21); amended by CR-005 (as-built details) and CR-008 (`RUN_TIMEOUT`, `maxDuration`, staging migrations by hand until phase 09); **CR-020**: new job kinds, fairness (ADR-034) | [ADR-007-jobs-and-scheduler.md](04-design/adr/ADR-007-jobs-and-scheduler.md) |
| ADR-008 | Speech-to-text: owner's own speech connection (Groq Whisper suggested), chunked audio; uploaded files split with mediabunny, not ffmpeg (CR-005) | Accepted (owner, 2026-11-21); amended by CR-005 (owner decision 2026-11-23) | [ADR-008-speech-to-text.md](04-design/adr/ADR-008-speech-to-text.md) |
| ADR-009 | Web search: Tavily primary, Brave Search fallback, platform-built queries | Accepted (owner, 2026-11-21); amended by CR-005 (as-built details) | [ADR-009-web-search.md](04-design/adr/ADR-009-web-search.md) |
| ADR-010 | AI gateway: in-app ModelGateway on the open-source AI SDK, BYO connections, fallback and budgets | Accepted (owner, 2026-11-21); amended by CR-005 (as-built details), CR-006 (reported cost) and CR-008 (default model, error classes, out-of-credit recovery, per-provider budgets); **CR-020**: key resolution per account and member (ADR-031) | [ADR-010-ai-gateway.md](04-design/adr/ADR-010-ai-gateway.md) |
| ADR-011 | Email notifications: Resend, from an owner-controlled domain; every e-mail is a title and a link (CR-005) | Accepted (owner, 2026-11-21); amended by CR-005 (owner decision 2026-11-26); **CR-017**: security and reset codes sent at once, no alert for the authenticator switch, Send Email Hook (API-123) | [ADR-011-email.md](04-design/adr/ADR-011-email.md) |
| ADR-012 | Telegram: Bot API webhook with our own small Bot API client (not grammY, CR-005) and linking codes; expert access allowed by terms | Accepted (owner, 2026-11-21); amended by CR-005 (owner decision 2026-11-27) and CR-009 (knowledge question buttons); **CR-020**: one bot per region (P) | [ADR-012-telegram.md](04-design/adr/ADR-012-telegram.md) |
| ADR-013 | Observability: content-free structured logs, Sentry for errors, in-app operations views, uptime check | Accepted (owner, 2026-11-21); **CR-020**: Logs page and reference ids (ADR-033) | [ADR-013-observability.md](04-design/adr/ADR-013-observability.md) |
| ADR-014 | Secrets and encryption: application-level envelope encryption for keys and channel credentials | Accepted (owner, 2026-11-21) | [ADR-014-secrets-and-encryption.md](04-design/adr/ADR-014-secrets-and-encryption.md) |
| ADR-015 | Channel layer: one ChannelAdapter interface for in-app, email and Telegram (WhatsApp/Teams in v2) | Accepted (owner, 2026-11-21); amended by CR-005 (as-built details) | [ADR-015-channel-layer.md](04-design/adr/ADR-015-channel-layer.md) |
| ADR-016 | Tenancy-ready data model: account_id on every row, enforced by RLS and the domain layer | Accepted (owner, 2026-11-21); amended by CR-007 (restrictive `aal2` policies, 2026-11-28); CR-016 and **CR-017**: no AAL1 sign-in, `app_user.totp_enabled`, `ops.auth_email_code`, server-minted provider sessions, `deletion_request.categories`; **CR-020**: superseded in part by ADR-022 (database-enforced isolation) and ADR-023 | [ADR-016-tenancy-ready-data-model.md](04-design/adr/ADR-016-tenancy-ready-data-model.md) |
| ADR-017 | Live replies: background turns stream tokens to the browser over Supabase Realtime Broadcast | Accepted (owner, 2026-11-21); amended by CR-005 (as-built details); **CR-020**: topics with account and user, 300 ms deltas | [ADR-017-realtime-streaming.md](04-design/adr/ADR-017-realtime-streaming.md) |
| ADR-018 | Backups: nightly encrypted pg_dump to R2 via GitHub Actions, 30-day retention | Accepted (owner, 2026-11-21); CR-008 note: destination without R2 open until phase 09; **CR-020**: backups per region | [ADR-018-backups.md](04-design/adr/ADR-018-backups.md) |
| ADR-019 | Knowledge files and chat attachments in one `document` table, with file-level agent access | Proposed (CR-009, 2026-12-04); accepted when CR-009 is merged | [ADR-019-knowledge-files-and-attachments.md](04-design/adr/ADR-019-knowledge-files-and-attachments.md) |
| ADR-020 | Visual design system "Night Studio": CSS tokens with Tailwind `@theme`, Light / Dark / Auto from settings, CSS-only motion, self-hosted fonts | Accepted on merge of CR-011 (owner approved the design 2026-12-05) | [ADR-020-visual-design-system.md](04-design/adr/ADR-020-visual-design-system.md) |
| ADR-021 | Undo after Move to Trash or Delete: restore for Trash items, client-side delayed send for permanent deletes, no server state | Proposed (CR-012, 2026-12-06); accepted when CR-012 is merged | [ADR-021-undo-deletions.md](04-design/adr/ADR-021-undo-deletions.md) |
| ADR-022 | Tenant isolation in the database: RLS-bound role `msq_app`, per-transaction account context, `msq_system` / `msq_staff` / `msq_global` | Proposed (CR-020, 2026-12-17); accepted when CR-020 is merged | [ADR-022-tenant-isolation-in-the-database.md](04-design/adr/ADR-022-tenant-isolation-in-the-database.md) |
| ADR-023 | Account model: individual and organization accounts, memberships, one owner, invitations, ownership transfer, upgrade, limits | Proposed (CR-020, 2026-12-17); accepted when CR-020 is merged | [ADR-023-account-model.md](04-design/adr/ADR-023-account-model.md) |
| ADR-024 | Two data regions: regional cells `eu` / `sa` and a global identity plane in the EU; signed region-global calls | Superseded by ADR-037 (CR-020 rev 3, 2026-12-18); kept for history and a later region | [ADR-024-two-data-regions.md](04-design/adr/ADR-024-two-data-regions.md) |
| ADR-025 | Global login and regional sessions: one-time hand-off, `X-Account-Id`, revocation and 60-second check, staff sessions | Superseded by ADR-038 (CR-020 rev 3, 2026-12-18); kept for history | [ADR-025-global-login-and-sessions.md](04-design/adr/ADR-025-global-login-and-sessions.md) |
| ADR-026 | Sign-up with e-mailed code and Google / Microsoft sign-in through Supabase Auth with server-side PKCE | Superseded by ADR-039 (CR-020 rev 3, 2026-12-18); Google / Microsoft sign-in deferred | [ADR-026-sign-up-and-social-sign-in.md](04-design/adr/ADR-026-sign-up-and-social-sign-in.md) |
| ADR-027 | Platform staff, closed permission list, append-only staff audit log, `staff_view` for regional staff pages | Proposed (CR-020, 2026-12-17); accepted when CR-020 is merged | [ADR-027-platform-staff-and-audit.md](04-design/adr/ADR-027-platform-staff-and-audit.md) |
| ADR-028 | Platform owner knowledge access: reason, 15-minute grant, regional definer function, three locks | Proposed (CR-020, 2026-12-17); accepted when CR-020 is merged | [ADR-028-platform-owner-knowledge-access.md](04-design/adr/ADR-028-platform-owner-knowledge-access.md) |
| ADR-029 | Agent catalogue: global catalogue published to regions; availability per organization | Proposed (CR-020, 2026-12-17); accepted when CR-020 is merged | [ADR-029-agent-catalogue.md](04-design/adr/ADR-029-agent-catalogue.md) |
| ADR-030 | Knowledge scopes and private items: `owner_user_id`, `share_scope`, private purge, export per member or account | Proposed (CR-020, 2026-12-17); accepted when CR-020 is merged | [ADR-030-knowledge-scopes-and-private-items.md](04-design/adr/ADR-030-knowledge-scopes-and-private-items.md) |
| ADR-031 | AI key resolution: account key or member key by policy; no platform AI keys | Proposed (CR-020, 2026-12-17); accepted when CR-020 is merged | [ADR-031-ai-key-resolution.md](04-design/adr/ADR-031-ai-key-resolution.md) |
| ADR-032 | Account lifecycle: read-only, active, deactivated, deleting (30 days), one guard; delete and deactivate a login | Proposed (CR-020, 2026-12-17); accepted when CR-020 is merged | [ADR-032-account-lifecycle.md](04-design/adr/ADR-032-account-lifecycle.md) |
| ADR-033 | Error log and Logs page: closed-column events, global groups, reference search, 90 days | Proposed (CR-020, 2026-12-17); accepted when CR-020 is merged | [ADR-033-error-log-and-logs-page.md](04-design/adr/ADR-033-error-log-and-logs-page.md) |
| ADR-034 | Job fairness: priority classes and per-account caps in the job claim | Proposed (CR-020, 2026-12-17); accepted when CR-020 is merged | [ADR-034-job-fairness.md](04-design/adr/ADR-034-job-fairness.md) |
| ADR-035 | Hosting step 1: Vercel Pro + Supabase Pro; Saudi cell by a hosting spike; cost estimate | Proposed (CR-020, 2026-12-17); accepted when CR-020 is merged | [ADR-035-hosting-step-1.md](04-design/adr/ADR-035-hosting-step-1.md) |
| ADR-036 | Release migration of account 1 in steps M1..M7, rehearsed on a staging copy | Proposed (CR-020, 2026-12-17); accepted when CR-020 is merged | [ADR-036-release-migration-account-1.md](04-design/adr/ADR-036-release-migration-account-1.md) |
| ADR-037 | One data region (EU) at launch, built so a second region can be added later without a rewrite; supersedes ADR-024 | Proposed (CR-020 rev 3, 2026-12-18); accepted when CR-020 is merged | [ADR-037-eu-region-only-at-launch.md](04-design/adr/ADR-037-eu-region-only-at-launch.md) |
| ADR-038 | Customer host and separate admin host; separate customer and staff sessions; 30-minute idle sign-out; supersedes ADR-025 (rev 3b §3a: staff authenticator app only, set-up link, app reset; rev 3c: backup codes, self-service app replacement, the platform owner's recovery; rev 3d: separate staff identities, ADR-042) | Proposed (CR-020 rev 3, 2026-12-18); accepted when CR-020 is merged | [ADR-038-customer-and-staff-hosts-and-sessions.md](04-design/adr/ADR-038-customer-and-staff-hosts-and-sessions.md) |
| ADR-039 | Sign-up with e-mail and password only; Google and Microsoft sign-in deferred; supersedes ADR-026 | Proposed (CR-020 rev 3, 2026-12-18); accepted when CR-020 is merged | [ADR-039-sign-up-email-and-password-only.md](04-design/adr/ADR-039-sign-up-email-and-password-only.md) |
| ADR-040 | Plans and trials: no account acts without a subscription; trial on activation; limits from plan settings (rev 3b: Q-7 day-1 values accepted, §5a add-ons) | Proposed (CR-020 rev 3, 2026-12-18); accepted when CR-020 is merged | [ADR-040-plans-and-trials.md](04-design/adr/ADR-040-plans-and-trials.md) |
| ADR-041 | Web search per agent: three modes, platform-search limits per plan, add-on packs, usage page; amends ADR-009 (rev 3b: add-ons of searches or tasks expire with the plan period; D-R1 accepted) | Proposed (CR-020 rev 3, 2026-12-18); accepted when CR-020 is merged | [ADR-041-web-search-modes-and-limits.md](04-design/adr/ADR-041-web-search-modes-and-limits.md) |
| ADR-042 | Staff identities separate from customer logins; staff credential store in the `platform` schema (Argon2id with keyring pepper, TOTP sealed with the keyring and replay guard, own backup codes, lockout, change and reset); amends ADR-004, ADR-027, ADR-028, ADR-036, ADR-038, ADR-039 | Proposed (CR-020 rev 3d, 2026-12-18); accepted when CR-020 is merged | [ADR-042-separate-staff-identities.md](04-design/adr/ADR-042-separate-staff-identities.md) |
| ADR-043 | Full admin portal: platform totals, the platform's own AI connections, agent test; amends ADR-027, ADR-029, ADR-031 | Proposed (CR-022, 2026-12-24); accepted when CR-022 is merged | [ADR-043-full-admin-portal.md](04-design/adr/ADR-043-full-admin-portal.md) |
| ADR-044 | Agents per plan, customer's choice, expertise knowledge of catalogue agents; amends ADR-029, ADR-040, ADR-043 | Proposed (CR-023, 2026-12-24); accepted when CR-023 is merged | [ADR-044-agents-per-plan-and-expertise.md](04-design/adr/ADR-044-agents-per-plan-and-expertise.md) |
| ADR-045 | Platform workspace: an account of its own type behind the staff session; amends ADR-043 §5 | Proposed (CR-028, 2026-12-26); accepted when CR-028 is merged | [ADR-045-platform-workspace.md](04-design/adr/ADR-045-platform-workspace.md) |
| ADR-046 | Skills in the version of an agent; memory as an own private table filled by a job; check in two languages | Proposed (CR-032, 2026-12-30); accepted when CR-032 is merged | [ADR-046-agent-skills-and-memory.md](04-design/adr/ADR-046-agent-skills-and-memory.md) |
| ADR-047 | Price page from the plans of the portal through one public function; recorded demo in the app; free and lifetime as a kind of period | Proposed (CR-033, 2026-12-30); accepted when CR-033 is merged | [ADR-047-prices-demo-special-plans.md](04-design/adr/ADR-047-prices-demo-special-plans.md) |
| ADR-048 | Themes as token blocks, movement in CSS with a device cookie, sections as tabs over unchanged addresses | Proposed (CR-034, 2026-12-30); accepted when CR-034 is merged | [ADR-048-themes-movement-shorter-menu.md](04-design/adr/ADR-048-themes-movement-shorter-menu.md) |
| ADR-049 | App links: Microsoft Graph and Google's service for agents behind one adapter; fixed list of operations; confirm cards as own rows | Proposed (CR-035, 2026-12-30); accepted when CR-035 is merged | [ADR-049-app-links.md](04-design/adr/ADR-049-app-links.md) |
| ADR-050 | Microsoft Teams as a second chat channel with an own small client; WhatsApp not built | Proposed (CR-036, 2026-12-30); accepted when CR-036 is merged | [ADR-050-microsoft-teams.md](04-design/adr/ADR-050-microsoft-teams.md) |
| ADR-051 | Online meetings recorded in the browser; video as own parts beside the sound | Accepted (CR-037, 2026-12-31) | [ADR-051-record-online-meetings.md](04-design/adr/ADR-051-record-online-meetings.md) |
| ADR-052 | My day: one page over tasks and reminders; cards in the chat; notes become tasks | Accepted when CR-043 is merged | [ADR-052-my-day.md](04-design/adr/ADR-052-my-day.md) |

## 6. Phase 04 coverage check

| Check | Result |
|---|---|
| Every v1 FR maps to ≥ 1 API-### | 66 / 66 |
| Every v1 FR maps to ≥ 1 ADR | 66 / 66 (default ADR-002 where no specific ADR applies) |
| Every API-### maps to ≥ 1 US | 109 / 109 |
| Every v1 US has ≥ 1 API-### | 55 / 55 |
| Every NFR maps to ≥ 1 ADR | 20 / 20 |
| v2 FRs | API column "— (v2)"; design kept open by ADR-015 (channels) and ADR-016 (tenancy) |

## 7. Change request CR-005 (phase 05 design alignment)

[CR-005](change-requests/CR-005-phase05-design-alignment.md) maps every deviation DEV-01..DEV-96 to the documents it changed.

| Item | IDs | Proven by (phase 05 automated test) |
|---|---|---|
| Delete a custom agent: Trash or transfer (owner decision OQ-5) | RULE-067, RULE-017, US-009, FR-003, API-030, TC-192 | `tests/integration/agents.test.ts` "TC-192 OQ-5 …" tests, `tests/integration/knowledge.test.ts` "US-022 TC-192 DEV-20 …" (phase 06 names) |
| Many agents on Telegram → web app (OQ-13 a) | RULE-003, US-043, TC-193 | `tests/integration/telegram.test.ts` "US-043 TC-193 RULE-003 five named agents or @team …" (added in phase 06) and "RULE-003 more than 4 agents …" |
| Expert tracking request on Telegram needs expert access (OQ-13 c) | RULE-043, US-043, TC-194 | `tests/integration/telegram.test.ts` "US-043 TC-194 RULE-043 expert tracking request with expert access off …" (added in phase 06) |
| Speech in a USD budget only (OQ-14 c) | RULE-054, US-006, FR-056, TC-195 | `tests/integration/usage.test.ts` "TC-195 TD-033 RULE-054 …" (USD part) and "TC-195 RULE-054 a token budget does not count speech …" (token part, added in phase 06) |
| Only out-of-date KB items: no report (OQ-11 a) | RULE-023, US-026, TC-196 | `tests/integration/reports.test.ts` "TC-083 TC-196 US-026 nothing at all to report (only an out-of-date KB item) …" (phase 06 name) |
| On-demand report with nothing to report (OQ-11 b) | RULE-023, US-026, TC-197 | `tests/integration/reports.test.ts` "TC-197 US-026 on demand with nothing to report …" |
| Task owner (assignee) (DEV-59 b) | RULE-037, RULE-035, US-034, US-037, API-075, API-076, API-078, API-090, TC-198, TC-122 | `tests/integration/usage.test.ts` "US-034 TC-198 DEV-59 …", `tests/integration/meetings.test.ts` "US-037 TC-122 …" |
| Tracking from chat without a time → 08:00 (OQ-11 d) | RULE-032, US-028, TC-199 | `src/lib/tracking-request.test.ts` "US-028 TC-199 … the time is proposed for checking" |
| One review round (OQ-6) | RULE-004, US-017, TC-051 | `tests/integration/chat.test.ts`, `tests/e2e/07-chat.spec.ts` "US-017 TC-051 …" |
| Instruction correction appended (OQ-8) | RULE-048, US-048, TC-154 | `tests/integration/knowledge.test.ts` (US-048 instruction correction, TC-154) |
| Delete everything leaves a fresh account (OQ-14 a) | RULE-062, US-056, TC-172 | `tests/integration/privacy-usage.test.ts` "US-056 TC-172 …" |
| Days used: days with an owner message, weeks from Sunday (OQ-14 b) | FR-052, US-049, TC-155 | `tests/integration/usage.test.ts` "US-049 TC-155 …" |
| Minimum password 8 characters (OQ-2) | RULE-065, FR-063 | `scripts/create-owner.ts` check (no automated test) |

Phase 06 (code review, CR-005 §6.1 point 4): every one of TC-192..TC-199 now has at least one automated test carrying its ID (names above).

**CR-005 coverage re-check (2026-11-27):** every v1 FR has ≥ 1 US (66 / 66); every US has ≥ 1 FR (60 / 60); every v1 US has
≥ 1 TC (55 / 55); every v1 RULE has ≥ 1 v1 TC (70 / 70); every v1 EC has ≥ 1 v1 TC (60 / 60); no dangling IDs; 199 TCs
(191 v1). OpenAPI: 109 operations, each with `x-id`, `x-stories`, `x-requirements` and `x-rules`; every API-### still maps to
≥ 1 US.

## Phase 05 coverage check (slice 9, 2026-11-27)

- Every v1 FR (FR-001..FR-067 without the (v2) rows) and every v1 story (55: US-001..US-057 without US-042 and US-044)
  has an entry in the "Code (module)" column, and every v1 story is named in at least one automated test
  (`tests/integration`, `tests/contract`, `src/**/*.test.ts`, `tests/e2e`).
- Test cases without an automated test in phase 05, to be run in phase 08: TC-165 (US-053) and TC-168 (US-054) are
  manual by design; TC-175..TC-180 are NFR measurements (performance, timeliness, accessibility audit, prompt-injection
  set, tokens per reply, voice accuracy). Staging checks listed as technical debt in
  [progress.md](05-development/progress.md) §5 (real Telegram bot, Vercel `after()`, R2 CORS, 300 MB meetings).
- (v2) test cases TC-134..TC-139, TC-143, TC-144 are deferred with their stories.

## 8. Change request CR-007 (phase 07 security decisions)

[CR-007](change-requests/CR-007-security-decisions.md) records the owner's decisions of 2026-11-28
([security review](07-security/security-review.md) §6.1). D-1..D-3 are built in the phase 08 fixes PR
(`fix/phase08-security-and-td`), including TD-059, which was planned for phase 09; each test case is automated there
(test names start with the TC ID). TC status stays "Not run" until the QA phase records its run.

| Decision | IDs | Built in (TD) | Code | Test cases (automated tests) |
|---|---|---|---|---|
| D-1 12-hour maximum session (SEC-005) | RULE-065, FR-063, UC-001, US-001, ADR-004, `cookieAuth`, API-003 | TD-057, phase 08 fixes | `modules/auth/service.ts` `authenticate` (from `user_session.created_at`, `SESSION_MAX_HOURS` = 12) → `401 UNAUTHENTICATED`, session revoked | TC-200 (`tests/integration/auth.test.ts` "US-001 TC-200 …") |
| D-2 re-authentication before a linking code (SEC-006) | RULE-042, FR-043, UC-016, US-041, ADR-004, API-007, API-098 | TD-058, phase 08 fixes | `app/api/v1/channels/telegram/link-codes/route.ts` (`assertRecentReauth`), `components/telegram-settings.tsx` + `components/reauth-form.tsx` | TC-130 (e2e `14-telegram`), TC-201 (`tests/integration/telegram.test.ts` "US-041 TC-201 …") |
| D-2 "Telegram linked" alert, in-app and forced e-mail | RULE-042, RULE-038, FR-043, US-041, API-100 | TD-058, phase 08 fixes | `modules/channels/service.ts` `linkWithCode` (notify `telegramLinked`, `forceChannels: ['email']`, same transaction as the link) | TC-202 (`tests/integration/telegram.test.ts` "US-041 TC-202 …", e2e `14-telegram`) |
| D-2 re-authentication before an export (SEC-006) | RULE-063, FR-064, UC-021, US-055, ADR-004, API-007, API-102 | TD-058, phase 08 fixes | `app/api/v1/privacy/exports/route.ts` (before the idempotency record and the 3-per-day limit), `components/privacy-centre.tsx` | TC-203 (`tests/integration/privacy-usage.test.ts` "US-055 TC-203 …", e2e `15-usage-privacy`) |
| D-3 export download links valid 15 minutes (SEC-011) | RULE-063, FR-064, UC-021, US-055, ADR-004, ADR-006, API-103 | TD-060, phase 08 fixes | `modules/privacy/data-rights.ts` `EXPORT_LINK_SECONDS`, `getExport` | TC-169, TC-204 (`tests/integration/privacy-usage.test.ts` "US-055 TC-204 …", e2e `15-usage-privacy`) |
| D-3 `__Host-msq_session` cookie (SEC-010) | RULE-065, US-001, ADR-004, `cookieAuth` | TD-059, built early in the phase 08 fixes (planned for phase 09) | `lib/cookies.ts` `SESSION_COOKIE` | TC-205 (`src/lib/request.test.ts` and `tests/integration/auth.test.ts` "TC-205", e2e `02-sign-in`) |
| D-4 `aal2` restrictive policies (SEC-001) | NFR-004, RULE-065, ADR-016, data-model.md §1, §2.5, §3 | Built in phase 07 (PR #23) | migration `20261201000000_security_hardening.sql` | Phase 07 tests "SEC-001 …" |
| D-4 no new rows while `deleting`; deletion waits for running jobs (SEC-002, TD-050) | RULE-062, EC-036, data-model.md §3, §5, sequence diagram "Delete everything" | Built in phase 07 (PR #23) | `modules/privacy/data-rights.ts`, migration `20261201000000_security_hardening.sql` | TC-172 plus phase 07 tests "TD-050 DEF-007 RULE-062 …" |

**CR-007 coverage re-check (2026-11-28):** every v1 FR has ≥ 1 US (66 / 66); every US has ≥ 1 FR (60 / 60); every v1 US has
≥ 1 TC (55 / 55); every v1 RULE has ≥ 1 v1 TC (70 / 70); every v1 EC has ≥ 1 v1 TC (60 / 60); no v1 test points to a v2 item; no
dangling IDs; 205 TCs (197 v1). OpenAPI: 109 operations, each with `x-id`, `x-stories`, `x-requirements` and `x-rules`; every
API-### still maps to ≥ 1 US; Redocly lint clean.

## 9. Change request CR-008 (phase 08 changes)

[CR-008](change-requests/CR-008-phase08-changes.md) records the owner-approved phase 08 changes. Each item is already built
(PR shown); the automated tests below prove it. They carry the DEF / ENH id rather than the new TC id; the QA phase adds the
TC id to their names when it records the run. TC status stays "Not run" until then.

| Item | IDs | Built in | Code | Test cases (automated tests) |
|---|---|---|---|---|
| Rate limit is not "out of credit"; "rate limited" reply (DEF-021, DEV-100) | RULE-052, EC-016, FR-055, US-004, ADR-010 | PR #31 | `modules/ai/provider-errors.ts`, `gateway.ts`, `provider-test.ts` | TC-014 (`tests/integration/chat.test.ts` "DEF-021 a Groq free-tier 429 that links the billing page is a rate limit …", `src/modules/ai/provider-test.test.ts` "DEF-021 a Groq rate limit that links the billing page is AI_RATE_LIMITED …", `provider-errors.test.ts` "DEF-021 …") |
| Out-of-credit recovery (DEV-99) | RULE-052, EC-015, FR-055, US-004, ADR-010 | PR #31 | `modules/ai/gateway.ts` | TC-206 (`tests/integration/chat.test.ts` "DEF-021 a connection wrongly marked out of credit recovers …", "DEF-021 a parked out-of-credit connection that still has no credit gets one call only …") |
| Request too large (DEF-020, DEV-100) | RULE-052, EC-064, FR-055, US-004, ADR-010 | PR #31 | `modules/ai/provider-errors.ts`, `gateway.ts` | TC-207 (`tests/integration/chat.test.ts` "DEF-020 a request too large for the model limit (413) is not retried unchanged …") |
| Default model, chat-only lists (DEF-019, DEV-98) | FR-004, RULE-053, US-010, API-021, ADR-010 | PR #31 | `modules/ai/model-catalog.ts`, `components/default-model-notice.tsx` | TC-208 (`src/modules/ai/model-catalog.test.ts` "DEF-019 …", `tests/integration/chat.test.ts` "DEF-019 with no agent model, a Groq connection uses a tool-capable chat model …", e2e `05-agents`) |
| Per-provider request budget (DEF-022) | NFR-012, RULE-015, RULE-070, ADR-010 | PR #31 | `modules/ai/context-budget.ts`, `modules/web/tool.ts`, `modules/retrieval/service.ts`, `modules/chat/engine.ts` | TC-209 (`tests/integration/answers-with-sources.test.ts` "DEF-022 NFR-012 on Groq the whole web answer stays within the free-tier budget …", `context-budget.test.ts`, `web/tool.test.ts` "DEF-022 …") |
| No autofill outside credential fields (DEF-018) | NFR-021, US-001, US-002, ADR-004 | PR #30 | `components/form-fields.ts` | TC-210 (`src/components/form-fields.test.ts` "DEF-018 …", e2e `16-no-autofill.spec.ts` "DEF-018 …") |
| One-time-code field, automatic verification (DEF-023, ENH-002, DEV-101) | FR-063, RULE-065, RULE-066, UC-001, US-001, ADR-004 | PR #33 | `components/one-time-code-input.tsx`, `one-time-code.ts`, `sign-in-flow.tsx`, `reauth-form.tsx` | TC-001, TC-211 (`src/components/one-time-code.test.ts` "ENH-002 …", "DEF-023 …", e2e `17-one-time-code.spec.ts` "ENH-002 US-001 …", "DEF-023 step 2 starts with an empty one-time-code text field …") |
| Relative reminder times (DEF-024, DEF-025) | RULE-032, FR-033, UC-013, US-033, API-069 | PR #33 | `modules/coordinator/parse.ts`, `service.ts` | TC-212 (`src/modules/coordinator/parse.test.ts` "DEF-024 …", `tests/integration/coordinator.test.ts` "DEF-024 DEF-025 …", "US-033 DEF-025 …") |
| One Vercel project per environment | ADR-005, architecture.md §4 | PR #26 | `.github/workflows/deploy.yml` | Workflow only (YAML validated) |
| Staging migrations by hand until phase 09 | ADR-007, architecture.md §4 | — (process) | — | Phase 09 adds the pipeline step |
| Database client settings, `RUN_TIMEOUT`, `maxDuration` (DEF-017) | ADR-003, ADR-007, NFR-001, NFR-003 | PR #28 | `lib/db/client.ts`, `jobs/runner.ts`, `vercel.json` | `tests/integration/db-pooler.test.ts`, `src/lib/db/client.test.ts`, `tests/integration/background-jobs.test.ts` "DEF-017 …" |
| Supabase Storage as an alternative to R2 | ADR-006, ADR-018, NFR-007, NFR-013, RULE-063, RULE-071 | PR `feat/supabase-storage` (open) | `lib/storage` (per that PR) | Per that PR; decisions in CR-008 §7 |

**CR-008 coverage re-check (2026-12-03):** every v1 FR has ≥ 1 US (66 / 66); every US has ≥ 1 FR (60 / 60); every v1 US has
≥ 1 TC (55 / 55); every v1 RULE has ≥ 1 v1 TC (70 / 70); every v1 EC has ≥ 1 v1 TC (61 / 61, EC-064 added); every NFR maps to
≥ 1 ADR (21 / 21, NFR-021 added); no v1 test points to a v2 item; no dangling IDs; 212 TCs (204 v1). OpenAPI: 109 operations,
unchanged paths, schemas and HTTP error codes; every API-### still maps to ≥ 1 US; Redocly lint clean.

## 10. Change request CR-009 (knowledge files, chat attachments, in-chat decisions)

[CR-009](change-requests/CR-009-knowledge-model.md) records the owner's decisions of 2026-12-04. Items 1–6 and the migration are
built in part 1 (`feat/knowledge-files-access`, PR #43, progress.md §3s; its migration applied to staging on 2026-12-04); item 7 (the in-chat question) is built in part 2 (`feat/knowledge-chat-question`, progress.md §3t). TC status stays "Not
run" until QA (phase 08) runs them; the named tests pass locally.

| Item (CR-009 §1) | IDs | Built in | Test cases |
|---|---|---|---|
| 1. Knowledge files vs chat attachments; attachment lifecycle | BR-041, RULE-074, RULE-075, EC-065, EC-066, EC-067, FR-014, FR-015, FR-098, FR-006, UC-007, US-061, US-012, API-038, API-039, API-041, API-046, API-050, API-107, ADR-019, ADR-006 | `feat/knowledge-files-access` (part 1, §3s) | TC-062, TC-215, TC-216, TC-217, TC-218, TC-219 (`tests/integration/knowledge-files.test.ts`, `documents.test.ts`, `document-names.test.ts`, `tests/supabase/knowledge-files.test.ts`, e2e `09-knowledge.spec.ts`, `18-document-names.spec.ts`) |
| 2. One Knowledge page, one "Add knowledge file" action | FR-095, FR-049, FR-020, FR-026, UC-023, UC-009, US-058, US-019, API-049, API-056, API-057 | `feat/knowledge-files-access` (part 1, §3s) | TC-213 (e2e `09-knowledge.spec.ts`), TC-214 (`knowledge-files.test.ts`) |
| 3. Agent access per knowledge file; item → file link | RULE-076, RULE-017, EC-074, EC-075, FR-096, US-059, US-022, API-110, API-111, API-054, ADR-019, ADR-003 | `feat/knowledge-files-access` (part 1, §3s) | TC-220..TC-224 (`knowledge-files.test.ts`, `knowledge.test.ts` TC-147/TC-220, `tests/supabase/knowledge-files.test.ts`, e2e `09-knowledge.spec.ts`); TC-063 unchanged |
| 4. Deleting a knowledge file keeps its knowledge | RULE-064, EC-073, FR-095, US-058 | `feat/knowledge-files-access` (part 1, §3s) | TC-232 (`knowledge-files.test.ts`, `tests/supabase/knowledge-files.test.ts`, e2e `09-knowledge.spec.ts`) |
| 5. Knowledge only grows; same-file skip | RULE-020, FR-023, FR-049, US-046, US-025 | PR #40 (DEV-103); part 1: the skip follows the file link and a pending suggestion from the same file also counts | TC-148, TC-241 (`tests/integration/kb-from-document-jobs.test.ts`) |
| 6. Unique knowledge-file names, Replace or Cancel (ENH-005) | RULE-077, EC-068..EC-072, EC-078, FR-097, US-060, API-046, API-107 | PR #41 (DEV-104); part 1 adjusts it per CR-009 §3.5 (access kept, items relinked) | TC-225..TC-231 (`document-names.test.ts`, `knowledge-files.test.ts` TC-226) |
| 7. In-chat knowledge question, Telegram buttons (ENH-007) | RULE-078, EC-076, EC-077, EC-079, FR-099, FR-023, FR-026, UC-024, US-062, US-027, API-041, API-057, API-058, API-112, ADR-012 | `feat/knowledge-chat-question` (part 2, §3t; DEV-111..DEV-116) | TC-233..TC-239, TC-242 (`tests/integration/knowledge-chat-question.test.ts`, `tests/supabase/knowledge-chat-question.test.ts`, unit `chat-statements.test.ts` and `compose.test.ts`, e2e `09-knowledge.spec.ts` TC-233) |
| Migration (part 2) | data-model.md §2.6, D-10 | `supabase/migrations/20261205000000_knowledge_chat_question.sql` (additive; applied to staging by hand with the owner's approval) | `tests/supabase/knowledge-chat-question.test.ts` |
| Migration and backfill | data-model.md §2.6, decisions D-1..D-3, D-10, AR-10 | `supabase/migrations/20261204000000_knowledge_files_and_attachments.sql` (part 1; applied to staging by hand after merge, D-10) | TC-240 (`tests/integration/knowledge-files-migration.test.ts`) |

**CR-009 coverage re-check (2026-12-04, counted by script from the phase 03 documents):** every v1 FR has ≥ 1 US (71 / 71);
every US has ≥ 1 FR (65 / 65); every v1 US has ≥ 1 TC (60 / 60); every v1 RULE has ≥ 1 v1 TC (75 / 75); every v1 EC has ≥ 1
v1 TC (76 / 76); every NFR maps to ≥ 1 ADR (21 / 21, unchanged); no dangling FR, RULE, EC or US reference in the stories and
tests; 242 TCs (234 v1). OpenAPI 0.3.0: 112 operations (API-110..API-112 added), every API-### maps to ≥ 1 US; Redocly lint
clean; contract tests pass.

## 11. Change request CR-011 (visual redesign "Night Studio")

[CR-011](change-requests/CR-011-night-studio-design.md) records the owner's design approval of 2026-12-05. Built after the CR is
merged in three PRs (design system and themes; app shell and menus; screens). TC status stays "Not run" until QA runs them.

| Item | IDs | Built in | Test cases |
|---|---|---|---|
| Design tokens, fonts, motion, components, logo and icons | NFR-022, NFR-009, ADR-020, design-system.md §2–§5, §8, §9 | **Built in PR 1** (`feat/design-system-themes`): tokens light/dark/auto, Readex Pro headings, motion utilities and reduced motion, Button, SegmentedControl, Logo; favicon, icon, Apple and PWA icons, Telegram bot photo; e-mail wordmark. Other components (§8) in PR 2/3. Deviations DEV-117..DEV-123 (progress.md §4) | TC-245, TC-246, TC-249 |
| Appearance Light / Dark / Auto saved per owner | FR-100, US-063, API-009, API-010, data-model.md §2.7 | **Built in PR 1**: `uiTheme` in API-009/010, migration `20261206000000_owner_settings_ui_theme.sql` (waits for the owner's approval on staging), `<html data-theme>` from the setting, Appearance control on the Settings page (the profile menu entry comes in PR 2) | TC-243, TC-244, TC-245 |
| Folding side menu, profile menu, phone drawer | FR-101, US-064, FR-057, design-system.md §7 | **Built in PR 2** (`feat/app-shell-menus`): side menu 240 / 76 px with tooltips, `msq_sidebar` cookie read on the server, top bar and drawer below 1024 px, profile menu (Profile, Security & sessions, Appearance, Language, Sign out); Tooltip, Avatar, icons, menu segmented control. Deviations DEV-124..DEV-126 (progress.md §4) | TC-247, TC-248 |
| Screens restyled (no behaviour change) | NFR-022, all v1 screens | **Built in PR 3a** (`feat/screens-restyle`): shared components, Chat (list, thread, composer, cards, phone top bar), Knowledge, Coordinator, Home, Sign-in; confirm dialog instead of `window.confirm`, toasts, skeletons, empty states; DEV-123 resolved. Deviations DEV-127..DEV-131 (progress.md §3y, §4). **Built in PR 3b** (`feat/screens-restyle-2`): remaining screens, every table on the shared Table (cards or in-box scroll on phones, DEV-132), no `window.confirm` left, DEV-117 remap removed, TD-069 closed, palette lint rule | Existing e2e suite + TC-245, TC-246 (`21-screens-restyle.spec.ts`, `22-screens-restyle-tables.spec.ts`) |

**CR-011 coverage re-check:** FR-100 and FR-101 each have a US and TCs; US-063 and US-064 each have ≥ 1 FR and ≥ 1 TC; NFR-022
maps to ADR-020; 249 TCs (241 v1). OpenAPI 0.3.2: 112 operations (none added).

## 12. Change request CR-012 (owner enhancements before QA)

[CR-012](change-requests/CR-012-owner-enhancements.md) records the six enhancements the owner chose on 2026-12-06 to build before
QA, with decisions D-1..D-12. Suggested build in three PRs. TC status stays "Not run" until QA runs them.

| Item | IDs | Built in | Test cases |
|---|---|---|---|
| Owner's display name | FR-102, RULE-081, EC-086, US-065, API-008, API-113, data-model.md §2.8, design-system.md §7.3 | Built (PR 1, with the migration; progress.md §3aa) | TC-250, TC-251, TC-252 |
| Agent colours | FR-103, US-066, API-026, API-114, data-model.md §2.8, design-system.md §2.4, §8.4 | Built (PR 1; progress.md §3aa) | TC-253, TC-254, TC-255 |
| Undo after Move to Trash or Delete | FR-104, RULE-079, EC-080..EC-083, US-067, ADR-021, API-030, API-038, API-039, API-050, API-055, API-066, API-077, API-082, API-092, API-107, design-system.md §8.1 | Built (PR 2; progress.md §3ac) | TC-256..TC-263 |
| Restore several Trash items | FR-107, RULE-082, EC-085, US-068, API-106, API-115, design-system.md §8.3 | Built (PR 2; progress.md §3ac) | TC-264, TC-265, TC-266 |
| Pinned conversations | FR-108, RULE-080, RULE-018, EC-084, US-069, API-034, API-037, API-038, data-model.md §2.8 | Built (database in PR 1, the rest in PR 2; progress.md §3ac) | TC-267, TC-268, TC-269 |
| Usage sorting, filters and daily chart | FR-105, FR-106, NFR-009, US-070, API-024, design-system.md §8.2, §8.5 | Built (PR 3; progress.md §3ad) | TC-270, TC-271, TC-272 |
| Security activity filters and sorting | FR-105, US-071, API-105, design-system.md §8.2 | Built (PR 3; progress.md §3ad) | TC-273 |

**CR-012 coverage re-check:** FR-102..FR-108 each have a US and ≥ 1 TC; US-065..US-071 each have ≥ 1 FR and ≥ 1 TC;
RULE-079..RULE-082 and EC-080..EC-086 each have ≥ 1 TC; every new API-### maps to a US; ADR-021 covers FR-104. 273 TCs (265
v1). OpenAPI 0.4.0: 115 operations (API-113..API-115 added), Redocly lint clean.

## 13. Change request CR-013 (test cases for non-functional requirements)

[CR-013](change-requests/CR-013-nfr-test-cases.md) closes gap A of the phase 08 test plan: 13 of the 22 v1 NFRs had no test
case. Nothing is built by this CR; the tests use existing behaviour, the phase 07 evidence and the phase 09 monitor and
backup job. TC status stays "Not run" until QA (or phase 09) runs them.

| NFR | What is tested | How it runs | Test cases |
|---|---|---|---|
| NFR-003 | Monthly availability ≥ 99.0 % (P); ≥ 99 % of scheduled runs complete or retried (RULE-028) | Phase 09 monitor / owner (TC-274); CI + QA on staging (TC-275) | TC-274, TC-275 |
| NFR-004 | ASVS L2 evidence, second factor, HTTPS only, encryption at rest | QA on staging + phase 07 tests | TC-276 |
| NFR-005 | Secrets in the separate `secure.secret` store as ciphertext, never in other tables, exports, logs or full on screen | CI + QA on staging | TC-277 |
| NFR-007 | Processor list complete; each processor receives only the data the list names | CI + QA on staging | TC-278 |
| NFR-008 | No content in logs; no-training setting for every AI provider | CI + QA on staging (TC-279); owner with QA (TC-280) | TC-279, TC-280 |
| NFR-010 | Every text in both languages, Arabic RTL; Gulf/Saudi Arabic voice input | CI + QA on staging (TC-281); owner samples (TC-282) | TC-281, TC-282 |
| NFR-011 | Platform cost ≤ US$10 per month, excluding the owner's AI and speech-to-text | Owner, after one full month | TC-283 |
| NFR-013 | 20 agents, 20 tasks, 10,000 KB items, 5 GB without breaking NFR-001 | CI + QA on staging | TC-284 |
| NFR-014 | RPO ≤ 24 h, RTO ≤ 24 h, encrypted backups, purge within 30 days | Phase 09 restore drill with the owner | TC-285 |
| NFR-016 | Agents by configuration; new provider or channel changes no agent | CI + code check by QA | TC-286 |
| NFR-017 | First-time setup ≤ 15 minutes; rating in one click | Owner (UAT) + CI | TC-287 |
| NFR-019 | Current terms of Telegram, AI providers and OpenRouter re-checked | QA document review, owner confirms | TC-288 |
| NFR-020 | Failures logged (time, type, channel, no content) and shown to the owner | CI + QA on staging | TC-289 |

**CR-013 coverage re-check:** every v1 NFR has ≥ 1 TC (22 / 22, was 9 / 22). The new TCs link only existing IDs (NFR, RULE,
EC, FR); no FR, US, RULE or EC lost a link. 289 TCs (281 v1). Open questions Q-1..Q-6 in CR-013 §7 set the pass mark or the
timing of TC-274, TC-276, TC-278, TC-282, TC-283, TC-284, TC-285 and TC-289.

## 14. Change request CR-014 (identical knowledge file under a taken name)

[CR-014](change-requests/CR-014-identical-file-replace-or-cancel.md) changes the order of two checks for knowledge files: the
name first, then the identical-content reuse. Built in the DEF-032 fix after the CR is merged; TC status stays "Not run" until then.

| Item | IDs | Built in | Test cases |
|---|---|---|---|
| Same name, identical content: Replace or Cancel; Replace re-processes nothing | RULE-077, RULE-011, EC-023, EC-087, FR-097, UC-023 (2a, 2f), US-060, API-046, ADR-019 | DEF-032 fix | TC-225, TC-290, TC-291 |
| Taken name, content of another live file | RULE-077, EC-088, FR-097, US-060, API-046 | DEF-032 fix | TC-292 |
| Taken name, content of a file in the Trash | RULE-077, RULE-064, EC-089, FR-097, US-060, API-046 | DEF-032 fix (same-name case already built, PR #41) | TC-293 |
| Unfinished upload of the same file continues | RULE-077, FR-097, US-060, API-046 | Already built (reopened slot); kept | TC-294 |
| Identical content under another, free name (unchanged rule, clearer message) | RULE-011, EC-023, FR-014, US-019, US-060 | DEF-032 fix (message only) | TC-062, TC-291 |

**CR-014 coverage re-check:** EC-087..EC-089 each have ≥ 1 TC; no FR, US, RULE or EC lost a link; no new FR, US or API.
294 TCs (286 v1). OpenAPI 0.4.1: 115 operations, Redocly lint clean.

## 15. Change request CR-015 (voice input language choice and vocabulary; DEF-037 wording)

[CR-015](change-requests/CR-015-voice-language-choice.md) records the owner's decisions of 2026-12-11 on DEF-036 and DEF-037.
Built in the DEF-036 / DEF-037 fix after the CR is merged; TC status stays "Not run" until then.

| Item | IDs | Built in | Test cases |
|---|---|---|---|
| Dictation language Arabic / English next to every mic button, independent of the app language, sent as `languageHint` | RULE-083, FR-013, FR-032, UC-006, US-018, US-032, API-093, ADR-008, design-system §8.6 | DEF-036 fix | TC-295, TC-297, TC-300 |
| Choice remembered on the device; fallback to the app language | RULE-083, EC-092 | DEF-036 fix | TC-296 |
| Language shown and locked while recording | RULE-083, EC-091 | DEF-036 fix | TC-299 |
| Wrong language spoken | RULE-083, RULE-010, EC-090 | DEF-036 fix (no special handling) | TC-302 |
| Arabic vocabulary hint (at most 224 tokens), none for English; English terms in English letters | RULE-084, EC-093, API-093, ADR-008, project-structure `SPEECH_VOCABULARY_AR` | DEF-036 fix | TC-298 |
| Silent clip never returns the hint | RULE-084, RULE-010, EC-094, EC-024 | DEF-036 fix | TC-301 |
| Accuracy measured again with the 5-sample protocol; mark ≥ 90 % confirmed | NFR-018, NFR-010, DEF-036 | Owner and QA on staging after the fix | TC-282, TC-180 |
| Same content under another name: "This content is already in your knowledge as ‹name›" | EC-023, RULE-011, FR-014, FR-097, UC-023, US-060, DEF-037 | DEF-037 fix (message text only) | TC-062, TC-291 |

**CR-015 coverage re-check:** RULE-083, RULE-084 and EC-090..EC-094 each have ≥ 1 TC; FR-013 keeps US-018 and gains
TC-295..TC-302; no FR, US, RULE or EC lost a link; no new FR, US or API. 302 TCs (294 v1). OpenAPI 0.4.2: 115 operations,
Redocly lint clean.

## 16. Change request CR-016 (pre-production polish, Wave A)

[CR-016](change-requests/CR-016-pre-production-polish.md) records the owner's Wave A items of 2026-12-14. **Proposed**; built in the fix
PRs of CR-016 §8 after it is merged; TC status stays "Not run" until then. DEF-038 is GitHub issue #80.

| Item | IDs | Built in | Test cases |
|---|---|---|---|
| Agent confidentiality (ENH-001): protected baseline rule, answer check, Arabic and English extraction set | BR-042, FR-109, RULE-085, EC-095..EC-098, UC-004, US-093, ADR-010 amendment, TC-178 | Slice A3 | TC-303, TC-304, TC-305, TC-306 |
| Cancel a pending export (ENH-003): status `cancelled`, 3 minutes | FR-110, RULE-086, EC-099, EC-100, UC-021, US-094, API-116, API-103, ADR-007 amendment, data-model §2.9 | Slice A4 | TC-307, TC-308, TC-309 |
| Readable copies in the export (ENH-004): PDF, CSV, README.html | FR-111, RULE-087, EC-101, EC-102, UC-021, US-095, API-102, ADR-007 amendment, TD-046 | Slice A4 | TC-310, TC-311, TC-312, TC-313, TC-169 |
| Optional second factor (ENH-009): on by default, off with re-authentication | FR-112, FR-063, NFR-004, BR-020, RULE-088, RULE-063, RULE-065, EC-103..EC-106, UC-025, UC-001, US-096, US-001, API-002, API-007, API-008, API-117..API-119, ADR-004 and ADR-016 amendments, data-model §2.9 | Slice A5 after the phase 07 security review | TC-314, TC-315, TC-316, TC-317, TC-318, TC-001 |
| Notification number and list stay current (DEF-038) | FR-113, NFR-023, FR-041, EC-107, EC-108, UC-020, US-097, US-039, ADR-017 | Slice A1 | TC-319, TC-320 |
| Voice switch contrast (ENH-012): document corrected, no code change | NFR-009, NFR-015, RULE-083, US-018, design-system §8.6 | Document only (this CR); staging check in slice A1 | TC-321 |
| Agent tags (ENH-015): alias pattern and table, staging data update | FR-001, RULE-005, RULE-006, RULE-067, RULE-084, EC-109, US-007 | Slice A2 | TC-322, TC-323 |
| Not in CR-016 | ENH-010, ENH-011, ENH-013 (owner: decide later); ENH-014 Delete account (moved to Wave C) | — | — |

**CR-016 coverage re-check (on paper):** RULE-085..RULE-088 and EC-095..EC-109 each have at least one TC; FR-109..FR-113 map to
US-093..US-097 and each US to at least one TC; no FR, US, RULE or EC lost a link. Counts after CR-016: business rules 85 (81 + 4),
edge cases 106 (91 + 15), TCs 323 (302 + 21), functional requirements 85 (80 + 5), user stories 74 (69 + 5), non-functional 23 (22 + 1).
OpenAPI 0.5.0: 119 operations; checked as valid YAML with no duplicate `x-id` and no missing schema reference; the Redocly lint was
not run in this environment (the tool is not installed there) and is part of the contract check in the first fix PR that touches it.

**CR-017 note (2026-12-15):** the "Optional second factor (ENH-009)" item above is reworked by CR-017 before it was built: RULE-088 and
TC-314, TC-315, TC-316, TC-318 are superseded; see §17.

## 17. Change request CR-017 (sign-in security)

[CR-017](change-requests/CR-017-sign-in-security.md) records the owner's decisions of 2026-12-15 on the CR-016 A5 security review
(SEC-018..SEC-026) and on every question of CR-017 §7. Built in the rework of PR #88 and the follow-up PRs of CR-017 §8 (B1..B5);
TC status stays "Not run" until then.

| Item | IDs | Built in | Test cases |
|---|---|---|---|
| Password never alone; e-mailed code by default; explicit choice when the app is on (SEC-018, SEC-019) | BR-020, FR-114, FR-063, NFR-004, NFR-024, RULE-089, RULE-090, EC-110..EC-117, EC-129, UC-001, US-098, US-001, API-002, API-003, API-007, API-120, API-121, ADR-004, ADR-011, ADR-016 amendments, data-model §2.10 | Slice B1 (PR #88) | TC-324..TC-333, TC-336, TC-337, TC-350, TC-001, TC-211 |
| One-time codes never leak | NFR-025, RULE-094, EC-132, US-098, US-099, US-100 | Slice B1, extended in B2, B3 | TC-351 |
| Authenticator app: simple switch, no password or code, new QR code on every switch-on, no recovery codes, no session signed out, no alert e-mail (SEC-020, SEC-021, SEC-024, SEC-026; accepted risk R-22) | FR-112, RULE-091, EC-103, EC-105, EC-106, EC-118, EC-119, EC-130, EC-131, EC-143..EC-145, UC-025, US-096, API-008, API-117..API-119, API-004/API-005 deprecated | Slice B2 (PR #88) | TC-334, TC-335, TC-338..TC-341, TC-360, TC-317 |
| Change password: checks first, then the code; every session ends; alert wording (SEC-022) | FR-115, FR-067, RULE-092, EC-120..EC-126, EC-141, EC-142, EC-152, UC-026, US-099, API-121, API-122, API-124 | Slice B3 | TC-342..TC-347, TC-359 |
| Forgot password (accepted risk R-23) | FR-116, RULE-095, EC-133..EC-139, EC-152, UC-027, US-100, API-125..API-128, P-17 | Slice B3 | TC-352..TC-357 |
| 8 characters mandatory; forced change for a shorter existing password | RULE-096, EC-140, FR-063, FR-115, NFR-004, US-001, US-099, `Me.passwordChangeRequired` | Slice B3 | TC-343, TC-357, TC-358 |
| "Delete everything" by category; no session signed out; sign-in settings kept (SEC-023) | FR-065, RULE-093, RULE-062, EC-127, EC-128, EC-146..EC-151, UC-021, US-056, API-104 | Slice B4 (built; migration `20261218000000_delete_by_category.sql` not applied) | TC-348, TC-349, TC-361..TC-363, TC-172 |
| Supabase hardening as production precondition (C-1, C-2, C-4, C-15, C-16) | NFR-004, API-123, R-19..R-21, ADR-004 amendment | Slice B1 (API-123), B5 (settings, with the owner) | TC-337, TC-347, TC-350 |
| Superseded | RULE-088, EC-104, TC-314, TC-315, TC-316, TC-318, CR-016 Q-11..Q-14, `SignInChallenge.signedIn`, `Me.secondFactorEnabled`, `app_user.second_factor_enabled` (never applied), the e-mail purposes `authenticator_on` / `authenticator_off` of the first CR-017 draft | — | — |

**CR-017 coverage re-check (on paper, 2026-12-15):** RULE-089..RULE-096 and EC-110..EC-152 (EC-104 superseded) each have at least
one TC; FR-114, FR-115 and FR-116 map to US-098, US-099 and US-100 and each US to at least one TC; FR-112 keeps US-096 (TC-338..TC-341,
TC-360); NFR-024 has TC-331 and TC-350; NFR-025 has TC-351; UC-027 is covered by US-100; no FR, US, RULE or EC lost a link. Counts after
CR-017: business rules 93 v1 IDs (85 + 8; 92 in force, RULE-088 superseded), edge cases 149 (106 + 43; EC-104 superseded), TCs 363 (323 +
40; 4 superseded), functional requirements 88 (85 + 3), user stories 77 (74 + 3), non-functional 25 (23 + 2), use cases 27 (25 + 2).
OpenAPI 0.6.0: 128 operations; Redocly lint (`npm run lint:openapi`) valid and the contract tests (`tests/contract`, 140 tests) pass on
2026-12-15.

**CR-017 slice B3 built (2026-12-15, branch `feat/CR-017-change-password`, phase 07 review before merge):** FR-115, FR-116, RULE-092, RULE-095, RULE-096, API-121 (`change_password`), API-122, API-124..API-128 and `Me.passwordChangeRequired` are built; TC-342..TC-347 and TC-351..TC-359 are named in automated tests (integration `password-change.test.ts`, `code-secrecy.test.ts`, `password-change-migration.test.ts`; e2e `30-password.spec.ts`). TC-347 keeps a manual staging part (B5). Deviations DEV-167 and DEV-168 are in [05-development/progress.md](05-development/progress.md) §3al. The B3 migration `20261216000000_password_change.sql` is not applied anywhere.

## 18. Change request CR-018 (password rules and a certain save result)

[CR-018](change-requests/CR-018-password-rules.md) records the owner's decisions of 2026-12-16 (password rules, live rules list,
messages, certain save result) and the B3-C5 document corrections of the CR-017 B3 security review. **Built into PR #92 (slice B3b,
2026-12-16)**; TC-364..TC-379 and the updated TC-343, TC-357, TC-358 pass locally (unit, PGlite integration and Playwright); see
[progress.md §3al (CR-018)](05-development/progress.md) for the as-built notes and DEV-172..DEV-181.

| Item | IDs | Built in | Test cases |
|---|---|---|---|
| Password rules: 8 to 20 characters, an English capital letter, small letter, digit and special character, English characters only, not the current one, confirm equal, not leaked | RULE-097, RULE-092, RULE-095, EC-120, EC-138, EC-153..EC-156, EC-158, EC-159, EC-161, EC-162, FR-115, FR-116, FR-063, NFR-004, UC-026, UC-027, US-099, US-100, US-101, API-122, API-124, API-128, `NewPassword`, `Problem.reasons`, ADR-004 amendment CR-018 §1 | PR #92, slice B3b | TC-343, TC-357, TC-364, TC-365, TC-366, TC-370, TC-372, TC-373 |
| Forced change for any non-compliant existing password | RULE-096, EC-140, EC-157, FR-063, FR-115, UC-001, US-099 | PR #92, slice B3b | TC-358, TC-371 |
| Rules listed and checked live, the same on the server and in `owner:create`; Arabic and English messages | RULE-098, FR-117, EC-160, EC-162, EC-163, US-101, `confirmPassword` | PR #92, slice B3b | TC-367, TC-368, TC-369, TC-373 |
| Certain save result (replaces DEV-170): retry of the same update, pending state, background check, exactly once, status endpoint | RULE-099, FR-118, NFR-026, EC-164..EC-169, US-102, UC-026, UC-027, P-18, API-124, API-128, API-129, `Me.passwordSavePending`, `PASSWORD_NOT_SAVED`, `PASSWORD_SAVE_PENDING`, data-model §2.11, ADR-004 amendment CR-018 §3, R-25 | PR #92, slice B3b | TC-374..TC-379, TC-368 |
| B3-C5 corrections | CR-017 §2 and §3.6 step 3, ADR-004 CR-017 amendment §6 (admin update, not `PUT /user`), RULE-092 (72 bytes; moot under RULE-097), SEC-032 closed by design | — (documents only) | — |
| Replaced | DEV-170 (original and revised); the PR #92 test "DEV-170 no answer from the provider counts as a refusal" | — | — |

Links changed in rows not edited above (to keep the CR-017 rows as PR #92 updates them): RULE-092 also TC-364..TC-366, TC-372,
TC-373; RULE-095 also TC-357 (updated) and TC-374..TC-376; RULE-096 also TC-371; EC-120 is tested by TC-343 (updated) and TC-364,
TC-365; EC-138 by TC-357 (updated) and TC-369; EC-140 by TC-358 and TC-371; FR-115 and FR-116 also US-101 and US-102; UC-026 and UC-027
also US-101 and US-102; API-122, API-124 and API-128 also US-101 (API-124 and API-128 also US-102).

**CR-018 coverage re-check (on paper, 2026-12-16):** RULE-097, RULE-098 and RULE-099 and EC-153..EC-169 each have at least one TC;
FR-117 maps to US-101 and FR-118 to US-102, each US to at least one TC; US-101 and US-102 each map to at least one FR; NFR-026 has
TC-378 and TC-379; no FR, US, RULE or EC lost a link. Counts after CR-018: business rules 96 v1 IDs (93 + 3; 95 in force, RULE-088
superseded), edge cases 166 (149 + 17), TCs 379 (363 + 16; 4 superseded), functional requirements 90 (88 + 2), user stories 79 (77 + 2),
non-functional 26 (25 + 1), use cases 27 (unchanged). OpenAPI 0.7.0: 129 operations; Redocly lint (`npm run lint:openapi`) valid on
2026-12-16.

## 19. Change request CR-019 (Wave C requirements: accounts, organizations and the admin portal)

[CR-019](change-requests/CR-019-wave-c-accounts-organizations.md) records the owner's Wave C decisions Q-1..Q-12 and answers Q-13..Q-20 of 2026-12-16 and
turns them into phase 03 requirements (**Release: Wave C**). **Requirements only:** the API and ADR columns say "(CR-W2)" because the
design (ADRs D-1..D-12, data model, OpenAPI, threat model, hosting) is the next change request (CR-W2, wave-c-plan §7). Nothing is built
yet; every new TC is "Not run".

| Item | IDs | Test cases |
|---|---|---|
| Sign-up, logins, account type, region, Google and Microsoft (CR-020 rev 3: EU only; no Google / Microsoft, deferred) | BR-043, BR-050, RULE-100..RULE-103, RULE-106, EC-170..EC-181, FR-119, FR-120, FR-138, NFR-033, NFR-037, UC-028, UC-029, US-103, US-104, P-19 | TC-380..TC-393 |
| Account switch, one channel link per account membership | RULE-105, EC-175, EC-184, EC-185, EC-223, EC-231, FR-121, UC-030, US-105, P-21 | TC-397..TC-400, TC-455 |
| Organizations, roles, invitations, members, ownership, upgrade | BR-044, RULE-107..RULE-111, EC-186..EC-197, EC-222, FR-122..FR-125, UC-031..UC-033, US-106..US-109, P-20, P-23 | TC-401..TC-415 |
| Authenticator app optional for everyone (Q-14; replaces the organization policy) | RULE-104, EC-182, EC-183 (superseded), FR-129, UC-041 (superseded), US-106, US-117 | TC-457 (TC-394..TC-396 superseded) |
| AI key per account; never the platform owner's key | BR-045, RULE-112, RULE-113, EC-198..EC-201, FR-126, NFR-029, UC-034, US-110, US-111 | TC-416..TC-420 |
| Agent catalogue and availability (ENH-022 changed) | BR-046, RULE-114, EC-202, EC-203, FR-127, FR-128, UC-035, UC-036, US-112, US-113 | TC-421..TC-423 |
| Usage per member and agent for the platform owner (Q-15) | RULE-129, EC-230, FR-142, UC-042, US-122 | TC-458 |
| Account states, activation by hand, deletion with 30 days to undo, delete login, deactivation | BR-049, RULE-119..RULE-123, EC-209..EC-216, FR-130, FR-131, UC-037, UC-038, US-114, US-115, P-22 | TC-424..TC-434 |
| Admin portal, sub-admins, staff audit log, limits as settings | BR-047, RULE-115..RULE-117, RULE-124, EC-204..EC-206, EC-217, EC-218, FR-132..FR-134, FR-139, NFR-035, UC-038, UC-039, US-116, US-117 | TC-431..TC-438 |
| Logs page (ENH-038) | BR-052, RULE-125, EC-219..EC-221, FR-135, FR-136, NFR-034, UC-040, US-118 | TC-439..TC-443 |
| Tenant isolation | BR-048, RULE-118, EC-207, EC-208, FR-137, NFR-032, US-119 | TC-444..TC-446 |
| Knowledge scopes, export per account, organization "Delete everything" owner-only | RULE-126, RULE-127, EC-224, EC-225, FR-140, FR-141, UC-036, UC-021, US-120, US-121 | TC-446..TC-448, TC-463 |
| Platform owner's access to knowledge items (Q-16 exception) | BR-053, RULE-130, EC-226..EC-229, FR-143, FR-144, NFR-039, UC-043, US-123, US-124, P-24 | TC-459..TC-462 |
| Capacity step 1, growth, fairness, accessibility | BR-051, NFR-027..NFR-031, NFR-036, NFR-038 | TC-449..TC-454 |
| Today's data becomes account 1 | RULE-128 | TC-456 |
| Superseded or moved | BR-036, BR-037 (superseded); BR-030 (rewritten); FR-080, FR-081, FR-086, FR-087, FR-091, FR-092, FR-094 (superseded); FR-082..FR-085, FR-093 (Wave D); FR-088..FR-090 (Wave C2); US-091, US-092 (superseded by US-106..US-111); US-090 (Wave D) | — |
| Noted, unchanged IDs | BR-002, BR-014, BR-015, BR-020, BR-031..BR-035, BR-038..BR-040, RULE-012, RULE-042, RULE-062, RULE-063, RULE-065, RULE-067, FR-002, FR-003, FR-063, US-008, UC-001, UC-002, UC-003, UC-021 | — |

**CR-019 coverage check (on paper, 2026-12-16):** every new FR (FR-119..FR-144) maps to at least one US and one TC; every new US
(US-103..US-124) maps to at least one FR and one TC; every new RULE (RULE-100..RULE-130) and EC (EC-170..EC-231) has at least one TC;
every new NFR (NFR-027..NFR-039) has at least one TC; no existing FR, US, RULE or EC lost a link. The superseded v2 items (FR-080,
FR-081, FR-086, FR-087, FR-091, FR-092, FR-094, US-091, US-092) had no TCs. Counts after CR-019: business requirements 53 (42 + 11;
BR-036 and BR-037 superseded), business rules 127 v1 and Wave C IDs (96 + 31), edge cases 228 (166 + 62; EC-182 and EC-183 superseded), functional requirements 116
(90 + 26), non-functional 39 (26 + 13), use cases 43 (27 + 16; UC-041 superseded), user stories 101 (79 + 22; US-106 partly superseded), TCs 463 (379 + 84; 7 superseded: 4 earlier and TC-394..TC-396).

## 20. Change request CR-020 (Wave C design: tenancy, EU region, admin host, plans and the admin portal)

[CR-020](change-requests/CR-020-wave-c-design.md) designs the CR-019 requirements (phase 04 documents only). New IDs: **ADR-022..ADR-036**,
**API-130..API-197** (68 operations as designed on 2026-12-17; revision 3 adds API-198..API-213 and defers 13, see §20.1), Wave C job kinds, error codes and environment names. The API and
ADR columns of §1 are filled for FR-119..FR-144 and NFR-027..NFR-039. Nothing is built; every TC stays "Not run".

| Item | ADR | API |
|---|---|---|
| Tenant isolation (FR-137, NFR-032, US-119) | ADR-022 | Every regional endpoint; harness over 100 % of routes |
| Accounts, organizations, invitations, members, ownership, upgrade (FR-122..FR-125, FR-139) | ADR-023 | API-136, API-139, API-140, API-146..API-159 |
| Regions and global plane (FR-138, NFR-033); **revision 3: EU only** | ADR-024 (superseded by ADR-037), ADR-035 | API-130, API-136; API-193..API-197 deferred |
| Login, sessions, account switch (FR-121, FR-129); **revision 3: two hosts** | ADR-025 (superseded by ADR-038) | API-135, API-137, API-198..API-203; API-138, API-193, API-194 deferred |
| Sign-up (FR-119, FR-144); Google and Microsoft (FR-120) **deferred in revision 3** | ADR-026 (superseded by ADR-039) | API-130, API-131; API-132..API-134, API-141..API-143 deferred |
| Admin portal, staff, audit log, limits, usage per agent (FR-132..FR-134, FR-139, FR-142, NFR-035) | ADR-027 | API-167..API-173, API-178..API-184 (API-196 deferred) |
| Platform owner knowledge access (FR-143, NFR-039) | ADR-028 | API-174..API-177 |
| Agent catalogue and availability (FR-127, FR-128) | ADR-029 | API-161, API-162, API-187..API-192 |
| Knowledge scopes, export per account (FR-140, FR-141, US-120, US-121) | ADR-030 | API-163, API-164; API-102..API-104 changed |
| AI keys per account and member (FR-126, NFR-029, US-110, US-111) | ADR-031 | API-160; API-014..API-021 changed |
| Account states, delete account, delete and deactivate login (FR-130, FR-131) | ADR-032 | API-144, API-145, API-165, API-166, API-172, API-179 |
| Logs page (FR-135, FR-136, NFR-034) | ADR-033 | API-185, API-186 (API-195 deferred) |
| Fairness (NFR-036) | ADR-034 | — (job claim) |
| Capacity and hosting (NFR-027..NFR-031) | ADR-035 | — |
| Account 1 migration (RULE-128) | ADR-036 | — |

**CR-020 coverage check (on paper, 2026-12-17; revision 1 counts, see §20.1 for revision 3):** every FR-119..FR-144 maps to at least one API (26 / 26; FR-129, FR-137 and FR-141 through
existing or all regional endpoints) and at least one ADR (26 / 26); every NFR-027..NFR-039 maps to at least one ADR (13 / 13); every
API-130..API-197 maps to at least one US and one FR (68 / 68); every US-103..US-124 has at least one API (22 / 22; US-111 through
API-160 and the changed API-014..API-021, US-119 through every regional endpoint, US-121 through the changed API-102..API-104, US-124
through the terms acceptance of API-130 and API-134); no existing API or ADR lost a link. Counts after CR-020: ADRs 36 (21 + 15),
API operations 197 (129 + 68).

**Phase 07 design review of CR-020 (2026-12-18)** ([security-review.md §13](07-security/security-review.md)): SEC-054 (High, fixed:
re-authentication for API-174, API-181, API-182), **SEC-055 (High, open: staff step-up for the admin portal, owner decision D-W1 before
merge)**, SEC-056..SEC-063 (Medium, fixed: hand-off login CSRF, `ops.job` bound to the caller, control columns, `app_user` and
invitation policies, guards by `session_user`, sign-up squatting and Supabase switches, Microsoft `xms_edov`, staff sessions), SEC-064
and SEC-066 (Medium, partly fixed: cross-host re-auth → C2, separate staff host → C3), SEC-065 (Medium, owner decision D-W2: catalogue
publishing), SEC-067..SEC-075 (Low, fixed except SEC-074, owner decision D-W3), SEC-076 (Info, owner question D-W4), SEC-077 (Info,
partly fixed). Linked: ADR-022..ADR-028, ADR-030, ADR-034; API-174, API-179, API-181, API-182 (API-138 and API-193..API-197 were deferred by revision 3); RULE-103,
RULE-104, RULE-115..RULE-118, RULE-130; NFR-032, NFR-035, NFR-039. Conditions W-M1, W-M2, W-C1a..W-C7.

### 20.1 CR-020 revision 3 (owner decisions of 2026-12-18)

| Item | IDs | ADR | API | Test cases |
|---|---|---|---|---|
| EU only, no region choice | RULE-102, FR-138, NFR-033 (notes) | ADR-037 (supersedes ADR-024), ADR-035 amendment | API-130, API-136 (no region); API-138, API-193..API-197 deferred | TC-386..TC-388 (notes) |
| Customer host and admin host, idle 30 minutes | RULE-065, RULE-133, FR-063, FR-147, US-128, EC-236, EC-237, EC-239 | ADR-038 (supersedes ADR-025), ADR-027 amendment | API-198..API-203; API-168 deferred | TC-003 (note), TC-472..TC-474, TC-476 |
| Sign-up with e-mail and password only | RULE-101, RULE-103 (deferred), FR-119, FR-120 (deferred), US-103, US-104 (deferred), EC-177..EC-181 (deferred) | ADR-039 (supersedes ADR-026), ADR-004 amendment | API-130, API-131; API-132..API-134, API-141..API-143 deferred | TC-381 (note); TC-389..TC-393 deferred |
| Plans and trials | RULE-132, RULE-120, RULE-124, FR-146, FR-130, FR-139, US-127, EC-232, EC-233 | ADR-040, ADR-032 amendment | API-172, API-204..API-207 | TC-469..TC-471 |
| Web search per agent and limits | RULE-131, FR-145, US-125, US-126, EC-234, EC-235 | ADR-041, ADR-009 amendment | API-208..API-211 | TC-464..TC-468 |
| Catalogue drafts approved by the platform owner | RULE-114, FR-127, US-129, EC-238 | ADR-029 amendment | API-190, API-212, API-213 | TC-475 |
| Platform owner knowledge access (private and shared) | RULE-130, FR-143, US-123 | ADR-028 amendment | API-201, API-174..API-177 | TC-459..TC-461 |
| Own AI keys only | FR-126 | ADR-031 amendment | — | — |

**Coverage check revision 3 (on paper, 2026-12-18):** FR-145, FR-146 and FR-147 each map to at least one API, one ADR, one US and one TC
(3 / 3); US-125..US-129 each have at least one API and one TC (5 / 5); API-198..API-213 each map to at least one US and one FR (16 / 16);
RULE-131..RULE-133 and EC-232..EC-239 each have at least one TC. Counts after revision 3: ADRs 41 (36 + 5; ADR-024..ADR-026 superseded),
API operations 200 (197 + 16 − 13 deferred). The SEC-054..SEC-077 effects are listed in CR-020 §12.4 and confirmed in
[security-review.md §14.2](07-security/security-review.md).

**Phase 07 re-review of CR-020 revision 3 (2026-12-18)** ([security-review.md §14](07-security/security-review.md)): SEC-055 resolved
by design (W-M1 met); SEC-056, SEC-062, SEC-067 moot (deferred); SEC-063, SEC-064, SEC-065, SEC-066, SEC-074 resolved by design; SEC-076
resolved by owner decision; SEC-061 (b) kept, (a) and (c) moot; SEC-077 (a) fixed, (b) open (C2), (c) moot.

| SEC | Severity | Requirement / rule | ADR | API | Status | Condition |
|---|---|---|---|---|---|---|
| SEC-078 | Medium | RULE-013, RULE-015, RULE-069, RULE-131, RULE-012 | ADR-041 §2 | API-211 | Fixed (design); D-R1 answered yes by the owner on 2026-12-18 (R-M1 met) | W-C8 |
| SEC-079 | Medium | RULE-120, RULE-124, RULE-132, RULE-115 | ADR-040 §4, ADR-041 §3, ADR-027 | API-172, API-173, API-207, API-208 | Fixed (design) | W-C3c |
| SEC-080 | Low | RULE-133, RULE-066 | ADR-038 §3 | API-198 | Fixed (design) | W-C3c |
| SEC-081 | Low | RULE-133, NFR-004 | ADR-038 §5 | API-198..API-213 (`staffCookieAuth`) | Fixed (design) | W-C1c |
| SEC-082 | Low | RULE-065, RULE-133, EC-237, EC-239 | ADR-038 §2, §3 | API-044, API-201, API-203 | Fixed (design) | W-C2e, W-C3c |
| SEC-083 | Low | RULE-131, RULE-015, EC-234 | ADR-041 §3 | API-208, API-210 | Fixed (design) | W-C8 |
| SEC-084 | Low | RULE-132, EC-232, EC-233 | ADR-040 §2, ADR-022 | — | Fixed (design) | W-C7 |
| SEC-085 | Low | RULE-118, NFR-032, NFR-035 | ADR-022, ADR-037 §3 | — | Fixed (design) | W-C1a |
| SEC-086 | Medium | RULE-104, RULE-091, RULE-095, RULE-130, RULE-133, RULE-134 | ADR-038 §3, §3a | API-198..API-201, API-174, API-117, API-214..API-218 | **Resolved by owner decision** D-R2 (2026-12-18, CR-020 rev 3b); platform owner's own recovery: Q-10 open | W-C3c |
| SEC-087 | Info | RULE-130, NFR-035 | ADR-028, ADR-027 | API-174..API-177 | Open (optional, C3) | — |
| SEC-088 | Info | RULE-102, RULE-012, NFR-033 | ADR-037, ADR-035, ADR-041 | API-013 | Open (C1, lawyer's list) | — |
| SEC-089 | Medium | NFR-004 | ADR-003, ADR-022 | — | Fixed (TLS mandatory); certificate check open, before production | — |
| SEC-090 | Medium | RULE-120, RULE-132, EC-173, EC-252, EC-254 | ADR-040 §7 | API-131, API-227 | Fixed, verified in the build (`automatic-trial.test.ts`) | TC-499, TC-500 |
| SEC-091 | Medium | RULE-138, RULE-139, RULE-140, EC-256..EC-260, EC-262, EC-263 | ADR-040 §8 | API-229, API-153, API-230, API-231, API-232 | Fixed (design), verify in C3; payment part Wave D | TC-502, TC-503, TC-504, TC-505 |
| SEC-092 | Medium | RULE-141, RULE-115, RULE-116, EC-264, EC-266 | ADR-043 §2 | API-233, API-238 | Fixed, tested (portal part A) | TC-506, TC-507, TC-511 |
| SEC-093 | High | RULE-142, RULE-143, RULE-113, EC-267..EC-272 | ADR-043 §3, §4 | API-234..API-237, API-239 | Fixed, tested for the connections (portal part A); agent test with part B | TC-509, TC-510, TC-512 |
| SEC-094 | Medium | RULE-145, RULE-146, EC-276, EC-278 | ADR-044 §1, §2 | API-026, API-029, API-245, API-246 | Built and tested (portal part B1) | TC-515, TC-516, TC-521 |
| SEC-095 | High | RULE-147, RULE-085, EC-280, EC-282, EC-283 | ADR-044 §3, §4 | API-240..API-244 | Fixed (portal part B2) | TC-518, TC-519, TC-520 |
| SEC-096 | Medium | RULE-105, RULE-118, RULE-042 | ADR-030 (amendment) | API-100 | Fixed (CR-026 build 3) | TC-540 |
| SEC-097 | Low | RULE-118, NFR-032 | ADR-022 | — | Fixed (review of 2026-12-26): `20270114000000_wave_c_function_rights.sql`, `tenancy-c1.test.ts` | — |
| SEC-098 | High | RULE-165, RULE-118 | ADR-046 §2 | API-251..API-255 | Built and tested (security review §16) | TC-556 |
| SEC-099 | Medium | RULE-164, RULE-085, RULE-069 | ADR-046 §1, §2 | API-041, API-250 | Built and tested (security review §16) | TC-554, TC-556 |
| SEC-100 | Medium | RULE-167, RULE-116 | ADR-047 | — (server page) | Built and tested (security review §17) | TC-560 |

### 20.2 CR-020 revision 3b (owner answers of 2026-12-18, 20:54 UTC)

| Item | IDs | ADR | API | Test cases |
|---|---|---|---|---|
| D-R1: RULE-013 for platform search only; provider-search sentence in the privacy notice (answers Q-9) | RULE-013, RULE-012 (notes), FR-145 (note), SEC-078 | ADR-041 §2 | API-211 | TC-485 |
| D-R2: staff authenticator app only, one-time set-up link, app enrolment, sub-admin app reset | RULE-134, RULE-133, RULE-104 (notes), FR-148, FR-147 (note), US-130, US-131, US-128 (note), EC-240..EC-242, EC-244, SEC-086 | ADR-038 §3a, ADR-027, ADR-004, ADR-028, ADR-039 amendments | API-117, API-180, API-181, API-198..API-201, API-203, API-214..API-218 | TC-477, TC-478, TC-480..TC-484 |
| Q-7: trial defaults accepted as day-1 plan settings | RULE-132 | ADR-040 §1 | API-204..API-206 | TC-469 |
| Q-8: add-ons for searches and tasks, size and price by staff, expire with the plan period | RULE-135, RULE-026, RULE-124, RULE-131 (notes), FR-149, FR-145 (note), US-132, US-126 (note), EC-243 | ADR-040 §5, §5a, ADR-041 §3 | API-208..API-210 | TC-479, TC-466, TC-468 (notes) |
| Q-6 budget (open), Q-10 platform owner's backup codes (answered in revision 3c, §20.3) | NFR-011; RULE-134, EC-244 | ADR-035; ADR-038 §3a | — | TC-484 |

**Coverage check revision 3b (on paper, 2026-12-18):** FR-148 and FR-149 each map to at least one API, one ADR, one US and one TC (2 / 2);
US-130..US-132 each have at least one API and one TC (3 / 3); API-214..API-218 each map to at least one US and one FR (5 / 5);
RULE-134, RULE-135 and EC-240..EC-244 each have at least one TC. Counts after revision 3b: ADRs 41 (unchanged); API operations **205**
(200 + 5).

### 20.3 CR-020 revision 3c (owner answer to Q-10 of 2026-12-18, 22:29 UTC)

| Item | IDs | ADR | API | Test cases |
|---|---|---|---|---|
| Q-10 answered, wider than proposed: backup codes for every login that uses the authenticator app (customers, organization members, staff, sub-admins, the platform owner) | RULE-136, RULE-091, RULE-134 (notes), FR-150, FR-112, FR-148 (notes), US-133, US-134, US-131 (note), EC-244 (answered), EC-245..EC-247, OQ-30 (answered) | ADR-004 amendment CR-020 revision 3c, ADR-038 §3a, ADR-027 | API-003, API-007, API-117, API-119, API-124, API-127, API-199, API-201, API-216..API-218 (changed); API-219..API-222 (new) | TC-486..TC-492, TC-484 (note) |

**Coverage check revision 3c (on paper, 2026-12-18):** FR-150 maps to APIs, ADRs, US-133, US-134 and TC-486..TC-492 (1 / 1); US-133 and US-134
each have at least one API and one TC (2 / 2); API-219..API-222 each map to at least one US and one FR (4 / 4); RULE-136 and EC-245..EC-247
each have at least one TC. No new error code (existing codes and `AUTHENTICATOR_APP_REQUIRED`, listed after "CR-020 (when built):"). Counts after
revision 3c: ADRs 41 (unchanged); API operations **209** (205 + 4).

### 20.4 CR-020 revision 3d (owner decisions of 2026-12-18, 22:44 UTC)

| Item | IDs | ADR | API | Test cases |
|---|---|---|---|---|
| Staff and customer accounts are fully separate identities (same e-mail allowed; separate password, app, backup codes, sessions, reset) | RULE-137, RULE-100, RULE-133, RULE-134, RULE-136 (notes), FR-151, FR-147, FR-148, FR-150 (notes), US-135, US-128, US-130 (notes), EC-242 (changed), EC-248, EC-249, EC-251 | ADR-042; ADR-038 §3, §3a, §4; ADR-004, ADR-027, ADR-028, ADR-036, ADR-039 amendments | API-104, API-117, API-179, API-181..API-183, API-198..API-203, API-214..API-218, API-220..API-222; new API-223..API-225 | TC-483, TC-493, TC-494, TC-496, TC-497 |
| Re-enabling the authenticator app always creates a new secret and a new code set (customers and staff) | RULE-137, FR-151, FR-112 (note), EC-250 | ADR-004 rev 3d amendment §2; ADR-042 §3; ADR-038 §3a | API-117, API-118, API-119, API-216..API-218 | TC-495 |

**Coverage check revision 3d (on paper, 2026-12-18):** FR-151 maps to APIs, ADR-042, US-135 and TC-493..TC-497 (1 / 1); US-135 has at least one
API and one TC (1 / 1); API-223..API-225 each map to US-135 and FR-151 (3 / 3); RULE-137 and EC-248..EC-251 each have at least one TC. No new
error code. Counts after revision 3d: ADRs **42** (41 + ADR-042); API operations **212** (209 + 3).

## Coverage summary (filled in phase 08, 2026-12-12)

Source and method: [08-qa-uat/test-report.md](08-qa-uat/test-report.md) sections 4 and 6. A requirement counts as covered when at least
one of its TCs is named in a green automated test (CI and local runs) or has a recorded owner result. The per-row "TC status" column
above still reads "Not run" for historical rows; the test report is the authoritative result (270 TCs pass automated, 8 deferred to v2,
24 not named in an automated test: 3 owner results, 3 planned for phase 09, 18 partly run or not run, none failed).

| Metric | Count | Covered | % |
|---|---|---|---|
| Non-functional requirements with ≥1 passing TC (or a recorded owner acceptance) | 22 (CR-013 included) | 9 fully, 10 partly, 3 planned for phase 09 | 41 fully |
| Functional requirements with ≥1 passing TC | 80 (CR-011 and CR-012 included) | 80 | 100 |
| User stories with ≥1 passing TC | 69 (CR-011 and CR-012 included) | 69 | 100 |
| Business rules with ≥1 passing TC | 81 (CR-012 and CR-015 included) | 81 | 100 |
| Edge cases with ≥1 passing TC | 91 (CR-012, CR-014 and CR-015 included) | 90 (EC-090: TC-302 not run) | 98.9 |
