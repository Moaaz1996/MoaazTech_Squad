# Change Request CR-014 — Same knowledge-file name with identical content: always ask Replace or Cancel

| Field | Value |
|---|---|
| Raised by | Owner (decision on DEF-032, GitHub issue #66, 2026-12-11). Written up by the business-analyst |
| Raised in phase | 08 (UAT-10) |
| Date | 2026-12-11 |
| Affects approved phase(s) | 03, 04 |
| Priority | Medium (blocks UAT-10; no data is harmed) |
| Status | Proposed |

> **Summary for the owner**
>
> When you add a knowledge file whose name is already in your list, the app should ask **"‹name› already exists. Replace or
> Cancel?"**. On staging the question did not appear when you picked **the same unchanged file** again (DEF-032). The app
> first checked whether the content was identical and, if it was, silently kept the old file. Your decision of 2026-12-11:
> **always ask, even when the content is identical.**
>
> This CR updates the approved documents to match:
>
> - **Same name, identical content.** The question always appears. **Cancel** changes nothing. **Replace** finishes at once:
>   the content is the same, so nothing is uploaded, nothing is read again and no AI is used. The file, its knowledge items
>   and its agents stay as they are, nothing goes to the Trash, and you see "‹name› replaced. The content was identical, so
>   nothing in your knowledge changed." (proposed answer to Q-1)
> - **Same content, different name: no change to the rule.** The existing file is reused under its own name, as approved in
>   CR-009 (EC-023, OQ-20). The only change is the message: today it wrongly says "Adding to knowledge". It will say "This file
>   is already in your knowledge as ‹name›. Nothing new was added." (Q-6)
> - Three rare cases get a clear rule (Q-3..Q-5), plus 5 new test cases (TC-290..TC-294).
> - **No code is changed by this CR.** The fix comes in a separate `fix/DEF-032` PR after you merge this one.
>
> Six questions are in §7. Each has a proposed answer. Merging this PR accepts every proposed answer you did not change.

## 1. What is wrong or missing

The approved documents put the identical-content reuse (EC-023) **before** the name check (RULE-077), and the code was built
that way:

- BRD RULE-077, "Exceptions" column: "An identical file (same content) is reused under its existing name (EC-023)".
- Process P-10: `SAME{"Identical to a live knowledge file? EC-023"}` comes before `NAME{"Name held by a live knowledge file?"}`.
- UC-023 alternative flow 2d, API-046 ("Same `sha256` already stored → existing document returned, no upload (EC-023)") and the
  upload sequence diagram say the same thing.
- Code: `src/modules/documents/service.ts` `knowledgeSlot()` returns the identical live file (`200`, `duplicate: true`,
  `upload: null`) before the name is checked. The comment says "No name is claimed, so ENH-005 has nothing to check".
- Test: `tests/integration/document-names.test.ts`, "ENH-005 EC-023 the identical file uploaded again is still reused (no name is
  claimed)", expects this `200`.
- `src/components/knowledge-files.tsx` ignores `duplicate` and shows "Adding to knowledge…" although nothing was added.

