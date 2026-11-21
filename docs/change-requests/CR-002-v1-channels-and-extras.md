# Change Request CR-002 — v1 channels (web + Telegram) and extra v1 features

| Field | Value |
|---|---|
| Raised by | business-analyst (phase 03), decisions by the owner |
| Raised in phase | 03 |
| Date | 2026-11-21 |
| Affects approved phase(s) | 01 |
| Priority | High (phase 03 requirements depend on it) |
| Status | Proposed (approved when this PR is merged) |

## 1. What is wrong or missing
- The Idea Brief v0.4 puts WhatsApp (Coordinator only) and Microsoft Teams in v1. During phase 03 the owner decided
  that v1 uses only the **web app and Telegram**.
- Phase 03 added five v1 features that came from the market research, not from the brief's scope list: data export,
  out-of-date knowledge flags, usage dashboard, AI cost meter and security activity log. The owner agreed to list them.

## 2. Why it matters
- **WhatsApp:** the owner does not accept the remaining risk of Meta blocking the number under its ban on
  general-purpose AI assistants.
- **Teams:** the owner's personal Teams account can't install custom bots, and the work account needs admin approval.
- **Telegram** is free, allows all agents (subject to the phase 04 terms check), works with a personal account and is
  quickest to build.

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| Idea Brief | §4.6–4.7, channel plan | v1 = web, Telegram, Teams, WhatsApp | v1 = web + Telegram; WhatsApp and Teams = v2 |
| Idea Brief | §8 In scope | No extra features listed | Adds data export, out-of-date knowledge flags, usage dashboard + cost meter, security log |
| Idea Brief | §8 Out of scope | SMS | Adds WhatsApp and Teams (→ v2) |
| Idea Brief | §9 Budget | WhatsApp as the cost exception | Target ≤ $10/month in v1 (excluding AI usage) until phase 04 |
| Idea Brief | §10 A6 | v1 WhatsApp cost | Moved to v2 |

## 4. Impact
| Area | Impact |
|---|---|
| Requirements / stories / tests | Phase 03 relabels WhatsApp and Teams items as v2 (done in the phase 03 PR) |
| Design / API / data model | Phase 04 designs a channel layer that can add WhatsApp and Teams later |
| Code already written | None |
| Schedule / cost | Smaller v1; no paid channel in v1 |

## 5. Affected IDs
Idea Brief §4, §8, §9, §10. Phase 03 IDs are relabelled in the phase 03 PR.

## 6. Decision (owner)
Merging this CR PR = approval. Gate file `gates/01-idea.approved` revision bumped from 2 to 3.
