# Business Requirements Document (BRD) — <Product name>

| Version | Date | Author | Approved by | Status |
|---|---|---|---|---|
| 0.1 | YYYY-MM-DD | business-analyst | | Draft |

## 1. Purpose & background

## 2. Business objectives
| ID | Objective | KPI | Target |
|---|---|---|---|
| OBJ-01 | | | |

## 3. Stakeholders
| Stakeholder | Role | Interest / responsibility | RACI |
|---|---|---|---|

## 4. Scope
**In scope:** 
**Out of scope:** 

## 5. Business requirements
| ID | Requirement | Rationale | Priority (MoSCoW) | Source |
|---|---|---|---|---|
| BR-001 | | | Must | Idea brief §4 |

## 6. Business rules
Rules must be precise and testable (use numbers, units, "must / must not").

| ID | Rule | Applies to | Example | Exception |
|---|---|---|---|---|
| RULE-001 | An order total must be ≥ 10.00 (in the store currency) before checkout. | Checkout | 9.99 → blocked | Promo orders |

## 7. Edge cases
| ID | Scenario | Expected behaviour | Related rule/req |
|---|---|---|---|
| EC-001 | User submits the same payment twice within 5 s (double click) | Second request is ignored (idempotent), user sees one order | RULE-00x |

Checklist considered: empty/null, min/max/boundaries, duplicates, concurrency, timeouts & retries,
partial failure, permissions/roles, time zones/dates/DST, currency & rounding, localisation/RTL,
deleted/suspended entities, abuse/fraud, offline/slow network, large data volumes.

## 8. Assumptions

## 9. Constraints
(budget, timeline, legal/regulatory, technical, organisational)

## 10. Dependencies
(external systems, providers, third parties, other teams)

## 11. Glossary
| Term | Definition |
|---|---|

## 12. Open questions
| # | Question | Owner | Due | Answer |
|---|---|---|---|---|
