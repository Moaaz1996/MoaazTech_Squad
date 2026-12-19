# ADR-037 — One data region (EU) at launch, built so a second region can be added later without a rewrite

| Field | Value |
|---|---|
| Status | **Proposed** (CR-020 revision 3, 2026-12-18); accepted when CR-020 is merged. **Supersedes [ADR-024](ADR-024-two-data-regions.md)** for Wave C (owner decision 7 of 2026-12-18). The Saudi region is **deferred to a later CR** (needs Saudi hosting and the lawyer's check) |
| Date | 2026-12-18 |
| Deciders | The owner (decision 7 of 2026-12-18), solution-architect |
| Related | RULE-102 (changed by CR-020 rev 3), RULE-105, RULE-118, RULE-128; FR-121, FR-138; NFR-033; EC-174..EC-176; ADR-005, ADR-012, ADR-017, ADR-018, ADR-022, ADR-025 (superseded), ADR-035, ADR-038 |

## Context

CR-019 (Q-11) asked for two data regions, Saudi Arabia and the EU, chosen at sign-up, and ADR-024 designed regional cells plus a global
identity plane with signed calls and a one-time hand-off between hosts. On **2026-12-18 the owner decided: EU only for now.** No region
choice at sign-up. The Saudi region needs Saudi hosting (neither Supabase nor Vercel has a Middle East region, ADR-024 facts) and the
lawyer's check, so it moves to a later change request. The owner also asked that the design **stays able to add a region later without a
rewrite**.

Removing the second region removes the reasons for most of ADR-024's machinery: the hand-off between hosts (ADR-025 §3), the regional
session, the global-to-region commands and region-to-global events (API-193..API-197), the membership index and account directory
projections, the account-creation saga, and the two-region test harness.

## Options considered

| Criterion (weight) | A. **One EU deployment and database; identity and platform data in their own schemas and role; `account.region` kept** | B. Keep ADR-024 in full with only the EU cell running | C. Merge everything, drop the region notion |
|---|---|---|---|
| Fit to the owner's decision (×3) | 5 | 3: builds machinery for a region that does not exist | 4 |
| Build and test effort for Wave C (×3) | 5: no hand-off, no signed plane calls, no projections | 1: all of it, tested with a fake second cell | 5 |
| Security surface (×2) | 5: one host per audience, no cross-host code exchange | 2: hand-off CSRF, HMAC replay, stale projections (SEC-056, SEC-063, SEC-067) | 5 |
| Adding a region later (×2) | 4: schemas, role and `region` column already separate; the deferred ADR-024 / ADR-025 designs are the plan | 5 | 1: every table and query to revisit |
| **Weighted score** | **4.8** | 2.6 | 3.9 |

## Decision

We will use **Option A**.

1. **One region, `eu`.** Production runs one Vercel Pro project (`fra1`) and one Supabase Pro project (`eu-central-1`, Frankfurt), with
   files on Cloudflare R2 (EU jurisdiction bucket) (ADR-035 amendment). Every account is created with `region = 'eu'`; the column stays,
   immutable (trigger), with `check (region in ('eu'))` in Wave C. Sign-up has **no region field** (API-130); the screen says where data is
   stored ("Your data is stored in the EU (Frankfurt)").
2. **Two hosts, one deployment.** The customer host (`APP_HOST`, for example `app.<product>.<domain>`) serves the whole customer app and
   its API, sign-in and sign-up; the admin host (`ADMIN_HOST`, for example `admin.<product>.<domain>`) serves only the staff portal
   ([ADR-038](ADR-038-customer-and-staff-hosts-and-sessions.md)). Both names come from configuration, never from code (owner decision 8).
3. **Identity and platform data stay apart from account content.** The `identity` schema (login record, sign-in security tables, sessions,
   terms acceptance, sign-up pending rows) and the `platform` schema (staff, staff sessions, staff audit, Logs, catalogue, plans) live in
   the same database but are reached only through the `msq_global` role and narrow definer functions; account content is reached only
   through `msq_app` under RLS (ADR-022). No identity or platform table holds customer content (chats, knowledge, files, keys), exactly as
   ADR-024 §1 required of the global plane.
4. **No projections.** The account menu reads the person's memberships directly through a definer function (`app.my_accounts()`: account
   id, type, name, role, state; only rows where the caller is an active member). The admin accounts list reads `staff_view.account_summary`.
   `identity.membership_index`, `identity.account_directory`, `identity.invitation_index` and `identity.region_handoff` are **not built**.
5. **Account creation is one transaction** (login if new, account, owner membership, member profile, default settings, catalogue agent
   rows); there is no saga and no `creating` state.
6. **Telegram, backups, Realtime, processors:** one bot, one backup destination (EU), one Realtime project. "Per region" statements in
   ADR-012, ADR-017, ADR-018, ADR-033 and ADR-034 amendments read as "the EU cell" in Wave C.
7. **Not built in Wave C (deferred with the Saudi region):** regional cells other than `eu`, the global/regional split of hosts, the
   hand-off (API-138, API-168), the signed calls API-193..API-197 (`regionHmac`, `globalHmac`), `ops.region_session`, `ops.outbox` for
   plane events, `ops.command_inbox`, `REGION` / `CELL_ROLE` routing, the two-region harness, `REGION_NOT_AVAILABLE`. Their designs stay in
   ADR-024 and ADR-025 (status: superseded, kept for the later CR).

### How a second region can be added later without a rewrite

A later CR (needs Saudi hosting and the lawyer's answer, R-26) would: (1) deploy the same build as a second cell with its own database,
storage, bot and backups, selected by `REGION`; (2) move the `identity` and `platform` schemas behind their own host (they already have
their own role and hold no content, so this is a move, not a redesign) and re-introduce the hand-off and signed calls of ADR-024 §3 and
ADR-025 §3–§4 with the security fixes already recorded for them (SEC-056, SEC-063, SEC-067); (3) widen the `region` check and add the
region choice to sign-up. Existing EU accounts already carry `region = 'eu'`, so **no EU data moves**. Rules that keep this possible from
today: no foreign key from content tables into `identity` / `platform` tables except by id; no customer content in those schemas; every
content query through `withAccountContext()`; host names from configuration.

## Consequences

- Positive: much less to build and test in Wave C; the risky cross-host exchange disappears; lower running cost (no Saudi cell); a
  clear path to a second region.
- Negative / trade-offs: Saudi customers' data is stored in the EU until the later CR (the sign-up screen says so; the lawyer's view on
  this is part of R-26); an account created in the EU will never move (RULE-102 unchanged on that point).
- Follow-ups: C1 keeps `account.region` with the `eu` check; the deferred items are listed in CR-020 §12 and the traceability matrix §20.
