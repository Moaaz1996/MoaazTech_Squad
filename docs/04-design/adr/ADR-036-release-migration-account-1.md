# ADR-036 — Release migration: today's data becomes individual account 1 in the EU region

| Field | Value |
|---|---|
| Status | **Proposed** (CR-020, 2026-12-17); accepted when CR-020 is merged. CR-020 revision 3d changes M5 (amendment at the end) |
| Date | 2026-12-17 |
| Deciders | The owner, solution-architect |
| Related | wave-c-plan D-8; RULE-128, RULE-102, RULE-114, RULE-115; TC-456; Q-18; ADR-022..ADR-030, ADR-035 |

## Context

Q-18: at release the existing owner's data becomes an **individual account in the EU region** (where it is stored, so nothing moves);
the owner's login gets the **platform-owner** role; his custom agents become **catalogue agents limited to account 1**; the change is
rehearsed on a copy of staging first. Staging and (after phase 09) production each hold one account today.

## Options considered

| Criterion (weight) | A. **In-place, additive migrations per slice, with a rehearsal on a staging copy** | B. Export and re-import into a new schema | C. One big-bang migration at the end of Wave C |
|---|---|---|---|
| Nothing moves out of the EU (×3) | 5 | 4 | 5 |
| Risk of a stopped or wrong migration (×3) | 4: small steps, each rehearsed | 2 | 1 |
| Rollback (×2) | 4: each step forward-fixable | 2 | 1 |
| **Weighted score** | **4.4** | 2.75 | 2.5 |

## Decision

We will use **Option A**. The account keeps its id (`account 1` = the existing `account.id`). Each step is a migration in the slice that
needs it, applied to staging **by hand with the owner's approval, migration first and code after** (SEC-025), after a **rehearsal on a
copy of the staging database** whose result (row counts per table before and after, failed checks) is recorded in
`docs/08-qa-uat/staging-status.md`.

| Step (slice) | What it does to existing data |
|---|---|
| M1 (C1) roles and context | Creates `msq_app`, `msq_system`, `msq_staff`, `msq_global` (passwords set by the owner in the Supabase dashboard; never in the repository); replaces `app.current_account()` (same name, ADR-022 §3); adds `msq_app` policies next to the existing ones |
| M2 (C1) account model | `account.type = 'individual'`, `region = 'eu'`, `state = 'active'` for the existing account; `membership` row (owner = the existing `app_user`); `account_limit` defaults; `app_user.account_id` / `role` copied to `membership` and then dropped; FK `app_user → auth.users` dropped |
| M3 (C1) private items | `owner_user_id` added and backfilled with the owner's user id on every private table (ADR-030 §1); composite FKs added after the backfill; `share_scope = 'account'` for all existing knowledge |
| M4 (C1) identity side | `identity` and `platform` schemas; `identity.login` from `auth.users` + `app_user` (e-mail, `totp_enabled` moved, `password_set = true`), `login_method` `password`, `membership_index` and `account_directory` rows for account 1; sign-in tables keyed by user |
| M5 (C3) platform owner | `platform.staff` row `platform_owner` for the owner's user id, written with `msq.platform_owner_change = on`; `staff_view.platform_owner` in the EU cell; `PLATFORM_OWNER_STAFF_ID` set in the environments by the owner |
| M6 (C5) catalogue | The 8 built-in agents become catalogue agents (`visibility = all`); their version 1 is account 1's **current** instruction text and aliases (P, CR-020 smaller default: the owner edited them himself and is the platform owner); account 1's rows get `catalogue_agent_id`; each custom agent becomes a catalogue agent with `visibility = restricted` and `catalogue_agent_account = {account 1}`, keeping its aliases (catalogue-wide alias uniqueness is checked first: a clash stops the migration and lists it, never guesses); `agent_instruction_version` rows move to `catalogue_agent_version` |
| M7 (C7) states | Nothing changes for account 1 (already `active`) |

Every migration **stops and lists conflicts** instead of guessing (as CR-009 did). The release order on production (phase 09) is the
same, after the staging rehearsal and with a backup taken just before.

## Consequences

- Positive: nothing leaves the EU; the owner keeps all data, sign-in and history; risk is spread over small rehearsed steps.
- Negative / trade-offs: several staging migrations across slices, each needing the owner's approval at that moment.
- Follow-ups: TC-456 runs on the rehearsal copy and again after each step on staging.

## Amendment (CR-020 revision 3, 2026-12-18, proposed): owner decisions of 2026-12-18

Status unchanged (**Proposed**). M2 also gives account 1 the **"Internal" plan without an end date** (ADR-040, P) so the
owner's own account never needs a trial; M4 creates `identity.login` without `login_method` rows (no Google / Microsoft, ADR-039) and no
index or directory rows (ADR-037). The owner's login also gets the platform-owner staff row (M5) and signs in to the admin host
separately (ADR-038 §4).

## Amendment (CR-020 revision 3d, 2026-12-18, proposed): M5 creates a separate staff identity

Status unchanged (**Proposed**). Staff are separate identities ([ADR-042](ADR-042-separate-staff-identities.md)). M5 creates the
platform-owner `platform.staff` row with a **new staff id** and the owner's e-mail, **without** a password or an app (no link to his
customer login, which stays account 1's owner); the owner sets `PLATFORM_OWNER_STAFF_ID` (was `PLATFORM_OWNER_USER_ID`) in the
environments; the runbook then issues a `reenrol` set-up link to that e-mail, so before any admin action he sets a **staff** password,
enrols a new staff authenticator app and receives his first staff backup codes (ADR-038 §3a). His customer password, app and codes are not
changed.
