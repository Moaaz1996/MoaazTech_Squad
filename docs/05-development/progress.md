# Development Progress — MoaazTech Squad

| Version | Date | Author | Status |
|---|---|---|---|
| 0.1 | 2026-11-21 | developer | Slice 0 (scaffold) in review; slice plan proposed |

> **Plain language:** phase 05 builds the app in ten pieces ("slices"). Each slice is one pull request that you review
> and merge. Slice 0 (this one) builds no features: it sets up the project, the database structure, the safety checks
> and the tests, so every later slice starts on solid ground. Merging a slice does **not** approve phase 05; only the
> final slice (slice 9) carries the phase 05 approval file.

## 1. Status

| Slice / PR | Stories | Status | Tests added | Coverage (lines) | Notes |
|---|---|---|---|---|---|
| 0 · scaffold (`phase/05-development-scaffold`) | — (enables all; API-001 for US-031) | In review | 111 unit / contract / integration, 14 e2e (7 × 2 viewports) | 99.4 % (`src/lib`, `src/app/api`) | No gate file |
| 1 · foundation | US-001, 002, 003, 005, 050, 052 | Planned | | | |
| 2 · agents | US-007, 008, 009, 010, 047 | Planned | | | |
| 3 · chat | US-004, 011, 012, 013, 014, 015, 016, 017, 051, 053, 054 | Planned | | | |
| 4 · knowledge | US-019, 020, 021, 022, 023, 024, 025, 046, 048 | Planned | | | |
| 5 · notifications | US-039, 040 | Planned | | | |
| 6 · coordinator | US-018, 032, 033, 034, 035, 036, 037, 038 | Planned | | | |
| 7 · reports-scheduler | US-026, 027, 028, 029, 030, 031 | Planned | | | |
| 8 · telegram | US-041, 043, 045 | Planned | | | |
| 9 · privacy-usage (**final, carries `gates/05-development.approved`**) | US-006, 049, 055, 056, 057 | Planned | | | |

## 2. Slice plan (all 55 v1 stories)

Order follows dependencies first, then value, using the PRD §10 build order: account and AI → agents → chat →
knowledge → Coordinator with in-app/email notifications → daily report and tracking → Telegram → training, dashboard,
export/delete. Each story is listed once, in the slice that finishes it. Every API-### is first delivered in exactly one slice (API-106/107, the Trash, start with threads in slice 3 and are extended to all item types in slice 9).

