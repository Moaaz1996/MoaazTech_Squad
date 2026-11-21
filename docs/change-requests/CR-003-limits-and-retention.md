# Change Request CR-003 — Meeting audio limit, retention periods, image text extraction

| Field | Value |
|---|---|
| Raised by | business-analyst, from phase 04 (technical design) findings; decisions by the owner |
| Raised in phase | 04 |
| Date | 2026-11-21 |
| Affects approved phase(s) | 03 |
| Priority | Medium (phase 04 design uses these values) |
| Status | Proposed (approved by the owner on 2026-11-21; takes effect when this PR is merged) |

## 1. What is wrong or missing
Phase 04 design work found three gaps in the approved phase 03 requirements:
- **Meeting audio upload size.** RULE-011 limits documents to 25 MB, and RULE-034 limits meetings to 3 hours. No rule
  limits the file size of an uploaded meeting recording (FR-039).
- **Retention periods.** The BRD sets retention for chats (RULE-018), meeting audio (RULE-036) and Trash (RULE-064),
  but not for the security activity log (FR-067), decided KB proposals (FR-026) or notification history (FR-041).
- **Text in images.** RULE-011 allows PNG and JPG uploads but doesn't say how their text is read. Reading text in
  an image needs an AI model that can read images, and not every model the owner connects can do that.

## 2. Why it matters (evidence)
- Without a size limit, the design can't size storage or processing, and a very large file could fail with no clear message.
- Without retention periods, records would be kept forever. That goes against PDPL data minimisation (BR-018, NFR-007) and adds storage cost.
- Without a rule for images, the owner could believe an agent read an image when it didn't.

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| BRD | §6.2 RULE-011 | Covers document uploads only; no rule for image text | Points to RULE-073 for images and to RULE-071 for meeting audio |
| BRD | §6.2 (new) RULE-073 | — | Text in PNG/JPG is extracted only when the connected AI model can read images; otherwise the image is stored as "no text extracted" and the owner is told why |
| BRD | §6.7 (new) RULE-071 | — | Uploaded meeting audio: at most **300 MB** and at most 3 hours (RULE-034); the refusal names the limit exceeded |
| BRD | §6.12 (new) RULE-072 | — | Retention: security activity log **365 days**; decided KB proposals **90 days** after the decision; notification history **90 days**. KB items, reminders and tasks are never deleted with them |
| BRD | §7 (new) EC-061..EC-063 | — | Audio that breaks one limit only; image with a model that can't read images; KB item outlives its deleted proposal |
| PRD | FR-014, FR-026, FR-039, FR-041, FR-067 | No values | Values above added and linked to RULE-071..RULE-073 |
| User stories | US-019, US-027, US-038, US-039, US-057 | — | New Gherkin scenarios for the new rules |
| Use cases | UC-001, UC-007, UC-010, UC-015, UC-020 | — | New rules listed under "Business rules applied" |
| Test cases | — | Up to TC-183 | New TC-184..TC-191 |
| Traceability matrix | — | — | Regenerated |

## 4. Impact
| Area | Impact |
|---|---|
| Requirements / stories / tests | 3 new rules, 3 new edge cases, 5 FRs updated, 5 stories extended, 8 new tests. No story added or removed |
| Design / API / data model | Phase 04 applies the 300 MB limit, scheduled clean-up jobs for the three retention periods, and a check of whether the connected model can read images |
| Code already written | None |
| Schedule / cost | Small. Retention clean-up lowers storage use |

## 5. Affected IDs
- New: RULE-071, RULE-072, RULE-073; EC-061, EC-062, EC-063; TC-184..TC-191.
- Changed: RULE-011; FR-014, FR-026, FR-039, FR-041, FR-067; US-019, US-027, US-038, US-039, US-057;
  UC-001, UC-007, UC-010, UC-015, UC-020.

Open point (not part of this CR): if the owner later connects a model that can read images, should images uploaded
earlier have their text extracted again? Nothing is decided, so this CR adds no rule for it. It can be raised in phase 04 or later.

## 6. Decision (owner)
Approved by the owner on 2026-11-21. Merging this CR PR records the approval. Gate file `gates/03-analysis.approved`
revision bumped from 1 to 2.
