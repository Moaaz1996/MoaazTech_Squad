# Change Request CR-004 — Align design docs with the slice 0 scaffold

| Field | Value |
|---|---|
| Raised by | developer (slice 0 deviations DEV-01, DEV-02, DEV-03, DEV-04, DEV-05, DEV-06); written up by solution-architect; decisions by the owner |
| Raised in phase | 05 (slice 0, PR #9, branch `phase/05-development-scaffold`) |
| Date | 2026-11-21 |
| Affects approved phase(s) | 04 |
| Priority | Low (documentation only; no requirement, API or behaviour changes) |
| Status | Proposed (approved by the owner on 2026-11-21; takes effect when this PR is merged) |

## 1. What is wrong or missing
Building slice 0 showed four places where the approved phase 04 design documents differ from what is practical or from
what the same documents already require:
- **Package manager.** `project-structure.md` §1, §3 and §6 say pnpm with `pnpm-lock.yaml`. Slice 0 uses **npm** with
  `package-lock.json`. The existing CI workflow runs `npm ci` and caches npm natively.
- **Database tests.** `project-structure.md` §1 and §5 say integration tests run against the local Supabase stack (Supabase CLI or
  Testcontainers). The Supabase local stack images could not be pulled in the build environment.
- **ERD detail.** The diagrams in `data-model.md` §2 leave out things that §1 and §3 of the same document already require:
  `account_id` on child tables, the Trash columns on `document`, `kb_item.source_thread_id` (EC-035) and a proper join table
  for message attachments. A few smaller columns were also missing.
- **Features that arrive later.** The design does not say that some database features are added by later slice migrations, not by
  the initial schema.

## 2. Why it matters (evidence)
- Slice 0 progress report, `docs/05-development/progress.md` §4 (DEV-01..DEV-06), and the slice 0 migration
  `supabase/migrations/20261121000000_initial_schema.sql` (50 tables, `account_id` on every business table, composite foreign
  keys, 153 RLS policies).
- The lockfile has to be generated with **npm 11** and `npm install --before=<date>`, so every package is at least two weeks
  old (progress.md TD-006). `npm ci` with npm 10, as in CI, works.
- Database tests run on **PGlite** (Postgres 17 in WASM, in-process) with a small test-only Supabase shim
  (`tests/integration/support/supabase-shim.sql`: Supabase roles, `auth.users`, `auth.uid()`). They test the real migration
  SQL without Docker. The migration was also checked once on a real `postgres:17` container.
- Later slices and agents read the design documents. They should describe the schema and tooling that actually exist, so nobody
  "fixes" the code back to an out-of-date document.

## 3. Proposed change
| Document | Section | Current | Proposed |
|---|---|---|---|
| `docs/04-design/project-structure.md` | §1 layout | `pnpm-lock.yaml` (pnpm via corepack); integration tests on local Supabase | `package-lock.json` (npm; npm 11 + `--before=<date>`), `.npmrc` (`save-exact`, `engine-strict`); PGlite + Supabase shim for DB tests |
| `docs/04-design/project-structure.md` | §3 lint/format | `pnpm format` | `npm run format` |
| `docs/04-design/project-structure.md` | §5 test strategy | Integration on local Supabase (CLI) + MinIO | Database tests on PGlite + shim; API + DB tests on PGlite; a **Supabase CLI CI job** for `pg_cron`, Realtime and Auth is added in a later slice (slice 1 or 5) |
| `docs/04-design/project-structure.md` | §6 CI | `corepack enable && pnpm install --frozen-lockfile`; `pnpm audit` | `npm ci` (cached); lockfile rule (npm 11, `--before=<date>`); `npm audit`; slice 0 added the CodeQL `javascript-typescript` language |
| `docs/04-design/data-model.md` | §2 ERDs | Child tables without `account_id`; no Trash columns on `document`; no `kb_item.source_thread_id`; `message }o--o{ document` | `account_id` on all child tables; `document.trashed_at/purge_at`; `kb_item.source_thread_id` (EC-035) and `purge_at` on Trash tables; `message_document` join table; `owner_settings.daily_report_channels`; `ops.job` and `secure.secret` labelled; `ops` table list completed |
| `docs/04-design/data-model.md` | new §2.4, §3, §4 | — | Note that pgvector (optional, ADR-003; knowledge slice), the `pg_cron` tick (jobs slice), Realtime policies (chat slice) and the security-definer KB write functions (knowledge slice) come in later slice migrations |
| `docs/04-design/architecture.md` | §4 environments (dev row) | Local Supabase stack required for dev tests | PGlite for DB tests; Supabase CLI stack optional locally and used in a later CI job |
| `gates/04-design.approved` | revision | 1 | 2 (CR-004) |

## 4. Impact
| Area | Impact |
|---|---|
| Requirements / stories / tests | None. No BR, FR, NFR, RULE, EC, UC, US or TC changes |
| Design / API / data model | Documentation only. The data model gains no new entities beyond what §1/§3 already required (the `message_document` join table replaces a many-to-many line). The OpenAPI contract and ADRs are unchanged |
| Code already written | None. The docs now match slice 0 (PR #9) |
| Schedule / cost | None. A later slice adds a Supabase CLI CI job (uses free GitHub Actions minutes) |

## 5. Affected IDs
- New: none.
- Changed (documentation references only): ADR-003 (pgvector timing), ADR-007 (`pg_cron` tick timing), ADR-017 (Realtime
  policy timing). The ADR files themselves are unchanged; `data-model.md` §2.4 records the timing. EC-035 and RULE-016 are referenced, not changed.

## 6. Decision (owner)
Approved by the owner on 2026-11-21. Merging this CR PR records the approval. Gate file `gates/04-design.approved`
revision bumped from 1 to 2.
