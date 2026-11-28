# Change Request CR-006 — Record the phase 06 API additions in the phase 04 approval

| Field | Value |
|---|---|
| Raised by | code-reviewer (phase 06), decided by the owner |
| Raised in phase | 06 |
| Date | 2026-11-27 |
| Affects approved phase(s) | 04 |
| Priority | Low (record-keeping) |
| Status | Proposed (approved when this PR is merged) |

## 1. What is wrong or missing
The owner approved two API additions in CR-005 §6.1 (2026-11-27), to be built in phase 06:
1. API-024 (usage) returns `audioSeconds`, `perModel[]` and `perDay[]`, the figures the Usage page already shows.
2. The Meeting schema returns `failureCode` (null unless the meeting failed; DEV-58).

The phase 06 PR (#21) adds them to `docs/04-design/openapi.yaml`, `api-documentation.md` and `data-model.md`. Under the
gate rules a phase 06 branch may only change its own gate file, so the phase 04 approval file needs a separate change request.

## 2. Why it matters
Gate rule 7: an approved phase's documents change only through a CR that bumps that phase's gate revision.

## 3. Proposed change
| Document | Section | Change |
|---|---|---|
| `gates/04-design.approved` | `revision` | 3 → 4 (`# CR-004, CR-005, CR-006`) |
| `docs/04-design/adr/ADR-010-ai-gateway.md` | New amendment section | Cost of a call: owner price first, then the provider-reported cost, then 0 (DEF-006, DEV-97; owner decision 2026-11-27) |

The document changes themselves are in PR #21. Both additions are additive; `openapi.yaml` stays at version 0.2.0.

## 4. Impact
| Area | Impact |
|---|---|
| Requirements / stories / tests | None (tests are in PR #21) |
| Design / API / data model | Two additive response fields, already owner-approved |
| Code | None in this PR |
| Schedule / cost | None |

## 5. Affected IDs
DEF-006, DEV-97, ADR-010, RULE-054.
API-024, the Meeting schema (returned by the meeting endpoints API-083..API-088), DEV-58, DEV-90.

## 6. Decision (owner)
The owner asked for this CR on 2026-11-27. Merge it together with, or right after, the phase 06 PR (#21).
