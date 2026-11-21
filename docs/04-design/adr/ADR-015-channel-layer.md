# ADR-015 — Channel layer: one ChannelAdapter interface for in-app, email and Telegram (WhatsApp/Teams in v2)

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Deciders | The owner, solution-architect |
| Related | FR-040..FR-048, NFR-016, RULE-002, RULE-038, RULE-042..RULE-046, BR-040 |

## Context
v1 channels: in-app, email, Telegram. v2 adds WhatsApp (Coordinator only, 24-h window, templates, daily cap, RULE-039..041)
and Teams. Adding a channel must not change agents (NFR-016). Delivery rules are channel-independent: per-type channel
choice with in-app always on (RULE-038), retries and fallback (RULE-044), length limits (RULE-045).

## Options considered
| Criterion (weight) | Adapter interface + notification service | Per-channel code paths | Third-party notification hub |
|---|---|---|---|
| Fit to NFRs (×3) | 5 | 3 | 4 |
| Cost at launch / at scale (×2) | 5 | 5 | 3 |
| Time to market (×2) | 4 | 5 | 4 |
| Team skills / hiring (×2) | 4 | 4 | 4 |
| Security & compliance (×3) | 5 | 3 | 3 |
| Lock-in / portability (×1) | 5 | 3 | 2 |
| Ecosystem & maturity (×1) | 4 | 3 | 4 |
| **Weighted score** (max 70) | **65** | **52** | **49** |

Scores 1 (poor) – 5 (excellent).

See also [tech-options.md](../tech-options.md) for the plain-language comparison and sources.

## Decision
Two directions, one interface:
- **Outbound:** `NotificationService.notify(type, payload)` stores a `notification` (in-app, always) and one
  `notification_delivery` per enabled channel, then enqueues a `deliver` job per delivery. Each `ChannelAdapter` declares
  `capabilities` (maxTextLength, supportsButtons, expertAgentsAllowed, windowRules, dailyCap) and implements
  `send(rendered) → {ok | retryable | permanent}`. Retries per RULE-044; on final failure → fallback to email (if not the failing one) + in-app, failure visible (FR-041).
- **Inbound:** adapters normalise messages into `InboundMessage {channel, linkId, text, replyTo}`; the shared
  `ConversationService` applies RULE-002 (no mention → previous addressee, else Coordinator), RULE-043 (expert access switch) and
  quick commands (FR-048), using the same routing code as the web app.
WhatsApp/Teams adapters in v2 plug in with their own capability flags (`coordinatorOnly`, `requiresOptIn`, `templateOutsideWindow`).

## Consequences
- Positive:
- Channels are additive; every rule is tested once.
- Negative / trade-offs:
- Small abstraction cost now.
- Follow-ups:
- v2 design: WhatsApp template catalogue and opt-in records.
