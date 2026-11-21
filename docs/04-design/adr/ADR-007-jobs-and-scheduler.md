# ADR-007 — Background jobs: Postgres job table driven by Supabase pg_cron ticks (every 15 s)

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Deciders | The owner, solution-architect |
| Related | FR-012, FR-025, FR-029, FR-030, FR-031, FR-033, FR-047, FR-064, FR-065, NFR-002, NFR-003, RULE-021, RULE-027, RULE-028, RULE-031, RULE-044, RULE-062 |

## Context
We need: reminders delivered ≤ 60 s late (NFR-002), daily report and tracking tasks ≤ 5 min late, retries (RULE-028: 3 × 10 min;
RULE-044: 3 × within 15 min; RULE-052: 3 × within 60 s), no catch-up beyond 24 h, wall-clock schedules across time zones and
DST (RULE-027), cancel-all on delete (RULE-062), multi-agent turns longer than one function's 300 s. Vercel Hobby cron runs
only daily (±59 min).

## Options considered
| Criterion (weight) | Postgres jobs + pg_cron tick | Hosted queue (QStash/Inngest) | Vercel Workflows |
|---|---|---|---|
| Fit to NFRs (×3) | 5 | 5 | 4 |
| Cost at launch / at scale (×2) | 5 | 4 | 4 |
| Time to market (×2) | 4 | 4 | 3 |
| Team skills / hiring (×2) | 4 | 4 | 3 |
| Security & compliance (×3) | 5 | 3 | 4 |
| Lock-in / portability (×1) | 4 | 3 | 2 |
| Ecosystem & maturity (×1) | 4 | 4 | 2 |
| **Weighted score** (max 70) | **64** | **55** | **48** |

Scores 1 (poor) – 5 (excellent).

See also [tech-options.md](../tech-options.md) for the plain-language comparison and sources.

## Decision
We will keep a **`job` table** in Postgres (kind, payload, `run_at`, status, attempts, `max_attempts`, `locked_until`,
`dedupe_key`). **`pg_cron` runs every 15 seconds** and calls `POST /api/v1/internal/jobs/tick` through `pg_net`, signed with an
HMAC secret stored in Supabase Vault. The tick claims due jobs with `FOR UPDATE SKIP LOCKED`, and for each one calls
`POST /api/v1/internal/jobs/{id}/run` (separate function invocation, ≤ 300 s). Each job kind defines its retry policy.
Schedules store **local wall-clock time + IANA zone**; `next_run_at` (UTC) is recomputed after every run and whenever the
owner changes zone, resolving DST gaps to the first valid minute and overlaps to the first occurrence (RULE-027). Runs
older than 24 h are marked `skipped` (RULE-028). Chat turns are enqueued **and** started immediately with `after()` so
replies never wait for a tick. Long flows (discussion rounds, meeting chunks) are chains of jobs, one per step.

## Consequences
- Positive:
- No extra vendor; transactions cover "create reminder + schedule job" atomically; delete-everything cancels all jobs in one statement.
- Owner-visible run history (NFR-020) comes straight from the table.
- Negative / trade-offs:
- We own the runner code (claiming, retries, dead jobs). It is a small, well-known pattern, covered by integration tests.
- If Supabase is paused or down, nothing runs; the uptime check alerts the owner (ADR-013).
- Each tick is one function invocation (≈ 173,000/month), well inside Vercel Hobby's 1 M.
- Follow-ups:
- Phase 05: test DST transitions with a zone that has DST (Europe/London) since Asia/Riyadh has none (TC-099, TC-100).