| # | Branch `phase/05-development-…` | Stories (count) | APIs delivered | Main modules / infrastructure | Depends on |
|---|---|---|---|---|---|
| 0 | `scaffold` | — (0) | API-001 | Project layout, lint/format/type/test/build/e2e, initial schema migration with RLS, problem+json, validation, i18n shell (ar/en, RTL/LTR), logger, env, health | — |
| 1 | `foundation` | US-001, US-002, US-003, US-005, US-050, US-052 (6) | API-002..010, API-013..020, API-022, API-023 | `auth` (password + TOTP, lockout, idle timeout, re-auth, CSRF, sessions, activity-log writes), `settings`, `ai` connections (envelope encryption, key test, OpenRouter PKCE), `privacy` transfer notices, rate-limit + idempotency helpers, `scripts/create-owner.ts`, seed defaults | 0 |
| 2 | `agents` | US-007, US-008, US-009, US-010, US-047 (5) | API-021, API-026..033 | `agents` (8 built-ins seeded, aliases, limits, instruction versions, safety baselines), model list | 1 |
| 3 | `chat` | US-004, US-011, US-012, US-013, US-014, US-015, US-016, US-017, US-051, US-053, US-054 (11) | API-034..044, API-106, API-107 (threads) | `chat` / ConversationService (mention parsing, routing, confirmation, turns, discuss rounds, stop, queue, summaries), `ModelGateway` (stream, retries, fallback, metering, error codes), Realtime token, disclaimers by code, answer-language detection | 1, 2 |
| 4 | `knowledge` | US-019, US-020, US-021, US-022, US-023, US-024, US-025, US-046, US-048 (9) | API-045..059 | `documents` (R2 signed uploads, extraction, dedupe), `kb` (CRUD, scope, duplicates/conflicts, proposals), `retrieval` (FTS + trigram, context budget), `web` (Tavily/Brave, query guard, untrusted wrapping), `training` (ratings, corrections); optional pgvector migration | 3 |
| 5 | `notifications` | US-039, US-040 (2) | API-011, API-012, API-094..096, API-101, API-108, API-109 | Job runner (pg_cron 15 s tick, HMAC, claim/retry/dead), `NotificationService`, in-app centre, `EmailAdapter` (Resend, bounce webhook), preferences | 1 |
| 6 | `coordinator` | US-018, US-032, US-033, US-034, US-035, US-036, US-037, US-038 (8) | API-068..093 | `coordinator` (reminders with natural-language parse, snooze, re-send; tasks; notes; agenda), `meetings` (consent, 5-min chunks, transcription, MoM, tasks from MoM, audio expiry), `speech` (voice input) | 3, 5 |
| 7 | `reports-scheduler` | US-026, US-027, US-028, US-029, US-030, US-031 (6) | API-060..067 (+ report/run handlers on API-108/109) | `reports` (daily report, 0 AI calls on quiet days, proposals, decisions), `scheduler` (tracking tasks, DST/zone math, only-new items, run history, failure alerts) | 4, 5 |
| 8 | `telegram` | US-041, US-043, US-045 (3) | API-097..100 | `channels` (TelegramAdapter, link codes, inbound commands, expert switch, 4,096-char rendering, retries/fallback) | 3, 5, 6, 7 |
| 9 | `privacy-usage` (**final**) | US-006, US-049, US-055, US-056, US-057 (5) | API-024, API-025, API-102..105 (+ API-106/107 for all item types) | `usage` (dashboard, budget alerts/hard stop, model prices), `privacy` (export, delete everything, Trash for all types), activity-log view; traceability and phase 05 gate | all |

Total: 6 + 5 + 11 + 9 + 2 + 8 + 6 + 3 + 5 = **55 stories**; API-001..API-109 all assigned.

Note on order: the example order in the slice-0 brief put notifications/email after Telegram. Reminders (slice 6) and
the daily report (slice 7) deliver through the in-app notification centre and need the job runner, so notifications
and the runner come first (slice 5), as in the PRD §10 build order.

## 3. Slice 0 — what was built

| Area | Files | Notes |
|---|---|---|
| Layout | `src/app`, `src/lib`, `src/components`, `src/styles`, `messages/`, `supabase/`, `tests/{integration,contract,e2e,fixtures}` | As in project-structure.md §1; `src/modules/*` folders are created by the slice that owns each module |
| Tooling | `package.json`, `tsconfig.json` (strict, `noUncheckedIndexedAccess`), `eslint.config.mjs`, `.prettierrc`, `redocly.yaml`, `vitest.config.ts`, `playwright.config.ts`, `.nvmrc` (22) | Scripts: `lint` (ESLint + Prettier check + i18n key check + Redocly OpenAPI lint), `typecheck`, `test` (Vitest with coverage thresholds), `build`, `test:e2e` |
| Lint rules | `eslint.config.mjs` | typescript-eslint strict, react, react-hooks, jsx-a11y, Next.js rules, `no-console`, `react/no-danger`; **module boundaries** (API → lib and module `index.ts` only); **RTL**: physical Tailwind classes banned; **time**: no `new Date()` / `Date.now()` outside `src/lib/time` |
| Database | `supabase/migrations/20261121000000_initial_schema.sql` | 50 tables in `public`, `ops`, `secure`; `account_id` on every business table with composite foreign keys; RLS on every table (153 policies); constraints and triggers for RULE-004, 006, 008/064, 009, 011, 017, 018, 021, 022, 024, 026, 030, 033, 034, 036, 037, 038, 042, 044, 047, 050, 051, 054, 062, 063, 067 |
| HTTP | `src/lib/http.ts`, `src/lib/errors.ts`, `src/lib/error-codes.ts`, `src/lib/validation.ts` | RFC 9457 problem+json with stable codes (api-documentation.md §2) and localised titles; Zod validation helpers with localised, value-free field errors; request id; content-free access log |
| Health | `src/app/api/v1/health/route.ts`, `src/lib/health.ts` | API-001 exactly as in openapi.yaml: `200 {status, db, time}` or `503 SERVICE_UNAVAILABLE`; 3 s DB timeout |
| i18n | `src/lib/i18n/*`, `messages/{ar,en}.json`, `scripts/check-i18n.mjs`, `src/proxy.ts` | next-intl with `/ar` (RTL) and `/en` (LTR); Arabic browsers get Arabic; Western digits + Gregorian calendar (RULE-057) |
| App shell | `src/app/[locale]/{layout,page,not-found}.tsx`, `src/components/language-switch.tsx` | `<html lang dir>` per locale, skip link, keyboard-reachable switch with `aria-current` |
| Security | `next.config.ts` | CSP, HSTS, `nosniff`, `X-Frame-Options: DENY`, Referrer-Policy, Permissions-Policy (microphone self only), no `X-Powered-By`; API responses `private, no-store` |
| Config | `.env.example`, `src/lib/env.ts`, `supabase/config.toml`, `supabase/seed.sql`, `vercel.json` | Names only; env validated with Zod, errors name variables, never values; sign-ups disabled; region `fra1` |
| Workflows | `.github/workflows/security.yml` | CodeQL matrix now `[actions, javascript-typescript]`. `ci.yml` unchanged: it detects `package.json`, runs `npm ci`, `lint`, `typecheck`, `test`, `build` |

