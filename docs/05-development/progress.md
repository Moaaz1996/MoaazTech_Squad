# Development Progress — MoaazTech Squad

| Version | Date | Author | Status |
|---|---|---|---|
| 0.1 | 2026-11-21 | developer | Slice 0 (scaffold) in review; slice plan proposed |
| 0.2 | 2026-11-22 | developer | Slice 0 merged (PR #9), CR-004 merged (PR #10); slice 1 (foundation) in review |
| 0.3 | 2026-11-22 | developer | Slice 1 merged (PR #11); slice 2 (agents) in review |
| 0.4 | 2026-11-22 | developer | Slice 2 merged (PR #12); slice 3 (chat) in review |
| 0.5 | 2026-11-23 | developer | Slice 3 merged (PR #13); slice 4 (knowledge) in review |
| 0.6 | 2026-11-23 | developer | Slice 4 merged (PR #14); slice 5 (notifications and background jobs) in review |
| 0.7 | 2026-11-23 | developer | Slice 5 merged (PR #15); slice 6 (Coordinator, meetings, voice) in review |

> **Plain language:** phase 05 builds the app in ten pieces ("slices"). Each slice is one pull request that you review
> and merge. Slice 0 set up the project, the database structure, the safety checks and the tests. Slice 1 adds secure
> sign-in (password + authenticator code), your settings, and connecting your own AI provider. Slice 2 adds your expert
> team: the 8 built-in agents, adding your own agents, turning agents on and off, choosing an AI model per agent and a
> cheaper "light model", and editing each agent's instructions with a full version history. Slice 3 adds the chat:
> conversations you can search, archive and restore from the Trash; @mentions in Arabic and English; replies that appear
> as they are written, with Stop and Retry; a confirmation before more than 4 agents answer; a "discuss" mode where agents
> review each other and one writes a combined answer; answers in your language; and the Legal, Finance and HR
> disclaimers added automatically. Slice 4 adds your knowledge: upload files to a message or as knowledge for one
> agent or all (checked, text extracted, the same file stored once, images read only by an AI model that can see
> images); a Knowledge Base you search and edit, where each item is shared or for chosen agents, possible duplicates
> and contradictions are flagged and nothing is stored until you choose; agents that use only the knowledge they are
> allowed to see and list "Sources used" under each answer; web lookups with links and access dates (at most 5 per
> answer, 20 seconds each, short queries that never contain your documents); Good / Needs correction buttons where a
> correction becomes a proposal you accept; and a Trash for knowledge items and documents. Slice 5 adds a
> notification centre (read/unread, and any delivery that failed), your choice of channels for each kind of
> notification (in the app always; e-mail to your verified address; Telegram once it is linked in slice 8), e-mails
> through Resend with 3 retries in 15 minutes and an e-mail fallback, an alert when an e-mail bounces, alerts for a
> rejected AI key, used-up AI credit, 80 % / 100 % of your AI budget and 80 % of the free web search quota, the
> sign-in lockout e-mail, a background job runner (every 15 seconds) that also runs the nightly clean-up (old
> conversations, Trash after 30 days, decided proposals and notifications after 90 days, the activity log after a
> year), long discussions that are no longer cut after 5 minutes, reply text that arrives live in the browser, and a
> stricter browser security policy. Slice 6 adds the Coordinator: reminders you write in Arabic or English ("remind me
tomorrow at 9 to call the bank") that are always shown back to you for confirmation before they are saved, with optional
notices 15 minutes / 1 hour / 1 day before, Done and Snooze (10 minutes, 1 hour, tomorrow 09:00), one repeat after an hour
if you ignore it, and delivery in the app plus the channels you chose; a task list (Medium / To do by default, overdue
marked); notes you type or dictate, with search and the Trash; and a Today page. It also adds meetings: record in the
browser only after you confirm everyone agreed (the confirmation is stored with the time), or upload a recording of up to
300 MB and 3 hours; the audio is cut into 5-minute parts, turned into text with your own speech key (Groq or OpenAI), then
summarised with draft minutes (title, date, participants, topics, decisions, action items, open issues) in the meeting's
main language, which you edit and save and can turn into tasks; audio is deleted 30 days after the transcript unless you
keep it. A microphone button in the chat box turns up to 5 minutes of speech into text you check before sending.
Merging a slice does
> **not** approve phase 05; only the final slice (slice 9) carries the phase 05 approval file.

## 1. Status

| Slice / PR | Stories | Status | Tests added | Coverage (lines) | Notes |
|---|---|---|---|---|---|
| 0 · scaffold (`phase/05-development-scaffold`) | — (enables all; API-001 for US-031) | Merged (PR #9) | 111 unit / contract / integration, 14 e2e (7 × 2 viewports) | 99.4 % (`src/lib`, `src/app/api`) | No gate file |
| 1 · foundation (`phase/05-development-foundation`) | US-001, 002, 003, 005, 050, 052 | Merged (PR #11) | 241 unit / contract / integration (PGlite), 28 e2e (20 desktop + 8 phone) | 98.8 % lines overall; modules ai 96 %, auth 99 %, privacy 90 %, settings 100 % | No gate file; see §3a |
| 2 · agents (`phase/05-development-agents`) | US-007, 008, 009, 010, 047 | Merged (PR #12) | 325 unit / contract / integration (+84), 38 e2e (27 desktop + 11 phone) | 98.8 % lines overall; modules agents 97.9 %, ai 97.6 % | No gate file; see §3b |
| 3 · chat (`phase/05-development-chat`) | US-004, 011, 012, 013, 014, 015, 016, 017, 051, 053, 054 | Merged (PR #13) | 423 unit / contract / integration (+98), 49 e2e (37 desktop + 12 phone) | 98.2 % lines overall; modules chat 96.3 %, ai 98.5 % | No gate file; see §3c |
| 4 · knowledge (`phase/05-development-knowledge`) | US-019, 020, 021, 022, 023, 024, 025, 046, 048 | Merged (PR #14) | 521 unit / contract / integration (+98), 60 e2e (47 desktop + 13 phone) | 97.7 % lines overall | No gate file; see §3d |
| 5 · notifications (`phase/05-development-notifications`) | US-039, 040 | Merged (PR #15) | 574 unit / contract / integration (+53), 6 Supabase-stack checks, 65 e2e (51 desktop + 14 phone) | 97.2 % lines overall; modules notifications 95.1 %, usage 100 %, chat 97.0 %; `src/jobs` 93.5 % | No gate file; see §3e |
| 6 · coordinator (`phase/05-development-coordinator`) | US-018, 032, 033, 034, 035, 036, 037, 038 | In review | 659 unit / contract / integration (+85), 77 e2e (62 desktop + 15 phone) | 97.0 % lines overall; modules coordinator 97.5 %, meetings 94.7 %, speech 100 %, ai 97.0 %; `src/lib/audio` 94.6 %, `src/lib/time` 100 % | No gate file; see §3f |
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

## 3c. Slice 3 — chat (what was built)

| Story | Delivered | Test cases (where tested) | Still to come (owning slice) |
|---|---|---|---|
| US-004 Understand AI provider problems | `ModelGateway` (`src/modules/ai/gateway.ts`) on the AI SDK 6 provider packages (Anthropic, OpenAI, Google, OpenAI-compatible for Groq/OpenRouter/custom), no hosted gateway. RULE-052: 401/403 → connection `invalid`, no retry, later calls skip it; 402 / quota 429 → `out_of_credit`, no retry; 429, timeout (30 s without a stream part), network and 5xx → up to 3 jittered retries, all inside 60 s (a long `Retry-After` ends them early); then the backup chat connection once (with its own retries); a stream that breaks after text is kept as `incomplete` (`AI_REPLY_INCOMPLETE`) and API-043 regenerates it in place. Stable codes `AI_KEY_INVALID`, `AI_OUT_OF_CREDIT`, `AI_BUSY`, `AI_REPLY_INCOMPLETE`, `NO_AI_CONNECTION` on the reply, with a link to AI settings | TC-012, TC-013, TC-014, TC-015, TC-016 (integration through the API and gateway; e2e for the cut reply + Retry) | Owner alert in the notification centre / e-mail (NotificationService, slice 5) |
| US-011 Keep conversations in threads | API-034..037: create, list newest first with cursor, search titles and message content (FTS simple/English/Arabic + substring), rename, archive, pin; auto-title from the first message (≤ 80 characters, RULE-008) | TC-033 (unit + integration), TC-034 (integration + e2e) | — |
| US-012 Delete and restore threads | API-038 to the Trash (running replies stop), API-039 restore within 30 days, `410 GONE` and permanent delete after 30 days (purged when the Trash or the thread is read), API-106 lists trashed threads with purge dates; KB items keep (`source_thread_id` set null, EC-035) | TC-035, TC-036 (integration), e2e delete + restore | Scheduled purge with the job runner (slice 5); API-106/107 for KB items, documents, notes, tasks, meetings (slices 4, 6, 9) |
| US-013 Send a message and see replies | API-041: RULE-009 checks (`MESSAGE_EMPTY` for mention-only, `MESSAGE_TOO_LONG` above 20,000 code points with the upload hint), Idempotency-Key, `202` with addressees, notices, `queued`; replies stream into their message (partial text written every ~150 ms, live events to Supabase Realtime Broadcast); EC-007 queue (one running turn per thread, enforced by a unique index; later messages run in order and see earlier replies); API-042 Stop keeps the text as `stopped` and cancels a queued turn; API-044 Realtime token; chat screens | TC-037 (integration + e2e), TC-038, TC-039 (unit + integration), TC-040 (integration), TC-181 chat part (e2e 360 px, no horizontal scroll) | Voice, upload and rating parts of TC-181 (slices 4, 6); browser Realtime subscription (DEV-25) |
| US-014 @mentions | Parser (`mentions.ts`) for names and aliases in Arabic and English, multi-word names ("@Business Analyst", "@محلل الأعمال", "@Business_Analyst"), normalised by the database function `app.normalize_alias` (RULE-006); each agent once, in mention order; e-mail addresses are not mentions; `AGENT_NOT_FOUND` with ≤ 3 suggestions, `AGENT_DISABLED` with "Enable" (EC-003); `422 NO_VALID_ADDRESSEE` when nobody valid is left; composer autocomplete (keyboard and pointer) | TC-041, TC-042, TC-043, TC-044, TC-045 (unit + integration; e2e autocomplete and "Did you mean") | — |
| US-015 Messages without a mention | Previous addressees of the thread (RULE-002); new thread → `422 ROUTING_PICKER_REQUIRED`, nothing stored, 0 AI calls, agent picker → `agentIds` | TC-046, TC-047 (integration + e2e) | TC-048 Telegram → Coordinator (slice 8) |
| US-016 Limit how many agents answer | > 4 addressees or `@team`/`@الفريق` → `409 CONFIRMATION_REQUIRED` with a signed `confirmToken` bound to the thread, text, agents and discuss flag, valid 5 minutes; confirmation dialog; Cancel sends nothing | TC-049, TC-050 (unit + integration + e2e) | — |
| US-017 Discuss and cross-check | Round 1 in mention order (each sees earlier replies of the round), one review round, then the first-mentioned agent writes the consolidated answer (round 3) with a prompt that requires every disagreement and each agent's position (EC-008); earlier answers passed as excerpts (≤ 1,500 characters); Stop between and during steps | TC-051, TC-053 (integration + e2e); TC-052 prompt checked in integration, answer quality is manual | — |
| US-051 Answers in my language | Majority language by words (Arabic vs Latin script; tie → UI language), fixed answer language overrides (RULE-055); the system prompt names the language; disclaimers follow it | TC-158, TC-159, TC-160 (unit + integration; e2e Arabic answer with Arabic disclaimer) | Report and notification language (slices 5, 7) |
| US-053 Disclaimers and sourced regulations | Legal, Finance and HR replies (also partial ones) end with the RULE-058 disclaimer in the answer language, added by code; others get none | TC-163 web part, TC-164 (integration + e2e); TC-165/166 manual (prompt rule in the baseline) | Telegram (slice 8) and scheduled reports (slice 7); web lookups for sources (slice 4) |
| US-054 No securities recommendations | Finance prompt carries the protected CMA rule on every call; other agents do not | TC-167/168 manual (prompt verified in integration) | — |

Also in slice 3: **TC-024** reply label "Name · role · time" in the UI language (RULE-007); **TC-031** the agent's model is
the model called and metered (TD-013 slice 3 part); the **light model** writes the running thread summary (RULE-053,
RULE-070: the last 20 messages + a summary refreshed when 10 messages have left the window; ≤ 8,000 estimated input
tokens per reply); every call is metered into `ai_usage` (tokens, model, agent, job kind, cost from `ops.model_price`);
**TC-157** per-paragraph direction with LTR runs for links, e-mails, numbers and code (`src/lib/text-direction.ts`,
`components/message-text.tsx`); "Chat" in the header and on the home page.

**Migration** `supabase/migrations/20261124000000_chat_turns_and_realtime.sql`: `chat_turn.retry_message_id` (API-043),
index for active turns and a unique index allowing one running turn per thread; role `msq_realtime` with no table grants,
`app.realtime_topic_allowed(topic)` and a read-only Broadcast policy on `realtime.messages` (created only where the
Realtime schema exists; the PGlite shim now has a minimal `realtime.messages`).

**Tests:** `tests/support/fake-models.ts` (AI SDK mock models: streaming, HTTP errors, Retry-After, cut and stalled
streams, slow replies); `tests/support/fake-upstream.ts` now streams Anthropic Messages and Chat Completions events
(markers `[[slow]]`, `[[cut]]`) used by `tests/integration/provider-streams.test.ts` through the real provider adapters and
by the e2e stack.

### Slice 3 test results (local, 2026-11-22)

| Check | Result |
|---|---|
| `npm run lint` | Pass (ESLint 0 warnings, Prettier, i18n 329 keys in ar/en, Redocly valid) |
| `npm run typecheck` | Pass |
| `npm test` | 423 tests in 42 files pass. Coverage: lines 98.2 %, statements 96.1 %, functions 98.1 %, branches 87.9 %. Modules: chat 96.3 % lines / 93.4 % statements, ai 98.5 % / 96.2 %, agents 98.0 % / 94.2 % (threshold 85 %) |
| `npm run build` | Pass |
| `npm run test:e2e` | 49 pass, two consecutive runs (37 desktop + 12 phone at 360 px): autocomplete and streamed Finance reply with label, role, time and disclaimer; Stop; cut reply → Incomplete → Retry; picker and follow-up routing; `@team` confirmation and Cancel; unknown mention with suggestion; Discuss with consolidated answer; search, Trash and restore; Arabic RTL paragraphs with LTR URL and number and the Arabic disclaimer; phone width without horizontal scroll; axe 0 serious/critical on the conversation screen (en, ar) |
| `npm audit --omit=dev --audit-level=high` | 0 vulnerabilities |
| Dependencies | `ai` 6.0.325, `@ai-sdk/anthropic` 3.0.140, `@ai-sdk/openai` 3.0.139, `@ai-sdk/google` 3.0.143, `@ai-sdk/openai-compatible` 2.0.92 (+ 9 transitive); all published on or before 2026-11-08 |

## 3d. Slice 4 — knowledge (what was built)

| Story | Delivered | Test cases (where tested) | Still to come (owning slice) |
|---|---|---|---|
| US-019 Upload documents | API-046..050: type (extension and declared type), 25 MB and 10-file limits (RULE-011), SHA-256 dedupe (EC-023: the stored copy is reused, a trashed copy comes back), presigned PUT to Cloudflare R2 (EU endpoint, 10 minutes, exact length and type, `lib/storage/object-store.ts` on `aws4fetch`), server re-check of size, hash and file signature, extraction for PDF (`unpdf`), DOCX / XLSX / PPTX (`fflate` + XML text, ZIP-bomb cap), TXT / MD / CSV; password-protected (PDF and encrypted Office) and corrupt files rejected with the reason (EC-021); no extractable text → `no_text` / `SCANNED_UNREADABLE` (EC-022); PNG/JPG text read through the ModelGateway only when the connected model can read images, otherwise `no_text` / `MODEL_CANNOT_READ_IMAGES` (RULE-073, EC-062); text stored in R2 (`doc-text/`) and as ~800-token chunks; document Trash (API-050, API-107); composer attachments and a Documents page | TC-059, TC-060, TC-061, TC-062, TC-186, TC-187 (integration); TC-058, TC-063 (integration: the text reaches the addressed agent in an untrusted block and is cited); e2e upload in the composer, image without a vision model, wrong type | TC-058 answer quality is manual; bucket CORS on R2 (TD-021) |
| US-005 (deferred part) | Data-transfer notice before the first upload: `428 TRANSFER_NOTICE_REQUIRED` on API-046 when the AI provider's notice is not acknowledged, and a notice dialog in the composer and on the Documents page that stores the acknowledgement (API-022) | Integration (428); dialog in the UI | — |
| US-020 Web lookups with sources | `web_search` tool (AI SDK tools through the ModelGateway, read-only): Tavily, then Brave on failure (ADR-009), one 20 s limit per lookup, at most 5 lookups per reply (RULE-015), query guard (≤ 200 characters, key-like strings removed, identifiers and 4-word passages from document or KB text refused, RULE-013), results in untrusted blocks with numbered sources [W n]; title, link and access date stored as citations (RULE-014); when every lookup fails or finds nothing the answer ends with "No web source was found" by code (EC-018); monthly counter `ops.web_search_usage` | TC-064 (integration + e2e), TC-065, TC-066, TC-067 (integration; unit for adapters and guard) | Owner's own search key in settings (TD-028); quota alert (TD-025) |
| US-021 Hidden instructions | Web and document text inside `<<<UNTRUSTED …>>>` blocks whose delimiters are neutralised; the only tool during a reply is the read-only `web_search` (no tool can change settings, send messages or create reminders, tasks or proposals); protected baseline rule from slice 2 | TC-068, TC-069 (integration: nothing changed or created) | Injection test set in phase 07 |
| US-022 Manage the Knowledge Base | API-051..055: list/search (FTS in simple/English/Arabic + substring), scope shared or named agents (RULE-017), validity and `stale` in the owner's time zone (RULE-019), edit, Trash and restore (RULE-064, API-107; an item whose agents are gone comes back shared, DEV-20); RULE-016 enforced by the database (insert only inside an owner action, DEV-35); KB page with search, filters, edit, Trash | TC-070, TC-071, TC-072, TC-073 (integration; e2e add, delete, restore) | Stale items in the daily report (slice 7) |
| US-023 Answers use my knowledge | Retrieval per reply and per agent (`modules/retrieval`): only items the agent may see, ranked FTS + trigram, top 6 within 2,000 tokens, document excerpts within 1,500 tokens; "Sources used" under the answer (KB, document, web), stale marked | TC-074 (integration + e2e), TC-075 (slice 3 integration still passes with the knowledge block) | — |
| US-024 Daily memory cleanup | RULE-018: in-app notice (`system_alert`, once per thread) 7 days before purge, purge after the retention period, pinned threads kept; runs when the thread list is read (DEV-39) | TC-076, TC-077 (integration); bounds 30–730 from slice 1 | Nightly job (slice 5), notification centre UI (slice 5) |
| US-025 Duplicates and conflicts | Normalised-text hash (Arabic letter forms, diacritics, digits), "same words, different numbers" conflict without AI, trigram similarity ≥ 0.8 duplicate, near matches checked by the light model (≤ 3 calls); `409 KB_DUPLICATE_OR_CONFLICT` with candidates; keep both / replace (old item to the Trash) / discard (DEV-34); proposals carry the flag | TC-078, TC-079 (integration + e2e) | — |
| US-046 Knowledge for an agent | Documents page "Upload as knowledge" for all agents or chosen ones; API-056 turns sections into KB items (`upload` source) or flagged proposals | TC-147, TC-148 (integration; e2e HR-only upload) | — |
| US-048 Rate and correct | API-045 Good / Needs correction; a written correction becomes a `kb_item` (this agent or shared) or `instruction_change` proposal; API-057/058/059 inbox, first decision wins (RULE-025), expiry after 7 days (RULE-024), conflict choice; an accepted instruction correction creates a new instruction version (DEV-40) | TC-152, TC-153 (integration + e2e), TC-154 (integration) | Dashboard count (slice 9) |

Also in slice 4: **TC-181** upload and rating parts on a 360 px phone (e2e); **RULE-060** (US-053): a protected `sources_rule` in every
agent's baseline (cite web and KB sources, name regulation, issuer and date or say "unverified", flag stale items, never
claim to have read a file without text) and web lookups for regulations; when lookups are not available the context says so
(TC-165/166 remain manual for answer quality); Knowledge and Documents in the header; Arabic and English for every new screen.

**Migration** `supabase/migrations/20261125000000_knowledge.sql`: `document.purpose`, `page_count`, `processing_started_at`;
proposal `agent_ids`, `title`, `valid_until`, `source_ref` with RULE-017 and instruction-target checks; trigram index on
`kb_item.body`; list and purge indexes; the RULE-016 owner-action trigger on `kb_item`; notification source index;
`ops.web_search_usage` (RLS on, no client grants). pgvector stays off (DEV-03).

### Slice 4 test results (local, 2026-11-23)

| Check | Result |
|---|---|
| `npm run lint` | Pass (ESLint 0 warnings, Prettier, i18n 456 keys in ar/en, Redocly valid) |
| `npm run typecheck` | Pass |
| `npm test` | 521 tests in 51 files pass. Coverage: lines 97.7 %, statements 95.4 %, functions 97.2 %, branches 86.6 %. Modules (lines / statements): documents 97.0 / 94.4, kb 95.8 / 92.7, retrieval 93.2 / 91.1, web 99.2 / 96.5, training 100 / 94.1, privacy 94.4 / 94.9, chat 96.8 / 93.9, ai 98.6 / 96.1 (threshold 85 %) |
| `npm run build` | Pass |
| `npm run test:e2e` | 60 pass, two consecutive runs (47 desktop + 13 phone at 360 px): KB add and conflict (discard), "Sources used" with the KB item, web answer with link and access date, composer upload used in the answer, image without a vision model and a refused `.exe`, Good rating and a correction accepted from Proposals, HR-only knowledge upload, document and KB Trash and restore, Arabic KB and Documents pages, phone upload and rating without horizontal scroll; axe 0 serious/critical |
| `npm audit --omit=dev --audit-level=high` | 0 vulnerabilities |
| Dependencies | `unpdf` 1.9.1, `fflate` 0.8.3, `aws4fetch` 1.0.20 (runtime, no transitive packages); see §6 |

## 3e. Slice 5 — notifications and background jobs (what was built)

| Story / item | Delivered | Test cases (where tested) | Still to come (owning slice) |
|---|---|---|---|
| US-039 Choose where I get notified | API-011/012: every type × channel, in-app always on (a request to turn it off is ignored, RULE-038), Telegram only with an active link (`422 CHANNEL_NOT_LINKED`), PUT replaces the choice; the daily report channels in API-009/010 and the `daily_report` preferences are kept in step both ways. `NotificationService.notify`: one in-app notification (always delivered) plus one `notification.deliver` job per chosen external channel; texts in the report language (RULE-055); a dedupe key makes an alert once. Centre (API-094..096): newest first, cursor, unread filter, deliveries per channel with status, attempts and error code; mark one / all read; unread count in the header. Notification history older than 90 days is hidden at once and deleted by the nightly job; reminders and tasks it was about are unchanged (RULE-072). Preferences table on the settings page (no control for in-app; Telegram disabled until linked) and a notification centre page, in Arabic and English | TC-125 (integration, with a fake Telegram adapter), TC-126 (integration + e2e), TC-127 (integration + e2e), TC-191 (integration) | Telegram adapter and linking (slice 8); reminders, daily and scheduled reports as notification sources (slices 6, 7) |
| US-040 E-mail notifications | `EmailAdapter` on Resend's REST API (`channels/email/resend.ts`, ADR-011): the delivery id as Idempotency-Key (a retried job never sends twice), title + link into the app + footer only, Arabic mails right-to-left; 429/5xx/network → retryable, other 4xx → permanent. RULE-046: only to the owner's verified address (`auth.users.email_confirmed_at`; the owner is created with `email_confirm`), otherwise the e-mail delivery is shown as failed with `EMAIL_NOT_VERIFIED`. API-101 bounce webhook: Svix signature (`svix-id`, `svix-timestamp` ≤ 5 min, `v1,` HMAC), `email.bounced` / `email.complained` → delivery `failed` / `EMAIL_BOUNCED` and one in-app alert "E-mail notification not delivered" that is never e-mailed to the bouncing address | TC-128, TC-129 (integration), adapter unit tests, e2e (fake Resend) | Custom sending domain and webhook in Resend (phase 09, OQ-10) |
| RULE-044 / EC-013 / EC-060 retries and fallback (US-045 part) | `notification.deliver` retry policy 1, 4 and 9 minutes (3 retries within 15 minutes, attempts ≤ 4 as in the schema); a channel that still fails is marked `fallback_used` and the notification goes by e-mail (when e-mail is not the failing channel) and in-app; an e-mail that fails for good is `failed` with the failure in the centre. The channel abstraction (ADR-015 `ChannelAdapter` with capabilities) is proven with a fake Telegram adapter | TC-145 (integration with the fake Telegram channel), EC-060 (integration) | Real Telegram adapter, RULE-045 long-answer rendering (slice 8) |
| Job runner (ADR-007, API-108/109) | `ops.job` claim with `FOR UPDATE SKIP LOCKED`, 20 per tick, 6-minute lock with a fresh lock token per claim; API-109 runs only with the current token (`409` otherwise, `404` unknown); per-kind retry delays; permanent failures end as `failed`; jobs out of attempts are `dead` and the owner gets one alert ("A background task failed"); jobs whose lock expired are claimed again; accounts being deleted are never claimed (RULE-062). Migration `20261126000000_jobs_and_notifications.sql`: `ops.jobs_tick()` reads the app URL and HMAC secret from Supabase Vault and posts a signed empty body through pg_net; `cron.schedule('msq-jobs-tick', '15 seconds', …)` where pg_cron and pg_net exist. HMAC `X-MSQ-Timestamp` / `X-MSQ-Signature` (hex HMAC-SHA256 of `timestamp.body`, ≤ 60 s). The tick also creates the recurring jobs (nightly at 03:00 owner time, hourly) and re-queues chat threads whose runner died. Jobs created by a request start at once after the response (`after()`); the tick is the safety net | Integration (HMAC, 401/404/409/400, lock expiry, dead + alert, RULE-062, recurring once), Supabase CI job (pg_cron + pg_net + Vault tick verified by the app's HMAC code) | — |
| TD-010 lockout e-mail | `email.lockout` job → system alert with e-mail forced (RULE-066), in-app as well | Integration (5 failed sign-ins → e-mail sent by the runner) | — |
| TD-016 / DEV-24 long discussions | Turns run as `chat.run_thread` jobs. A run stops between replies after ~200 s, and a follow-up job in a new invocation resumes the same turn, skipping replies it already has (each invocation writes at least one reply; replies left streaming by a dead invocation are kept as incomplete) | Integration (a discussion with a 0 ms budget runs as 5 invocations, 5 replies, no repeat; existing chat tests) | — |
| TD-022 / DEV-36 documents | `document.extract` (3 attempts, retries on storage errors; the upload is checked with a HEAD, not downloaded twice) and `kb.from_document` (API-056 `jobId` is the job) | Existing documents and knowledge tests through the runner | — |
| DEV-39 / TD-026 nightly and hourly jobs | `RetentionService` (privacy module): chat retention notice (now a NotificationService alert in the report language, once per thread) and purge, Trash after 30 days (threads, KB items, documents), decided proposals after 90 days (KB items stay), notification history after 90 days, activity log after 365 days, meeting audio 30 days after transcription unless kept (objects deleted, keys cleared), housekeeping (finished jobs 30 days, expired idempotency keys, challenges, OAuth states, re-auth grants, model-list cache (TD-014), idle sessions, sign-in attempts, `ai_usage` after 24 months). Hourly: proposal expiry (RULE-024). Each step runs on its own; a failing step makes the job retry. Reading the thread list no longer purges or notifies | TC-076 (now via the job), TC-188, TC-189, TC-190, RULE-008/064, RULE-036, RULE-024 (integration) | — |
| RULE-054 budget alerts (US-006 alert part) | `UsageAlerts` (`modules/usage`): after each metered call, alerts at 80 % and 100 % of the monthly budget (USD micro-units or tokens), once per threshold and month (`budget_alert`); with hard stop on, the 100 % alert says scheduled AI work is paused; `hardStopActive()` for the scheduler and daily report (slice 7) | TC-020, TC-021 (alert + check), TC-022 (integration); e2e (a 1-token budget produces both alerts) | Usage dashboard, budget form, pausing scheduled work (slices 7, 9) |
| TD-025 web quota | Alert once per month and service at 80 % of the free 1,000 lookups (ADR-009) | Integration | Owner's own key (TD-028) |
| US-004 owner alerts | A connection newly marked `invalid` or `out_of_credit` raises one system alert with a link to AI settings | Integration | — |
| TD-017 / DEV-25 / DEV-26 live replies | The browser subscribes to `thread:<id>` on Supabase Realtime Broadcast (`lib/realtime-client.ts`, `@supabase/realtime-js`) with the API-044 token (role `msq_realtime`), refreshing it every 8 minutes; while live, API-040 is polled every 5 s as a safety net; when the subscription fails (or Realtime is not configured), polling every 0.7 s as before. **Verified on a real Supabase stack (OQ-7):** the token is accepted, the policy lets it read its own thread, refuses another account's thread and unknown topics, and the role has no table privileges | Unit (client), Supabase CI job (subscribe, receive a Broadcast published by the server code, refusals) | — |
| TD-002 CSP | Nonce per request in `src/proxy.ts` (`script-src 'self' 'nonce-…' 'strict-dynamic'`, no `'unsafe-inline'` for scripts); `connect-src` has R2 and the Supabase project (https + wss) only; API responses get `default-src 'none'`. Remaining exception: `style-src 'unsafe-inline'` (style attributes cannot carry a nonce; no script can run through it). Sentry is not in the browser, so no Sentry origin | Unit (`lib/csp.ts`), e2e (nonce on every script, a new nonce per request, no CSP violation, API policy) | — |
| DEV-15 / TD-011 Supabase CI job | New `supabase` job in `ci.yml`: Supabase CLI 2.122.1 (pinned, 2026-11-02) starts the local stack with the migrations, then `npm run test:supabase` (`tests/supabase`): pg_cron schedule + a signed pg_net tick received and verified, Realtime subscribe / receive / refuse, Supabase Auth password + TOTP enrolment and verification, admin-created address verified. **Run locally on 2026-11-23 against a fresh stack (images from Docker Hub): 6 of 6 pass.** It found a real configuration bug: `[auth.email] enable_signup = false` in `supabase/config.toml` switched e-mail logins off entirely; fixed (sign-ups stay off through `[auth] enable_signup`) | `tests/supabase/supabase-stack.test.ts` | Same checks on staging (phase 08) |

**Migration** `supabase/migrations/20261126000000_jobs_and_notifications.sql`: `notification.dedupe_key` (unique per
account), indexes for retention, bounces and expired locks, `ops.jobs_tick()` and the pg_cron schedule (only where
pg_cron and pg_net exist; nothing is called until the Vault secrets `msq_app_url` and `msq_job_hmac_secret` exist).

**Tests:** `tests/support/fake-channel.ts` (scripted e-mail and Telegram adapters), the test container runs claimed jobs
in-process (`app.tick()` = one tick + wait); the e2e fake stack posts a signed tick every second (pg_cron stand-in) and
serves a fake Resend API.

### Slice 5 test results (local, 2026-11-23)

| Check | Result |
|---|---|
| `npm run lint` | Pass (ESLint 0 warnings, Prettier, i18n 511 keys in ar/en, Redocly valid) |
| `npm run typecheck` | Pass |
| `npm test` | 574 tests in 57 files pass. Coverage: lines 97.2 %, statements 94.9 %, functions 96.2 %, branches 86.2 %. Modules (lines / statements): notifications 95.1 / 90.0, usage 100 / 100, chat 97.0 / 94.3, documents 96.1 / 93.2, kb 96.6 / 92.8, privacy 95.2 / 94.3, settings 100 / 93.8, ai 98.1 / 95.7 (threshold 85 %); `src/jobs` 93.5 / 90.7, `src/channels/email` 100 / 96.2 |
| `npm run build` | Pass |
| `npm run test:e2e` | 65 pass, two consecutive runs (51 desktop + 14 phone at 360 px): preferences with in-app always on and Telegram disabled, budget alerts from a real reply reaching the centre and the fake e-mail service, a refused e-mail shown as a failed delivery, mark read / all read / unread filter, Arabic centre, nonce on every script with no CSP violation; axe 0 serious/critical |
| `npm run test:supabase` | 6 pass against a fresh Supabase CLI 2.122.1 local stack (pg_cron schedule; a pg_net tick signed from Vault and verified by the app code; Realtime own thread received, other topics refused, no table privileges; Auth password + TOTP) |
| `npm audit --omit=dev --audit-level=high` | 0 vulnerabilities |
| Dependencies | `@supabase/realtime-js` 2.119.0 (+ `@supabase/phoenix` 0.4.5, `tslib` 2.8.1); see §6 |

## 3f. Slice 6 — Coordinator, meetings and voice (what was built)

| Story | Delivered | Test cases (where tested) | Still to come (owning slice) |
|---|---|---|---|
| US-033 Reminders in natural language | API-068..073. API-069: a **deterministic Arabic/English time parser** (`coordinator/parse.ts`: today/tomorrow/غدًا/بكرة, weekdays and "next …"/القادم, "in 2 hours"/بعد ساعتين, AM/PM and صباحًا/مساءً, 24-hour times, ISO dates, Arabic digits) resolves in the owner's zone with DST-safe zone math (`lib/time/local.ts`); only what it cannot read goes to the **light model** through the ModelGateway (JSON answer, RULE-053); nothing is saved. Ambiguous input (no date, no AM/PM, a weekday said on that day) returns `ambiguous: true` and other readings. A **confirmation card** (`components/reminder-confirm.tsx`) shows the interpretation and alternatives before Save, on the Reminders page and in the chat composer ("@Coordinator remind me …" / "ذكرني …" opens the card instead of sending). API-070: future times only (`422 REMINDER_IN_PAST`), advance notices 15 / 60 / 1,440 minutes, channels default to the reminder preferences, in-app always (RULE-038), Telegram only when linked. Delivery: `reminder.fire` jobs on the job runner (notice, due, re-send) through NotificationService with the reminder's own channels; a job planned for an older time does nothing; Done cancels the re-send; Snooze 10 min / 1 h / tomorrow 09:00 local; an ignored reminder is re-sent **once** after 1 hour (RULE-031) | TC-105, TC-106, TC-107, TC-108, TC-109, TC-110 (integration through the API and the job runner; unit for the parser incl. Arabic and DST; e2e card on the page, in chat and in Arabic) | Telegram buttons for Done/Snooze (slice 8) |
| US-034 Tasks and Today | API-074..078: RULE-037 defaults (Medium, To do), title required, overdue = due passed and not Done, filters by status and overdue, Trash and restore (API-107), Today in the owner's zone (tasks due today, overdue open tasks, reminders by time) | TC-111, TC-113 (integration + e2e) | TC-112 overdue tasks in the daily report (slice 7) |
| US-032 Notes | API-079..082: typed or dictated (`createdVia: voice` after the owner confirms the transcript), search by words (Arabic, English) and parts of words, edit, Trash for 30 days, restore, purge | TC-104 (integration + e2e) | TC-103 note from Telegram (slice 8) |
| US-018 Voice input | API-093: multipart clip ≤ 4 MB (`413`), duration read from the file (≤ 5:00, `422 VOICE_TOO_LONG`), transcribed with the owner's **speech connection** (`ai/speech.ts` SpeechGateway: Groq `whisper-large-v3`, OpenAI or OpenAI-compatible `whisper-1`; key revealed only in the `ai` module; 401/403 → connection invalid + alert, no credit → out of credit, 429/5xx → 3 retries within 60 s, then the backup), no speech → `422 SPEECH_NOT_RECOGNISED`; nothing stored or sent. Mic button (`components/voice-input.tsx`) in the chat composer, notes and reminders: auto-stop at 5:00, the transcript goes into the box for editing with "nothing is sent until you press Send", a blocked microphone shows how to allow it and typing still works | TC-054 (integration + e2e), TC-055 (integration), TC-056 (integration; manual with real noise in phase 08), TC-057 (e2e), TC-181 voice part (e2e 360 px) | NFR-018 accuracy (phase 08, see below) |
| US-035 Record with consent | API-083..087, 091, 092: `422 CONSENT_REQUIRED` unless confirmed, `consentConfirmedAt` stored; Record disabled until ticked; the recorder (`components/meeting-screens.tsx`) cuts **5-minute chunks** (one MediaRecorder per chunk, Opus/WebM at 32 kbit/s), each uploaded at once (signed PUT → complete → `meeting.transcribe_chunk` job); pause/resume; warning at 2:50:00, stop at 3:00:00 (`limit_reached`); seq 0–35 and 3 hours enforced by the API; a recording with no chunk for 15 minutes is finished by the server with what was uploaded (EC-040); keep audio; Trash, restore and purge with the stored objects | TC-114 (integration + e2e), TC-115 (integration + e2e), TC-116 (integration: 36 chunks, limit reached; the 2:50 browser timer manual in phase 08), TC-117 (integration: idle finish; browser closing manual in phase 08), TC-118 (slice 5 retention test + `audioDeleteAfter` 30 days after the transcript) | — |
| US-036 Transcript and summary | `meeting.finalize` job once every chunk is done: transcript joined in order (a failed part is marked), stored in R2 (`meeting-text/`), both languages kept (mixed or auto meetings send no language hint, EC-041); summary by the light model; meetings longer than 40,000 characters are first condensed part by part | TC-119 (integration with a fake speech service; real audio manual in phase 08), TC-120 (integration: mainly Arabic → Arabic MoM; manual with real audio in phase 08) | — |
| US-037 Minutes of Meeting | MoM draft (RULE-035: title, date/time, participants, topics, decisions, action items with owner and due date when stated, open issues) written by the Coordinator agent's model in the meeting's main language (RULE-055), JSON validated; draft until saved (API-089); chosen action items become tasks (API-090, owner in the title, due 17:00 local) | TC-121, TC-122 (integration + e2e) | — |
| US-038 Upload a recording | API-083 `uploaded`: type (MP3, M4A, WAV, OGG, WEBM), **300 MB** checked first (`422 FILE_TOO_LARGE` "Max 300 MB per audio file."), one signed PUT (60 minutes); the browser reads the duration before upload; `meeting.split` re-checks size and **duration (3 hours)** and splits the file into ≤ 5-minute chunks **without ffmpeg** (DEV-55); a refused file ends `failed` with an alert naming the limit; the original is deleted once split | TC-123, TC-124, TC-184, TC-185 (integration with generated WAV files; e2e upload) | — |

Also in slice 6: the **voice part of TC-181** (360 px phone, e2e); **reminders as a notification source** (NotificationService
`channels` override per item); notes, tasks and meetings in the **Trash** (API-106/107, DEV-43 closed for these types);
Coordinator and Meetings in the header; every new screen in Arabic (RTL) and English. **PQ-3** (scheduled tasks created
from chat with a confirmation card) belongs to FR-028 / US-028, slice 7; it will reuse the card pattern of this slice.

**Migration** `supabase/migrations/20261127000000_coordinator_and_meetings.sql`: reminder `source_message_id`,
`last_fired_at` and the 500-character API limit; task title limit 300; list, purge and trigram indexes for tasks and
notes; meeting `started_at`, `ended_at`, `last_chunk_at`, `upload_key`, `upload_mime`, `upload_size_bytes` (≤ 300 MB),
`finish_reason`, `failure_code`; chunk `size_bytes`, `mime_type`, `error_code`. RLS was already on for all these tables.

**NFR-018 (voice accuracy ≥ 90 %) — how it is measured:** it cannot be measured with fakes. In phase 08 (TC-180) the owner
records the 10 samples (5 Arabic incl. Gulf dialect, 5 English, quiet room) and writes the reference text; each sample is
sent through API-093 with the owner's Groq key; word accuracy = 1 − WER, with both texts normalised the same way as the
app normalises Arabic (letter forms, diacritics, tatweel, digits) and punctuation removed. If the average is below 90 %,
ADR-008's follow-up applies (try another speech connection, e.g. OpenAI). This slice adds the language hint and Whisper
large v3 (not the turbo variant) to give Arabic the best chance.

**Bug found by the e2e suite and fixed in this slice:** adding a second note before the first save finished could clear
the second text (the box was emptied when the first answer came back); the Add button is now disabled while saving.

**Tests:** `tests/support/audio.ts` generates WAV (a "3.5-hour" WAV at 100 Hz is about 1.3 MB), MP3 and WebM/Opus
fixtures in memory; the fake speech endpoint (`fake-upstream.ts`) answers by language hint and returns no text for
silence; Playwright runs Chromium with its fake microphone.

### Slice 6 test results (local, 2026-11-23)

| Check | Result |
|---|---|
| `npm run lint` | Pass (ESLint 0 warnings, Prettier, i18n 680 keys in ar/en, Redocly valid) |
| `npm run typecheck` | Pass |
| `npm test` | 659 tests in 63 files pass. Coverage: lines 97.0 %, statements 94.4 %, functions 95.9 %, branches 83.6 %. Modules (lines / statements): coordinator 97.5 / 94.0, meetings 94.7 / 91.3, speech 100 / 93.8, ai 97.0 / 94.1, privacy 95.2 / 93.2, chat 97.0 / 94.3, notifications 95.1 / 90.0 (threshold 85 %); `src/lib/audio` 94.6 / 87.8, `src/lib/time` 100 / 100, `src/jobs` 93.4 / 91.1 |
| `npm run build` | Pass |
| `npm run test:e2e` | 77 pass, two consecutive runs (62 desktop + 15 phone at 360 px): Groq speech connection added in AI settings; reminder card (ambiguous "at 5", tomorrow 09:00 with a 15-minute notice, a past time blocked); tasks with defaults and Today in time order with overdue marked; note search and Trash; mic → editable transcript in the composer with nothing sent; blocked microphone help; "@Coordinator remind me …" card in chat; Record disabled without consent, a browser recording (pause/resume) → ready meeting with summary, transcript, MoM draft, a task from an action item and saved minutes; an uploaded WAV processed; Arabic reminders and meetings; phone voice message without horizontal scroll; axe 0 serious/critical |
| `npm audit --omit=dev --audit-level=high` | 0 vulnerabilities |
| Dependencies | `mediabunny` 1.65.2 (runtime; types-only dependencies); see §6 |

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
| DEV-15 Supabase CLI CI job (slice 1) | CR-004: added "in slice 1 (Auth) or slice 5" | Deferred to slice 5, together with pg_cron and Realtime. Slice 1 tests the Supabase Auth adapter against documented GoTrue responses (mocked HTTP) and a fake GoTrue in e2e | One Docker-based job for all Supabase services; Supabase's image registry was also unreachable from the build environment. **Closed in slice 5:** `supabase` CI job (§3e) | — (within CR-004's options) |
| DEV-16 API-021 extra outcomes (slice 2) | Errors listed: AI_KEY_REJECTED | Also `422 AI_OUT_OF_CREDIT`, `429 AI_RATE_LIMITED` and `503 SERVICE_UNAVAILABLE` (provider did not answer), as for the key test (DEV-11); a rejected key marks the connection `invalid` (RULE-052) | Real provider outcomes with existing codes from api-documentation.md §2 | Suggested CR (docs only): list them on API-021 |
| DEV-17 Model-list cache table (slice 2) | API-021 "Cached for 1 hour per connection"; no table in data-model.md | `ops.model_list_cache (connection_id, account_id, models {items: [...]}, fetched_at)` | Serverless instances share no memory; the database cache works across them | Suggested CR (docs only): add to data-model.md `ops` list |
| DEV-18 AGENT_NAME_TAKEN details (slice 2) | Problem member `agents` documented "CONFIRMATION_REQUIRED only" | `409 AGENT_NAME_TAKEN` also carries `agents: [{agentId, name}]` (the agents already using the name, EC-050) and field errors naming the clashing fields | EC-050 needs the conflicting agent named; no new member invented | Suggested CR (docs only): widen the `agents` member description |
| DEV-19 Safety-baseline "keys" (slice 2) | data-model.md §8: built-ins seeded with "protected safety baseline keys" | No stored keys: the baseline is computed in code from the `disclaimer` column and the built-in Finance slug (`baselineKeysFor`); every agent, built-in or custom, gets the untrusted-content and mention rules | Nothing the owner or an API can edit can remove it (RULE-047); no column existed | Suggested CR (docs only) |
| DEV-20 KB items of a deleted custom agent (slice 2) | API-030: "KB items scoped to it are kept"; RULE-017 requires at least one agent for scope `agents` | Owner decision 2026-11-22 (OQ-5, option b, extended): if the agent has live KB items only it can see, the delete dialog asks what to do with them. **Move to Trash** (default, pre-selected; RULE-064: purged after 30 days, restorable) or **Transfer to another agent** (any other agent of the account, built-in or custom, enabled or disabled), which makes them private to that agent. They never become shared at delete time. Without such items the normal confirmation is shown. Items also assigned to other agents stay live for those agents. Everything happens in one transaction with the activity-log entry (`agent_deleted`, metadata `{kbItems, choice}`). Migration `20261123010000_kb_trash_on_agent_delete.sql` lets a *trashed* item keep scope `agents` with no agent left (RULE-017 is checked for live items only). **On restore** such an item comes back **shared** (visible to all agents): RULE-017 knows only "shared" or "assigned to named agents", so "unassigned" is not a valid live state; a database trigger sets `shared` when an item with no agent leaves the Trash, whichever code restores it (API-107, slices 4/9). The owner can assign it to agents again | Keeps the knowledge without widening who sees it, and keeps RULE-017 true for every live item | Suggested CR (docs only): API-030 side effects and the restore rule; see DEV-23 for the request field |
| DEV-23 API-030 request body (slice 2) | `DELETE /agents/{agentId}`: no request body; errors 401, 404, 422 `BUILTIN_AGENT_NOT_DELETABLE`; no activity-log event for agents | Optional JSON body `{"kbItems": "trash" | {"transferTo": "<agentId>"}}`, default `"trash"` (no body = trash). A transfer target that is the agent itself, does not exist or belongs to another account → `422 KB_TRANSFER_TARGET_INVALID` (new error code, rule RULE-017, localised title in ar/en) and nothing changes; a malformed body → `400 VALIDATION_FAILED`. New activity-log event `agent_deleted` (migration `20261123020000_agent_deleted_activity.sql`). Response unchanged (`204`) | Owner decision OQ-5 (2026-11-22) | Suggested CR: add the request body, the error code to api-documentation.md §2 and the activity event to data-model.md |
| DEV-21 Built-in seeding (slice 2) | data-model.md §8 seed data | Created with the owner by `createOwner` (`npm run owner:create`), and on the first agent listing for accounts created before slice 2 (idempotent, by slug) | Same rows; no secret or owner data in `seed.sql` | — |
| DEV-24 Turn execution (slice 3) | ADR-007/ADR-017, API-041 side effects: turns are chains of `chat_turn_step` jobs in `ops.job`, the first started with `after()` | The whole turn (all agents and rounds) runs in one `after()` call of the API-041/042/043 request (`maxDuration` 300 s). A heartbeat on `chat_turn` and a unique "one running turn per thread" index keep order; a turn with no heartbeat for 6 minutes is closed as failed and its streaming replies kept as incomplete, so the queue moves on | The job runner (claiming, HMAC tick, retries) is built in slice 5. **Slice 5:** turns run as `chat.run_thread` jobs that hand over to a new invocation between replies (see DEV-46) | Suggested CR (docs only) if the owner prefers to keep this for chat |
| DEV-25 Live text in the browser (slice 3) | ADR-017: the browser subscribes to Realtime Broadcast with the API-044 token | The server publishes `message.delta` / `message.completed` / `turn.status` to Supabase Realtime and API-044 issues the token, but the chat screen reads the partial text from API-040 every 700 ms while replies run (the runner writes it about every 150 ms; ADR-017's documented fallback). The browser subscription comes with the Supabase CLI CI job that can test Realtime (slice 5, DEV-15) | Realtime cannot run in this build environment or the PGlite e2e stack, so a browser subscription could not be tested; first text still appears well inside NFR-001's 2 s. **Closed in slice 5:** browser subscription with polling fallback, tested against a real Supabase stack | — (TD-017) |
| DEV-26 Realtime token role (slice 3) | API-044: "read-only token … cannot write" | HS256 JWT signed with `SUPABASE_JWT_SECRET`, 10 minutes, `sub` = owner, `role` = `msq_realtime`: a role with no grants on application tables (so the token cannot read or write data through PostgREST), allowed only to read Broadcast messages on `thread:<own thread>` and `notifications:<own account>` | A token with role `authenticated` could write through the data API, which API-044 forbids. **Verified in slice 5** on the Supabase local stack (Realtime accepts the token; own thread allowed, other topics refused; no table privileges) | Suggested CR (docs only) |
| DEV-27 Discuss rounds (slice 3) | RULE-004: "up to 2 further rounds", ≤ 3 rounds in total; the sequence diagram loops up to 2 review rounds then consolidates | Round 1 answers, **one** review round (round 2), then the consolidated answer by the first-mentioned agent as round 3 | Keeps the consolidated answer inside the 3-round limit (`message.round` and `chat_turn.current_round` are 1..3) and costs n + n + 1 calls instead of 3n + 1 | Owner decision OQ-6 |
| DEV-28 Failed replies (slice 3) | Sequence diagram: a separate system message with `AI_BUSY` / `AI_KEY_INVALID` / `AI_OUT_OF_CREDIT` | The agent's reply itself is stored with status `failed` (or `incomplete`) and `systemCode` set; the screen shows the localised explanation, Retry (API-043) and, for key and credit problems, a link to AI settings | One message per agent keeps Retry on the reply it fixes | Suggested CR (docs only) |
| DEV-29 API-041 problem members (slice 3) | Problem members documented: `confirmToken`, `agents` | Also `count` (CONFIRMATION_REQUIRED), `notices` (NO_VALID_ADDRESSEE: the RoutingNotice list with suggestions), `maxLength` and `length` (MESSAGE_TOO_LONG). Picker `agentIds` naming an unknown agent → `404`; only disabled ones → `422 NO_VALID_ADDRESSEE` | `Problem` allows extra members; the screen needs them to show the notices and the count | Suggested CR (docs only) |
| DEV-30 Default model (slice 3) | "Default (primary chat connection)" in the UI; no stored default model | An agent without an assigned model uses the first model its connection lists (API-021 list, cached 1 hour); the backup connection does the same unless the agent's model is on it | Needed to make a call; the owner can assign a model per agent (US-010) | Suggested CR (docs only) |
| DEV-31 Mention suggestions (slice 3) | data-model.md: trigram index on `agent_alias.alias_norm` for RULE-005 suggestions | Suggestions are ranked in the app over the database-normalised names: edit distance plus a prefix / first-letter bonus, enabled agents only, ≤ 3 | Trigram similarity alone does not suggest Legal for "@Lawyer" (TC-044); the list is ≤ 20 agents × ≤ 12 names | — |
| DEV-32 API-107 (plan clarification, slice 3) | Slice plan: "API-106/107 (threads)" | API-106 lists trashed threads; API-107 is not implemented yet because its `itemType` enum has no `thread` (threads are restored with API-039). API-107 arrives with the first item type it restores (KB items, slice 4) | Implementing it for threads would drift from the contract | — |
| DEV-33 Image capability (slice 4) | RULE-073: "the connected model can read images"; no capability field in ModelInfo or the model lists | Decided from provider and model id (`documents/vision.ts`: Claude 3+, GPT-4o/4.1/5, o-series, Gemini, names with vision/VL/llava/pixtral/llama-4/gemma-3); unknown models count as unable, so the image is stored as `MODEL_CANNOT_READ_IMAGES` | Providers do not report the capability consistently; the unknown case falls back to the safe outcome | Suggested CR (docs only); TD-023 |
| DEV-34 API-052 `discard` (slice 4) | Responses: `201` only | `resolution.action = discard` stores nothing and answers `204` | RULE-020 lets the owner discard; there is no item to return | Suggested CR (docs only) |
| DEV-35 RULE-016 enforcement (slice 4) | data-model.md §2.4: security-definer functions for KB writes | A `before insert` trigger on `kb_item` refuses inserts unless the transaction set `msq.kb_owner_action = on` (transaction-local), which only the `kb` module's owner-action path does | Same guarantee (no insert outside an owner action, whatever the caller) with one code path; the app uses one database role | Suggested CR (docs only) |
| DEV-36 Background work (slice 4) | Sequence diagram: `document_extract` and KB indexing as jobs on the job runner | Extraction (API-047) and KB-from-document (API-056) run in `after()` like chat turns (DEV-24); API-056 writes an `ops.job` row (`kb_from_document`, running → succeeded/failed) for its `jobId` | The job runner arrives in slice 5. **Closed in slice 5:** `document.extract` and `kb.from_document` jobs | — (TD-022) |
| DEV-37 Agent tools (slice 4) | architecture.md §8.1: tools `web_search`, `kb_search`, `propose_kb_item`, `propose_*` | Only `web_search`. KB items are retrieved automatically for every reply (top 6 in scope) instead of a `kb_search` tool; there is no `propose_kb_item` tool because `proposal.origin` has no chat value: chat knowledge reaches the KB through corrections (US-048), uploads and the daily report (slice 7). `propose_task` / `propose_reminder` come with the Coordinator (slice 6) | Fewer model round trips (NFR-012), no contract change, and RULE-016/RULE-069 hold trivially (no state-changing tool) | Suggested CR (docs only) |
| DEV-38 Schema additions (slice 4) | data-model.md proposal / document columns | Proposal `agent_ids`, `title`, `valid_until`, `source_ref`; document `purpose`, `page_count`, `processing_started_at`; `ops.web_search_usage` | Proposal.agentIds and Document.pageCount are in the contract; the rest keeps what the owner chose until a decision; ADR-009 usage counter | Suggested CR (docs only) |
| DEV-39 Retention runs (slice 4) | data-model.md §5: nightly retention job | `ChatService.applyRetention` runs when the thread list is read; the 7-day notice is an in-app `system_alert` notification | No job runner or notification centre until slice 5. **Closed in slice 5:** nightly job; the notice is a NotificationService alert | — |
| DEV-40 Instruction corrections (slice 4) | RULE-048: "a proposed instruction change"; the text of the change is not defined | Accepting adds the correction (or the owner's edited text) to the end of the agent's current instructions under "Correction from the owner:" as a new version; over 8,000 characters → `422 INSTRUCTIONS_TOO_LONG` and the proposal stays pending | Keeps the owner's instructions and history (RULE-047) | Owner question OQ-8 |
| DEV-41 "Sources used" (slice 4) | FR-021: show which KB items were used | Every KB item and document excerpt given to the agent, and every web result it received, is stored as a citation; stale, unread-file and failed-lookup notices are also appended to the answer by code, before the disclaimer | The model cannot be trusted to report what it used; the notices make RULE-019/RULE-073/EC-018 hold even if the model forgets | — |
| DEV-42 API-051 `agentId` (slice 4) | Filter by agent (meaning not specified) | Items assigned to that agent (not the shared ones) | Shared items have their own filter | Suggested CR (docs only) |
| DEV-43 API-107 types (slice 4) | `itemType` kb_item, document, note, task, meeting | KB items and documents restore; note, task and meeting answer `404` until their slices (6, 9). **Closed in slice 6:** notes, tasks and meetings are listed (API-106) and restored (API-107) | Those modules did not exist yet | — |
| DEV-44 Document `purpose` (slice 4) | Document schema has no `purpose` | Stored (`document.purpose`, upgraded to `knowledge` when the same file is uploaded as knowledge), not returned | The contract test rejects members that are not in the schema | — |
| DEV-45 API-109 request body (slice 5) | `POST /internal/jobs/{jobId}/run`: no request body; "idempotent by job lock token" | Signed JSON body `{"lockToken": "<uuid>"}` (inside the HMAC); a missing or malformed body → `400 VALIDATION_FAILED` | The lock token must reach the run, and it must be covered by the signature | Suggested CR (docs only): add the body and the 400 |
| DEV-46 Turn steps (slice 5) | ADR-007: "long flows (discussion rounds …) are chains of jobs, one per step" | One `chat.run_thread` job runs replies until ~200 s are used, then a follow-up job resumes the same turn in a new invocation, skipping replies that exist (at least one reply per invocation) | Most turns fit one invocation (fewer cold starts, same ordering code); a long discussion is never cut | Suggested CR (docs only) |
| DEV-47 Job start and dispatch (slice 5) | ADR-007: only chat turns start with `after()`; the tick calls API-109 for each claimed job | Every job created by a request (chat turn, extraction, KB-from-document, notification delivery) starts at once with `after()` in the same invocation; the tick dispatches its claims to API-109 and waits at most 10 s for each call to be accepted (the run continues in its own invocation) | No 15-second wait after an owner action; the lock token and the tick keep runs safe if `after()` is cut | — (TD-030: check on Vercel in phase 08) |
| DEV-48 Recurring jobs (slice 5) | data-model.md §5: nightly / hourly jobs; no mechanism named | The tick inserts `maintenance.nightly` (03:00 in the owner's time zone, one per local day) and `maintenance.hourly` (one per UTC hour) per active account, idempotent by dedupe key | `ops.job.account_id` is required; one pg_cron schedule for everything | — |
| DEV-49 Notification schema and codes (slice 5) | data-model.md `notification` without a dedupe key; api-documentation.md §2 delivery codes `DELIVERY_FAILED`, `EMAIL_BOUNCED` | `notification.dedupe_key` (unique per account; one alert per budget threshold, bounce, purge notice, dead job); delivery codes also `EMAIL_NOT_VERIFIED` (RULE-046) and `CHANNEL_NOT_LINKED` (no adapter / no link); an in-app delivery row (`sent`) on every notification | Alerts must not repeat; the centre must say why a channel was not used | Suggested CR (docs only) |
| DEV-50 Preferences and daily report channels (slice 5) | API-012 "set channels per type"; API-010 `dailyReport.channels` | API-012 replaces the whole choice (types or channels not listed are switched off); both APIs write the same `daily_report` choice (owner_settings and notification_preference kept in step in one transaction) | One answer to "where does the daily report go", whichever screen changed it | Suggested CR (docs only) |
| DEV-51 E-mail content (slice 5) | ADR-011: "a short text and a link" | Title, link into the app and a footer; the in-app body (e.g. a thread title in a purge notice) is not e-mailed | Keeps chat and KB content out of e-mail (ADR-011); daily report e-mails (slice 7) will carry the report the owner chose | — |
| DEV-52 Bounce events (slice 5) | API-101: bounces and complaints | `email.complained` is treated like a bounce (delivery failed, one alert); other event types are accepted (`204`) and ignored | A complaint also means the owner did not get the mail | — |
| DEV-53 Retention code location (slice 5) | Meeting audio purge in the `meetings` module (slice 6) | `RetentionService` in the `privacy` module runs the nightly steps, including meeting audio and operational housekeeping; module-owned steps (chat, Trash, proposals, notifications) are injected | The meetings module does not exist yet; one place for every retention rule | — |
| DEV-54 `usage` module early (slice 5) | Slice plan: `usage` in slice 9 | `modules/usage` now holds budget alerts, the hard-stop check and the web quota alert (dashboard stays in slice 9) | RULE-054 alerts and TD-025 were moved to this slice | — |
| DEV-55 Splitting uploaded meetings (slice 6) | ADR-008: a job splits uploaded files with a bundled `ffmpeg` binary (spike), fallback WebCodecs in the browser | The `meeting.split` job reads the duration and copies the encoded packets into ≤ 5-minute files in plain TypeScript with `mediabunny` (MP3 → MP3, AAC → M4A, Opus/Vorbis → WebM, PCM → WAV); no decoding, no binary. Pieces are shorter for high-bitrate files so each stays under 20 MB (the speech provider's 25 MB limit) and at most 36 | No native binary to fit into the Vercel bundle and CI; a 3-hour WAV is probed and split in milliseconds in tests. Spike result recorded here instead of a separate spike folder | Suggested CR (docs only): ADR-008 decision text |
| DEV-56 Chunk upload type (slice 6) | API-084 signs a PUT for an audio chunk | Chunks are signed as `application/octet-stream`; the container type is read from the bytes when the chunk is transcribed | `ChunkUploadRequest` has no media type (WebM in most browsers, MP4 in Safari) | — |
| DEV-57 API-093 / API-083 error codes (slice 6) | API-093 409: `NO_SPEECH_CONNECTION` | A rejected speech key, an out-of-credit provider or a provider without speech-to-text (Anthropic, Google, OpenRouter) also answer `409 NO_SPEECH_CONNECTION` with a `detail` saying what to fix; audio that is not readable → `400 VALIDATION_FAILED` (`audio`). On API-083 a missing `file` for an upload → `400` | Existing codes with an explanation; no new code | Suggested CR (docs only) |
| DEV-58 Meeting failure reason (slice 6) | Meeting schema has no failure field; "the owner is told which limit was exceeded" (EC-061) | Stored in `meeting.failure_code` (not returned); the owner gets an in-app alert naming the limit ("max 3 hours per meeting", "max 300 MB per audio file", "could not be read") or "no speech found" / "summary could not be written". Meeting alerts are in-app only (no e-mail or Telegram) so meeting content stays in the app | The contract test rejects members not in the schema | Suggested CR: optional `failureCode` on Meeting |
| DEV-59 Tasks from MoM (slice 6) | RULE-035: tasks "with owners and due dates where stated"; Task has no owner field; action items have a date only | The owner is added to the title ("Send the proposal (Sara)"); a due date becomes 17:00 in the owner's zone on that date | No contract change | Suggested CR: `owner` on Task (or accept the title form) |
| DEV-60 Reminders from chat (slice 6) | Sequence diagram: reminders via API-069/070 from the web app; DEV-37 announced `propose_reminder` | No model tool (RULE-069, US-021: no state-changing tool). The composer recognises "remind me …" / "ذكرني …" at the start of a message (after mentions) and shows the API-069 confirmation card instead of sending; "Send as a message instead" sends it normally. Such reminders are `createdVia: web` (no `sourceMessageId`, nothing was sent) | Keeps the owner's confirmation in front of every save (RULE-032) without a model deciding to create anything | Suggested CR (docs only) |
| DEV-61 Reminder delivery details (slice 6) | RULE-030 / RULE-031 | Advance notices only before the first delivery (not after a snooze); snoozing resets the single re-send (TC-108: snooze → delivered at 15:00 → re-sent once at 16:00); Snooze only for a delivered reminder (`409` otherwise), Done also for a scheduled one; a new time (API-071) starts the reminder again | The rules do not say; this matches TC-108 and the sequence diagram | — |
| DEV-62 Ambiguity rules (slice 6) | RULE-032: no date, no AM/PM, unclear weekday | A time without a date is ambiguous (the next time the clock shows it is offered first); a date without a time is ambiguous at 09:00; hours 1–6 without AM/PM are read as afternoon first, 7–11 as morning first, with the other reading as an alternative; "tonight"/الليلة means PM; "next Monday" is the coming Monday; DST: a local time that does not exist moves forward by the gap, a repeated one takes the first occurrence | Makes "at 5" → "Today 17:00?" (BRD example) and keeps every reading confirmable | — |
| DEV-63 Meeting processing (slice 6) | Sequence diagram: chunk transcription retried 3 times; summary by the light model, MoM by the agent model | Chunk retries after 30 s, 2 min, 5 min; a part that still fails is marked in the transcript; a meeting with no recognised speech ends `failed`; the summary and MoM are retried after 1, 5 and 15 minutes, then the meeting is `failed` with the transcript kept; transcripts over 40,000 characters are condensed in parts by the light model first; the MoM uses the Coordinator agent's model | Long meetings must fit model context; the owner keeps the transcript whatever happens | — |
| DEV-64 Migration additions (slice 6) | data-model.md reminder / meeting / chunk columns | Reminder `source_message_id`, `last_fired_at`, text ≤ 500; task title ≤ 300; meeting `started_at`, `ended_at`, `last_chunk_at`, `upload_key`, `upload_mime`, `upload_size_bytes`, `finish_reason`, `failure_code`; chunk `size_bytes`, `mime_type`, `error_code`; note trigram index | Needed for API-070/083..086 and the API length limits | Suggested CR (docs only) |
| DEV-22 Instruction length errors (slice 2) | OpenAPI `maxLength: 8000` on `instructions` / `text` (a schema validator would answer 400) | Over 8,000 characters → `422 INSTRUCTIONS_TOO_LONG` as listed in the responses; characters counted as Unicode code points (Postgres `char_length`); text of only spaces → `400`; bodies over 64,000 characters → `400` | Matches the documented error code and the database check | Suggested CR (docs only): drop `maxLength` or note the 422 |

## 5. Technical debt

| ID | Description | Impact | Plan |
|---|---|---|---|
| TD-001 | API-001 rate limit (60/min per IP) not enforced yet | Low (health returns no data) | **Done in slice 1**: Postgres token bucket (`src/lib/rate-limit.ts`) on health and every slice 1 endpoint |
| TD-002 | CSP allows `'unsafe-inline'` scripts/styles; no Supabase/R2/Sentry origins yet | Medium | Nonce-based CSP via `src/proxy.ts`; add origins as integrations land (slices 3–5). Slice 3 added no browser origin (the chat screen calls only its own API; Realtime is published server-side), so the nonce and the Realtime origin come with the browser subscription in slice 5. Slice 4 added the R2 EU endpoint (`https://*.r2.cloudflarestorage.com`) to `connect-src` for direct uploads. **Done in slice 5:** per-request nonce in `src/proxy.ts`, no `'unsafe-inline'` scripts, Supabase https + wss origins; `style-src 'unsafe-inline'` remains (style attributes cannot carry a nonce; no script can run through it); no Sentry origin (not in the browser) |
| TD-003 | System font stack; no self-hosted Arabic/Latin font | Low (visual) | **Done in slice 1**: IBM Plex Sans Arabic (SIL OFL 1.1, Arabic + Latin) self-hosted via `@fontsource/ibm-plex-sans-arabic` |
| TD-004 | E2E tests run locally but not in `ci.yml` | Medium | **Done in slice 1, accepted by the owner (2026-11-22)**: `e2e` job in `ci.yml` installs Chromium and runs the suite against the local fake stack; full suite in phase 08 |
| TD-005 | Dev-only advisory GHSA-g3hv-75wg-m249 (minimatch, moderate) via typescript-eslint 8.72.1 | Low (dev tooling, lint globs only) | Upgrade to typescript-eslint ≥ 8.73.0 once it is two weeks old (after 2026-11-30) |
| TD-006 | npm 10 crashes (`edgesOut`) building a fresh tree for the vitest 5 peer set; the lockfile was generated with npm 11.6.2 and `--before=2026-11-07`. `npm ci` (npm 10, as in CI) works | Low | Use `npm install --before=<date>` (npm 11) when changing dependencies; documented in README |
| TD-007 | Problem `type` base URI is `https://msq.example/problems/` (contract example) | Low | Confirm the domain in phase 09 |
| TD-008 | Owner time zone in next-intl is the seed default (Asia/Riyadh) until settings load per request | Low | **Done in slice 1**: `src/app/_server/i18n-request.ts` uses the signed-in owner's zone |
| TD-009 | AI provider policy links (Anthropic, OpenAI, Google, Groq) could not be fetched from the build environment; the OpenRouter guidance was verified by search | Low | Owner review (OQ-1); phase 07 check |
| TD-010 | Lockout e-mail is queued but not yet sent (no job runner / e-mail adapter) | Medium | **Done in slice 5:** `email.lockout` job, e-mail + in-app alert |
| TD-011 | Real Supabase Auth TOTP endpoints are exercised only through adapter tests and a fake in e2e | Medium | **Done in slice 5:** `supabase` CI job (password, TOTP enrolment and verification against GoTrue); staging check in phase 08 |
| TD-012 | "Only `ai`/`channels` may reveal secrets" is a convention, not a lint rule | Low | **Done in slice 2**: `no-restricted-imports` on `@/lib/crypto/secrets` everywhere in `src/` except `src/modules/ai`, `src/channels` and `src/lib/crypto` |
| TD-013 | TC-031 and TC-032 are proven up to the stored assignment (`modelFor`, settings `lightModel`), not yet by an AI call | Low | **Slice 3 part done**: TC-031 (the agent's model is the model called and metered) and the light model used for thread summaries. TC-032 (daily report uses the light model) remains for slice 7 |
| TD-014 | Model lists read one page (up to 1,000 models for Anthropic/Gemini); expired cache rows are only replaced on the next request | Low | **Purge done in slice 5** (nightly housekeeping); pagination remains: follow it if a provider lists more |
| TD-015 | E2E specs from `05-agents` on reuse one saved owner session because the sign-in endpoint allows 10 attempts per minute per IP | Low | A Playwright setup project for sign-in in phase 08 |
| TD-016 | A whole chat turn runs in one `after()` invocation (DEV-24); a discussion longer than 300 s would be cut (its replies are then kept as incomplete by the stale-turn check) | Medium | **Done in slice 5:** `chat.run_thread` jobs hand over between replies (DEV-46) |
| TD-017 | The browser reads live text by polling API-040 (DEV-25); Realtime Broadcast is published but not yet subscribed to | Low | **Done in slice 5:** browser subscription, CSP origin, tested in the Supabase CI job; polling stays as the fallback |
| TD-018 | Input tokens are estimated at 3.5 characters per token to trim context (NFR-012) | Low | Compare with provider-reported usage in `ai_usage` during phase 08 (TC-179) and tune |
| TD-019 | `ai_usage.usage_month` is the UTC month | Low | Use the owner's time zone with the usage dashboard and budgets (slice 9) |
| TD-020 | Google (Gemini) streaming has no recorded-format fake test; Anthropic Messages and Chat Completions formats are tested through the real adapters | Low | Add a Gemini stream fixture before phase 08, or check on staging |
| TD-021 | R2 bucket CORS (app origin, PUT only) and an R2 API token limited to the bucket are not set up (ADR-006 follow-up); e2e uses a fake R2 | Medium (uploads fail on staging without it) | Phase 09 environment setup; the CSP already allows the R2 EU endpoint |
| TD-022 | Document extraction and KB-from-document run in `after()` (120 s / 300 s); a failed extraction becomes `failed` and the owner re-uploads | Medium | **Done in slice 5:** jobs with retries on storage errors |
| TD-023 | Vision capability is decided from model ids (DEV-33) | Low | Use provider capability data (e.g. OpenRouter input modalities) when the model list carries it |
| TD-024 | Duplicate check compares with trigram similarity across live items in scope; fine for 10,000 items (NFR-013) on paper | Low | Measure in phase 08 (TC-179) |
| TD-025 | Web search quota alert at 80 % (ADR-009) not built; the counter exists (`ops.web_search_usage`) | Low | **Done in slice 5:** alert once per month and service at 800 of 1,000 lookups; usage in the dashboard (slice 9) |
| TD-026 | Proposal expiry (RULE-024) and the 90-day removal of decided proposals (RULE-072) run lazily when proposals are read | Low | **Done in slice 5:** hourly and nightly jobs (the read-time expiry stays as a guard) |
| TD-027 | Extraction is tested with generated PDF / Office files, not real-world ones (scans, large spreadsheets, right-to-left PDFs) | Medium | Owner's sample files in phase 08 |
| TD-028 | ADR-009 "the owner can add their own search key in settings" is not built; keys come from the environment | Low | Usage / settings slice (9) if the free quota is not enough |
| TD-029 | The free web search quota is a constant (1,000 lookups per service and month, ADR-009 / tech-options.md) | Low | Read the real quota from the provider or settings if plans change (slice 9) |
| TD-030 | On Vercel, the tick waits up to 10 s for each API-109 call to be accepted and then drops the connection; that the run carries on after the caller disconnects is documented Vercel behaviour but not yet observed here (DEV-47) | Medium | Check on staging in phase 08 (a job longer than 10 s, e.g. a discussion); fallback if needed: a short acknowledgement before the work |
| TD-031 | The Telegram channel has no adapter yet: Telegram can only be chosen with an active link, and a delivery without an adapter falls back to e-mail | Low | Telegram adapter (slice 8) |
| TD-032 | The tick runs every 15 s even when nothing is due (≈ 173,000 invocations a month, ADR-007's estimate) | Low | Watch Vercel usage in phase 09; skip the HTTP call in `ops.jobs_tick()` when nothing is due if needed |
| TD-033 | Speech-to-text use (audio minutes) is not recorded in `ai_usage` (tokens only), so it is not in budgets | Low (Groq ~US$0.04–0.11 per audio hour, ADR-008) | Usage dashboard and budgets (slice 9): add audio seconds per call |
| TD-034 | `meeting.split` loads the uploaded file (≤ 300 MB) into the function's memory; the split itself is fast | Medium | Check a 300 MB / 3-hour file on Vercel staging in phase 08; if memory is tight, read by byte ranges (mediabunny URL source with a signed GET) |
| TD-035 | The recorder uploads complete 5-minute chunks; if the browser is closed, up to the last 5 minutes are lost (the rest is kept and processed, EC-040) | Medium | Phase 08 (TC-117 manual); if needed, shorter chunks (1 minute) within the 36-chunk limit or a final partial upload on `pagehide` |
| TD-036 | AI settings let the owner choose any provider for a speech connection; Anthropic, Google and OpenRouter have no speech-to-text, which is only explained when voice is used (DEV-57) | Low | Offer only Groq, OpenAI and OpenAI-compatible for purpose "speech" in the settings screen (slice 9) |
| TD-037 | NFR-018 voice accuracy is not measured yet (fakes only) | Medium | Phase 08 TC-180 with the owner's 10 samples (method in §3f) |
| TD-038 | The 2:50:00 warning and 3:00:00 stop are browser timers checked in code review only (e2e records seconds, not hours) | Low | Phase 08 manual check with a shortened limit build flag, or a clock-mocked Playwright test |

> **Owner decision (2026-11-21):** technical debt TD-001 to TD-008 is accepted for now. Each item must be fixed in the slice named in its plan, or before phase 08 at the latest.

> **Owner decision (2026-11-22):** design-document deviations (DEV-xx) from all slices are collected into **one change request at the end of phase 05**, not one per slice.

> **Owner decisions on slice 6 (2026-11-23):**
> - **DEV-59:** option (b). Add a proper **owner/assignee field to Task**, set from the minutes. Include it in the end-of-phase CR (data model and API), and implement it in a later phase 05 slice (planned: slice 9).
> - **DEV-60:** accepted. Reminders from chat always use the confirmation card; no AI tool creates them.
> - **DEV-55:** accepted. `mediabunny` (MPL-2.0, used unmodified) replaces ffmpeg for splitting meeting audio.

## 5a. Open questions for the owner

| # | Question | Proposed answer |
|---|---|---|
| OQ-1 | Please confirm the provider data-use policy links and no-training notes shown in AI settings (`src/modules/privacy/providers.ts`, `messages/*.json` `aiSettings.noTraining_*`) | ✅ Owner (2026-11-22): check them in the app during phase 08 testing |
| OQ-2 | Minimum owner password length in `npm run owner:create` | ✅ Owner (2026-11-22): **8 characters** (2-step verification is always required; Supabase Auth's own password rules also apply) |
| OQ-3 | Supabase project settings for staging/production (phase 09): TOTP MFA enabled, e-mail sign-ups disabled | As in ADR-004 and `supabase/config.toml`; note from slice 5: disable **sign-ups**, not the e-mail provider (see OQ-10) |
| OQ-4 | Please review the built-in agents' names, aliases, role texts and version-1 instructions, in English and Arabic (`src/modules/agents/builtins.ts`) | ✅ Owner (2026-11-22): **accepted as they are**; the owner edits them in the app when needed |
| OQ-5 | When you delete one of **your own** agents, what happens to Knowledge Base items that only that agent could see? (DEV-20) | ✅ Owner (2026-11-22): the delete dialog asks. **Move to Trash** (default; 30 days, restorable; a restored item comes back shared) or **Transfer to another agent** (built-in or custom, enabled or disabled, not the one being deleted), where they stay private to that agent. No question when there are no such items. The outcome is logged (count and choice). See DEV-20, DEV-23 |
| OQ-6 | Discuss mode (DEV-27): agents review each other **once**, then the first agent writes the combined answer (3 rounds in total). RULE-004 allows up to **two** review rounds. Keep one review round, or use two (more thorough, about 50 % more AI use for a discussion)? | ✅ Owner (2026-11-22): **one review round** |
| OQ-7 | Live text (DEV-25, DEV-26): the chat screen refreshes the reply text every 0.7 s now; the true live stream (Supabase Realtime) is switched on in slice 5 when it can be tested against Supabase. The Realtime token needs the project's JWT secret (`SUPABASE_JWT_SECRET`) and a role without data access; both are checked on Supabase in slice 5. OK? | ✅ Owner (2026-11-22): **yes** |
| OQ-8 | When you accept a correction of type "instruction" (US-048), the app adds your text to the end of that agent's instructions under "Correction from the owner:" as a new version (you can edit the text before accepting, and restore an earlier version any time). OK, or should it replace the instructions? (DEV-40) | ✅ Owner (2026-11-23): **add to the end** as a new version |
| OQ-9 | For staging and production, please create: a Cloudflare R2 bucket in the EU jurisdiction with an API token for that bucket only, and Tavily (and optionally Brave Search) API keys. They go into Vercel / GitHub secrets (`R2_*`, `TAVILY_API_KEY`, `BRAVE_SEARCH_API_KEY`) in phase 09; nobody pastes them in chat | Create in phase 09 |
| OQ-10 | E-mail and the job runner for staging and production (phase 09): a Resend account with a sending domain (SPF/DKIM/DMARC, ADR-011 TQ-4) and a webhook to `/api/v1/webhooks/email` for `email.bounced` and `email.complained`; secrets `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `EMAIL_FROM`, `JOB_HMAC_SECRET` in Vercel, and the Vault secrets `msq_app_url` and `msq_job_hmac_secret` (same HMAC value) in Supabase. In the Supabase dashboard keep the **e-mail provider enabled** and sign-ups disabled (a disabled e-mail provider blocks password sign-in, found in slice 5). Nobody pastes them in chat | Create in phase 09 |

## 6. Dependency policy

- Exact versions only (`.npmrc` `save-exact=true`); lockfile committed.
- Slice 6 added one runtime package, pinned exactly: `mediabunny` 1.65.2 (2026-11-04; MPL-2.0, used unmodified as a
  library; its only dependencies are the type packages `@types/dom-webcodecs` 0.1.13 and
  `@types/dom-mediacapture-transform` 0.1.12, both older than 2026-11-09). It reads audio containers (MP3, M4A/MP4, WAV,
  OGG, WebM) and copies encoded packets into new files, so uploaded meetings are split without an ffmpeg binary (DEV-55)
  and voice clips are checked for the 5-minute limit. Resolved with `--before=2026-11-09T00:00:00Z` (lockfile 638
  packages). API checked with current documentation (Context7: `Input`, `EncodedPacketSink`, `EncodedAudioPacketSource`,
  `BufferTarget`); a spike in Node confirmed probing and splitting a 3.5-hour WAV. `npm audit --omit=dev
  --audit-level=high`: 0 vulnerabilities.
- Slice 5 added one runtime package, pinned exactly: `@supabase/realtime-js` 2.119.0 (2026-11-04; MIT; the official
  Realtime client for the browser subscription, TD-017; loaded only on the conversation screen, on demand) with
  `@supabase/phoenix` 0.4.5 (2026-07-15; MIT) and its own `tslib` 2.8.1 (2024-10-31). Resolved with
  `--before=2026-11-09T00:00:00Z`. APIs checked with current documentation (Context7: Next.js 16 CSP nonce in
  `proxy.ts`, Resend `POST /emails` with Idempotency-Key and the `email.bounced` webhook, Realtime private channels
  with `setAuth`). The CI job runs the Supabase CLI 2.122.1 (2026-11-02) through `npx`, pinned in `ci.yml`; it is not a
  project dependency. No other package changed. `npm audit --omit=dev --audit-level=high`: 0 vulnerabilities.
- Slice 4 added three runtime packages, pinned exactly and published on or before 2026-11-08, with no transitive
  packages (lockfile 632 packages): `unpdf` 1.9.1 (2026-10-19; MIT; PDF text through a serverless build of PDF.js,
  reports password-protected and corrupt PDFs; 2.x needs Node 24), `fflate` 0.8.3 (2026-05-16; MIT; small ZIP reader for
  DOCX/XLSX/PPTX, lets the app inflate only the XML parts with text and cap the size; chosen over `mammoth` + `xlsx`
  because one small library covers all three formats and the npm `xlsx` package is unmaintained there) and `aws4fetch`
  1.0.20 (2024-08-28; MIT; AWS Signature V4 for R2's S3 API and presigned PUT URLs, chosen over the AWS SDK for size).
  APIs checked with current documentation (Context7: unpdf `getDocumentProxy` / `extractText`).
- Slice 3 added `ai` 6.0.325, `@ai-sdk/anthropic` 3.0.140, `@ai-sdk/openai` 3.0.139, `@ai-sdk/google` 3.0.143 and
  `@ai-sdk/openai-compatible` 2.0.92 (ADR-010; AI SDK 6, checked with its current documentation), resolved with
  `--before=2026-11-08T00:00:00Z`; the 14 new lockfile packages were all published on or before 2026-11-07. `ai` depends on
  `@ai-sdk/gateway`, which the app never calls: every model is created from a provider package with the owner's key.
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
