# Development Progress — MoaazTech Squad

| Version | Date | Author | Status |
|---|---|---|---|
| 0.1 | 2026-11-21 | developer | Slice 0 (scaffold) in review; slice plan proposed |
| 0.2 | 2026-11-22 | developer | Slice 0 merged (PR #9), CR-004 merged (PR #10); slice 1 (foundation) in review |
| 0.3 | 2026-11-22 | developer | Slice 1 merged (PR #11); slice 2 (agents) in review |

> **Plain language:** phase 05 builds the app in ten pieces ("slices"). Each slice is one pull request that you review
> and merge. Slice 0 set up the project, the database structure, the safety checks and the tests. Slice 1 adds secure
> sign-in (password + authenticator code), your settings, and connecting your own AI provider. Slice 2 adds your expert
> team: the 8 built-in agents, adding your own agents, turning agents on and off, choosing an AI model per agent and a
> cheaper "light model", and editing each agent's instructions with a full version history. Merging a slice does
> **not** approve phase 05; only the final slice (slice 9) carries the phase 05 approval file.

## 1. Status

| Slice / PR | Stories | Status | Tests added | Coverage (lines) | Notes |
|---|---|---|---|---|---|
| 0 · scaffold (`phase/05-development-scaffold`) | — (enables all; API-001 for US-031) | Merged (PR #9) | 111 unit / contract / integration, 14 e2e (7 × 2 viewports) | 99.4 % (`src/lib`, `src/app/api`) | No gate file |
| 1 · foundation (`phase/05-development-foundation`) | US-001, 002, 003, 005, 050, 052 | Merged (PR #11) | 241 unit / contract / integration (PGlite), 28 e2e (20 desktop + 8 phone) | 98.8 % lines overall; modules ai 96 %, auth 99 %, privacy 90 %, settings 100 % | No gate file; see §3a |
| 2 · agents (`phase/05-development-agents`) | US-007, 008, 009, 010, 047 | In review | 325 unit / contract / integration (+84), 38 e2e (27 desktop + 11 phone) | 98.8 % lines overall; modules agents 97.9 %, ai 97.6 % | No gate file; see §3b |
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

## 3a. Slice 1 — foundation (what was built)

| Story | Delivered | Test cases (where tested) | Still to come (owning slice) |
|---|---|---|---|
| US-001 Sign in securely | Password (Supabase Auth) → TOTP, first-time enrolment with QR + 10 recovery codes (scrypt hashes), recovery-code sign-in, opaque HttpOnly session cookie, 60-min idle timeout, lockout 5 failures / 15 min (password and code failures count), re-authentication (5 min), CSRF check, sign-out, activity-log writes, no sign-up page, `scripts/create-owner.ts` | TC-001 (integration + e2e), TC-002 (contract + e2e), TC-003 (integration), TC-004 (integration), TC-005 (integration) | Lockout **e-mail delivery**: the job is queued (`ops.job` `email.lockout`, sequence diagram); it is sent once the job runner and e-mail adapter exist (slice 5). Activity-log **view** (US-057, slice 9) |
| US-002 Connect AI with an API key | Notice → re-auth → key test (free model-list / key-info call) → envelope-encrypted save, `…last4` only, idempotent create, one connection per purpose+role, test now, primary/backup swap, remove (key destroyed) | TC-006 (integration + e2e), TC-007 (integration + e2e), TC-008 (e2e), TC-009 (integration: activity log, stored responses, jobs, connections; full manual search in phase 07/08) | — |
| US-003 Connect AI through OpenRouter | OAuth PKCE S256, state bound to the session (10 min, single use), code exchange, key test, save | TC-010 (integration + e2e with a fake OpenRouter), TC-011 (integration) | Live check against OpenRouter on staging (phase 08) |
| US-005 See where my data goes | Data-transfer notice per provider and notice version (RULE-012), stored acknowledgements, processors list (API-013), policy link + no-training note per provider (RULE-061) | TC-017 (integration + e2e), TC-018 (integration + e2e), TC-019 (integration + e2e) | Notice before the first document upload (slice 4). Policy links need owner review (OQ-1) |
| US-050 Use the app in Arabic or English | Every slice 1 screen in ar (RTL) and en (LTR), language saved in settings, self-hosted Arabic/Latin font, keys/zones/codes isolated with `<bdi dir="ltr">` | TC-156 (e2e on sign-in, home, settings, AI settings; axe 0 serious/critical) | TC-157 (mixed-direction message paragraphs) when chat messages exist (slice 3) |
| US-052 Dates and times in my time zone | Default Asia/Riyadh, IANA validation, owner zone used by next-intl per request (TD-008), Gregorian + Western digits | TC-161 (unit + integration + e2e), TC-162 (unit + integration + e2e) | "Schedules keep local times" part of TC-162 (RULE-027 recompute on zone change, slice 7) |

Also in slice 1: API-008 `GET /me`, API-009/010 all settings fields (daily report, retention, Telegram expert access, light
model, RULE-054 budget fields), Postgres token-bucket rate limits on every slice 1 endpoint and on health (TD-001),
Idempotency-Key helper, Playwright suite against a local fake stack and an e2e CI job (TD-004).

**Migration** `supabase/migrations/20261122000000_auth_sessions_and_connections.sql`: `ops.auth_challenge`,
`ops.auth_lockout`, `ops.reauth_grant`, session token hash / IP hash / user agent on `ops.user_session`, session binding of
the OpenRouter PKCE state, and a deferrable unique `(account_id, purpose, role)` on `ai_connection`. RLS on, no client grants.

**Bugs found by the e2e suite and fixed in this slice:** postgres.js re-serialised pre-stringified JSON for `jsonb`
parameters (activity-log metadata would have been stored as a JSON string); PGlite accepts both, so only the real-driver
run caught it. `jsonParam()` now passes values and refuses top-level arrays.

### Slice 1 test results (local, 2026-11-22)

| Check | Result |
|---|---|
| `npm run lint` | Pass (ESLint 0 warnings, Prettier, i18n 183 keys in ar/en, Redocly valid) |
| `npm run typecheck` | Pass |
| `npm test` | 241 tests in 28 files pass. Coverage: lines 98.8 %, statements 97.1 %, functions 99.2 %, branches 90.9 % |
| `npm run build` | Pass |
| `npm run test:e2e` | 28 pass (two consecutive runs): sign-in with TOTP enrolment, recovery codes, sign-out, wrong code/password, settings (zone, language RTL), AI connections (notice, re-auth, key saved as …a9F2, rejected key, OpenRouter connect), axe on ar/en screens, health 200 with the DB |
| `npm audit --omit=dev --audit-level=high` | 0 vulnerabilities |
| Lockfile dates | 609 packages, none published after 2026-11-07 |

## 3b. Slice 2 — agents (what was built)

| Story | Delivered | Test cases (where tested) | Still to come (owning slice) |
|---|---|---|---|
| US-007 Use the 8 built-in experts | Business Analyst, Product Manager, Legal & Compliance, UX, Finance, HR, Technical Lead, Coordinator with English/Arabic names, aliases (e.g. `@BA`, `@محلل_الأعمال`), role texts and version-1 instructions (`src/modules/agents/builtins.ts`). Seeded with the owner (`npm run owner:create`); accounts created before slice 2 get them on the first agent listing. Agent list page in ar/en | TC-023 (integration + e2e en/ar) | TC-024 (reply label "Finance · 14:32") needs chat (slice 3) |
| US-008 Add a new agent | API-027 with Idempotency-Key; names and aliases unique after the same normalisation as the database (RULE-006: case, accents, Arabic letter forms, tatweel); the conflicting agent is named (EC-050); max 20 enabled (RULE-067, app check + deferred DB trigger); instruction version 1; create form | TC-025 (integration + e2e: listed and in `GET /agents?enabled=true` at once), TC-026 (integration + e2e), TC-027 (integration) | Mention autocomplete and routing (slice 3) |
| US-009 Edit and disable agents | API-028/029/030: edit names, aliases, roles; disable pauses active scheduled tasks (`paused_reason = agent_disabled`) and cancels their queued runs; re-enable keeps them paused (RULE-068); Coordinator cannot be disabled, built-ins cannot be deleted (EC-051); deleting a custom agent deletes its tasks, keeps its messages, and asks what to do with KB items only it can see: Trash (default) or transfer to another agent, atomically and logged (owner decision OQ-5, DEV-20, DEV-23) | TC-028, TC-029, TC-030 (integration; e2e for disable/enable and delete) | "Agent disabled" notice when mentioned (EC-003, slice 3); scheduled tasks are created from slice 7 |
| US-010 Choose models per agent | API-021 model list per connection (Anthropic, OpenAI, Google, Groq, OpenRouter, OpenAI-compatible; free list endpoints, cached 1 hour in `ops.model_list_cache`); model per agent (API-029, chat connections only; cleared if the connection is removed); light model picker on AI settings (API-010); `AgentService.modelFor` for the chat slice | TC-031, TC-032 (integration + e2e: assignment and setting saved) | Calls actually made with the model (TC-031, slice 3 ModelGateway) and the light model used by the daily report (TC-032, slice 7) — see TD-013 |
| US-047 Edit instructions with history | API-031/032/033: ≤ 8,000 characters counted like Postgres (RULE-047), every save a new version, restore copies an earlier version into a new one, cursor paging; version history page with differences against the current text (FR-050) and restore. **Protected safety baseline** outside the editable text (`src/modules/agents/baseline.ts`): RULE-058 disclaimers with the exact BRD wording in English **and Arabic**, no securities recommendations for Finance (RULE-059), untrusted-content rule (RULE-069) and mention rule, for every agent. `buildSystemPrompt` puts the baseline after the instructions; `withDisclaimer` appends the disclaimer by code | TC-149 (integration + e2e), TC-150 (unit + integration + e2e), TC-151 (unit + integration: prompt keeps the baseline and the answer ends with the disclaimer after the owner deletes it from the instructions) | The baseline and `withDisclaimer` are applied to real answers on every channel in slice 3 (chat) and slice 8 (Telegram) |

Also in slice 2: shared opaque cursor helper (`src/lib/pagination.ts`), line diff (`src/lib/text-diff.ts`), agent screens
(`/agents`, `/agents/new`, `/agents/{id}`, `/agents/{id}/versions`) in Arabic (RTL) and English (LTR), the "Agents" link in
the header, and the TD-012 lint rule.

**Migrations** `supabase/migrations/20261123000000_agents_model_cache.sql`: `ops.model_list_cache` (one row per
connection, deleted with it), RLS on, no client grants; `20261123010000_kb_trash_on_agent_delete.sql`: RULE-017 checked
for live KB items only, and an item with no agent left comes back shared when restored from the Trash (DEV-20);
`20261123020000_agent_deleted_activity.sql`: activity-log event `agent_deleted` (DEV-23).

**Bug found by the e2e suite and fixed in this slice:** Next.js loaded `src/lib/db/client.ts` more than once (page and
route-handler bundles), so one server process could open several database pools. On the e2e fake stack, statements
from two pools were interleaved (a request failed with a uuid parameter holding another statement's value; the CI
sign-out test was flaky for the same reason). The pool and `Db` are now kept on `globalThis`: one pool per process,
also in production. The agent tables, alias normalisation, the 20-agent limit, the
Coordinator and built-in protections and append-only versions were already in the initial schema.

### Slice 2 test results (local, 2026-11-22)

| Check | Result |
|---|---|
| `npm run lint` | Pass (ESLint 0 warnings, Prettier, i18n 260 keys in ar/en, Redocly valid) |
| `npm run typecheck` | Pass |
| `npm test` | 325 tests in 34 files pass. Coverage: lines 98.8 %, statements 96.8 %, functions 99.2 %, branches 90.6 %. Modules: agents 98.0 % lines / 94.2 % statements, ai 97.6 % / 95.4 % (threshold 85 %) |
| `npm run build` | Pass |
| `npm run test:e2e` | 38 pass, two consecutive runs (27 desktop + 11 phone at 360 px): built-in list, duplicate alias named, create, disable/enable, model from the provider list, instructions v2 + differences + restore v3, 8,001 characters blocked, light model, delete without and with private knowledge (transfer to UX, default Trash, Arabic dialog), Arabic RTL list and Finance page with the Arabic disclaimer, axe 0 serious/critical |
| `npm audit --omit=dev --audit-level=high` | 0 vulnerabilities |
| Dependencies | None added or changed |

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
| DEV-09 Coverage scope | ≥ 80 % lines overall | Measured on server code (`src/lib`, `src/modules`, `src/app/api`, `src/app/_server`, `src/jobs`, `src/channels`); pages and client components are covered by Playwright | Unit coverage of React pages adds little; framework glue (`src/lib/i18n/navigation.ts`, `src/app/_server/i18n-request.ts`, `src/app/_server/session.ts`) runs only inside Next.js and is covered by the build and e2e | — |
| DEV-10 Session cookie content (slice 1) | openapi `cookieAuth`: "Supabase Auth session, AAL2" | Supabase Auth checks the password and the TOTP code (AAL2); the `msq_session` cookie then holds an **opaque random token** for a server-side session (`ops.user_session`, SHA-256 hash stored). The provider session is signed out right after sign-in | Server-side sessions give the RULE-065 idle timeout and instant revocation in one place, with the same cookie name and flags (HttpOnly, Secure, SameSite=Lax) | Suggested CR (docs only): reword the `cookieAuth` description |
| DEV-11 Extra API-015/017 outcomes (slice 1) | Errors listed: AI_KEY_REJECTED, AI_OUT_OF_CREDIT | Also `429 AI_RATE_LIMITED` (provider busy during the key test) and `503 SERVICE_UNAVAILABLE` (provider did not answer); nothing is saved in either case | The contract has no code for these real outcomes; both codes exist in api-documentation.md §2 | Suggested CR (docs only): list them on API-015/017 |
| DEV-12 API-017 error page (slice 1) | Errors as problem+json | Same status codes; a browser (`Accept: text/html`) gets a small localised HTML page linking back to AI settings, other clients get problem+json | The browser is redirected here by OpenRouter; raw JSON would be a dead end (TC-011 "message shown") | Suggested CR (docs only) |
| DEV-13 Role change (API-018, slice 1) | `409 CONFLICT` listed | Changing the role swaps with the other connection of the same purpose, in one transaction | Otherwise a backup could never be promoted while a primary exists (US-004) | Suggested CR (docs only) |
| DEV-14 New ops tables (slice 1) | data-model.md `ops` list | `ops.auth_challenge`, `ops.auth_lockout`, `ops.reauth_grant`; extra columns on `ops.user_session` and `ops.oauth_pkce_state`; unique `(account_id, purpose, role)` on `ai_connection` (API-015 "only one connection per purpose and role") | Needed for API-002..007 and API-016/017 | Suggested CR (docs only): add to data-model.md |
| DEV-15 Supabase CLI CI job (slice 1) | CR-004: added "in slice 1 (Auth) or slice 5" | Deferred to slice 5, together with pg_cron and Realtime. Slice 1 tests the Supabase Auth adapter against documented GoTrue responses (mocked HTTP) and a fake GoTrue in e2e | One Docker-based job for all Supabase services; Supabase's image registry was also unreachable from the build environment | — (within CR-004's options) |
| DEV-16 API-021 extra outcomes (slice 2) | Errors listed: AI_KEY_REJECTED | Also `422 AI_OUT_OF_CREDIT`, `429 AI_RATE_LIMITED` and `503 SERVICE_UNAVAILABLE` (provider did not answer), as for the key test (DEV-11); a rejected key marks the connection `invalid` (RULE-052) | Real provider outcomes with existing codes from api-documentation.md §2 | Suggested CR (docs only): list them on API-021 |
| DEV-17 Model-list cache table (slice 2) | API-021 "Cached for 1 hour per connection"; no table in data-model.md | `ops.model_list_cache (connection_id, account_id, models {items: [...]}, fetched_at)` | Serverless instances share no memory; the database cache works across them | Suggested CR (docs only): add to data-model.md `ops` list |
| DEV-18 AGENT_NAME_TAKEN details (slice 2) | Problem member `agents` documented "CONFIRMATION_REQUIRED only" | `409 AGENT_NAME_TAKEN` also carries `agents: [{agentId, name}]` (the agents already using the name, EC-050) and field errors naming the clashing fields | EC-050 needs the conflicting agent named; no new member invented | Suggested CR (docs only): widen the `agents` member description |
| DEV-19 Safety-baseline "keys" (slice 2) | data-model.md §8: built-ins seeded with "protected safety baseline keys" | No stored keys: the baseline is computed in code from the `disclaimer` column and the built-in Finance slug (`baselineKeysFor`); every agent, built-in or custom, gets the untrusted-content and mention rules | Nothing the owner or an API can edit can remove it (RULE-047); no column existed | Suggested CR (docs only) |
| DEV-20 KB items of a deleted custom agent (slice 2) | API-030: "KB items scoped to it are kept"; RULE-017 requires at least one agent for scope `agents` | Owner decision 2026-11-22 (OQ-5, option b, extended): if the agent has live KB items only it can see, the delete dialog asks what to do with them. **Move to Trash** (default, pre-selected; RULE-064: purged after 30 days, restorable) or **Transfer to another agent** (any other agent of the account, built-in or custom, enabled or disabled), which makes them private to that agent. They never become shared at delete time. Without such items the normal confirmation is shown. Items also assigned to other agents stay live for those agents. Everything happens in one transaction with the activity-log entry (`agent_deleted`, metadata `{kbItems, choice}`). Migration `20261123010000_kb_trash_on_agent_delete.sql` lets a *trashed* item keep scope `agents` with no agent left (RULE-017 is checked for live items only). **On restore** such an item comes back **shared** (visible to all agents): RULE-017 knows only "shared" or "assigned to named agents", so "unassigned" is not a valid live state; a database trigger sets `shared` when an item with no agent leaves the Trash, whichever code restores it (API-107, slices 4/9). The owner can assign it to agents again | Keeps the knowledge without widening who sees it, and keeps RULE-017 true for every live item | Suggested CR (docs only): API-030 side effects and the restore rule; see DEV-23 for the request field |
| DEV-23 API-030 request body (slice 2) | `DELETE /agents/{agentId}`: no request body; errors 401, 404, 422 `BUILTIN_AGENT_NOT_DELETABLE`; no activity-log event for agents | Optional JSON body `{"kbItems": "trash" | {"transferTo": "<agentId>"}}`, default `"trash"` (no body = trash). A transfer target that is the agent itself, does not exist or belongs to another account → `422 KB_TRANSFER_TARGET_INVALID` (new error code, rule RULE-017, localised title in ar/en) and nothing changes; a malformed body → `400 VALIDATION_FAILED`. New activity-log event `agent_deleted` (migration `20261123020000_agent_deleted_activity.sql`). Response unchanged (`204`) | Owner decision OQ-5 (2026-11-22) | Suggested CR: add the request body, the error code to api-documentation.md §2 and the activity event to data-model.md |
| DEV-21 Built-in seeding (slice 2) | data-model.md §8 seed data | Created with the owner by `createOwner` (`npm run owner:create`), and on the first agent listing for accounts created before slice 2 (idempotent, by slug) | Same rows; no secret or owner data in `seed.sql` | — |
| DEV-22 Instruction length errors (slice 2) | OpenAPI `maxLength: 8000` on `instructions` / `text` (a schema validator would answer 400) | Over 8,000 characters → `422 INSTRUCTIONS_TOO_LONG` as listed in the responses; characters counted as Unicode code points (Postgres `char_length`); text of only spaces → `400`; bodies over 64,000 characters → `400` | Matches the documented error code and the database check | Suggested CR (docs only): drop `maxLength` or note the 422 |

## 5. Technical debt

| ID | Description | Impact | Plan |
|---|---|---|---|
| TD-001 | API-001 rate limit (60/min per IP) not enforced yet | Low (health returns no data) | **Done in slice 1**: Postgres token bucket (`src/lib/rate-limit.ts`) on health and every slice 1 endpoint |
| TD-002 | CSP allows `'unsafe-inline'` scripts/styles; no Supabase/R2/Sentry origins yet | Medium | Nonce-based CSP via `src/proxy.ts`; add origins as integrations land (slices 3–5) |
| TD-003 | System font stack; no self-hosted Arabic/Latin font | Low (visual) | **Done in slice 1**: IBM Plex Sans Arabic (SIL OFL 1.1, Arabic + Latin) self-hosted via `@fontsource/ibm-plex-sans-arabic` |
| TD-004 | E2E tests run locally but not in `ci.yml` | Medium | **Done in slice 1, accepted by the owner (2026-11-22)**: `e2e` job in `ci.yml` installs Chromium and runs the suite against the local fake stack; full suite in phase 08 |
| TD-005 | Dev-only advisory GHSA-g3hv-75wg-m249 (minimatch, moderate) via typescript-eslint 8.72.1 | Low (dev tooling, lint globs only) | Upgrade to typescript-eslint ≥ 8.73.0 once it is two weeks old (after 2026-11-30) |
| TD-006 | npm 10 crashes (`edgesOut`) building a fresh tree for the vitest 5 peer set; the lockfile was generated with npm 11.6.2 and `--before=2026-11-07`. `npm ci` (npm 10, as in CI) works | Low | Use `npm install --before=<date>` (npm 11) when changing dependencies; documented in README |
| TD-007 | Problem `type` base URI is `https://msq.example/problems/` (contract example) | Low | Confirm the domain in phase 09 |
| TD-008 | Owner time zone in next-intl is the seed default (Asia/Riyadh) until settings load per request | Low | **Done in slice 1**: `src/app/_server/i18n-request.ts` uses the signed-in owner's zone |
| TD-009 | AI provider policy links (Anthropic, OpenAI, Google, Groq) could not be fetched from the build environment; the OpenRouter guidance was verified by search | Low | Owner review (OQ-1); phase 07 check |
| TD-010 | Lockout e-mail is queued but not yet sent (no job runner / e-mail adapter) | Medium | Slice 5 |
| TD-011 | Real Supabase Auth TOTP endpoints are exercised only through adapter tests and a fake in e2e | Medium | Supabase CLI job (slice 5) and staging (phase 08) |
| TD-012 | "Only `ai`/`channels` may reveal secrets" is a convention, not a lint rule | Low | **Done in slice 2**: `no-restricted-imports` on `@/lib/crypto/secrets` everywhere in `src/` except `src/modules/ai`, `src/channels` and `src/lib/crypto` |
| TD-013 | TC-031 and TC-032 are proven up to the stored assignment (`modelFor`, settings `lightModel`), not yet by an AI call | Low | TC-031 with the ModelGateway (slice 3); TC-032 with the daily report (slice 7) |
| TD-014 | Model lists read one page (up to 1,000 models for Anthropic/Gemini); expired cache rows are only replaced on the next request | Low | Follow pagination if a provider lists more; purge with the job runner (slice 5) |
| TD-015 | E2E specs from `05-agents` on reuse one saved owner session because the sign-in endpoint allows 10 attempts per minute per IP | Low | A Playwright setup project for sign-in in phase 08 |

> **Owner decision (2026-11-21):** technical debt TD-001 to TD-008 is accepted for now. Each item must be fixed in the slice named in its plan, or before phase 08 at the latest.

> **Owner decision (2026-11-22):** design-document deviations (DEV-xx) from all slices are collected into **one change request at the end of phase 05**, not one per slice.

## 5a. Open questions for the owner

| # | Question | Proposed answer |
|---|---|---|
| OQ-1 | Please confirm the provider data-use policy links and no-training notes shown in AI settings (`src/modules/privacy/providers.ts`, `messages/*.json` `aiSettings.noTraining_*`) | ✅ Owner (2026-11-22): check them in the app during phase 08 testing |
| OQ-2 | Minimum owner password length in `npm run owner:create` | ✅ Owner (2026-11-22): **8 characters** (2-step verification is always required; Supabase Auth's own password rules also apply) |
| OQ-3 | Supabase project settings for staging/production (phase 09): TOTP MFA enabled, e-mail sign-ups disabled | As in ADR-004 and `supabase/config.toml` |
| OQ-4 | Please review the built-in agents' names, aliases, role texts and version-1 instructions, in English and Arabic (`src/modules/agents/builtins.ts`) | ✅ Owner (2026-11-22): **accepted as they are**; the owner edits them in the app when needed |
| OQ-5 | When you delete one of **your own** agents, what happens to Knowledge Base items that only that agent could see? (DEV-20) | ✅ Owner (2026-11-22): the delete dialog asks. **Move to Trash** (default; 30 days, restorable; a restored item comes back shared) or **Transfer to another agent** (built-in or custom, enabled or disabled, not the one being deleted), where they stay private to that agent. No question when there are no such items. The outcome is logged (count and choice). See DEV-20, DEV-23 |

## 6. Dependency policy

- Exact versions only (`.npmrc` `save-exact=true`); lockfile committed.
- Slice 2 added no dependencies.
- Slice 1 added `qrcode` 1.5.4 and `@fontsource/ibm-plex-sans-arabic` 5.3.0 (runtime), `@electric-sql/pglite-socket` 0.2.18, `tsx` 4.23.15 and `@types/qrcode` 1.5.6 (dev). Lockfile re-checked: 609 packages, none after 2026-11-07.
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
npm run test:e2e                # local fake stack (ports 54329/54330) + production server on port 3100
npm run owner:create            # one-time owner creation against a real Supabase project
```
