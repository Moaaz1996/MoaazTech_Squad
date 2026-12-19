# ADR-007 — Background jobs: Postgres job table driven by Supabase pg_cron ticks (every 15 s)

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Amended | CR-005 (2026-11-27), CR-008 (2026-12-03), CR-016 (2026-12-14, proposed), see the amendments at the end; CR-020 (2026-12-17, proposed) |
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

## Amendment (CR-005, 2026-11-27): Job runner as built

Status stays **Accepted**. Phase 05 built this decision with the changes below (deviation numbers DEV-xx in
`docs/05-development/progress.md` §4). The original decision text above is kept unchanged for the record.

- **Chat turns** (DEV-24, DEV-46): a turn is one `chat.run_thread` job that writes replies one after another; after about
  200 s, between replies, it queues a follow-up job that resumes the same turn in a new invocation and skips replies that
  exist (at least one reply per invocation). This replaces "a chain of jobs, one per step" for discussions; meeting chunks are
  still one job each.
- **Immediate start** (DEV-47): every job created by an owner request (chat turn, extraction, KB from a document,
  notification delivery, export, delete everything) starts at once with `after()`, not only chat turns. The tick waits at
  most 10 s for each API-109 call to be accepted; the run continues in its own invocation (TD-030: observe on staging).
- **Recurring work** (DEV-48, DEV-65): the tick creates recurring jobs before claiming: `maintenance.nightly` (03:00 owner
  time), `maintenance.hourly`, `report.daily` once the report time has passed, and `scheduled_task.run` when a task's
  `next_run_at` is reached (then `next_run_at` moves on). Each is idempotent by `dedupe_key`; jobs exist only when due, so
  changing a time or zone needs no queued job to be moved.
- **Lock token** (DEV-45): API-109 receives the lock token in an HMAC-signed JSON body `{lockToken}`.
- The table is `ops.job` (DEV-06). Kinds and retry delays are listed in architecture.md §6.1.

Approval: accepted by the owner with slices 3 and 5 (PRs #13 and #15), owner decision 2026-11-22 to collect deviations in one
end-of-phase CR.

## Amendment (CR-008, 2026-12-03): Run-time limit, function durations and database migrations on staging

Status stays **Accepted**. Recorded from the phase 08 staging work; the original decision and the CR-005 amendment are kept.

- **Run-time limit (DEF-017, PR #28):** a job run that is still going after `runTimeoutMs` (**270 s**, under the 300 s
  function limit) is recorded as failed with the code **`RUN_TIMEOUT`**, then retried or marked dead with an alert under the
  job kind's retry policy. Before, it expired silently as `LOCK_EXPIRED` when the platform stopped the function. An `AppError`
  code such as `SERVICE_UNAVAILABLE` is kept as the job's error code (`src/jobs/runner.ts`, `withRunTimeout`).
- **Run continues after the tick stops waiting (TD-030):** the tick still waits at most 10 s for each API-109 call to be
  accepted; API-109 registers its run with `after()`, so the run goes on to the end in its own invocation.
- **Function durations (`vercel.json`, `maxDuration`):** health 10 s; job tick 60 s; job run, chat turn (`POST
  /threads/{id}/messages`) and retry 300 s (the Hobby maximum with Fluid Compute). Region `fra1`.
- **Database migrations on staging are applied by hand until phase 09.** The deploy pipeline does not run migrations yet. The
  13 migrations on `main` were applied to the staging Supabase project on 2026-11-28, one by one, with owner approval; every new
  file in `supabase/migrations/` must be applied to staging by hand with owner approval and recorded in
  `docs/08-qa-uat/staging-status.md`. **Target: phase 09** adds a migration step to the deploy pipeline (staging on merge,
  production in the owner-only workflow, `DIRECT_DATABASE_URL` as a GitHub environment secret) before the first production
  deploy. The Supabase GitHub integration stays off (owner decision: the pipeline owns database changes).

Approval: PR #28 merged by the owner on 2026-11-30; manual staging migrations approved by the owner on 2026-11-28
(`staging-status.md` §2).

## Amendment (CR-016, 2026-12-14, proposed): The export job can be cancelled and builds readable copies

Status stays **Accepted**. Owner requests ENH-003 and ENH-004, RULE-086, RULE-087, API-116. The job table, ticks and retry steps (1, 10
and 60 minutes) are unchanged.

- **Cancel.** `privacy.export` (`DataRightsService.buildExport`) already returns at once for an export that is `ready`, `expired` or
  `failed`; it also returns for `cancelled`. It marks the export ready only with a conditional update `where status = 'building'`;
  when no row changes it deletes the object it just stored, so "cancel" and "finished" cannot both win (EC-099). API-116 sets
  `cancelled` with `where status in ('queued','building')` and cancels the queued retry through the job's dedupe key
  `export:{exportId}`. The nightly export clean-up also removes a ZIP that belongs to a cancelled export.
- **Readable copies.** Built by the same job, in `src/modules/privacy/export.ts`, under the same 512 MB content cap (TD-046), the
  same per-file store limit (CR-008) and the same `maxDuration` limits of the platform. A copy that fails is skipped, listed as "not
  available" in `README.html` and `manifest.json`, and never fails the export (EC-101). CSV is written by hand (UTF-8, byte-order
  mark, formula-safe cells); PDF needs an Arabic-capable library.
- **PDF library (proposal).** `@react-pdf/renderer` is recommended (P) because its documentation and source show an explicit
  right-to-left (bidi) engine and custom font registration; PDFKit and pdfmake were read in the documentation but showed no statement
  about Arabic shaping or right-to-left text. **Arabic shaping was not verified for any library**; the first step of the build is a
  proof with the owner's Arabic sample (TC-311), and the choice is final only after it passes. Serverless limits (duration, memory,
  bundle size on Vercel) were not measured and are part of the same proof and of the timing test (EC-102). New dependency: licence
  and dependency review before merge.

Approval: pending (owner, by merging CR-016).

## Amendment (CR-020, 2026-12-17, proposed): per-account fairness and the account context in the runner

Status stays **Accepted**. `ops.job` gains `user_id` and `priority`; the tick claims fairly per account and skips accounts that are
not `active` ([ADR-034](ADR-034-job-fairness.md)); the tick and claim run with the system connection, each handler runs with the
tenant connection and the job row's account and user ([ADR-022](ADR-022-tenant-isolation-in-the-database.md) §1, §2). Each regional
cell has its own tick. New job kinds: `region.outbox_ship`, `region.command_apply`, `error.ship`, `catalogue.publish`,
`account.purge_due`, `invitation.expire`, `ownership.expire`, `signup.cleanup`, `member.private_purge`.
