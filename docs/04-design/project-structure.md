# Project Structure & Standards — MoaazTech Squad (v1)

| Version | Date | Author | Status |
|---|---|---|---|
| 0.2 | 2026-11-21 | solution-architect | Accepted options (owner, 2026-11-21): applies from phase 05 |
| 0.3 | 2026-11-21 | solution-architect | CR-004: npm instead of pnpm; PGlite for schema/RLS tests (matches slice 0) |
| 0.4 | 2026-11-27 | solution-architect | CR-005: layout, lint rules, test stacks (Supabase CI job, e2e fake stack) and environment variables as built in phase 05 |
| 0.5 | 2026-12-03 | solution-architect | CR-008: records the phase 08 edits (`SESSION_MAX_HOURS` cap, PR #25; `DATABASE_URL` mode and `DATABASE_POOL_MAX` default, PR #28); deploy workflow with one Vercel project per environment (PR #26); manual staging migrations until phase 09; `STORAGE_PROVIDER` and Supabase Storage settings (per PR `feat/supabase-storage`) |
| 0.6 | 2026-12-11 | business-analyst (CR-015) | Environment variable `SPEECH_VOCABULARY_AR` (owner's recurring words for the Arabic vocabulary hint, RULE-084) |
| 0.7 | 2026-12-17 | solution-architect (CR-020) | Wave C environment variables (names only, §7.1), module and lint rules for the tenant, system and staff database connections, two-account and two-region test harnesses (proposed; built in slices C1..C7) |

> **Plain language:** where each kind of file goes, the coding rules the developer agent must follow, how branches and
> tests work, and which settings (by name only) the app needs. No real secret values appear in this repository.

## 1. Repository layout (phase 05 creates it)

```text
/                              repo root (Node project → CI "node" job runs)
├── package.json               scripts: dev, build, lint, typecheck, test, test:e2e, format, db:*
├── package-lock.json          committed lockfile (npm; generated with npm 11 and `--before=<date>`, CR-004)
├── .npmrc                     save-exact=true, engine-strict=true
├── .nvmrc                     Node LTS (22)
├── tsconfig.json              strict: true, noUncheckedIndexedAccess: true
├── eslint.config.mjs          flat config (see §3)
├── .prettierrc                formatting
├── next.config.ts             security headers, next-intl plugin (the per-request CSP nonce is set in src/proxy.ts)
├── vercel.json                region fra1, function maxDuration per route
├── .env.example               variable NAMES only (no values), see §7
├── messages/
│   ├── ar.json                Arabic UI strings (ICU)
│   └── en.json                English UI strings
├── supabase/
│   ├── config.toml            local stack config (auth sign-ups disabled)
│   ├── migrations/            SQL migrations (timestamped), RLS policies, triggers, pg_cron schedule
│   └── seed.sql               local stack seed without owner data or secrets; the 8 built-in agents and default settings
│                              are created with the owner by `npm run owner:create` (CR-005, DEV-21)
├── scripts/                   factory scripts (existing) + create-owner.ts (one-time owner seed, prompts for email)
├── src/
│   ├── proxy.ts               Next.js 16 request proxy (was middleware.ts): locale routing and the CSP nonce (DEV-08)
│   ├── app/                   Next.js App Router
│   │   ├── [locale]/          pages per locale (ar, en): (auth)/sign-in, chat/[threadId], agents, kb, reports,
│   │   │                      coordinator, meetings, tasks, settings, dashboard
│   │   ├── api/v1/            route handlers mirroring openapi.yaml paths (thin: parse → domain → respond)
│   │   └── _server/           server-only wiring: dependency container, session and guards, page loaders
│   ├── modules/               domain layer, one folder per module (architecture.md §3.1)
│   │   ├── auth/  settings/  ai/  agents/  chat/  retrieval/  web/  documents/  kb/  training/
│   │   ├── reports/  scheduler/  coordinator/  meetings/  speech/  notifications/  channels/  privacy/  usage/
│   │   └── <module>/          index.ts (public API), service.ts, repo.ts (SQL), schemas.ts (Zod), types.ts, *.test.ts
│   ├── jobs/                  job runner: claim, lock token, recurring jobs, handlers.ts (kind → handler, retry policy; ADR-007)
│   ├── channels/              transports: email/ (Resend REST) and telegram/ (own Bot API client, Postgres send buckets);
│   │                          the ChannelAdapter interface and in-app delivery live in modules/notifications (CR-005, DEV-78)
│   ├── lib/                   db client, crypto (envelope encryption), logger, errors (problem+json), i18n, time (tz, schedules),
│   │                          idempotency, rate-limit, csp, storage (R2 port: presigned PUT/GET, list), audio (mediabunny probe/split)
│   ├── components/            UI components (accessible, RTL-aware), chat/, recorder/, forms/
│   └── styles/
├── tests/
│   ├── integration/           DB schema/RLS tests on PGlite (in-process Postgres 17) + test-only Supabase shim (support/);
│   │                          API + DB tests through the dependency container with fakes at the edges
│   ├── supabase/              checks against the Supabase CLI stack (`npm run test:supabase`, CI job `supabase`)
│   ├── support/               shared fakes: AI models and upstreams, speech, search, e-mail and Telegram channels, R2, clock
│   ├── contract/              routes ↔ openapi.yaml, schemas ↔ Zod
│   ├── fixtures/              recorded provider responses (no real keys), sample docs/audio (synthetic)
│   └── e2e/                   Playwright against the e2e fake stack (support/fake-stack.ts); phase 08 adds the full UAT suite
├── spikes/                    throwaway experiments, labelled, never imported by src/ (not created in phase 05: the one
│                              spike, meeting audio splitting, became DEV-55 and is recorded in progress.md)
└── docs/                      factory documents (unchanged layout)
```

Rules:
- `src/app/api/**` may import only `src/modules/*/index.ts`, `src/lib/**`. Modules talk to each other only via their
  `index.ts`. Enforced by an ESLint boundaries rule.
- SQL lives only in `repo.ts` files and migrations; every repo function takes `accountId` explicitly (ADR-016).
- No direct browser access to Supabase tables; the browser uses `/api/v1` and the Realtime token.

## 2. Coding standards

| Area | Standard |
|---|---|
| Language | TypeScript strict everywhere; no `any` (lint error) except in typed adapters with a comment |
| Validation | Zod at every boundary: HTTP, webhooks, job payloads, AI tool arguments, env vars (`src/lib/env.ts` fails fast) |
| Errors | Throw typed `AppError(code, status, rule?)`; one handler maps to RFC 9457; never leak stack traces |
| Logging | `logger.info({ event, ...ids })`: IDs and codes only. Banned in logs: message/document/KB text, prompts, answers, emails, keys, file names (lint rule + review) |
| Time | No `new Date()` / `Date.now()` outside `src/lib/time` (lint rule); use the injected `Clock`; zone math via `src/lib/time` only |
| Money | Integers (micro-units); no floating-point currency |
| Secrets | Only `src/lib/crypto`, `src/modules/ai`, `src/modules/channels`, `src/modules/apps` and `src/channels` may import `@/lib/crypto/secrets` (enforced by an ESLint `no-restricted-imports` rule, CR-005 / TD-012) |
| AI calls | Only through `ModelGateway` (speech: `SpeechGateway`), on the AI SDK provider packages with the owner's keys (no hosted gateway); every call has a timeout, a token budget and metering |
| i18n | No hard-coded UI text; keys in both `ar.json` and `en.json`; Tailwind logical properties only (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`) |
| Accessibility | Every interactive element keyboard-reachable with a visible focus and an accessible name; axe checks in tests |
| Security | Parameterised SQL only; output encoding by React; no `dangerouslySetInnerHTML` except the sanitised Markdown renderer; files served as attachments |
| Naming | Files `kebab-case.ts`; types `PascalCase`; DB `snake_case`; API JSON `camelCase` |
| Comments | Explain *why*; reference IDs (`// RULE-025: first decision wins`) |

## 3. Linting and formatting

- **ESLint** (flat config, ESLint 9 with TypeScript 6, DEV-07): `typescript-eslint` strict, `eslint-plugin-react`, `react-hooks`,
  `jsx-a11y`, `eslint-plugin-boundaries` (module boundaries), `no-restricted-syntax` rules for physical CSS classes,
  `new Date()` / `Date.now()` outside `src/lib/time` and `console.*`, `react/no-danger`, `@next/eslint-plugin-next`, and the
  **secrets rule** (`no-restricted-imports` on `@/lib/crypto/secrets` outside the `ai` / `channels` modules, `src/channels` and
  `src/lib/crypto`). Lint runs with `--max-warnings=0`.
- **Prettier** for formatting (`printWidth 110`), run via `npm run format` and checked in CI (`format:check` inside `lint`).
- **SQL**: no SQL linter in phase 05; every migration is applied by the PGlite tests and by the Supabase CI job.
- **OpenAPI**: `redocly lint docs/04-design/openapi.yaml` in the `lint` script.
- **i18n**: script that fails when a message key is missing in either locale.

## 4. Branching and commits

- Factory rules apply (CLAUDE.md §2): `phase/05-development-<slice>` branches, one PR per slice, gate file in the final PR;
  agents never push to `main` or merge.
- Phase 05 slices as built (progress.md §2): `scaffold`, `foundation`, `agents`, `chat`, `knowledge`, `notifications`
  (job runner, e-mail), `coordinator` (reminders, tasks, notes, meetings, voice), `reports-scheduler`, `telegram`,
  `privacy-usage` (final, with the gate file).
- Conventional Commits with IDs: `feat(chat): US-014 route only mentioned agents`.
- Database changes only via new migration files; never edit an applied migration.

## 5. Test strategy

| Level | Tool | Scope | Target |
|---|---|---|---|
| Unit | Vitest | Domain logic: mention parsing (Arabic/English normalisation), routing, rounds, context budget, DST/zone math, retry policies, duplicate detection, disclaimers, channel rendering and length limits | **≥ 85 % line coverage on `src/modules/**`** |
| Integration (database) | Vitest + **PGlite** (Postgres 17 in WASM, in-process) with the `pg_trgm`, `pgcrypto` and `unaccent` extensions and a small **test-only Supabase shim** (`tests/integration/support/supabase-shim.sql`: Supabase roles, `auth.users`, `auth.uid()`) | All migrations apply cleanly; schema, constraints and triggers (RULE-006, 021, 025, 026, 042 …), RLS policies and account isolation | Every migration and every rule-enforcing constraint/policy |
| Integration (API + DB) | Vitest + PGlite (as above), an in-memory object store for R2, fakes for AI, speech, search, e-mail and Telegram; a controllable clock; claimed jobs run in-process (`app.tick()`) | Route handlers and job handlers with Postgres: idempotency, job claim/retry, delete-everything | All API-### happy path + main error codes |
| Integration (Supabase services) | **`supabase` CI job** (added in slice 5, CR-005): Supabase CLI (pinned, 2.122.1) starts the local stack with the migrations, then `npm run test:supabase` (`tests/supabase`) | Features PGlite cannot run: the `pg_cron` schedule and a Vault-signed `pg_net` tick verified by the app's HMAC code, Realtime (own topic received, other topics refused, `msq_realtime` has no table privileges), Supabase Auth password + TOTP | Each Supabase-specific feature at least once |
| Contract | Vitest | Every route in `src/app/api/v1` exists in `openapi.yaml` with the same method; Zod schemas accept the OpenAPI examples | 100 % of operations |
| Provider fakes | Vitest | ModelGateway against recorded fixtures (401, 402, 429, timeout, partial stream) and a fake provider | RULE-052 paths |
| E2E | Playwright (Chromium desktop and 360 px phone in phase 05; WebKit in 08) against the production build and the **e2e fake stack** (`tests/e2e/support/fake-stack.ts`: PGlite over TCP, fake Supabase Auth, AI and speech providers, search, Resend, R2 and Telegram Bot API, a signed tick every second instead of `pg_cron`; no network); CI job `e2e` | Every story's main path in `ar` and `en`; delete everything runs last in its own project | Every story in 05; full UAT in 08 (`tests/e2e/`) |
| Accessibility | `@axe-core/playwright` | Key screens in `ar` and `en` | 0 serious/critical violations (NFR-009) |
| Security | Phase 07 | ASVS L2 checks, injection set ≥ 10 cases (NFR-006), log-content scan, RLS isolation with two accounts | 0 successful injections |
| Performance | Phase 08 | NFR-001/002 timings on staging | p95 targets |

Test names carry IDs: `test("US-014 TC-041 only mentioned agents reply", …)`. **Overall coverage target: ≥ 80 % lines
(project), ≥ 85 % for domain modules**, enforced in CI from the first slice.

**Why PGlite (CR-004):** the Supabase local stack needs Docker images that could not be pulled in the build environment.
PGlite runs in CI without Docker and tests the real migration SQL. It is not Supabase: `pg_cron`, `pg_net`, Realtime and
Auth are not available there, so the `supabase` CI job above covers them (from slice 5). The initial migration was
also checked once on a real `postgres:17` container (docs/05-development/progress.md).

## 6. How CI detects the stack

The existing `.github/workflows/ci.yml` is stack-agnostic:
- `detect` sets `node=true` because `package.json` exists at the repo root (Python/.NET jobs stay skipped).
- `node` job: `actions/setup-node` reads `.nvmrc` (Node 24 LTS since CR-020 slice C3, for the built-in Argon2id, ADR-042 §2); `package-lock.json` → **`npm ci`** (with npm caching);
  then runs the `lint`, `typecheck`, `test` and `build` scripts. `npm test` runs unit, contract and PGlite database tests
  with coverage thresholds. Coverage is measured on server code (`src/lib`, `src/modules`, `src/app/api`, `src/app/_server`,
  `src/jobs`, `src/channels`); pages and client components are covered by Playwright (DEV-09).
- `e2e` job: installs Chromium and runs `npm run test:e2e` against the e2e fake stack (no secrets, no network).
- `supabase` job: Docker-based Supabase CLI stack with the migrations, then `npm run test:supabase` (§5).
- **Lockfile rule (CR-004):** the lockfile is generated with **npm 11** and `npm install --before=<date>` (only package versions
  at least two weeks old). npm 10 can fail to build a fresh tree for the current dependency set, but `npm ci` with npm 10
  (as in CI) installs from the lockfile without problems. Exact versions only (`.npmrc` `save-exact=true`).
- `repo-hygiene` keeps failing on committed `.env` files; only `.env.example` is allowed.

**Deploy workflow (`.github/workflows/deploy.yml`; CR-008, owner decision 2026-11-28, PR #26).** `DEPLOY_TARGET=vercel`.
Staging and production are **separate Vercel projects**, each deployed with `vercel deploy --prebuilt --prod` to its own
fixed address:
- **Staging:** project id in the GitHub secret **`VERCEL_PROJECT_ID`** (the staging project `moaaztech-squad-staging`);
  deployed on every merge to `main` and by hand (Run workflow, environment `staging`), then the smoke test calls
  `SMOKE_URL_STAGING` (`/api/v1/health`).
- **Production:** project id in **`VERCEL_PROJECT_ID_PRODUCTION`**, **added in phase 09** with the production project
  `moaaztech-squad`; owner-only manual run, gates 01–08 on `main`, version typed twice; the run refuses if both project ids
  are equal. Smoke test `SMOKE_URL_PRODUCTION`.
- Shared: `VERCEL_TOKEN`, `VERCEL_ORG_ID` (team id). The projects have no Git connection.
- **Database migrations are not part of the pipeline yet.** Until phase 09 adds a migration step, every new file in
  `supabase/migrations/` is applied to staging by hand with owner approval and recorded in
  `docs/08-qa-uat/staging-status.md` (ADR-007 amendment, CR-008).

**Security workflow (`.github/workflows/security.yml`) note for phase 05:** add `javascript-typescript` to the CodeQL
`matrix.language` list once TypeScript code exists (CodeQL fails if a listed language has no code). `npm audit` and
gitleaks already run. **No workflow is changed in phase 04.** (Slice 0 added `javascript-typescript` to the CodeQL list.)

## 7. Environment variables (names only)

| Name | Where | Purpose |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | Vercel | Public base URL (CSRF origin check, links in notifications) |
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel | Supabase project URL (Realtime client) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Vercel | Public key for Realtime subscription (data API locked down by RLS/grants) |
| `SUPABASE_SECRET_KEY` | Vercel (secret) | Server-side service access |
| `SUPABASE_JWT_SECRET` | Vercel (secret) | Signing short-lived Realtime tokens (API-044); or the project's JWT signing key per current Supabase docs |
| `DATABASE_URL` | Vercel (secret), GitHub (backup job) | Pooled Postgres connection. **Recommended on Vercel: the Supabase pooler in transaction mode (port 6543).** Session mode (port 5432) also works but holds one database connection per client connection. The client never pipelines (`max_pipeline: 1`, DEF-017), keeps `prepare: false`, and sets its own time limits (`src/lib/db/client.ts`) |
| `DIRECT_DATABASE_URL` | Local/CI only | Direct connection for migrations |
| `APP_KEK` / `APP_KEK_VERSION` | Vercel (secret) | Key-encryption key for envelope encryption (ADR-014) |
| `JOB_HMAC_SECRET` | Vercel (secret) + Supabase Vault (`msq_job_hmac_secret`, with `msq_app_url`) | Signs scheduler tick/run calls |
| `DATABASE_POOL_MAX` | Vercel | Maximum connections in the app's pool per instance (CR-005; default 3). Keep it small: each Fluid instance has its own pool |
| `LOG_LEVEL` | Vercel | Logger level (CR-005) |
| `SESSION_IDLE_MINUTES` | Vercel | 60 (RULE-065) |
| `SESSION_MAX_HOURS` | Vercel | 12 (RULE-065, CR-007 D-1; TD-057). On any Vercel deployment a value above 12 stops the app at start-up (owner decision 2026-11-28); it can only be lowered. Tests may raise it locally |
| `STORAGE_PROVIDER` | Vercel | `r2` or `supabase`: which object store the storage port uses (CR-008, ADR-006 amendment). Name, default and validation per PR `feat/supabase-storage` |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_BACKUP_BUCKET` | Vercel (secret), GitHub (backup) | Object storage when `STORAGE_PROVIDER=r2`. `R2_ACCOUNT_ID` also narrows the CSP (SEC-008) |
| Supabase Storage S3 access key id and secret, S3 endpoint and region, bucket names (exact names per PR `feat/supabase-storage`) | Vercel (secret) | Object storage when `STORAGE_PROVIDER=supabase`: private buckets in the environment's own Supabase project. The S3 keys are project-wide and bypass RLS, so they are server-only and different per environment (CR-008) |
| `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `EMAIL_FROM` | Vercel (secret) | Email sending and bounce webhook |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_BOT_USERNAME` | Vercel (secret) | Telegram bot (different per environment) |
| `TEAMS_APP_ID`, `TEAMS_APP_SECRET`, `TEAMS_TENANT_ID` | Vercel (secret) | Our app at Microsoft's bot service (CR-036, ADR-050); optional, without them Teams is not shown |
| `MICROSOFT_APPS_CLIENT_ID`, `MICROSOFT_APPS_CLIENT_SECRET`, `GOOGLE_APPS_CLIENT_ID`, `GOOGLE_APPS_CLIENT_SECRET` | Vercel (secret) | Our registrations for connected calendars (CR-035, ADR-049); optional, without them that provider cannot be opened |
| `TAVILY_API_KEY`, `BRAVE_SEARCH_API_KEY` | Vercel (secret) | Web search (an owner key in settings is not built; TD-028) |
| `SPEECH_VOCABULARY_AR` | Vercel (per environment; not a secret, but kept out of the public repository) | CR-015, RULE-084: the owner's recurring words for the Arabic vocabulary hint, separated by commas or new lines (Arabic, or English terms in English letters). Optional; empty or unset = no owner words. A change takes effect at the next deploy. Never logged |
| `OPENROUTER_CALLBACK_URL` | Vercel | PKCE callback URL |
| `SENTRY_DSN`, `SENTRY_ENVIRONMENT` | Vercel | Error reporting |
| `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` (staging project), `VERCEL_PROJECT_ID_PRODUCTION` (phase 09) | GitHub Actions secrets | Deploy workflow, one Vercel project per environment (CR-008, PR #26) |
| `DEPLOY_TARGET`, `SMOKE_URL_STAGING`, `SMOKE_URL_PRODUCTION` | GitHub Actions variables | Deploy target (`vercel`) and smoke-test URLs |
| `IP_HASH_SALT` | Vercel (secret) | Salt for hashing IPs in logs/activity log |
| `TRANSFER_NOTICE_VERSION` | Vercel | Current notice version (RULE-012) |
| `BACKUP_AGE_RECIPIENT` | GitHub (backup job) | Owner's public `age` key for encrypting backups |
| `FEATURE_*` | Vercel | Reserved for build-time feature flags; none used in phase 05 |
| `E2E_FAKES`, `E2E_FAKE_UPSTREAM_ORIGIN` | Playwright config only | Wire the e2e fake stack; the app refuses to start on a Vercel deployment when either is set (CR-005) |

### 7.1 Wave C additions (CR-020 revision 3, proposed; set when each slice is built)

| Name | Where | Purpose |
|---|---|---|
| `APP_HOST`, `APP_ORIGIN` | Vercel | The customer host (for example `app.<product>.<domain>`) and its `https` origin; the host guard serves customer routes only here (ADR-038) |
| `ADMIN_HOST`, `ADMIN_ORIGIN` | Vercel | The admin host (for example `admin.<product>.<domain>`) and its origin; only staff routes are served here; must differ from `APP_HOST` (checked at start-up) |
| `DATABASE_URL` | Vercel (secret) | **Changes meaning:** connection as the RLS-bound role `msq_app` (ADR-022); transaction-mode pooler as today |
| `SYSTEM_DATABASE_URL` | Vercel (secret) | Role `msq_system` (`BYPASSRLS`); only files on the lint allow-list may import the system client |
| `STAFF_DATABASE_URL` | Vercel (secret) | Role `msq_staff`; only `src/modules/staff` may import it |
| `GLOBAL_DATABASE_URL` | Vercel (secret) | Role `msq_global` for the `identity` and `platform` schemas (same EU database) |
| `PLATFORM_OWNER_STAFF_ID` | Vercel | The one platform owner's **staff id** (CR-020 rev 3d, ADR-042; was `PLATFORM_OWNER_USER_ID`); compared by API-174, API-205, API-206, API-212, API-218 and by the knowledge function (ADR-028); changed only by a guarded migration |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Vercel (secret key secret) | Sign-up bot check (P, ADR-039) |
| `TAVILY_API_KEY` | Vercel (secret) | **Changes scope:** platform web search paid by the owner, behind the search adapter (ADR-041); `BRAVE_SEARCH_API_KEY` stays reserved for a later adapter |
| `STORAGE_PROVIDER` | Vercel | **Changes value:** `r2` in staging and production (existing R2 variables above; ADR-035 amendment) |

Not used in Wave C (deferred with ADR-037 and ADR-039): `CELL_ROLE`, `REGION`, `GLOBAL_APP_URL`, `REGION_URLS`, the region-to-global
and global-to-region HMAC secrets, and Google or Microsoft client settings. `TELEGRAM_BOT_TOKEN` keeps one bot. Lint rules (slice C1):
the tenant `Db` port exposes only `withAccountContext()`; imports of the system and staff clients are refused outside their
allow-lists; a test fails when a new table has account data but no `msq_app` policy; a route test fails when a customer route answers
on `ADMIN_HOST` or a staff route on `APP_HOST`. Test harness: two accounts (NFR-032) in CI from slice C1.

The owner's **AI provider, OpenRouter and speech keys are not environment variables**: they are entered in the app and stored
encrypted per account (FR-053, FR-054).

## 8. Definition of done for a phase 05 slice

Lint, typecheck, unit and contract tests green; coverage targets met; new endpoints match `openapi.yaml` (or a CR is open);
migrations reversible or forward-fixable; IDs in test names and commits; no secrets; `docs/05-development/` progress updated;
traceability matrix "Code (module)" column filled.