Other approved texts say the question comes for **any** taken name (RULE-077 main text, EC-068, TC-225, US-060 "Name taken asks
first"). So the documents contradict each other, and the owner's most natural UAT step (pick the same file again) hit the
contradiction.

## 2. Why it matters (evidence)

- DEF-032 (issue #66), UAT-10 on staging (commit 777a85e), 2026-12-11: no Replace or Cancel dialog, only the "Adding to
  knowledge" toast; the list still showed one `QA-notes.md`. Reproduced at integration level by the test above.
- Owner decision 2026-12-11: same name → **always** Replace or Cancel (ENH-005, API-046 `409` and `replaceDocumentId`, API-107
  `?replace=true`), **even if the content is byte-identical**.
- CLAUDE.md rule 2.7: business rules, edge cases, stories, tests and API documents are approved deliverables. A CR is needed
  before the code changes.

### 2.1 What the design allows (why Q-1 proposes "no re-processing")

The database has one stored knowledge row per content per account: unique index `document_knowledge_sha256_uk
(account_id, sha256) where purpose = 'knowledge'` (data-model §2.6, migration `20261204000000`). It **also covers files in the
Trash**. So a real second upload of identical bytes is impossible without a migration. It would also give the same visible
result: same text, same sections. RULE-020 / DEV-103 already skip sections that match items from the same file. The sensible
design is to **reuse the stored row**, as the build already does for a same-name copy that comes back from the Trash (test
"ENH-005 EC-023 replacing with a stored copy from the Trash finishes at once").

## 3. Proposed change

### 3.1 Rules (proposed answers of §7 included)

| Case | Before (as approved and built) | After (CR-014) |
|---|---|---|
| A. Same name, identical content to the file holding the name | Silently reused, `200`, no question | `409 DOCUMENT_NAME_EXISTS` → "Replace or Cancel?". Cancel: nothing changes. Replace: `200` at once, nothing uploaded or re-processed, file, items and access unchanged, nothing to the Trash, name takes the new spelling, message (EC-087) |
| B. Same name, new content | Replace or Cancel; Replace uploads, checks, swaps | **Unchanged** |
| C. Different, free name, identical content to a live knowledge file | Existing file reused under its own name, no name claimed (EC-023, OQ-20); toast wrongly says "Adding to knowledge" | **Rule unchanged**; message "This file is already in your knowledge as ‹name›. Nothing new was added." (Q-6) |
| D. Taken name, content identical to **another** live file | Silently reused (content checked first) | Question first; Replace changes nothing and names the file that holds the content (EC-088, Q-3) |
| E. Taken name, content identical to a file **in the Trash** | Built: the trashed copy comes back under **its own** name; the question is asked only if that name is taken | Question for the new name first; Replace restores the trashed file under the **new** name and replaces the live one at once (EC-089, Q-4) |
| F. An earlier upload of the same file never finished (`awaiting_upload`, `failed`) | The same slot is reopened; no question | **Unchanged** (Q-5); now written in RULE-077 |
| G. Restore from the Trash into a taken name (API-107 `replace=true`) | Replace or Cancel | **Unchanged.** A trashed file can never have the same content as a live knowledge file (one stored row per content), so cases A, D and E cannot occur on restore |
| H. Chat attachments | Any name; identical reused only within the same conversation | **Unchanged** (RULE-074, EC-065, EC-067) |

### 3.2 Exact text changes

| Document | Section | Before | After |
|---|---|---|---|
| `03-analysis/BRD.md` | Version table | last row 0.7 (CR-012) | new row **0.8** (CR-014) |
| `03-analysis/BRD.md` | RULE-011 | "an identical **knowledge file** reuses the existing knowledge file;" | "an identical **knowledge file** reuses the existing knowledge file (**CR-014:** only after the name check of RULE-077; under a name a live knowledge file holds, the owner is asked Replace or Cancel first, even when the content is identical, EC-087);" |
| `03-analysis/BRD.md` | RULE-077, rule text (appended after "…exactly one succeeds (ENH-005, DEV-104).") | — | "**CR-014 (owner decision 2026-12-11, DEF-032):** the name is checked **first**, so a taken name asks Replace or Cancel **even when the new file is byte-identical** to a knowledge file. **Replace with content identical to the file that holds the name** completes at once: nothing is uploaded and nothing is extracted or checked again; the stored file, its knowledge items and its agent access stay as they are, nothing goes to the Trash, the file takes the name as spelled in the new upload, and the owner is told the content was identical (EC-087). Replace with content identical to **another** live knowledge file changes nothing and names that file (EC-088); with content identical to a knowledge file **in the Trash**, that file comes back under the new name and replaces the live one as above (EC-089). An earlier upload of the same file that never finished is not a name clash: the upload continues." |
| `03-analysis/BRD.md` | RULE-077, example | "Upload "BA_SKILL.md" again with new content → … all knowledge kept" | same, plus: "Pick the unchanged "QA-notes.md" again → the same question; Replace → "QA-notes.md replaced. The content was identical, so nothing in your knowledge changed."" |
| `03-analysis/BRD.md` | RULE-077, exceptions | "An identical file (same content) is reused under its existing name (EC-023)" | "An identical file (same content) under **another, free** name is reused under its existing name and claims no name (EC-023)" |
| `03-analysis/BRD.md` | EC-023 | "Existing copy reused; not stored twice \| RULE-011" | "Existing copy reused; not stored twice. A knowledge file under another, free name: the existing file is reused under its own name, no name is claimed, and the owner is told "This file is already in your knowledge as ‹name›. Nothing new was added." **CR-014:** a knowledge file under a name a live knowledge file holds asks Replace or Cancel first, even when identical (EC-087) \| RULE-011, RULE-077" |
| `03-analysis/BRD.md` | §7 Edge cases | ends at EC-086 | **EC-087** (same name, byte-identical), **EC-088** (taken name, content of another live file), **EC-089** (taken name, content of a file in the Trash); full text in the BRD |
| `03-analysis/BRD.md` | §12 Open questions | ends at OQ-21 | **OQ-23**: points to §7 of this CR (OQ-22 is already used in `progress.md`) |
| `03-analysis/PRD.md` | Version table; FR-097 | "ask "Replace or Cancel?" when a taken name is added or …"; acceptance "Same name → dialog; …" | "ask "Replace or Cancel?" when a taken name is added (**CR-014: also when the content is identical**) or …" + "CR-014: a Replace whose content is identical to the file holding the name completes at once, with nothing uploaded or re-processed (EC-087..EC-089)."; acceptance "Same name → dialog, also for an identical file; …"; row 0.9 |
| `03-analysis/use-cases.md` | UC-023 | Related ends "EC-078, US-058…"; 2a "(EC-068). Cancel → nothing changes."; 2d "Identical file (same content) as a live knowledge file → reused under its existing name (EC-023)." | Related adds EC-087..EC-089; 2a adds "**also when the content is identical** (CR-014, EC-087)"; 2d limited to "under **another, free** name … the owner is told "This file is already in your knowledge as ‹name›""; new **2f** (EC-087) and **2g** (EC-088, EC-089) |
| `03-analysis/process-diagrams.md` | P-10 | CHK → SAME (identical?) → NAME (taken?) | CHK → **NAME first** → (free) SAME → reuse or upload; (taken, also identical) ASK → Replace → **IDC** "Content identical to a stored knowledge file?" with the EC-087, EC-088, EC-089 and "No" branches; CR-014 note under the heading |
| `03-analysis/user-stories.md` | US-019 "Duplicate upload (EC-023)" | 2 lines | adds "And for a knowledge file whose name a live knowledge file holds, I am asked Replace or Cancel first (RULE-077, US-060, CR-014)" |
| `03-analysis/user-stories.md` | US-060 | Linked ends "EC-078, UC-023"; scenario "Identical file (EC-023)" | Linked adds EC-087..EC-089; scenario renamed "Identical file under another name (EC-023)" with the message; new scenarios "Same name, identical content (EC-087)", "Same name, content already in another file (EC-088)", "Same name, content of a file in the Trash (EC-089)" |
| `03-analysis/test-cases.md` | Intro; TC-062; TC-225; TC-241; §6a | — | CR-014 note; TC-062 step 1 expects the `200` and the "already in your knowledge" message, not "Adding to knowledge"; TC-225 test data adds a byte-identical "BA_SKILL.md"; TC-241 test data must differ in bytes (byte-identical is TC-290) and step 1 chooses Replace; **TC-290..TC-294** added (§3.3) |
| `04-design/api-documentation.md` | Version table; API-046; API-107 | "Same `sha256` already stored → existing document returned, no upload (EC-023)."; `200` "Identical file already stored; reused" | Row 0.11; reuse runs "for `purpose = knowledge` … only when the name is free or after Replace"; the `409` "is also returned when the bytes are identical to the file holding the name (EC-087)"; with `replaceDocumentId`, identical content → `200`, `duplicate: true`, `upload: null`, no new row, object or job, cases (a) EC-087, (b) EC-088 (`document.id` ≠ `replaceDocumentId`), (c) EC-089; unfinished upload reopened; `200` text adds "also a Replace with identical content". API-107: note "no change", with the reason |
| `04-design/openapi.yaml` | `info.version`; `info.description`; API-046 `description`, `200`; `UploadUrlRequest.replaceDocumentId` | 0.4.0; texts as above | **0.4.1**; CR-014 paragraph; same rules as the API documentation. **Descriptions only, no schema change**; Redocly lint clean |
| `04-design/api-sequence-diagrams.md` | Version table; "Document upload, KB indexing"; "Knowledge file upload with Replace or Cancel" | `else same sha256 already stored (EC-023)`; Replace always → `201` | Row 0.8; reuse branch "for a knowledge file only when its name is free"; Replace branch split into same sha256 as the replaced file (`200`, EC-087) / as another live file (`200`, EC-088) / as a file in the Trash (restore, `200`, EC-089) / new content (`201`); a "name free, same sha256" branch (EC-023 message) |
| `04-design/data-model.md` | Version table; §2.6 "Duplicate indexes per kind" | index text only | Row 0.11; adds "the knowledge index also covers files in the Trash, so one content has one stored knowledge row; a Replace with identical content (EC-087..EC-089) reuses that row and needs no schema change" |
| `04-design/adr/ADR-019-knowledge-files-and-attachments.md` | New "Amendment (CR-014)" | — | Name check first; identical Replace reuses the stored row; rejected alternative (a real second upload); no schema or shape change |
| `04-design/architecture.md`, `adr/ADR-006-file-storage.md` | — | Checked | **No change.** "dedupe" and "duplicates are reused without uploading twice" stay true |
| `traceability-matrix.md` | Intro; FR-097 row; RULE-011, RULE-077, EC-023 rows; EC-087..EC-089 rows; new §14; coverage summary | FR-097 row had no TC column (cells shifted) | CR-014 paragraph; FR-097 row gets its TC column (TC-225..TC-231, TC-290..TC-294), DEF-032 and CR-014; new links; §14 map; edge cases 83 → 86 |
| `gates/03-analysis.approved` | `revision` | 9 | **10** |
| `gates/04-design.approved` | `revision` | 10 | **11** |

### 3.3 New test cases

Full rows in [test-cases.md §6a](../03-analysis/test-cases.md#6a-knowledge-files-chat-attachments-and-knowledge-questions-cr-009).
Highest TC before this CR: TC-289 (CR-013). No other branch uses TC-290 or higher.

| TC | Covers | What it proves | Automation |
|---|---|---|---|
| TC-290 | EC-087, RULE-077, RULE-011, EC-023 | Identical file under its own name: `409` first; Cancel changes nothing; Replace `200`, same id, no row, object, job, AI call, item, suggestion or Trash entry; a different letter case renames the file | Integration |
| TC-291 | EC-087, EC-023 (UAT-10) | In the browser, Arabic and English: the dialog appears for the same file; Replace message; one file, same item count; **no "Adding to knowledge" message** when nothing was added; the same content under another name shows "already in your knowledge" | E2E |
| TC-292 | EC-088 | Taken name, content of another live file: Replace changes nothing and names the other file | Integration |
| TC-293 | EC-089, RULE-064 | Taken name, content of a trashed file: Replace restores it under the new name, the live file (file only) to the Trash, all items kept | Integration |
| TC-294 | RULE-077 (unfinished upload) | An unfinished upload of the same file is reopened without a question | Integration |

Updated: TC-062 (message for case C), TC-225 (adds a byte-identical copy as test data), TC-241 (needs different bytes with the
same sections; byte-identical is TC-290).

## 4. Impact

| Area | Impact |
|---|---|
| Requirements / stories / tests | RULE-011, RULE-077, EC-023, FR-097, UC-023, P-10, US-019, US-060 updated; EC-087..EC-089 and TC-290..TC-294 added; TC-062, TC-225, TC-241 updated. No new BR, FR, US or API. 294 TCs (286 v1); 86 v1 edge cases |
| Design / API / data model | API-046 behaviour and descriptions; contract 0.4.1, **no schema change**, no new error code (cases A, D and E use the existing `200` + `duplicate` response). API-107 unchanged. **No migration** |
| Code already written | Changed later in a separate `fix/DEF-032` PR (§8), not in this CR |
| Cost / AI use | Case A uses no AI and no storage (it is cheaper than a real re-upload) |
| Schedule | UAT-10 is re-run after the fix PR is merged and deployed to staging |

## 5. Affected IDs

Changed: RULE-011, RULE-077, EC-023, FR-097, UC-023, US-019, US-060, TC-062, TC-225, TC-241, API-046, ADR-019 (amendment),
P-10. New: EC-087, EC-088, EC-089, TC-290, TC-291, TC-292, TC-293, TC-294. Linked, unchanged: ENH-005, DEF-032, BR-041,
RULE-020, RULE-064, RULE-074, EC-065, EC-067, EC-068, EC-071, EC-072, API-107, API-115, DEV-103, DEV-104, DEV-105.

## 6. Out of scope

- Same content under a different, free name: the rule stays as approved in CR-009 (EC-023, OQ-20). Only the message changes (Q-6).
- Chat attachments (RULE-074, EC-065, EC-067): unchanged.
- Restore and bulk restore (API-107, API-115): unchanged (§3.1 G).
- A real second upload of identical bytes (would need a migration): rejected unless the owner chooses it in Q-1.

## 7. Open questions for the owner

Merging this PR accepts the proposed answers unless you answer otherwise in the PR.

| # | Question | Proposed answer |
|---|---|---|
| Q-1 | You choose **Replace** for a file with the same name and **identical** content. Should the app really upload and read the file again, or finish at once? | **Finish at once.** The content is the same, so the app reuses what it already has: nothing is uploaded, nothing is read again, no AI is used, no suggestions appear. The file, its knowledge items and its agents stay as they are, and nothing goes to the Trash. A real re-upload would need a database change, cost an extra read of the file and put an identical copy in the Trash, and you would see the same result (§2.1) |
| Q-2 | If the new name differs only in letter case (you pick `qa-notes.md`, the list has `QA-notes.md`) and you choose Replace, which spelling stays? | **The new spelling**, as with any Replace. The content and knowledge are unchanged |
| Q-3 | The name is taken by file A, but the content is identical to another file B with a different name. What happens? | **Ask first** (your rule: a taken name always asks). Replace then changes nothing and says "This content is already in your knowledge as ‹B›. Nothing was changed." The app keeps only one copy of each content, so A cannot become a second copy of B |
| Q-4 | The name is taken, and the content is identical to a file in the **Trash**. What happens? | **Ask first.** Replace brings the trashed file back **under the new name** and replaces the live one at once: the live file (file only) goes to the Trash and its items stay, linked to the restored file. Nothing is uploaded or read again. This is how a same-name copy from the Trash already works |
| Q-5 | An earlier upload of the same file never finished (for example the connection dropped). You pick the file again. Should this ask Replace or Cancel? | **No.** It is the same upload trying again, not a second file, so the upload simply continues (as built today) |
| Q-6 | Wording of the messages | **English / Arabic:** (1) EC-087: "‹name› replaced. The content was identical, so nothing in your knowledge changed." / «تم استبدال ‹name›. المحتوى مطابق، فلم يتغيّر شيء في معرفتك.» (2) EC-088: "This content is already in your knowledge as ‹name›. Nothing was changed." / «هذا المحتوى موجود في معرفتك باسم ‹name›. لم يتغيّر شيء.» (3) EC-023 (same content, another name): "This file is already in your knowledge as ‹name›. Nothing new was added." / «هذا الملف موجود في معرفتك باسم ‹name›. لم تُضف معرفة جديدة.» "Adding to knowledge…" is shown only when something is really being added |

> **Amended by CR-015 (2026-12-11, DEF-037, issue #75):** message (3) of Q-6 now reads "This **content** is already in your
> knowledge as ‹name›. Nothing new was added." / «هذا المحتوى موجود في معرفتك باسم ‹name›. لم تُضف معرفة جديدة.» The rule is unchanged.

## 8. Notes for the build PR (`fix/DEF-032`, after this CR is merged)

The developer must, in one PR that references DEF-032, EC-087..EC-089 and TC-290..TC-294:

1. `src/modules/documents/service.ts` `knowledgeSlot()`: check the **name first** (under the existing per-account lock), then the
   identical content; implement cases A, D, E and F of §3.1 with the existing `200` / `duplicate` response and no new row, object
   or job. Update the code comment that says "No name is claimed, so ENH-005 has nothing to check".
2. **Update the EC-023 integration test** `tests/integration/document-names.test.ts`, "ENH-005 EC-023 the identical file uploaded
   again is still reused (no name is claimed)". It must now expect `409 DOCUMENT_NAME_EXISTS`, then `200` with the same id after
   Replace (rename it to TC-290). Add TC-292, TC-293 and TC-294 there. The concurrency tests in
   `tests/supabase/document-names.test.ts` use different content and should stay green.
3. **Add an e2e test** for the identical-file case (TC-291) next to `tests/e2e/18-document-names.spec.ts`. Today's test
   "ENH-005 the same file name asks Replace or Cancel…" uploads different content, which is why it missed DEF-032. Cover
   Arabic and English, the dialog, Cancel, Replace with the message, and no "Adding to knowledge" toast.
4. `src/components/knowledge-files.tsx`: read `duplicate` (and compare `document.id` with `replaceDocumentId`) to show the Q-6
   messages instead of "Adding to knowledge"; new message keys in both languages (`npm run lint:i18n`).
5. Update `docs/05-development/progress.md`, the FR-097 Code column of the traceability matrix, and close DEF-032 after UAT-10
   passes on staging. No migration, so nothing for staging except the deploy.

## 9. Decision (owner)

Merging this CR PR approves the changes and the proposed answers in §7 that you did not change. Gate file(s) `revision:`
bumped: `03-analysis` 9 → **10**, `04-design` 10 → **11**.