### Test results (local, 2026-11-21)

| Check | Result |
|---|---|
| `npm run lint` | Pass (ESLint 0 warnings, Prettier, i18n 71 keys in ar/en, Redocly: OpenAPI valid) |
| `npm run typecheck` | Pass |
| `npm test` | 111 tests in 15 files pass. Coverage: lines 99.4 %, statements 99.4 %, functions 100 %, branches 94.8 % (thresholds 80/80/80/75; `src/modules/**` 85 %, no module code yet) |
| `npm run build` | Pass (Next.js production build) |
| `npm run test:e2e` | 14 pass (Chromium desktop + 360 px): ar/en switch flips `dir`, Arabic browser → `/ar`, keyboard focus, axe (0 serious/critical) in ar and en, security headers, health 503 without DB |
| Migration on real Postgres | One-off manual check: migration applied on `postgres:17-alpine` (Docker), 50 tables, 153 policies; `GET /api/v1/health` returned 200 with the DB up and 503 problem+json (Arabic title) after stopping it |
| `npm audit --omit=dev --audit-level=high` | 0 vulnerabilities |

## 4. Deviations from design

| Item | Design said | Implemented | Reason | CR |
|---|---|---|---|---|
| DEV-01 Package manager | pnpm + `pnpm-lock.yaml` (project-structure.md §1, §6) | npm + `package-lock.json` | Slice 0 brief asked for `package-lock.json` and `npm audit`; ci.yml supports it natively and caches npm installs | Suggested CR (docs only): update project-structure.md §1/§3/§6 |
| DEV-02 DB integration tests | Local Supabase (CLI + Docker) or Testcontainers (§1, §5) | PGlite (Postgres 17 in WASM) + a test-only Supabase shim (`tests/integration/support/supabase-shim.sql`: roles, `auth.users`, `auth.uid()`) | Supabase's image registry is not reachable from this environment ("data limit exceeded"); PGlite runs in CI without Docker. The migration was also checked once on a real `postgres:17-alpine` container | Suggested CR: allow PGlite for schema/RLS tests; keep a Supabase CLI job for pg_cron, Realtime and Auth from slice 1/5 |
| DEV-03 pgvector | `vector` columns + HNSW indexes (optional) | Not in the initial migration | ADR-003 makes semantic search optional; added with a new migration in the knowledge slice (4) when the owner turns it on | — |
| DEV-04 pg_cron / pg_net tick, Realtime policies, KB security-definer functions | In migrations | Not in the initial migration | Added by the slices that use them (5, 3, 4), each with tests | — |
| DEV-05 ERD detail | Some child tables in the ERD lack `account_id`; document Trash columns, `kb_item.source_thread_id`, message↔document join not drawn | `account_id` on every business table (data-model.md §1 convention), composite FKs; `document.trashed_at/purge_at` (§5 says Trash); `kb_item.source_thread_id` (§3 EC-035); join table `message_document` | Follows the written conventions and rules where the diagram is less detailed | Suggested CR (docs only): align ERD |
| DEV-06 `ops.job` location | ERD 2.3 draws `job` with app tables | `ops.job` | data-model.md §1 puts jobs in `ops`; no client grants | — |
| DEV-07 TypeScript / ESLint majors | — | TypeScript 6.0.3 (not 7.x), ESLint 9.39.5 (not 10.x) | typescript-eslint supports TS < 6.1; `eslint-plugin-react` and `jsx-a11y` support ESLint ≤ 9 | — |
| DEV-08 Next.js middleware file | — | `src/proxy.ts` | Next.js 16 renamed `middleware.ts` to `proxy.ts` | — |
| DEV-09 Coverage scope | ≥ 80 % lines overall | Measured on server code (`src/lib`, `src/modules`, `src/app/api`, `src/jobs`, `src/channels`); pages and client components are covered by Playwright | Unit coverage of React pages adds little; two next-intl glue files (`request.ts`, `navigation.ts`) run only inside Next.js and are covered by the build and e2e | — |

