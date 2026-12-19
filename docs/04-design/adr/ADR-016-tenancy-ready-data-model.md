# ADR-016 — Tenancy-ready data model: account_id on every row, enforced by RLS and the domain layer

| Field | Value |
|---|---|
| Status | **Accepted (owner, 2026-11-21)** |
| Date | 2026-11-21 |
| Amended | CR-007 (2026-11-28), CR-016 (2026-12-14, proposed), CR-017 (2026-12-15, proposed), see the amendments at the end; CR-020 (2026-12-17, proposed) |
| Deciders | The owner, solution-architect |
| Related | BR-030..BR-039, FR-080..FR-094 (v2), FR-092, NFR-016, ADR-003, ADR-004 |

## Context
v1 has one owner, but v2 needs customer and organisation accounts, seats, subscriptions, isolation (FR-092), per-customer
export/delete (FR-094) and packaging of agents (FR-085), without a rewrite.

## Options considered
| Criterion (weight) | account_id everywhere + RLS now | Single-tenant now, migrate later | Database per tenant |
|---|---|---|---|
| Fit to NFRs (×3) | 5 | 3 | 4 |
| Cost at launch / at scale (×2) | 5 | 5 | 2 |
| Time to market (×2) | 4 | 5 | 2 |
| Team skills / hiring (×2) | 4 | 4 | 3 |
| Security & compliance (×3) | 5 | 3 | 5 |
| Lock-in / portability (×1) | 4 | 2 | 3 |
| Ecosystem & maturity (×1) | 4 | 4 | 3 |
| **Weighted score** (max 70) | **64** | **52** | **47** |

Scores 1 (poor) – 5 (excellent).

See also [tech-options.md](../tech-options.md) for the plain-language comparison and sources.

## Decision
Every business table has `account_id uuid not null` (FK `account`). In v1 there is exactly one account. Access rules:
(1) the domain layer always filters by the caller's account (repository functions require it); (2) Postgres **RLS** policies
restrict rows to `account_id = current_account()` for the `authenticated` role as defence in depth (the service role used by
jobs passes the account explicitly). `app_user` has `role` (`owner` in v1; `admin`, `member` reserved). Unique constraints
are per account (e.g. aliases). Channel links are unique per external user **globally**, so one Telegram bot can serve many
accounts in v2 (FR-088). Reserved for v2 (not built): `organization`, `membership`, `plan`, `subscription`, `agent_pack`,
`agent_pack_version`. Agent definitions are already versioned (instructions) and separable from private data (KB scope),
so packaging (FR-085) can copy instructions + selected KB items without threads.

## Consequences
- Positive:
- v2 adds tables, not rewrites; per-account export/delete already exists (FR-064/065).
- Negative / trade-offs:
- Slight extra work in v1 (one more column, policies, tests).
- Follow-ups:
- Phase 07: RLS tests with two seeded accounts to prove isolation.

## Amendment (CR-007, 2026-11-28): RLS also requires the second factor

Status stays **Accepted**. The phase 07 security review fixed SEC-001 in migration
`supabase/migrations/20261201000000_security_hardening.sql` (owner decision D-4: documented here and in
[data-model.md](../data-model.md) §1 and §3). Every `public` table with row-level security has, besides its owner policy
`account_id = app.current_account()`, a **restrictive** policy `<table>_require_aal2` for all commands to `authenticated`:
`(select auth.jwt() ->> 'aal') = 'aal2'`. Restrictive policies are AND-ed with the permissive ones, so account isolation is
unchanged and a password-only (AAL1) token sees and changes nothing, even where the Data API is exposed. The server connects as
the database owner and the Realtime token uses the separate `msq_realtime` role, so neither is affected. A table added later
needs the same policy (the migration creates them in a loop over the tables that exist when it runs).

## Amendment (CR-016, 2026-12-14, proposed): the `aal2` policies stay when the owner turns the second factor off

Status stays **Accepted**. With the optional second factor (RULE-088, ADR-004 amendment CR-016) an owner may have **no** second factor.
Checked in the code: the application decides "signed in" with its own session (`AuthService.authenticate`), the server connects as
the database owner, and the Realtime token (API-044) is issued from our session with the role `msq_realtime`. None of them reads an
`aal` claim, so **no policy or token change is needed**. The restrictive `<table>_require_aal2` policies of CR-007 are kept unchanged:
a provider token of an owner without a second factor is AAL1 and still reads and changes nothing through the Data API, which is the
intended result (the Data API is not used by the app). The only place an AAL1 login is accepted is our own sign-in and
re-authentication code, and only for an owner whose `app_user.second_factor_enabled` is false. The new column is per person
(`app_user`), so a Wave C organisation can require the second factor for its members; it must not be writable by `authenticated`.
TC-317 proves the policies and the Realtime token in both states. Any table added later still needs the policy.

Approval: pending (owner, by merging CR-016; security review before the build).

## Amendment (CR-017, 2026-12-15, proposed): no AAL1 sign-in at all; the `aal2` policies stay

Status stays **Accepted**. CR-017 supersedes the CR-016 amendment above: no owner signs in with a password alone any more (RULE-089),
so the "only place an AAL1 login is accepted" sentence no longer applies. Our own sign-in and re-authentication accept a provider
**AAL1** result (password) only together with **our** e-mailed code, or an AAL2 result (password and TOTP) when the authenticator app
is on. An e-mailed code never produces a provider AAL2 token, and the app never uses provider tokens for data, so the restrictive
`<table>_require_aal2` policies of CR-007 stay unchanged and keep blocking any provider token obtained outside the app. The short
provider sessions the server mints for the authenticator switch and the reset's app-code step (ADR-004 amendment CR-017 §5) are
AAL1 or AAL2 provider sessions used only for factor calls, never for data, and signed out at once.

The per-person setting is now `app_user.totp_enabled` (default false; data-model.md §2.10), replacing the never-applied
`second_factor_enabled`; it must not be writable by `authenticated`. The new table `ops.auth_email_code`, the new challenge purposes
(`password_change`, `password_reset`) and the session flag `ops.user_session.password_change_required` carry `account_id` (and
`user_id` where the row belongs to a person), have RLS on and no grants to `anon` / `authenticated`, like the other `ops` auth
tables. `public.deletion_request.categories` is ordinary account data under the usual policies. A Wave C organisation can still
require the authenticator app for its members through the per-person column. TC-317 proves the policies and the Realtime token with
the app on and off. Any table added later still needs the policy.

Approval: pending (owner, by merging CR-017; phase 07 re-review before the build is merged).

## Amendment (CR-020, 2026-12-17, proposed): the database enforces isolation for server requests too

Status stays **Accepted**; the decision is completed by [ADR-022](ADR-022-tenant-isolation-in-the-database.md) and
[ADR-023](ADR-023-account-model.md). The server no longer connects as the database owner for customer requests: it uses the RLS-bound
role `msq_app` with a per-transaction account context verified against `membership`; `app.current_account()` keeps its name. The
reserved `organization` table is not built (an organization is an `account` with `type = 'organization'`); `membership` is built;
`plan` and `subscription` stay reserved for Wave D. Private items carry `owner_user_id` ([ADR-030](ADR-030-knowledge-scopes-and-private-items.md)).
The restrictive `aal2` policies stay for `authenticated`.
