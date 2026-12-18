# ADR-034 — Background jobs: fair claiming per account, priority classes and per-account concurrency

| Field | Value |
|---|---|
| Status | **Proposed** (CR-020, 2026-12-17); accepted when CR-020 is merged |
| Date | 2026-12-17 |
| Deciders | The owner, solution-architect |
| Related | wave-c-plan D-12; NFR-036, NFR-001, NFR-002, NFR-029; RULE-119; ENH-031 (Wave E); ADR-007 (amended), ADR-022, ADR-032 |

## Context

Today the tick claims up to 20 due jobs, oldest first, for one owner. With 10,000 accounts one account with 1,000 queued jobs
(a large upload, a burst of messages) would delay everyone else's reminders and replies (NFR-036). Reminders are time-critical
(NFR-002); chat turns are user-facing (NFR-001); exports and extraction are bulk.

## Options considered

| Criterion (weight) | A. **Priority classes + per-account cap per tick + per-account concurrency limit, in the existing Postgres queue** | B. One queue per account | C. An external queue service |
|---|---|---|---|
| Fairness (NFR-036) (×3) | 5 | 5 | 4 |
| Fits ADR-007 as built (×2) | 5 | 2 | 2 |
| Cost and portability (×2) | 5 | 4 | 2: Saudi availability unknown |
| **Weighted score** | **5.0** | 3.9 | 2.9 |

## Decision

We will use **Option A**.

1. `ops.job` gains `user_id` (the member the job runs for, ADR-022 §2) and `priority` (`0` realtime: `chat.run_thread`,
   `telegram.inbound`, `telegram.reply`; `1` timely: `reminder.fire`, `notification.deliver`, `email.*`, `auth.*`; `2` bulk: extraction,
   KB from documents, meetings, reports, tracking runs, exports, purges, maintenance), set from the kind (a table in code, test-checked).
2. **Claim** (system role, one statement per tick, batch up to 20 as today, P to raise with Wave E numbers):

```sql
with running as (
  select account_id, count(*) as n from ops.job where status = 'running' group by account_id
), due as (
  select j.id, j.priority, j.run_at,
         row_number() over (partition by j.account_id order by j.priority, j.run_at) as rn,
         coalesce(r.n, 0) as already_running
  from ops.job j
  join public.account a on a.id = j.account_id and a.state = 'active' and a.status = 'active'
  left join running r on r.account_id = j.account_id
  where j.status = 'queued' and j.run_at <= now()
), picked as (
  select id from due
  where rn <= 3 and already_running + rn <= 4              -- per account: at most 3 new per tick, 4 running (P)
  order by priority, run_at
  limit 20
)
update ops.job j
set status = 'running', locked_until = now() + interval '6 minutes', lock_token = gen_random_uuid(), attempts = attempts + 1
where j.id in (select id from ops.job where id in (select id from picked) and status = 'queued' for update skip locked)
returning j.id, j.lock_token;
```

   Accounts not `active` are skipped (ADR-032 §3), **except job kinds the state guard allows in that state** (SEC-068): in `read_only`
   the claim still takes exports, e-mails (invitations, sign-in and security e-mails) and notification delivery, and in `deleting` the
   deletion e-mails, reminders and the owner's ready export (the join condition becomes `a.state = 'active' or j.kind = any(<kinds
   allowed in a.state>)`, one list shared with `assertAccountAllows`), so a read-only account can export and the members of an account
   being deleted really get the notices of ADR-032 §5. Jobs of the platform's own system steps have no account and are claimed
   separately.
3. **Per-account rate limits** (ENH-031, Wave E) will use the same account context; this ADR leaves room (`ops.rate_limit_bucket` keys
   already include the session; Wave C adds `account:<id>` keys for messages and uploads with generous pilot values, P).
4. **Proof (NFR-036, TC-453):** a test queues 1,000 bulk jobs for account A and one reminder and one chat turn for account B; B's
   reminder fires within NFR-002 and B's turn starts within NFR-001.

## Consequences

- Positive: no account can starve another; reminders and replies go first; no new service.
- Negative / trade-offs: the claim query is more complex (indexed on `(status, run_at)` and `(account_id, status)`); a single very busy
  account runs at most 4 jobs at once.
- Follow-ups: C1 (with the account context in the runner); Wave E tunes the numbers with load tests.
