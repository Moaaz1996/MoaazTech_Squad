# Change Request CR-010 — Design aligned with CR-009 as built

| Field | Value |
|---|---|
| Raised by | developer (phase 08), written up for the solution-architect documents |
| Raised in phase | 08 |
| Date | 2026-12-05 |
| Affects approved phase(s) | 04 |
| Priority | Low (documents only; no behaviour change) |
| Status | Proposed |

> **Plain language summary for the owner**
>
> CR-009 was built in three PRs (#41, #43, #44). While building, the developer made a few small technical choices and found one
> sentence in the API description that still said "at most 1 question" although you decided "all clashes in one card, up to 5".
> This CR updates the approved design documents so they describe what is actually running. **It changes no code and no
> requirement**, and asks no new decision: the only open point (OQ-22) you already answered ("keep as built").

## 1. What is wrong or missing

1. `openapi.yaml` API-041 says a reply carries "at most 1" knowledge question; the schema (`maxItems: 5`) and the owner's
   decision D-8 say one card with up to 5 lines (DEV-115).
2. The phase 04 documents still mark CR-009 as "to be built" (openapi, api-documentation, sequence diagrams, architecture,
   ADR-003, ADR-012, ADR-019 status "Proposed").
3. Three job kinds used by the build are not in the design: `kb.chat_check` as its own job after the turn (DEV-111, DEV-112),
   `telegram.kb_question` (DEV-113) and the one-off `document.copy_object` (DEV-108).
4. `data-model.md` §2.6 says "designed, not applied", but both migrations are applied to staging
   (`20261204000000_knowledge_files_and_attachments`, 2026-12-04; `20261205000000_knowledge_chat_question`, 2026-12-05).
5. `DOCUMENT_NAME_EXISTS` is written after the `Codes:` list with the marker "CR-009 (when built)"; it is built (PR #41).

## 2. Why it matters (evidence)

The QA agent (phase 08) tests against the approved documents. Deviations DEV-105..DEV-116 in
`docs/05-development/progress.md` §4 mark three of these items "next CR".

## 3. Proposed change

| Document | Section | Current | Proposed |
|---|---|---|---|
| `openapi.yaml` | `info` (0.3.0 → **0.3.1**), API-041, API-110, API-111, API-112, two `409` responses | "at most 1"; "to be built"; "CR-009 (when built): DOCUMENT_NAME_EXISTS" | One card per reply, up to 5 lines, the rest counted in `moreKnowledgeQuestions` (D-8, DEV-115); checked after the reply by `kb.chat_check` (DEV-111, DEV-112); "built"; `DOCUMENT_NAME_EXISTS` in the `Codes:` list. **No schema change** |
| `api-documentation.md` | Version 0.8; error table; API-041, API-110, API-111, API-112 | Same as above | Same as above, plus the EC-079 retry (DEV-114) |
| `api-sequence-diagrams.md` | Version 0.6; CR-009 flows | "to be built" | Built; the in-chat flow names `kb.chat_check` and `telegram.kb_question` |
| `architecture.md` | Version 0.7; CR-009 summary; job kinds table | `kb.chat_check` "may run inside `chat.run_thread`; the developer chooses" | `kb.chat_check` as its own job after the turn; new rows `telegram.kb_question`, `document.copy_object` |
| `data-model.md` | Version 0.8; §2.6 | "designed, not applied" | Applied to staging as two migrations (names, dates); job kinds row |
| `adr/ADR-019` | Status; new amendment | Proposed | Accepted; "as built" amendment listing DEV-105..DEV-116 |
| `adr/ADR-012`, `adr/ADR-003` | CR-009 amendments | "To be built after CR-009 is merged" | Built; ADR-012 records one message with one row of buttons per line and the callback data format |
| `traceability-matrix.md` | Intro | — | CR-010 paragraph |
| `gates/04-design.approved` | `revision` | 7 | **8** (`# … CR-009, CR-010`) |

## 4. Impact

| Area | Impact |
|---|---|
| Requirements / stories / tests | None (phase 03 unchanged; gate 03 stays at revision 6) |
| Design / API / data model | Descriptions only; `openapi.yaml` 0.3.1 with no schema change; job kinds documented |
| Code already written | None changed; the documents now match PR #41, #43 and #44 |
| Schedule / cost | None |

## 5. Affected IDs

API-041, API-110, API-111, API-112 · ADR-003, ADR-012, ADR-019 · DEV-105..DEV-116 · RULE-078 (D-8) · EC-079

## 6. Decision (owner)

Merging this CR PR = approval. Gate file bumped: `gates/04-design.approved` revision 8. OQ-22 was answered on 2026-12-04
("keep as built", DEV-105).
