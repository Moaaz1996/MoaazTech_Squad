# ADR-012 — Telegram: Bot API webhook (grammY) with linking codes; expert access allowed by terms

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Deciders | The owner, solution-architect |
| Related | FR-043, FR-045, FR-047, FR-048, NFR-002, NFR-019, RULE-002, RULE-042, RULE-043, RULE-045, EC-009, EC-054, EC-057 |

## Context
Telegram is the v1 messaging channel: Coordinator commands, notifications, and expert agents if Telegram's terms allow
(RULE-043, default off until checked). v2 uses one bot for all customers (FR-088). Phase 04 must check terms and limits.

## Options considered
| Criterion (weight) | Webhook bot (grammY) in the app | Long-polling worker | Third-party bot platform |
|---|---|---|---|
| Fit to NFRs (×3) | 5 | 4 | 3 |
| Cost at launch / at scale (×2) | 5 | 2 | 3 |
| Time to market (×2) | 5 | 4 | 4 |
| Team skills / hiring (×2) | 4 | 4 | 3 |
| Security & compliance (×3) | 5 | 4 | 2 |
| Lock-in / portability (×1) | 4 | 4 | 1 |
| Ecosystem & maturity (×1) | 4 | 4 | 3 |
| **Weighted score** (max 70) | **66** | **52** | **39** |

Scores 1 (poor) – 5 (excellent).

See also [tech-options.md](../tech-options.md) for the plain-language comparison and sources.

## Decision
We will run a **webhook bot**: Telegram → `POST /api/v1/channels/telegram/webhook` (`API-100`), verified by the
`X-Telegram-Bot-Api-Secret-Token` header (constant-time compare) and de-duplicated by `update_id`. The handler only
acknowledges and enqueues (`inbound_message` job), replying within Telegram's timeout. **Linking:** the web app issues a
one-time code (10 min, single use, stored hashed, RULE-042) shown as a deep link `t.me/<bot>?start=<code>`; the bot
binds the chat to the account. Unlinked chats get one generic reply per 24 h and nothing else (EC-009). **Sending:** a
per-chat limiter (≤ 1 msg/s, global ≤ 25 msg/s), honouring `retry_after` on 429; long answers → ≤ 1,000-character summary +
link (RULE-045) when over 4,000 characters. **Terms finding:** no ban on AI assistant bots was found; bots must publish a privacy
policy and must not use Telegram data to train AI. We comply; expert access may be switched ON by the owner after reading
the terms (partly verified, see tech-options §4.12). Voice notes sent on Telegram are out of v1 scope (text only).

## Consequences
- Positive:
- No server; the same domain layer as the web app; v2-ready mapping of chats to accounts.
- Negative / trade-offs:
- Telegram stores bot chats on its servers (not end-to-end encrypted): noted in the processor list and the privacy page.
- Terms could change; the RULE-043 switch lets the owner turn experts off instantly.
- Follow-ups:
- **Owner decision (2026-11-21):** expert agents are **ON in v1**. The terms check is done (partly verified, see tech-options §4.12); the owner turns expert access on in settings after reading the terms, and RULE-043 keeps the switch to turn it off at once.
- Phase 05 task: publish a privacy policy page (bot + app; Telegram requirement and PDPL transparency) and link it from the bot description.
- Phase 05 task: guarantee no Telegram data is used to train or develop AI models (provider no-training settings per RULE-061; no training/fine-tuning features).
- Phase 05: staging bot and production bot are separate (two tokens).
- Phase 09: set webhook with `secret_token`, `allowed_updates=["message","callback_query"]`.
