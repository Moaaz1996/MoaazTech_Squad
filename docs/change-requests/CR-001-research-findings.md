# Change Request CR-001 — Apply phase 02 findings and owner decisions to the Idea Brief

| Field | Value |
|---|---|
| Raised by | market-analyst (phase 02), decisions by the owner |
| Raised in phase | 02 |
| Date | 2026-11-21 |
| Affects approved phase(s) | 01 |
| Priority | High (phase 03 depends on it) |
| Status | Proposed (approved when this PR is merged) |

## 1. What is wrong or missing
Phase 02 research (`docs/02-research/market-research.md`) found facts that change the approved Idea Brief v0.3,
and the owner took decisions D1–D4 on 2026-11-21.

## 2. Why it matters (evidence)
- Meta's WhatsApp business terms ban general-purpose AI assistants since 15 Jan 2026 (phase 02 §9.2).
- WhatsApp pricing changed on 1 Oct 2026 (phase 02 §9.1).
- Claude and Gemini subscriptions can't be used by third-party apps; API keys or OpenRouter are needed (phase 02 §8).
- Investment advice in KSA needs a CMA licence (phase 02 §10).

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| Idea Brief | §4 Finance, HR | Only Legal has a disclaimer | Finance and HR get "information, not licensed advice"; Finance gives no personalised securities recommendations (D3) |
| Idea Brief | §4.6–4.7, §8 | Two-way chat with all agents on WhatsApp | WhatsApp = Coordinator only. **Telegram and Microsoft Teams added** as channels. Expert chat in web, Telegram and Teams where allowed (D1) |
| Idea Brief | §4.7 | No customer channel plan | Channel plan table: web (all customers, payments), Telegram (individuals), Teams (companies), WhatsApp (Coordinator only); payments only on the web app (owner request 2026-11-21) |
| Idea Brief | §4.9, §8 | "Connect your own AI account" | API key or OpenRouter; never Claude/Gemini subscription logins (D2) |
| Idea Brief | §6 | Monthly only | Monthly default + optional discounted annual plan for all tiers (D4) |
| Idea Brief | §9 | Compliance list | Adds the WhatsApp AI policy, Telegram/Teams terms, PDPL cross-border transfer, CMA rule |
| Idea Brief | §10 | A5, A6, R1, R2 | Updated with phase 02 facts; new risks R5 (WhatsApp AI policy), R6 (Telegram limits), R7 (Teams adoption) |

## 4. Impact
| Area | Impact |
|---|---|
| Requirements / stories / tests | Phase 03 writes requirements for 3 messaging channels (WhatsApp, Telegram, Teams) with different scopes |
| Design / API / data model | Phase 04 must design a channel layer and verify Telegram/Teams terms and costs |
| Code already written | None |
| Schedule / cost | More integration work for Telegram and Teams; costs expected to stay near zero (to confirm in phase 04) |

## 5. Affected IDs
Idea Brief sections 4, 6, 8, 9, 10. No BR/FR/US IDs exist yet.

## 6. Decision (owner)
Merging this CR PR = approval. Gate file `gates/01-idea.approved` revision bumped from 1 to 2.
