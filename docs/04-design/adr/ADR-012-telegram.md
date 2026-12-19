# ADR-012 — Telegram: Bot API webhook (grammY) with linking codes; expert access allowed by terms

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Amended | CR-005 (2026-11-27), see the amendment at the end; CR-020 (2026-12-17, proposed); CR-020 revision 3 (2026-12-18, proposed) |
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

## Amendment (CR-005, 2026-11-27): Own Bot API client instead of grammY; Telegram behaviours

Status stays **Accepted**. Phase 05 built this decision with the changes below (deviation numbers DEV-xx in
`docs/05-development/progress.md` §4). The original decision text above is kept unchanged for the record.

- **Changed decision** (DEV-78): no grammY. A small Bot API client of our own (`src/channels/telegram/bot-api.ts`:
  `sendMessage`, `answerCallbackQuery`, `editMessageReplyMarkup` over `fetch`) and no new dependency. grammY's throttling and
  retries keep state in memory per instance, which serverless instances do not share; the limits (≤ 1 message/s per chat,
  ≤ 25/s overall, `retry_after`) are Postgres token buckets tested with a controllable clock. Webhook, secret token, linking
  and limits are as decided above.
- **Inbound** (DEV-79, DEV-80): messages from a linked chat are stored in `ops.channel_inbound` and processed by a
  `telegram.inbound` job (payloads hold ids only). `/start <code>` and unlinked senders are handled in the webhook invocation
  after the response, because a job belongs to an account and these updates have none yet.
- **Behaviours** (**owner decision OQ-13, 2026-11-27**): more than 4 agents or `@team` → the bot asks the owner to send it in
  the web app, and discuss mode is web only (DEV-81); a reminder with a clear time is saved at once and confirmed with its
  interpretation, an ambiguous one is offered as buttons and nothing is saved until one is chosen (DEV-82); a tracking request
  for an expert agent also needs expert access on (DEV-85).
- **Notifications on Telegram** show the in-app body (reminder text, daily report or its summary line with numbered proposals
  and a link, tracking report); e-mail stays title and link (DEV-83). "accept 1,3" refers to the latest daily report with
  proposals; conflict-flagged proposals are decided on the web (DEV-84).
- The privacy policy page (`/en/privacy`, `/ar/privacy`) is published as a draft for the owner's review (OQ-12).

Approval: **owner decision 2026-11-27** (OQ-13: yes to DEV-81, DEV-82, DEV-85; "DEV-78 (own Bot API client instead of grammY)
also accepted").

## Amendment (CR-009, 2026-12-04): Knowledge question buttons

Status stays **Accepted**. When an agent's reply on Telegram comes with an in-chat knowledge question (RULE-078), the bot sends
the question after the reply with three inline buttons (Keep old · Use new · Keep both). CR-010: as built (PR #44), all questions
of one reply go in one message with one row of three buttons per line, up to 5 (CR-009 D-8), sent by the job
`telegram.kb_question` with callback data `kq:<card>:<line><o|n|b>` (DEV-113). Presses arrive as `callback_query`
updates through the same webhook (API-100) and `telegram.inbound` job, and are recorded in `ops.channel_action` with the new
kind `kb_question`, valid as long as the question (7 days, RULE-024) instead of 1 hour. The first decision on any channel wins
(RULE-025); the buttons are removed after a decision. Built in PR #44; see
[ADR-019](ADR-019-knowledge-files-and-attachments.md).

## Amendment (CR-020, 2026-12-17, proposed): one bot per region; one link per account membership

Status stays **Accepted**. Each regional cell has its own bot and webhook (P, [ADR-024](ADR-024-two-data-regions.md) §5), so message
text of Saudi accounts reaches the Saudi cell directly. `channel_link` gains `user_id`; a link points to one membership (account +
user); linking in another account of the same region asks to move it and ends the first (Q-17, EC-231); removal from an organization,
account deletion or deactivation ends or silences the link (RULE-109, RULE-121, RULE-123). Telegram messages run in the link's account
context (ADR-022).

## Amendment (CR-020 revision 3, 2026-12-18, proposed): owner decisions of 2026-12-18

Status stays **Accepted**. With one region ([ADR-037](ADR-037-eu-region-only-at-launch.md)) there is **one bot** (as today); "one bot
per region" applies only when a second region is added. The "one link per account membership" part above is unchanged.
