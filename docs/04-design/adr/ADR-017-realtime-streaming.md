# ADR-017 — Live replies: background turns stream tokens to the browser over Supabase Realtime Broadcast

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Amended | CR-005 (2026-11-27), see the amendment at the end; CR-020 (2026-12-17, proposed) |
| Deciders | The owner, solution-architect |
| Related | FR-008, FR-012, NFR-001, RULE-004, EC-007, ADR-002, ADR-007 |

## Context
Replies must appear as they are produced (first text ≤ 2 s after the provider starts, NFR-001), the owner can stop them,
new messages queue while replies run (EC-007), and discussions run several turns (RULE-004) that can exceed one request's
300 s. Turns therefore run in background jobs, not in the HTTP request.

## Options considered
| Criterion (weight) | Supabase Realtime Broadcast | SSE from the request | Polling |
|---|---|---|---|
| Fit to NFRs (×3) | 5 | 2 | 1 |
| Cost at launch / at scale (×2) | 5 | 5 | 4 |
| Time to market (×2) | 4 | 5 | 5 |
| Team skills / hiring (×2) | 4 | 5 | 5 |
| Security & compliance (×3) | 4 | 4 | 4 |
| Lock-in / portability (×1) | 3 | 5 | 5 |
| Ecosystem & maturity (×1) | 4 | 5 | 5 |
| **Weighted score** (max 70) | **60** | **58** | **53** |

Scores 1 (poor) – 5 (excellent).

See also [tech-options.md](../tech-options.md) for the plain-language comparison and sources.

## Decision
`POST /threads/{id}/messages` stores the owner message, creates a `chat_turn` and returns `202`. The turn job streams model
output and publishes **batched deltas (every ~150 ms)** to a private Realtime channel `thread:{threadId}`; the final text is
written to `message` and announced with a `message.completed` event. The browser subscribes with a short-lived, read-only
Realtime token from `API-044` (scoped to the owner's account channels; RLS on `realtime.messages`). If the socket drops, the client reloads messages from
`API-040`. Stop (`API-042`) sets `chat_turn.stop_requested`; the running job checks it between chunks and ends the stream, keeping partial text marked `stopped`.

## Consequences
- Positive:
- Works for long discussions and for replies triggered from Telegram (visible live on the web too).
- Negative / trade-offs:
- Depends on Supabase Realtime free quotas (not re-verified; single user is far below typical limits).
- Follow-ups:
- Phase 05: measure delta latency (NFR-001).

## Amendment (CR-005, 2026-11-27): Realtime token role and polling safety net

Status stays **Accepted**. Phase 05 built this decision with the changes below (deviation numbers DEV-xx in
`docs/05-development/progress.md` §4). The original decision text above is kept unchanged for the record.

- **Token** (DEV-26): API-044 issues an HS256 JWT signed with the project's JWT secret (10 minutes, refreshed every
  8 minutes) with role **`msq_realtime`**, which has no grants on application tables, so the token cannot read or write data
  through the Data API. A Realtime policy (`app.realtime_topic_allowed(topic)`) lets it read Broadcast messages only on
  `thread:<own thread>` and `notifications:<own account>`. Verified on the Supabase local stack in the `supabase` CI job.
- **Fallback** (DEV-25): the runner also writes the partial reply into its message about every 150 ms. While subscribed,
  the screen reads API-040 every 5 s as a safety net; if the subscription fails or Realtime is not configured, it polls every
  0.7 s.

Approval: owner decision OQ-7 (2026-11-22: "yes"); closed in slice 5 (PR #15).

## Amendment (CR-020, 2026-12-17, proposed): topics per account and member; 300 ms batches

Status stays **Accepted**. Topics become `thread:<accountId>:<threadId>` and `notifications:<accountId>:<userId>`; the API-044 token
carries `account_id` and `user_id` claims and `app.realtime_topic_allowed()` checks them against `membership` and thread ownership
([ADR-022](ADR-022-tenant-isolation-in-the-database.md) §6). Each region uses its own Realtime; the Saudi cell may run without Realtime
(polling fallback). Deltas are batched every 300 ms (P) to stay inside Realtime limits at step 1 ([ADR-035](ADR-035-hosting-step-1.md)).