## 5. Technical debt

| ID | Description | Impact | Plan |
|---|---|---|---|
| TD-001 | API-001 rate limit (60/min per IP) not enforced yet | Low (health returns no data) | Postgres token bucket helper in slice 1; apply to all routes |
| TD-002 | CSP allows `'unsafe-inline'` scripts/styles; no Supabase/R2/Sentry origins yet | Medium | Nonce-based CSP via `src/proxy.ts`; add origins as integrations land (slices 3–5) |
| TD-003 | System font stack; no self-hosted Arabic/Latin font | Low (visual) | Self-host IBM Plex Sans Arabic or Noto Sans Arabic in slice 1 |
| TD-004 | E2E tests run locally but not in `ci.yml` | Medium | Propose a CI step (Playwright with cached browsers) in slice 1; full suite in phase 08 |
| TD-005 | Dev-only advisory GHSA-g3hv-75wg-m249 (minimatch, moderate) via typescript-eslint 8.72.1 | Low (dev tooling, lint globs only) | Upgrade to typescript-eslint ≥ 8.73.0 once it is two weeks old (after 2026-11-30) |
| TD-006 | npm 10 crashes (`edgesOut`) building a fresh tree for the vitest 5 peer set; the lockfile was generated with npm 11.6.2 and `--before=2026-11-07`. `npm ci` (npm 10, as in CI) works | Low | Use `npm install --before=<date>` (npm 11) when changing dependencies; documented in README |
| TD-007 | Problem `type` base URI is `https://msq.example/problems/` (contract example) | Low | Confirm the domain in phase 09 |
| TD-008 | Owner time zone in next-intl is the seed default (Asia/Riyadh) until settings load per request | Low | Slice 1 (US-052) |

> **Owner decision (2026-11-21):** technical debt TD-001 to TD-008 is accepted for now. Each item must be fixed in the slice named in its plan, or before phase 08 at the latest.

## 6. Dependency policy

- Exact versions only (`.npmrc` `save-exact=true`); lockfile committed.
- Every package in `package-lock.json` (direct and transitive, 550) was published on or before 2026-11-07 (two weeks
  before 2026-11-21); checked against the registry `time` data. The lockfile was resolved with
  `npm install --before=2026-11-07T00:00:00Z`.
- `@playwright/test` and `playwright-core` are pinned to 1.63.0 to match the pre-installed Chromium (revision 1243).
- `npm audit --omit=dev --audit-level=high`: 0 vulnerabilities. Full audit: 7 moderate, all dev-only, one root cause (TD-005).

## 7. Local setup

See [README.md](../../README.md#local-development). Short version:

```bash
nvm use                         # Node 22
npm ci
cp .env.example .env.local      # fill in values locally; never commit .env files
npm run lint && npm run typecheck && npm test && npm run build
npm run test:e2e                # starts a production server on port 3100
```
